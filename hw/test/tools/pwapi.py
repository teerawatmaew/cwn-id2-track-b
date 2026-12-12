#!/usr/bin/env python3
"""ตัวช่วยสำรวจ: แปลงรายการ op (JSON) เป็นโค้ด playwright แล้วรันด้วย `playwright-cli run-code`
ใช้ใน test/EXPLORATION.md · ใช้ session เบราว์เซอร์ที่เปิดอยู่ (playwright-cli open ไว้แล้ว)

ตัวอย่าง: pwapi.py '[{"op":"reset"},{"op":"login","u":"staff1"},{"op":"submit","files":["p45.png"]}]'
op: var(name,item[,field]) เก็บ id/batch_id ของรายการไว้ใช้เป็น {name} ใน path | reset | pause(v) | login(u) | logout | submit(files[,urgent]) | get(path) | post(path,json) | sleep(ms)
    | waitfinal(timeout)  รอจน /api/items ไม่มีสถานะ QUEUED/PROCESSING (ถ้ามี endpoint)
files แต่ละรายการ = "ชื่อไฟล์ใน fixtures" หรือ ["ชื่อไฟล์ fixtures","ชื่อที่ส่ง"]
"""
import base64, json, os, subprocess, sys, tempfile

FIX = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "fixtures")
CMDS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "evidence", "exploration", "commands.txt")
BASE = "http://localhost:3430"

JS = r"""
async (page) => {
  const BASE = %(base)s, FILES = %(files)s, OPS = %(ops)s;
  const out = []; const V = {};
  const P = (x) => x.replace(/\{(\w+)\}/g, (m, k) => V[k] ?? m);
  if (!page.url().startsWith(BASE)) await page.goto(BASE + '/login');
  const T = (r, t) => ({status: r.status(), ra: r.headers()['retry-after'] || null, body: t.length > %(maxlen)d ? t.slice(0, %(maxlen)d) + '…' : t});
  for (const o of OPS) {
    let r, t;
    if (o.op === 'reset') {
      for (let i = 0; i < 6; i++) {
        r = await page.request.post(BASE + '/api/test/reset', {headers: {'X-Test-Key': 'hw-test-key'}});
        if (r.status() === 200) { out.push({op: 'reset', status: 200, tries: i + 1}); break; }
        await new Promise(s => setTimeout(s, 1500));
      }
    } else if (o.op === 'pause') {
      r = await page.request.post(BASE + '/api/test/dispatcher', {headers: {'X-Test-Key': 'hw-test-key'}, data: {paused: o.v}});
      out.push({op: 'pause', v: o.v, status: r.status()});
    } else if (o.op === 'login') {
      r = await page.request.post(BASE + '/api/auth/login', {data: {username: o.u, password: o.p || 'Hw-test-pass'}});
      t = await r.text(); out.push({op: 'login', u: o.u, ...T(r, t)});
    } else if (o.op === 'logout') {
      r = await page.request.post(BASE + '/api/auth/logout'); out.push({op: 'logout', status: r.status()});
    } else if (o.op === 'submit') {
      const fs = o.files.map(f => Array.isArray(f) ? f : [f, f]);
      const res = await page.evaluate(async ([fs, FILES, urgent, base]) => {
        const fd = new FormData();
        for (const [src, nm] of fs) {
          const bin = Uint8Array.from(atob(FILES[src]), c => c.charCodeAt(0));
          const type = nm.endsWith('.jpg') ? 'image/jpeg' : nm.endsWith('.gif') ? 'image/gif' : 'image/png';
          fd.append('files[]', new Blob([bin], {type}), nm);
        }
        if (urgent) fd.append('urgent', 'true');
        const r = await fetch(base + '/api/submit', {method: 'POST', body: fd, redirect: 'manual'});
        return {status: r.status, ra: r.headers.get('retry-after'), body: await r.text()};
      }, [fs, FILES, !!o.urgent, BASE]);
      out.push({op: 'submit', n: fs.length, urgent: !!o.urgent, status: res.status, ra: res.ra, body: res.body.slice(0, %(maxlen)d)});
    } else if (o.op === 'get') {
      r = await page.request.get(BASE + P(o.path), {maxRedirects: 0}); t = await r.text(); out.push({op: 'get', path: o.path, ...T(r, t)});
    } else if (o.op === 'post') {
      r = await page.request.post(BASE + P(o.path), {data: o.json, maxRedirects: 0}); t = await r.text(); out.push({op: 'post', path: o.path, ...T(r, t)});
    } else if (o.op === 'var') {
      r = await page.request.get(BASE + '/api/results'); const it = (JSON.parse(await r.text()).items || []).find(x => x.item === o.item);
      V[o.name] = it && it[o.field || 'id']; out.push({op: 'var', name: o.name, value: V[o.name] || null});
    } else if (o.op === 'results') {
      r = await page.request.get(BASE + '/api/results'); const j = JSON.parse(await r.text());
      let it = j.items || []; it = it.slice().sort((a, b) => (a.seq ?? 1e9) - (b.seq ?? 1e9));
      out.push({op: 'results', status: r.status(), n: it.length, rows: it.map(x => [x.item, x.status, x.original_status, x.seq, x.attempts, x.urgent ? 'U' : 'N', x.unit, x.p_pct, x.upstream].join('|'))});
    } else if (o.op === 'waitfinal') {
      const end = Date.now() + (o.timeout || 60000); let n = -1;
      while (Date.now() < end) {
        r = await page.request.get(BASE + '/api/results'); const it = (JSON.parse(await r.text()).items || []);
        n = it.filter(x => ['QUEUED', 'PROCESSING'].includes(x.status)).length;
        if (n === 0) break; await new Promise(s => setTimeout(s, 1000));
      }
      out.push({op: 'waitfinal', pending: n});
    } else if (o.op === 'sleep') {
      await new Promise(s => setTimeout(s, o.ms));
    }
  }
  return out;
}
"""

def main():
    ops = json.loads(sys.argv[1])
    maxlen = int(os.environ.get("MAXLEN", "400"))
    files = {}
    for o in ops:
        for f in o.get("files", []):
            src = f[0] if isinstance(f, list) else f
            if src not in files:
                files[src] = base64.b64encode(open(os.path.join(FIX, src), "rb").read()).decode()
    code = JS % {"base": json.dumps(BASE), "files": json.dumps(files), "ops": json.dumps(ops), "maxlen": maxlen}
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False) as f:
        f.write(code)
    with open(CMDS, "a") as c:
        c.write("python3 test/tools/pwapi.py '%s'   # -> playwright-cli run-code --filename <tmp.js>\n" % sys.argv[1][:600])
    p = subprocess.run(["playwright-cli", "--raw", "run-code", "--filename", f.name], capture_output=True, text=True)
    print(p.stdout.strip() or p.stderr.strip())

main()
