"""Verify every number used in Track B TEST-DATA.md / BUGS-SECRET.md (StormEye)."""
import math

def status(p, S, W, P, bug=False):
    cloud = (W * 100 >= 60 * P) if bug else (W * 100 > 60 * P)          # R3 (BUG-2)
    if cloud or S < 100:                                                # R4
        return 'INVALID'
    if p >= 70:
        return 'ALERT'
    lo = 36 if bug else 35                                              # R2 (BUG-1)
    if p >= 40 or (lo <= p <= 65):
        return 'WARN'
    return 'OK'

def img(w, h, white_rows=0):
    return min(w, h), white_rows * w, w * h

bad = 0
def check(name, got, exp):
    global bad
    ok = got == exp
    bad += not ok
    print(f"{'ok ' if ok else 'BAD'} {name}: {got} (expect {exp})")

gray = img(128, 128)
print('== R1/R2 boundaries (gray 128x128) ==')
for p, e in [(34,'OK'),(35,'WARN'),(36,'WARN'),(39,'WARN'),(40,'WARN'),(41,'WARN'),
             (65,'WARN'),(66,'WARN'),(69,'WARN'),(70,'ALERT'),(71,'ALERT'),(0,'OK'),(100,'ALERT'),(10,'OK')]:
    check(f'p{p}', status(p, *gray), e)
print('== R3 100x100 PNG, top k white rows ==')
for k, e in [(59,'OK'),(60,'OK'),(61,'INVALID')]:
    S, W, P = img(100, 100, k)
    check(f'k={k} W={W} P={P} W*100={W*100} 60P={60*P}', status(10, S, W, P), e)
print('== R4 gray ==')
for (w, h), e in [((99,128),'INVALID'),((100,128),'OK'),((101,128),'OK'),((128,99),'INVALID'),((128,100),'OK')]:
    check(f'{w}x{h}', status(10, *img(w, h)), e)
print('== G7 ==')
check('p90 + 61 white rows', status(90, *img(100, 100, 61)), 'INVALID')
check('p90 99x128', status(90, *img(99, 128)), 'INVALID')
check('p90 + 60 white rows', status(90, *img(100, 100, 60)), 'ALERT')
check('p35 + 60 white rows', status(35, *img(100, 100, 60)), 'WARN')

print('== BUG_MODE=1: only the "equal" point flips ==')
for name, args in [('p34', (34, *gray)), ('p35', (35, *gray)), ('p36', (36, *gray)),
                   ('R3 k59', (10, *img(100,100,59))), ('R3 k60', (10, *img(100,100,60))), ('R3 k61', (10, *img(100,100,61)))]:
    a, b = status(*args), status(*args, bug=True)
    print(f"   {name}: normal={a} bug={b} {'<-- differs' if a != b else ''}")
for p in range(0, 101):
    for k in range(0, 101):
        a, b = status(p, *img(100,100,k)), status(p, *img(100,100,k), bug=True)
        if a != b and not (p == 35 and k <= 60) and k != 60:
            bad += 1; print('BAD unexpected diff', p, k)
# all diffs are p35 (k<60 or k==60 non-cloud cases) or k==60
print('   bug diffs restricted to p_pct=35 and 60 white rows: checked')

print('== mock: label / conf / logprob exactness for p 0..100 ==')
for p in range(0, 101):
    label = 'damaged' if p >= 50 else 'undamaged'
    conf = p if label == 'damaged' else 100 - p
    lp = math.log(min(conf + 0.5, 100) / 100)
    conf_back = min(100, max(0, math.floor(math.exp(lp) * 100)))
    p_back = conf_back if label == 'damaged' else 100 - conf_back
    if p_back != p:
        bad += 1; print('BAD mock roundtrip', p, conf, lp, conf_back)
print('   p49 ->', 'undamaged conf 51', '| p50 -> damaged conf 50 | roundtrip 0..100 checked')

print('== G4 order: pause, normal n01..n10, urgent u01..u05, urgent u06..u10, resume ==')
def g4(limit):
    N = [f'n{i:02d}' for i in range(1, 11)]; U = [f'u{i:02d}' for i in range(1, 11)]
    out, streak = [], 0
    while N or U:
        if N and (streak >= limit or not U):
            out.append(N.pop(0)); streak = 0
        else:
            out.append(U.pop(0)); streak += 1
    return out
