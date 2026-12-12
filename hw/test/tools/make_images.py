#!/usr/bin/env python3
"""สร้างภาพทดสอบ StormEye ตาม docs/TEST-DATA.md (หัวข้อ 2, 3, 5)

รันซ้ำได้: python3 test/tools/make_images.py [โฟลเดอร์ปลายทาง]
ค่าตั้งต้นปลายทาง = test/fixtures/ (ข้างสคริปต์) · เขียนทับไฟล์เดิมด้วยเนื้อหาเดิมเสมอ (deterministic)
บันทึก sha256 ใน MANIFEST.csv
"""
import csv
import hashlib
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(HERE, "..", "fixtures")
OUT = os.path.abspath(OUT)
GRAY = (128, 128, 128)
LIMIT = 5_242_880


def path(name):
    return os.path.join(OUT, name)


def gray(name, w=128, h=128):
    Image.new("RGB", (w, h), GRAY).save(path(name), "PNG")


def cloud(name, rows, color=(255, 255, 255), size=100):
    """PNG size x size สีเทา · แถว y < rows ระบายด้วย color (PNG เท่านั้น)"""
    img = Image.new("RGB", (size, size), GRAY)
    for y in range(rows):
        for x in range(size):
            img.putpixel((x, y), color)
    img.save(path(name), "PNG")


def padded(name, total):
    """PNG เทา 128x128 เติม 0x00 หลัง IEND จนได้ total ไบต์"""
    gray(name)
    cur = os.path.getsize(path(name))
    assert cur <= total
    with open(path(name), "ab") as f:
        f.write(b"\x00" * (total - cur))
    assert os.path.getsize(path(name)) == total


def main():
    os.makedirs(OUT, exist_ok=True)
    # R1/R2/R1-7/MOCK/SUM/ชุดเรียงลำดับ — เทา 128x128
    for p in (0, 10, 34, 35, 36, 39, 40, 41, 45, 49, 50, 65, 66, 69, 70, 71, 72, 90, 100, 101):
        gray(f"p{p}.png")
    gray("house.png")
    for s in "abcd":
        gray(f"p80_{s}.png")
    # G5 / ERROR
    for n in ("ok", "fail2", "poison"):
        gray(f"p10_{n}.png")
    gray("p72_poison.png")
    # G4 · ปกติ n01..n10 · ด่วน u01..u10
    for i in range(1, 11):
        gray(f"p10_n{i:02d}.png")
        gray(f"p10_u{i:02d}.png")
    # G1/G3/G6 · ชุดทั่วไป p10_01..p10_31
    for i in range(1, 32):
        gray(f"p10_{i:02d}.png")
    # R3 เมฆ
    for k in (59, 60, 61):
        cloud(f"p10_w{k}.png", k)
    cloud("p90_w61.png", 61)
    cloud("p90_w60.png", 60)
    cloud("p35_w60.png", 60)
    cloud("p10_c230.png", 61, (230, 230, 230))
    cloud("p10_c229.png", 61, (229, 255, 255))
    # R4 ภาพเล็ก
    gray("p10_s99.png", 99, 128)
    gray("p10_s100.png", 100, 128)
    gray("p10_s101.png", 101, 128)
    gray("p90_s99.png", 99, 128)
    gray("p10_h99.png", 128, 99)
    gray("p10_h100.png", 128, 100)
    # G2
    padded("p10_size5242879.png", LIMIT - 1)
    padded("p10_size5242880.png", LIMIT)
    padded("p10_size5242881.png", LIMIT + 1)
    Image.new("RGB", (128, 128), GRAY).save(path("p10_real.jpg"), "JPEG", quality=90)
    with open(path("p10_fake.png"), "w") as f:
        f.write("not an image")
    Image.new("RGB", (1, 1), GRAY).save(path("p10_gif.gif"), "GIF")

    rows = []
    for name in sorted(os.listdir(OUT)):
        if name == "MANIFEST.csv":
            continue
        fp = path(name)
        rows.append((name, os.path.getsize(fp), hashlib.sha256(open(fp, "rb").read()).hexdigest()))
    with open(path("MANIFEST.csv"), "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["file", "bytes", "sha256"])
        w.writerows(rows)
    print(f"สร้าง {len(rows)} ไฟล์ที่ {OUT}")


if __name__ == "__main__":
    main()
