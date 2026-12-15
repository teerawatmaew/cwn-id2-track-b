# System Design · StormEye (โจทย์ 6 · แทร็ก B)

**ระบบ:** StormEye — VLM ตัวเดียวตอบ `label` + `summary_th` ของภาพดาวเทียมอาคารหลังพายุ
**แทร็ก:** B · `Qwen/Qwen3-VL-2B-Instruct` + LoRA · vLLM 1 replica ต่อ GPU (Data Parallelism + Continuous Batching) · NGINX 1.27 `least_conn` + Failover
**เลขผู้สอบ:** 2 · **ป้ายเครื่อง (`STUDENT_TAG`):** `hw-2b-<nonce6>` (เติมวัน T0)
**อ้างอิง:** [REQUIREMENTS.md](REQUIREMENTS.md) · [USER-STORIES.md](USER-STORIES.md) · [problems/06_stormeye.md](https://github.com/Tuchsanai/Teaching_CWN2026/blob/main/05_Final_Homework/problems/06_stormeye.md) · [README.md โจทย์กลาง](https://github.com/Tuchsanai/Teaching_CWN2026/blob/main/05_Final_Homework/README.md)

---

## 1. Architecture (Mermaid 1/4)

```mermaid
flowchart LR
    U["Browser / Playwright"] -->|"HTTP :3430"| WEB["web: Next.js + Rule Engine (lib/rules.ts)"]

    subgraph LOCAL["Local machine - docker compose"]
        WEB <-->|"SQL"| DB[("db: PostgreSQL 16 Outbox + audit")]
        WEB --> VOL["volume: /data/uploads"]
        DISP["Dispatcher loop inside web (G4 4:1 · G5 retry)"] <-->|"FOR UPDATE SKIP LOCKED"| DB
        DISP --> VOL
        MNGX["nginx :8080 least_conn + failover"]
        M0["mock-ai-0 :8001"]
        M1["mock-ai-1 :8002"]
        MNGX --> M0
        MNGX --> M1
        MNGX -->|"log_format hw"| MLOG["hw/app/logs/nginx_access.log"]
    end

    subgraph GPU["Rented node 2 GPU - label hw-2b-nonce6"]
        NGX["NGINX 1.27 :8080 least_conn + proxy_buffering off + API key"]
        V0["GPU 0: vLLM :8001 base + LoRA stormeye"]
        V1["GPU 1: vLLM :8002 base + LoRA stormeye"]
        NGX -->|"CUDA_VISIBLE_DEVICES=0"| V0
        NGX -->|"CUDA_VISIBLE_DEVICES=1"| V1
        NGX -->|"log_format hw"| GLOG["~/hw/results/serving/nginx_access.log"]
    end

    DISP -->|"AI_MODE=mock · Bearer key"| MNGX
    DISP -->|"AI_MODE=gpu · Bearer key"| NGX
```

**หลักการ**

- Dispatcher เป็นฝ่ายเรียก NGINX เสมอ (เครื่องที่เช่าเรียกกลับไม่ได้) · **ไม่มี message broker**
- โมเดลส่งกลับแค่ข้อความ + logprobs · **เว็บคิด `conf_pct` → `p_pct` → สถานะ** ด้วย `web/lib/rules.ts` ชุดเดียวทั้ง 2 โหมด
- ค่าจากภาพ (`S` และ `cloudy`) คำนวณ **ตอนรับไฟล์** จากพิกเซลจริงด้วย `sharp` (`raw` RGB) เก็บในแถว ไม่ขึ้นกับโมเดล
- แต่ละ replica เปิดรุ่นตั้งต้นพร้อม adapter ในครั้งเดียว: ช่อง `model` = `stormeye` (รุ่นที่ฝึก) หรือ `base` (Baseline) จึงวัดทั้ง 2 รุ่นโดยไม่ต้องปิดเปิด replica
- สลับโหมดด้วย `.env`: `AI_MODE` · `AI_BASE_URL` · `AI_API_KEY` · `AI_MODEL=stormeye`

---

## 2. ER Diagram (Mermaid 2/4)

```mermaid
erDiagram
    UNITS ||--o{ USERS : has
    UNITS ||--o{ BATCHES : owns
    USERS ||--o{ SESSIONS : holds
    USERS ||--o{ BATCHES : submits
    USERS ||--o{ OVERRIDES : performs
    BATCHES ||--|{ ITEMS : contains
    ITEMS ||--o{ OVERRIDES : audited_by
    ITEMS ||--o{ ATTEMPTS : tried

    UNITS {
        text code PK
        text name
    }
    USERS {
        int id PK
        text username UK
        text password_hash
        text role
        text unit_code FK
    }
    SESSIONS {
        text token_hash PK
        int user_id FK
        timestamptz expires_at
    }
    BATCHES {
        uuid id PK
        text unit_code FK
        int submitted_by FK
        boolean urgent
        int item_count
        timestamptz created_at
    }
    ITEMS {
        uuid id PK
        uuid batch_id FK
        text unit_code FK
        date submit_date
        text original_filename
        bigint size_bytes
        text storage_path
        int short_side
        bigint cloud_px
        bigint total_px
        boolean urgent
        bigint enqueue_order UK
        text status
        text original_status
        int seq
        int attempts
        text label
        int conf_pct
        int p_pct
        text summary_th
        int summary_len
        jsonb raw
        text x_upstream
        text x_request_id
        text last_error
        timestamptz created_at
        timestamptz finished_at
    }
    ATTEMPTS {
        bigint id PK
        uuid item_id FK
        int attempt_no
        int http_status
        text x_upstream
        text x_request_id
        int latency_ms
        timestamptz at
    }
    OVERRIDES {
        bigint id PK
        uuid item_id FK
        int edited_by FK
        text status_before
        text status_after
        text reason
        timestamptz edited_at
    }
    DISPATCHER_STATE {
        int id PK
        boolean paused
        int consecutive_urgent
        int next_seq
    }
    UPSTREAM_STATS {
        text upstream PK
        int response_count
        timestamptz last_response_at
        timestamptz last_ok_at
        timestamptz last_fail_at
    }
```

- `cloud_px` = W · `total_px` = P · เมฆบังเมื่อ `cloud_px * 100 > 60 * total_px` (จำนวนเต็ม 64 บิต)
- `raw` เก็บ `{text, logprobs, completion_tokens}` ตาม schema แทร็ก B · `original_status` เขียนครั้งเดียว · `overrides` เพิ่มอย่างเดียว

---

## 3. Sequence Diagram (Mermaid 3/4)

```mermaid
sequenceDiagram
    actor S as Staff U1/U2
    participant W as web :3430
    participant DB as PostgreSQL Outbox
    participant D as Dispatcher
    participant N as NGINX :8080
    participant V as vLLM GPU0/GPU1 or mock-ai
    actor R as Reviewer

    S->>W: POST /api/submit (files, urgent)
    W->>W: G1, G2, G3 checks, read pixels: short side S and cloud pixels W
    W->>DB: BEGIN + advisory lock, count P
    alt normal batch and P + n > 200
        W-->>S: 429 + Retry-After (nothing saved)
    else accepted
        W->>DB: INSERT batch + items (QUEUED) COMMIT
        W-->>S: 201, redirect to /batches/id
    end
    loop while not paused
        D->>DB: claim next item by G4, set seq, PROCESSING
        loop until success or 3 sends
            D->>N: POST /v1/chat/completions (image, model stormeye, logprobs)
            N->>V: least_conn (next upstream on error/timeout)
            alt HTTP 200 and JSON label valid
                V-->>N: content + logprobs + usage
                N-->>D: 200 + X-Upstream + X-Request-Id
                D->>D: label logprobs to conf_pct to p_pct, rules.ts R1-R4 + G7
                D->>DB: save label, p_pct, summary_th, status, original_status
            else non-200, over 60 s or bad JSON
                D->>DB: attempts + 1, or ERROR after 3rd send
            end
        end
    end
    S->>W: GET /batches/id (batch-summary), GET /results
    R->>W: POST /api/items/id/override (reason 10+ chars)
    R->>W: GET /report, /api/report/csv
```

---

## 4. State Diagram (Mermaid 4/4)

```mermaid
stateDiagram-v2
    [*] --> QUEUED : batch passes G1 G2 G3 G6
    QUEUED --> PROCESSING : claimed by G4, seq assigned, attempts 1
    PROCESSING --> PROCESSING : send failed or bad JSON and attempts below 3
    PROCESSING --> ERROR : 3rd send failed (G5)
    PROCESSING --> INVALID : cloud over 60 pct (R3) or short side below 100 (R4)
    PROCESSING --> ALERT : p_pct 70 or more
    PROCESSING --> WARN : p_pct 35 to 69
    PROCESSING --> OK : p_pct below 35
    OK --> WARN : reviewer override (G8)
    OK --> ALERT : reviewer override
    OK --> INVALID : reviewer override
    WARN --> OK : reviewer override
    WARN --> ALERT : reviewer override
    WARN --> INVALID : reviewer override
    ALERT --> OK : reviewer override
    ALERT --> WARN : reviewer override
    ALERT --> INVALID : reviewer override
    INVALID --> OK : reviewer override
    INVALID --> WARN : reviewer override
    INVALID --> ALERT : reviewer override
    ERROR --> [*] : final, staff may resubmit as new item
```

```ts
// web/lib/rules.ts (สาระสำคัญ)
export function evaluateStatus({ p_pct, shortSide, cloudPx, totalPx }) {
  if (cloudPx * 100 > 60 * totalPx || shortSide < 100) return 'INVALID'; // R3, R4
  if (p_pct >= 70) return 'ALERT';                                      // R1
  if (p_pct >= 40 || (p_pct >= 35 && p_pct <= 65)) return 'WARN';       // R1, R2
  return 'OK';
}
export const pPct = (label, confPct) => (label === 'damaged' ? confPct : 100 - confPct);
```

---

## 5. API contract · Dispatcher ↔ NGINX ↔ upstream

OpenAI-compatible Chat Completions ของ vLLM · ใช้เหมือนกันทั้งโหมด GPU และโหมดจำลอง

| Method · Path | Auth | หน้าที่ |
|---|---|---|
| `POST /v1/chat/completions` | `Authorization: Bearer <AI_API_KEY>` (ผิด → 401 ที่ NGINX) | ประเมิน 1 ภาพ |
| `GET /v1/models` | Bearer | ตรวจความพร้อมของ upstream |
| `GET /lb/health` | ไม่ต้อง | NGINX ทำงาน → 200 |

### 5.1 Request

Header: `Content-Type: application/json` · `Authorization: Bearer …` · `X-Item-Id: <uuid>` · `X-Item-Filename: <ชื่อไฟล์เดิม>` · `X-Attempt: 1|2|3` (สองตัวหลังให้ mock ใช้ · vLLM ไม่สนใจ)

```json
{
  "model": "stormeye",
  "temperature": 0,
  "max_tokens": 128,
  "logprobs": true,
  "top_logprobs": 1,
  "stream": false,
  "messages": [
    {"role": "system", "content": "<system prompt จาก results/train/prompt.md>"},
    {"role": "user", "content": [
      {"type": "image_url", "image_url": {"url": "data:image/png;base64,..."}},
      {"type": "text", "text": "ประเมินภาพนี้ ตอบ JSON {\"label\": \"damaged|undamaged\", \"summary_th\": \"...\"}"}
    ]}
  ]
}
```

- system prompt บอกรูปแบบคำตอบ: JSON 1 ก้อน ช่องเรียง `label` แล้ว `summary_th` · `summary_th` ภาษาไทย 1 ประโยค · **ไม่ขอให้โมเดลพิมพ์ตัวเลขความมั่นใจ**
- ภาพถูกขยายเป็น `image_size` เดียวกับตอนเทรน (ค่าที่เลือกบันทึกใน `train-config.json`) ก่อนส่ง · prompt ชุดเดียวใช้ทั้ง Baseline · รุ่นที่ฝึก · Serving benchmark
- Baseline ใช้ `"model": "base"` · `loadgen` ใช้ `"stream": true` + `"stream_options": {"include_usage": true}`

### 5.2 Response 200

Header จาก NGINX (`always`): `X-Request-Id` (32 hex) · `X-Upstream` (เช่น `127.0.0.1:8002`)

```json
{
  "model": "stormeye",
  "choices": [{
    "message": {"role": "assistant", "content": "{\"label\": \"damaged\", \"summary_th\": \"อาคารถูกน้ำท่วมรอบด้าน\"}"},
    "logprobs": {"content": [
      {"token": "{\"", "logprob": -0.0001},
      {"token": "label", "logprob": -0.0002},
      {"token": "\": \"", "logprob": -0.0001},
      {"token": "dam", "logprob": -0.0410},
      {"token": "aged", "logprob": -0.0003},
      {"token": "\",", "logprob": -0.0001}
    ]}
  }],
  "usage": {"prompt_tokens": 140, "completion_tokens": 31}
}
```

### 5.3 การแปลงคำตอบ (Dispatcher · สคริปต์วัดผล · ใช้โค้ดเดียวกัน)

1. `JSON.parse(content)` ต้องได้ object ที่ `label ∈ {damaged, undamaged}` และ `summary_th` เป็น string · ไม่ผ่าน → ไม่สำเร็จ (G5) · ในไฟล์ predictions → `answer = null` + `error`
2. ต่อ `token` ของ `logprobs.content` พร้อมช่วง offset แล้วหาช่วงของค่า label ด้วย `/"label"\s*:\s*"([^"]+)"/` → เลือก token ที่ซ้อนทับช่วงนั้น → `raw.logprobs`
3. `conf_pct = floor(exp(Σ logprob) × 100)` จำกัด 0–100 · `p_pct` ตามสูตร · `summary_len = [...summary_th.trim()].length`
4. `raw = {text: content, logprobs: [...], completion_tokens}` · `answer = {label, p_pct, summary_len}`

### 5.4 NGINX (โหมด GPU)

```nginx
log_format hw '$request_id|$msec|$upstream_addr|$upstream_response_time|$request_time|$status|$request_method|$uri|hw-2b-<nonce6>';
access_log /root/hw/results/serving/nginx_access.log hw;
error_log  /root/hw/results/serving/nginx_error.log warn;

upstream vllm {
    least_conn;
    server 127.0.0.1:8001 max_fails=1 fail_timeout=30s;
    server 127.0.0.1:8002 max_fails=1 fail_timeout=30s;
    keepalive 64;
}
# location /v1/ : ตรวจ Bearer กับ AI_API_KEY (ไม่ตรง → 401)
#   proxy_buffering off; proxy_read_timeout 60s; proxy_connect_timeout 2s;
#   proxy_next_upstream error timeout non_idempotent;
#   add_header X-Request-Id $request_id always; add_header X-Upstream $upstream_addr always;
```

- `nginx_c1.conf`: upstream `127.0.0.1:8001` ตัวเดียว (replica GPU 0 เปิดด้วย `--max-num-seqs 1`) · `nginx_c2.conf`: `127.0.0.1:8001` ตัวเดียว (`--max-num-seqs 256`) · `nginx.conf`: 2 replica (แบบที่ 3)
- vLLM แต่ละ replica: `--enable-lora --lora-modules stormeye=<adapter> --served-model-name base --max-num-seqs 256 --gpu-memory-utilization 0.90 --max-logprobs 1` · `CUDA_VISIBLE_DEVICES` ตามกลุ่ม

---

## 6. Outbox และ Dispatcher (G3 · G4 · G5 · G6)

### G3 · ชุดด่วน
- ผู้ส่งงานเท่านั้น · `urgent=true` ต้อง 1–5 ไฟล์ (`MAX_URGENT = 5`) เกิน → 400 ไม่บันทึก · ชุดปกติใช้ G1
- ตรวจทุกไฟล์ก่อน INSERT: magic bytes JPG/PNG · ≤ 5,242,880 ไบต์ · decode ภาพเพื่อได้ `S` `cloud_px` `total_px` (decode ไม่ได้ = ไฟล์ผิด → ปฏิเสธทั้งชุด)

### G6 · เพดาน 200 + 429
- transaction + `pg_advisory_xact_lock(<คงที่>)` · ชุดด่วนข้าม · ชุดปกตินับ `P` แล้วถ้า `P + n > 200` → `ROLLBACK` + ลบไฟล์ + 429 + `Retry-After: max(60, ceil((P+n−200)/8)*60)` · ผ่าน → INSERT (`enqueue_order` ตามลำดับไฟล์) → `COMMIT`

### G4 · ลำดับ 4 : 1
- `dispatcher_state` (`paused` · `consecutive_urgent` · `next_seq`) ล็อกแถวทุกการหยิบ
- มีปกติรอ และ `consecutive_urgent ≥ 4` → หยิบปกติเก่าสุด (รีเซ็ต 0) · นอกนั้นหยิบด่วนเก่าสุด (+1) · ไม่มีด่วน → ปกติ (รีเซ็ต 0) · เรียง `created_at, enqueue_order` · `seq = ++next_seq` เฉพาะการหยิบครั้งแรก · COMMIT แล้วจึงส่ง HTTP
- worker พร้อมกัน 4 ตัว (30 ภาพ × 200 ms ÷ 4 ≈ 1.5 วินาที)

### G5 · ลองซ้ำ ≤ 3
- ไม่สำเร็จ = HTTP ≠ 200 · เกิน 60 วินาที · เชื่อมต่อไม่ได้ · แปลงคำตอบไม่ได้ (ข้อ 5.3) → บันทึก `attempts` · `< 3` ส่งซ้ำด้วย `X-Attempt` ใหม่ (คง `seq`) · ครบ 3 → `ERROR`
- สำเร็จ → `evaluateStatus()` → บันทึกผล · `upstream_stats` นับทุกคำตอบ HTTP แยกตาม `X-Upstream`

### `data-state` ของ `upstream-row`
- `down` เมื่อคำขอล่าสุดไป upstream นี้ล้มเหลว หรือไม่มีคำตอบใน 30 วินาทีล่าสุดขณะที่ upstream อื่นมี · นอกนั้น `up` · ลงทะเบียน 2 upstream ไว้ตั้งแต่เริ่ม

### สรุปของชุด (`batch-summary`)
- `SELECT status, count(*) … WHERE batch_id = $1 GROUP BY status` → แสดงทุกสถานะสุดท้ายพร้อมจำนวน (`data-n-ok` `data-n-warn` `data-n-alert` `data-n-invalid` `data-n-error` และข้อความ `OK 1 · WARN 1 · ALERT 2`)
- `… WHERE batch_id = $1 AND p_pct IS NOT NULL ORDER BY p_pct DESC, seq ASC LIMIT 3` → `summary_th` 3 รายการ แต่ละรายการมี `data-testid="batch-summary-item"` `data-item` `data-p-pct` ตามลำดับ · รีเฟรชทุก 2 วินาทีจนชุดครบ

---

## 7. ข้อกำหนดของเว็บเพื่อการตรวจ (ครบ 5 ส่วน)

### ส่วนที่ 1 · การเปิดระบบ

```bash
cd hw/app
cp .env.example .env
docker compose up -d --build
```

- `GET http://127.0.0.1:3430/api/health` → 200 `{"status":"ok"}` ภายใน 600 วินาที ไม่ต้องแก้ไฟล์ (migrate + seed อัตโนมัติ)
- `.env.example`: `AI_MODE=mock` · `AI_BASE_URL=http://nginx:8080` · `AI_API_KEY=hw-mock-key` · `AI_MODEL=stormeye` · `ENABLE_TEST_API=1` · `TEST_KEY=hw-test-key` · `BUG_MODE=0` · `MOCK_DELAY_MS=200` · `STUDENT_TAG=hw-2b-hnatbh` · `NONCE=hnatbhhwby9n` · `VAST_INSTANCE_ID=` · `TZ=Asia/Bangkok`
- service: `web` · `db` · `nginx` · `mock-ai-0` · `mock-ai-1` เท่านั้น
- NGINX โหมดจำลอง: `least_conn` · `proxy_buffering off` · `max_fails=1 fail_timeout=10s` · `proxy_next_upstream error timeout non_idempotent` · `log_format hw` → `hw/app/logs/nginx_access.log`
- ชุด 30 ภาพได้สถานะสุดท้ายครบภายใน 60 วินาที

### ส่วนที่ 2 · บัญชีทดสอบ (รหัสผ่าน `Hw-test-pass`)

| ชื่อผู้ใช้ | บทบาท | หน่วยงาน | เข้าได้ |
|---|---|---|---|
| `staff1` | ผู้ส่งงาน | `U1` (ชายฝั่ง) | `/submit` · `/results` · `/batches/*` (U1) |
| `staff2` | ผู้ส่งงาน | `U2` (ตอนใน) | `/submit` · `/results` · `/batches/*` (U2) |
| `reviewer1` | ผู้ตรวจทาน | ทุกพื้นที่ | `/results` (+ แก้ผล) · `/batches/*` · `/report` |
| `admin1` | ผู้ดูแลระบบ | — | `/telemetry` เท่านั้น |

### ส่วนที่ 3 · ตัวประมวลผลจำลองและ API ทดสอบ

- `mock-ai-0` / `mock-ai-1` ใช้สัญญาข้อ 5 (ตรวจ Bearer · หน่วง `MOCK_DELAY_MS` · รองรับ `stream: true` ด้วย)
- อ่าน `X-Item-Filename` (ตัด path และนามสกุล):
  1. มี `poison` → 500 ทุกครั้ง · มี `fail2` → 500 เมื่อ `X-Attempt` 1–2 · ครั้งที่ 3 ตอบปกติ
  2. regex `^p(\d+)` (ต่อท้ายได้ เช่น `p72_a.png`) และ 0 ≤ p ≤ 100 → `p_pct` · นอกนั้น `p10`
  3. `label = damaged` เมื่อ `p_pct ≥ 50` · `conf_pct = p_pct` (damaged) หรือ `100 − p_pct` (undamaged) · `summary_th = "สรุปจำลอง p<p_pct>"`
  4. ส่ง token ของค่า label เป็น 1 token ที่ `logprob = ln(min(conf_pct + 0.5, 100) / 100)` → `floor(exp(logprob) × 100) = conf_pct` พอดีแม้มีความคลาดเคลื่อนของเลขทศนิยม
- เว็บคิดเมฆและด้านสั้นจากพิกเซลจริงเอง (mock ไม่ส่งค่าเหล่านี้)
- API ทดสอบ (`ENABLE_TEST_API=1` + `X-Test-Key: hw-test-key` · ไม่ตรง → 403): `POST /api/test/reset` (ล้างข้อมูลรายการ คงผู้ใช้ ตั้ง `paused=false` `consecutive_urgent=0` `next_seq=0`) · `POST /api/test/dispatcher` `{"paused": true|false}`

### ส่วนที่ 4 · หน้าเว็บและ `data-testid`

| หน้า | เส้นทาง | `data-testid` |
|---|---|---|
| เข้าสู่ระบบ | `/login` | `login-username` · `login-password` · `login-submit` · `login-error` |
| ส่งงาน | `/submit` | `submit-files` (`input type=file multiple`) · `submit-urgent` · `submit-send` · `submit-error` |
| ผล | `/results` | `result-row` · `override-open` (ผู้ตรวจทาน) · ลิงก์ไปหน้าชุด |
| รายละเอียดชุด | `/batches/<id>` | `batch-summary` (+ `batch-summary-item` × ≤ 3) · `result-row` ของรายการในชุด |
| แก้ผล | กล่องโต้ตอบ | `override-status` · `override-reason` · `override-submit` · `override-error` |
| รายงาน | `/report` | `report-date` · `report-row` · `report-export-csv` |
| สถานะระบบ | `/telemetry` | `telemetry-pending` · `upstream-row` |
| ทุกหน้า | footer | `build-stamp` |

- `result-row`: `data-item` · `data-unit` · `data-urgent` · `data-status` · `data-original-status` · `data-seq` · `data-attempts` · `data-upstream` · `data-request-id` (+ `data-p-pct` `data-label`) · ใหม่อยู่บน · ≥ 300 แถว ไม่แบ่งหน้า
- `report-row`: `data-unit` · `data-ok-rate` · `data-alert` · `data-total` · `data-n-ok` · `data-n-warn` · `data-n-alert` · `data-n-invalid` · `data-n-error` · G10: `rate10 = floor((2000·OK + D) / (2·D))` แดงเมื่อ `rate10 < 500`
- `upstream-row`: `data-upstream` · `data-state` · `data-count`
- ไม่มีสิทธิ์ → `/login` หรือ 403 · ถูกปฏิเสธ → ข้อความใน `submit-error`/`override-error` ไม่บันทึกรายการใด

### ส่วนที่ 5 · การรองรับชุดทดสอบของผู้สอน (V1–V17)

| รหัส | สิ่งที่ตรวจ | กลไกในระบบ |
|---|---|---|
| V1 | health · ล็อกอิน · รายการปกติ `OK` | seed อัตโนมัติ · mock ค่าตั้งต้น `p10` → `OK` |
| V2–V5 | ค่าขอบ R1 · R2 · R3 · R4 | `evaluateStatus()` + พิกเซลจริงตอนรับ |
| V6 | G7 | `INVALID` ตรวจก่อนทุกกติกา |
| V7 | G1 · G2 | ตรวจทั้งชุดก่อน INSERT |
| V8 | G3 · `data-urgent` | `MAX_URGENT = 5` |
| V9 | G4 | claim transaction + `dispatcher_state` |
| V10 | G5 | `X-Attempt` + retry ≤ 3 |
| V11 | G6 | advisory lock + สูตรจำนวนเต็ม |
| V12 | G8 | `[...reason.trim()].length >= 10` + `overrides` |
| V13 | G9 · G10 · G11 | `lib/report.ts` + `rate10` + CSV 9 คอลัมน์ |
| V14 | G12 | `lib/access.ts` ทั้ง page และ API |
| V15 | 2 upstream `data-count` > 0 | `least_conn` + `upstream_stats` |
| V16 | stop `mock-ai-1` แล้วไม่มี `ERROR` | `proxy_next_upstream` + `max_fails=1` + G5 |
| V17 | `BUG_MODE=1` ผิด ≥ 3 กติกา | สวิตช์ใน `rules.ts` / Dispatcher ตาม `BUGS-SECRET.md` |

---

## 8. โครงโค้ดเป้าหมายใต้ `hw/app/`

```text
hw/app/
├── docker-compose.yml   web · db · nginx · mock-ai-0 · mock-ai-1
├── .env.example
├── logs/                nginx_access.log · nginx_error.log (โหมดจำลอง)
├── nginx/               nginx.conf (โหมดจำลอง)
├── mock-ai/             OpenAI-compatible mock (p<p_pct> · poison · fail2 · stream)
├── web/                 Next.js + TypeScript · lib/rules.ts · lib/answer.ts (ข้อ 5.3) · lib/image.ts (S · เมฆ) · lib/report.ts · lib/access.ts · dispatcher/ · db/
├── ai/
│   ├── train/           prepare_data.py (ลำดับต่อ label · split.json · summary_th แม่แบบ) · train_lora.py (≤ 60 นาที) · eval_val.py · prompt.md
│   ├── serve/           start_vllm.sh (8001 · 8002) · nginx.conf · nginx_c1.conf · nginx_c2.conf
│   ├── eval/            eval_hidden.py (base + stormeye · ORDER · 4 คำขอพร้อมกัน)
│   └── loadgen/         loadgen.py (สตรีม · c1 c2 c3) · failover.py · summarize.py (นิยามเดียวกับ hw_checker)
└── dashboard/           Live Training Dashboard 1280×720 + capture.js (ทุก 20 วินาที · เบลอข้อมูลส่วนตัว)
```
