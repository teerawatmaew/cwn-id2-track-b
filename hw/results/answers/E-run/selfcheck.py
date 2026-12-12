"""Self-check of a freshly started mock-mode stack (not hw_checker): health, 4 logins, wrong password,
R1-R4 boundary table of the problem, G7 example, mock default, G2 5 MB edge. Usage: selfcheck.py a|b"""
import http.cookiejar, io, json, sys, time, urllib.request
from PIL import Image

B = "http://localhost:3430"
track = sys.argv[1]


def opener():
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def req(op, m, p, data=None, h=None):
    r = urllib.request.Request(B + p, data=data, method=m, headers=h or {})
    try:
        x = op.open(r, timeout=60)
        return x.status, x.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def login(u, pw="Hw-test-pass"):
    op = opener()
    s, _ = req(op, "POST", "/api/auth/login", json.dumps({"username": u, "password": pw}).encode(), {"Content-Type": "application/json"})
    return op, s


def img(w, h, white_rows=0, fmt="JPEG"):
    im = Image.new("RGB", (w, h), (128, 128, 128))
    for y in range(white_rows):
        for x in range(w):
            im.putpixel((x, y), (255, 255, 255))
    b = io.BytesIO()
    im.save(b, fmt)
    return b.getvalue()


def submit(op, files):
    bd = "selfcheckbd"
    body = b""
    for n, d in files:
        ct = "image/png" if n.endswith(".png") else "image/jpeg"
        body += f"--{bd}\r\nContent-Disposition: form-data; name=\"files[]\"; filename=\"{n}\"\r\nContent-Type: {ct}\r\n\r\n".encode() + d + b"\r\n"
    body += f"--{bd}--\r\n".encode()
    return req(op, "POST", "/api/submit", body, {"Content-Type": "multipart/form-data; boundary=" + bd})[0]


def reset():
    return req(opener(), "POST", "/api/test/reset", b"{}", {"X-Test-Key": "hw-test-key", "Content-Type": "application/json"})[0]


def items(op):
    d = json.loads(req(op, "GET", "/api/items" if track == "a" else "/api/results")[1])
    rows = d.get("items", d)
    return [dict(r, filename=r.get("filename") or r.get("item")) for r in rows]


lines, ok_all = [], True


def check(name, got, want):
    global ok_all
    ok = got == want
    ok_all &= ok
    lines.append(f"{'PASS' if ok else 'FAIL'} | {name} | คาด {want} | ได้ {got}")


s, body = req(opener(), "GET", "/api/health")
check("health", s, 200)
for u in ("staff1", "staff2", "reviewer1", "admin1"):
    check(f"login {u}", login(u)[1], 200)
check("รหัสผิด hw-test-pass", login("staff1", "hw-test-pass")[1] >= 400, True)

if track == "a":
    g = img(640, 640)
    cases = [("c15_b0_t0.jpg", g, "OK"), ("c16_b0_t0.jpg", g, "WARN"), ("c17_b0_t0.jpg", g, "WARN"),
             ("c30_b0_t0.jpg", g, "WARN"), ("c31_b0_t0.jpg", g, "ALERT"), ("c32_b0_t0.jpg", g, "ALERT"),
             ("c7_b3_t0.jpg", g, "OK"), ("c6_b4_t0.jpg", g, "OK"), ("c5_b5_t0.jpg", g, "WARN"),
             ("c9_b0_t7.jpg", g, "WARN"), ("c8_b0_t8.jpg", g, "ALERT"), ("c7_b0_t9.jpg", g, "ALERT"),
             ("c5_b0_t0_s319.jpg", img(640, 319), "INVALID"), ("c5_b0_t0_s320.jpg", img(640, 320), "OK"),
             ("c5_b0_t0_s321.jpg", img(640, 321), "OK"), ("c2_b0_t8_s319.jpg", img(640, 319), "INVALID"),
             ("photo.jpg", g, "OK")]
    size_base = g
else:
    g = img(128, 128, fmt="PNG")
    cases = [(f"p{p}.png", g, st) for p, st in ((39, "WARN"), (40, "WARN"), (41, "WARN"), (69, "WARN"), (70, "ALERT"), (71, "ALERT"),
                                               (34, "OK"), (35, "WARN"), (36, "WARN"))]
    cases += [("p10_w59.png", img(100, 100, 59, "PNG"), "OK"), ("p10_w60.png", img(100, 100, 60, "PNG"), "OK"),
              ("p10_w61.png", img(100, 100, 61, "PNG"), "INVALID"),
              ("p10_s99.png", img(99, 128, fmt="PNG"), "INVALID"), ("p10_s100.png", img(100, 128, fmt="PNG"), "OK"),
              ("p10_s101.png", img(101, 128, fmt="PNG"), "OK"), ("p90_w61.png", img(100, 100, 61, "PNG"), "INVALID"),
              ("p90_s99.png", img(99, 128, fmt="PNG"), "INVALID"), ("house.png", g, "OK")]
    size_base = img(128, 128, fmt="JPEG")

check("reset", reset(), 200)
op, _ = login("staff1")
for i in range(0, len(cases), 10):
    check(f"ส่งชุด {i // 10 + 1}", submit(op, [(n, d) for n, d, _ in cases[i:i + 10]]) < 300, True)
deadline = time.time() + 90
while time.time() < deadline:
    got = {it["filename"]: it["status"] for it in items(op)}
    if len(got) >= len(cases) and all(v not in ("QUEUED", "PROCESSING") for v in got.values()):
        break
    time.sleep(2)
for n, _, want in cases:
    check(f"ค่าขอบ {n}", got.get(n), want)

check("reset", reset(), 200)
op, _ = login("staff1")
for n, want in ((5242880, True), (5242881, False)):
    data = size_base + b"\0" * (n - len(size_base))
    name = f"c5_b0_t0_sz{n}.jpg" if track == "a" else f"p10_sz{n}.jpg"
    check(f"G2 ขนาด {n:,} ไบต์ รับ={want}", submit(op, [(name, data)]) < 300, want)
time.sleep(8)
for it in items(op):
    check(f"G2 ผลของ {it['filename']}", it["status"], "OK")

print("\n".join(lines))
print("SUMMARY", "PASS" if ok_all else "FAIL", sum(l.startswith("PASS") for l in lines), "/", len(lines))