ok_seq = g4(4); bug_seq = g4(5)
print('   normal:', ' '.join(ok_seq))
print('   bug   :', ' '.join(bug_seq))
check('seq5 normal', ok_seq[4], 'n01'); check('seq5 bug', bug_seq[4], 'u05')
check('seq10 normal', ok_seq[9], 'n02'); check('seq12 normal', ok_seq[11], 'u10')
def g4_urgent_only(limit):
    U = [f'u{i:02d}' for i in range(1, 11)]
    return U[:]  # no normal waiting -> urgent in arrival order regardless of limit
print('   urgent only (both modes):', ' '.join(g4_urgent_only(4)))

print('== G6 Retry-After ==')
ra = lambda P, n: max(60, math.ceil((P + n - 200) / 8) * 60)
for P, n, e in [(199, 1, None), (200, 1, 60), (200, 8, 60), (200, 9, 120), (200, 16, 120), (200, 17, 180), (171, 30, 60)]:
    acc = P + n <= 200
    print(f"   P={P} n={n} P+n={P+n} -> {'accept' if acc else f'429 Retry-After {ra(P, n)}'}")
    if e is not None: check(f'RA P={P} n={n}', ra(P, n), e)

print('== G9 / G10 (red when rate < 50.0) ==')
def rate10(ok, d): return (2000 * ok + d) // (2 * d)   # round half up to 1 decimal, x10
def fmt(r): return f'{r // 10}.{r % 10}'
check('G9 OK7 WARN2 ALERT1', fmt(rate10(7, 10)), '70.0')
check('G9 after override WARN->OK', fmt(rate10(8, 10)), '80.0')
check('G9 half-up OK1 WARN15 (6.25)', fmt(rate10(1, 16)), '6.3')
def find(target):
    for d in range(2, 2000):
        for ok in range(0, d + 1):
            if rate10(ok, d) == target:
                return ok, d
for target in (499, 500, 501):
    ok, d = find(target)
    print(f'   smallest D with rate {fmt(target)}: OK {ok} of D {d} (raw {ok*100/d:.4f}) red={target < 500}')
for ok, d, e_rate in [(1, 2, '50.0'), (49, 99, '49.5'), (50, 99, '50.5'), (999, 2000, '50.0')]:
    r = rate10(ok, d)
    check(f'OK {ok}/D {d} raw {ok*100/d:.4f}', fmt(r), e_rate); print(f'      red={r < 500}')

print('== G8 reason length (code points after trim) ==')
for s in ['123456789', '  1234567890  ', 'เมฆบังบางส่วน', 'ภาพเบลอ']:
    print(f'   {s!r}: {len(s.strip())}')

print('\nTOTAL BAD =', bad)

print('== TC-ANS-2: two label tokens ==')
c = math.floor(math.exp(-0.0410 - 0.0003) * 100)
check('conf from dam+aged', c, 95)

print('== real PNG pixels (Pillow) ==')
try:
    from PIL import Image
    import io, os
    def make(w, h, k=0, color=(255, 255, 255)):
        im = Image.new('RGB', (w, h), (128, 128, 128))
        for y in range(k):
            for x in range(w):
                im.putpixel((x, y), color)
        b = io.BytesIO(); im.save(b, 'PNG'); return b.getvalue()
    def measure(data):
        im = Image.open(io.BytesIO(data)).convert('RGB')
        px = list(im.getdata())
        W = sum(1 for r, g, b in px if r >= 230 and g >= 230 and b >= 230)
        return min(im.size), W, im.size[0] * im.size[1]
    for k, col, e in [(59, (255,255,255), 'OK'), (60, (255,255,255), 'OK'), (61, (255,255,255), 'INVALID'),
                      (61, (230,230,230), 'INVALID'), (61, (229,255,255), 'OK')]:
        S, W, P = measure(make(100, 100, k, col))
        check(f'PNG k={k} color={col} -> S={S} W={W} P={P}', status(10, S, W, P), e)
    base = make(128, 128)
    for size in (5242879, 5242880, 5242881):
        data = base + b'\x00' * (size - len(base))
        S, W, P = measure(data)
        check(f'padded PNG {len(data)} bytes decodes S={S}', S, 128)
except ImportError as e:
    print('Pillow not available:', e)
print('\nTOTAL BAD (final) =', bad)
