#!/usr/bin/env python3
"""C1 (phase serve): write results/deploy/E2E.md from the web (the same rows /results shows) and check every
request_id against nginx_access.log of the rented machine (README C1a: K7 · K8).

    # on our machine, after the 10 C1 items were sent through the web (scene gpu-e2e or --submit)
    python3 ai/deploy/e2e_report.py --base-url http://127.0.0.1:3430 --batch <batch id from gpu-e2e.json> \
        --nginx-log-cmd "ssh -p <port> root@<ip> cat /root/hw/results/serving/nginx_access.log" \
        --output E2E.md
    scp -P <port> E2E.md root@<ip>:/root/hw/results/deploy/E2E.md

Rows come from GET /api/batches/<id> (or, with --items order.txt, the newest row of each file name in
GET /api/results). Checks (exit 1 if any fails): exactly N rows · every status final · request_id is 32 hex ·
request_id found in the log with HTTP 200 on POST /v1/chat/completions · the log's upstream equals x_upstream ·
the log tag equals --tag · upstreams of both GPU groups (:8001 and :8002) appear.
--submit DIR sends DIR/order.txt (or every image in DIR) as one normal batch first and waits for final statuses.
Standard library only.
"""
from __future__ import annotations

import argparse
import http.cookiejar
import json
import mimetypes
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path

FINAL = {"OK", "WARN", "ALERT", "INVALID", "ERROR"}
HEX32 = re.compile(r"^[0-9a-f]{32}$")
GROUPS = {"8001": "GPU 0", "8002": "GPU 1"}


class Web:
    def __init__(self, base: str):
        self.base = base.rstrip("/")
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def call(self, path: str, data: bytes | None = None, headers: dict | None = None) -> tuple[int, dict]:
        req = urllib.request.Request(self.base + path, data=data, headers=headers or {})
        try:
            with self.op.open(req, timeout=30) as r:
                return r.status, json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as e:
            body = e.read()
            try:
                return e.code, json.loads(body or b"{}")
            except ValueError:
                return e.code, {"error": body[:200].decode("utf-8", "replace")}

    def login(self, user: str, password: str) -> None:
        st, body = self.call("/api/auth/login", json.dumps({"username": user, "password": password}).encode(),
                             {"Content-Type": "application/json"})
        if st != 200:
            raise SystemExit(f"login {user} failed: HTTP {st} {body}")

    def submit(self, files: list[Path], urgent: bool = False) -> str:
        boundary = uuid.uuid4().hex
        parts = []
        for f in files:
            ctype = mimetypes.guess_type(f.name)[0] or "application/octet-stream"
            parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="files"; filename="{f.name}"\r\n'
                         f"Content-Type: {ctype}\r\n\r\n".encode() + f.read_bytes() + b"\r\n")
        if urgent:
            parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="urgent"\r\n\r\ntrue\r\n'.encode())
        body = b"".join(parts) + f"--{boundary}--\r\n".encode()
        st, res = self.call("/api/submit", body, {"Content-Type": f"multipart/form-data; boundary={boundary}"})
        if st != 201:
            raise SystemExit(f"submit failed: HTTP {st} {res}")
        return res["id"]


def read_log(args) -> list[str]:
    if args.nginx_log_cmd:
        out = subprocess.run(args.nginx_log_cmd, shell=True, check=True, capture_output=True, text=True)
        return out.stdout.splitlines()
    return Path(args.nginx_log).read_text(encoding="utf-8", errors="replace").splitlines()


def parse_log(lines: list[str]) -> dict[str, list[dict]]:
    """request_id|msec|upstream_addr|upstream_response_time|request_time|status|method|uri|tag"""
    out: dict[str, list[dict]] = {}
    for ln in lines:
        f = ln.rstrip("\n").split("|")
        if len(f) != 9:
            continue
        out.setdefault(f[0], []).append({"msec": f[1], "upstream": f[2], "status": f[5], "method": f[6], "uri": f[7], "tag": f[8]})
    return out


