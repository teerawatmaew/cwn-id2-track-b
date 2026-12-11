# PROMPTS · พรอมต์ที่ใช้จริงทุกขั้น (StormEye · แทร็ก B)

บันทึกตามลำดับเวลา (UTC) · คำตอบของ AI แต่ละขั้นอยู่ใน [results/answers/](results/answers/) · ลำดับงานทั้งหมดอยู่ใน [WORKLOG.md](WORKLOG.md)

| ขั้น | เวลา (UTC) | เครื่องมือ / บัญชี | ไฟล์คำตอบ |
|---|---|---|---|
| A0 ตั้งโครง repo | 2026-12-11T04:28Z | Claude Code (VS Code) · Claude Opus 5.5 | [answers/A0-setup.md](results/answers/A0-setup.md) |
| A1 User Story | 2026-12-11T05:15Z | Claude Code (VS Code) · Claude Opus 5.5 | [answers/A1-user-stories.md](results/answers/A1-user-stories.md) |

---

## A0 · ตั้งโครง repository

พรอมต์จากผู้ใช้ (ข้อความจริง):

> เลขผู้สอบ 2 ธีรวัฒน์ ผ่องสกุล รหัสพนักงาน 33267
> ใช้ github owner teerawatmaew ได้เลย แล้วเริ่มงานได้ ติดอะไรแจ้งเลย

งานที่สั่งต่อให้ AI ทำ: สร้าง `cwn-id2-track-a` และ `cwn-id2-track-b` ตาม "โครงของ repository ที่ส่ง" ใน README โจทย์กลาง · README.md บนสุดตามแบบที่กำหนด · `submission.json` · `.gitignore` ที่กันไฟล์ลับ

## A1 · User Story

พรอมต์จากผู้ใช้ (ข้อความจริง): "ทำ A ให้เสร็จไปก่อน เริ่มระยะ B ได้"

งานที่สั่งต่อให้ AI ทำ:

> อ่านบทสัมภาษณ์ลูกค้าในหัวข้อ 1.1 ของ problems/06_stormeye.md (บรรทัด 22–150) แล้วเขียน docs/USER-STORIES.md: User Story ≥ 15 เรื่อง · ทุกเรื่องมี Must / Should / Could · ผู้ใช้ในเรื่องเป็น 1 ใน 3 บทบาทของโจทย์ · อ้างบทพูดพร้อมเลขบรรทัด · Acceptance Criteria แบบ Given/When/Then ที่ใช้ค่าขอบจากตารางค่าขอบของโจทย์ (p_pct · เมฆ · ด้านสั้น · batch-summary) · ระบุสิ่งที่อยู่นอกขอบเขต (L150)
