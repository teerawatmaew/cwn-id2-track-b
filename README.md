```text
แบบทดสอบจบการศึกษา Teaching CWN

ชื่อ-นามสกุล: ธีรวัฒน์ ผ่องสกุล
รหัสพนักงาน: 33267
เลขผู้สอบ: 2
repository นี้: แทร็ก B ข้อ 6 StormEye

แทร็ก A: ข้อ 1 RoadCount
github.com/teerawatmaew/cwn-id2-track-a

แทร็ก B: ข้อ 6 StormEye
github.com/teerawatmaew/cwn-id2-track-b
```

## StormEye · วิธีเปิดโหมดจำลอง (ไม่ต้องใช้ GPU)

```bash
cd hw/app
cp .env.example .env
docker compose up -d --build
```

จากนั้นเปิด http://127.0.0.1:3430 · ตรวจ `GET /api/health` → `{"status":"ok"}`

## เอกสาร

| ระยะ | ไฟล์ |
|---|---|
| A · Requirement และ Design | [hw/docs/](hw/docs/) |
| B · Planning และ Build | [hw/plan/](hw/plan/) · [hw/agent-team/](hw/agent-team/) · [hw/app/](hw/app/) |
| M · Model Training | [hw/results/train/](hw/results/train/) |
| C · Deploy และวัดผล | [hw/results/quality/](hw/results/quality/) · [hw/results/serving/](hw/results/serving/) |
| D · Verification | [hw/test/](hw/test/) |
| E · ปิดงาน | [hw/DELIVERY.md](hw/DELIVERY.md) · [hw/results/cost.md](hw/results/cost.md) |

หลักฐานสดอยู่ที่ branch `evidence-live` · weights อยู่ใน Release `hw-final`