def port_of(upstream: str | None) -> str:
    last = (upstream or "").split(",")[-1].strip()
    return last.rsplit(":", 1)[-1] if ":" in last else ""


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base-url", default="http://127.0.0.1:3430")
    ap.add_argument("--user", default="staff1")
    ap.add_argument("--password", default="Hw-test-pass")
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--batch", help="batch id (printed by the gpu-e2e scene, also in its .json)")
    g.add_argument("--items", type=Path, help="order.txt from c1_items.py: newest row of each file name")
    g.add_argument("--submit", type=Path, help="folder from c1_items.py: send it as one batch through the web first")
    lg = ap.add_mutually_exclusive_group(required=True)
    lg.add_argument("--nginx-log", help="local copy of /root/hw/results/serving/nginx_access.log")
    lg.add_argument("--nginx-log-cmd", help='command that prints the log, e.g. "ssh -p P root@IP cat /root/hw/results/serving/nginx_access.log"')
    ap.add_argument("--tag", default=None, help="STUDENT_TAG expected in the last log field (default: from build-stamp)")
    ap.add_argument("--n", type=int, default=10)
    ap.add_argument("--wait", type=float, default=180, help="seconds to wait for final statuses")
    ap.add_argument("--output", type=Path, default=Path("E2E.md"))
    a = ap.parse_args()

    web = Web(a.base_url)
    web.login(a.user, a.password)
    batch = a.batch
    if a.submit:
        order = a.submit / "order.txt"
        names = order.read_text(encoding="utf-8").split() if order.is_file() else sorted(
            p.name for p in a.submit.iterdir() if p.suffix.lower() in (".jpg", ".jpeg", ".png"))
        batch = web.submit([a.submit / n for n in names])
        print(f"submitted batch {batch} ({len(names)} items)", file=sys.stderr)

    deadline = time.time() + a.wait
    while True:
        if batch:
            st, body = web.call(f"/api/batches/{batch}")
            if st != 200:
                raise SystemExit(f"GET /api/batches/{batch}: HTTP {st} {body}")
            rows = body["items"]
        else:
            wanted = a.items.read_text(encoding="utf-8").split()
            st, body = web.call("/api/results")
            newest: dict[str, dict] = {}
            for r in body.get("items", []):  # newest first
                newest.setdefault(r["item"], r)
            rows = [newest[n] for n in wanted if n in newest]
        if all(r["status"] in FINAL for r in rows) or time.time() > deadline:
            break
        time.sleep(2)

    tag = a.tag
    if not tag:  # the build-stamp of any page carries STUDENT_TAG
        with web.op.open(a.base_url.rstrip("/") + "/login", timeout=30) as r:
            m = re.search(r'data-tag="([^"]+)"', r.read().decode("utf-8", "replace"))
        tag = m.group(1) if m else ""
    log = parse_log(read_log(a))

    problems: list[str] = []
    if len(rows) != a.n:
        problems.append(f"expected {a.n} rows, got {len(rows)}")
    lines = []
    ports = set()
    for i, r in enumerate(rows, 1):
        rid, up, status = r.get("request_id") or "", r.get("upstream") or "", r["status"]
        hits = [h for h in log.get(rid, []) if h["uri"] == "/v1/chat/completions"]
        ok_hit = next((h for h in hits if h["status"] == "200"), None)
        notes = []
        if status not in FINAL:
            notes.append(f"status {status} not final")
        if not HEX32.match(rid):
            notes.append("request_id is not 32 hex")
        if not ok_hit:
            notes.append("request_id not in nginx_access.log with 200")
        else:
            if ok_hit["upstream"] != up:
                notes.append(f"log upstream {ok_hit['upstream']} != x_upstream")
            if tag and ok_hit["tag"] != tag:
                notes.append(f"log tag {ok_hit['tag']} != {tag}")
            ports.add(port_of(ok_hit["upstream"]))
        problems += [f"{r['item']}: {n}" for n in notes]
        found = "yes" if ok_hit and not notes else "NO"
        lines.append(f"| {i} | `{r['item']}` | `{rid}` | `{up}` | {GROUPS.get(port_of(up), '?')} | {status} | "
                     f"{r.get('label') or ''} | {'' if r.get('p_pct') is None else r['p_pct']} | {found} |")
    for p, name in GROUPS.items():
        if p not in ports:
            problems.append(f"no item answered by the {name} group (:{p})")

    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    md = [
        "# C1 · End-to-end ผ่านเว็บ (phase `serve`)",
        "",
        f"สร้างเมื่อ {now} โดย `ai/deploy/e2e_report.py` · เว็บ `{a.base_url}` (ผู้ใช้ `{a.user}`) · "
        + (f"ชุด `{batch}`" if batch else f"รายการตาม `{a.items.name}`") + f" · ป้ายเครื่อง `{tag}`",
        "",
        f"{a.n} รายการแรกของ `ORDER` ส่งผ่านเว็บโหมด GPU → Dispatcher → NGINX (least_conn) → vLLM model `stormeye` · "
        "สถานะคิดที่เว็บตามกติกา R1–R4 · คอลัมน์ `nginx_access.log` = พบ `request_id` ในล็อก NGINX ของเครื่องที่เช่า "
        "(POST `/v1/chat/completions` สถานะ 200 · upstream และป้ายเครื่องตรงกัน)",
        "",
        "| # | item | request_id | x_upstream | กลุ่ม GPU | status | label | p_pct | nginx_access.log |",
        "|---|---|---|---|---|---|---|---|---|",
        *lines,
        "",
        f"สรุป: {len(rows)} รายการ · upstream ที่ตอบ: "
        + ", ".join(f"{GROUPS[p]} (:{p})" for p in sorted(ports) if p in GROUPS)
        + f" · ตรวจกับล็อก: {'ผ่านทุกข้อ' if not problems else 'ไม่ผ่าน ' + str(len(problems)) + ' ข้อ'}",
    ]
    if problems:
        md += ["", "ปัญหาที่พบ:", "", *[f"- {p}" for p in problems]]
    a.output.parent.mkdir(parents=True, exist_ok=True)
    a.output.write_text("\n".join(md) + "\n", encoding="utf-8")
    print("\n".join(md))
    if problems:
        print("\nFAIL:\n" + "\n".join(problems), file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
