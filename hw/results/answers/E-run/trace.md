| User Story | ระดับ | Requirement (FR · BR · NFR) | Test Case (โหมดจำลอง) | ผล (รอบหลัก + รันซ้ำ 2 รอบ) | ส่วนที่ต้องใช้ GPU |
|---|---|---|---|---|---|
| US-01 เข้าสู่ระบบ | Must | FR-01 FR-12 · G12 · NFR-05 | TC-SUM-1 · TC-LOGIN-1 · TC-LOGIN-2 · TC-RES-1 · TC-G12-1 · TC-G12-2 · TC-G12-3 | ผ่าน 7/7 ทั้ง 3 การรัน | — |
| US-02 ส่งชุด 1–30 | Must | FR-02 FR-03 · G1 · NFR-04 | TC-G1-1 | ผ่าน 1/1 ทั้ง 3 การรัน | — |
| US-03 ชนิด/ขนาดไฟล์ | Must | FR-02 · G2 · NFR-05 | TC-G2-1 · TC-G2-2 | ผ่าน 2/2 ทั้ง 3 การรัน | — |
| US-04 ด่วน ≤ 5 | Must | FR-02 FR-03 · G3 · NFR-06 | TC-G3-1 · TC-G6-1 | ผ่าน 2/2 ทั้ง 3 การรัน | — |
| US-05 ด่วนก่อน 4 : 1 | Must | FR-03 FR-04 · G4 · NFR-06 | TC-G4-1 · TC-G5-1 · TC-TEL-1 | ผ่าน 3/3 ทั้ง 3 การรัน | — |
| US-06 คิวเต็ม 429 | Must | FR-02 FR-03 · G6 · NFR-06 | TC-G6-1 · TC-G6-2 | ผ่าน 2/2 ทั้ง 3 การรัน | — |
| US-07 label + summary_th | Must | FR-04 FR-05 FR-07 FR-16 · G5 · NFR-02 | TC-MOCK-1 · TC-SUM-2 · TC-ANS-1 · TC-G4-1 · TC-G5-1 · TC-TEL-1 · TC-RES-1 · TC-G10-2 · TC-G12-1 · TC-FR16-1 · TC-FR16-2 | ผ่าน 11/11 ทั้ง 3 การรัน | รอระยะ M/C: รัน FR-16 บน GPU · คุณภาพโมเดลบนชุดวัดผลลับ |
| US-08 p_pct → ระดับ | Must | FR-05 FR-06 · R1, G7 · NFR-02 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 · TC-PRI-1 · TC-PRI-2 · TC-SUM-1 · TC-MOCK-1 · TC-R1-7 · TC-PRI-3 · TC-ANS-1 · TC-G5-1 | ผ่าน 14/14 ทั้ง 3 การรัน | รอระยะ M/C: คุณภาพโมเดลบนชุดวัดผลลับ |
| US-09 ก้ำกึ่ง 35–65 | Must | FR-06 · R2 · NFR-08 | TC-R1-1 · TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-R1-7 · TC-PRI-3 | ผ่าน 6/6 ทั้ง 3 การรัน | — |
| US-10 เมฆบัง | Must | FR-03 FR-06 · R3, G7 · NFR-08 | TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-PRI-1 · TC-PRI-2 · TC-R3-4 · TC-PRI-3 | ผ่าน 7/7 ทั้ง 3 การรัน | — |
| US-11 ภาพเล็กเกิน | Must | FR-03 FR-06 · R4, G7 · NFR-08 | TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-PRI-1 · TC-PRI-2 · TC-R4-4 · TC-PRI-3 | ผ่าน 7/7 ทั้ง 3 การรัน | — |
| US-12 สรุปของชุด | Must | FR-08 · G12 · NFR-08 | TC-SUM-1 · TC-SUM-2 · TC-LOGIN-1 · TC-LOGIN-2 · TC-RES-1 · TC-G12-1 · TC-G12-2 · TC-G12-3 | ผ่าน 8/8 ทั้ง 3 การรัน | — |
| US-13 ดูผลตามสิทธิ์ | Must | FR-07 FR-12 · G12 · NFR-05 | TC-SUM-1 · TC-ANS-1 · TC-LOGIN-1 · TC-LOGIN-2 · TC-RES-1 · TC-G10-2 · TC-G12-1 · TC-G12-2 · TC-G12-3 | ผ่าน 9/9 ทั้ง 3 การรัน | — |
| US-14 แก้ผล | Must | FR-09 FR-12 · G8, G12 · NFR-06 | TC-LOGIN-2 · TC-G8-1 · TC-G9-1 · TC-G10-2 · TC-G12-1 · TC-G12-2 · TC-G12-3 | ผ่าน 7/7 ทั้ง 3 การรัน | — |
| US-15 รายงานรายวัน | Must | FR-10 · G9, G12 · NFR-06 | TC-G8-1 · TC-G9-1 · TC-G10-1 · TC-G10-2 · TC-G11-1 · TC-G12-3 | ผ่าน 6/6 ทั้ง 3 การรัน | — |
| US-16 สีแดง + CSV | Must | FR-10 · G10, G11 · NFR-08 | TC-G9-1 · TC-G10-1 · TC-G10-2 · TC-G11-1 · TC-G12-3 | ผ่าน 5/5 ทั้ง 3 การรัน | — |
| US-17 `/telemetry` | Must | FR-11 FR-12 · G12 · NFR-03 | TC-SUM-1 · TC-G6-1 · TC-TEL-1 · TC-LOGIN-1 · TC-LOGIN-2 · TC-RES-1 · TC-G12-1 · TC-G12-2 · TC-G12-3 | ผ่าน 9/9 ทั้ง 3 การรัน | รอระยะ M/C: Failover บน GPU |
| US-18 2 GPU + ลองซ้ำ + key | Must | FR-04 FR-14 FR-17 · G5 · NFR-03 NFR-05 | TC-MOCK-1 · TC-SUM-2 · TC-ANS-1 · TC-G4-1 · TC-G5-1 · TC-TEL-1 · TC-LOGIN-2 | ผ่าน 7/7 ทั้ง 3 การรัน | รอระยะ M/C: รัน FR-17 บน GPU · Failover บน GPU |
| US-19 สตรีมเร็ว | Should | FR-17 · — · NFR-01 | TC-TEL-1 | ผ่าน 1/1 ทั้ง 3 การรัน | รอระยะ M/C: รัน FR-17 บน GPU · SLO serving |
| US-20 ความแม่น | Must | FR-16 FR-17 FR-18 · R1, R2 · NFR-02 NFR-07 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 · TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-PRI-1 · TC-PRI-2 · TC-SUM-1 · TC-MOCK-1 · TC-R1-7 · TC-PRI-3 · TC-TEL-1 · TC-FR16-1 · TC-FR16-2 | ผ่าน 18/18 ทั้ง 3 การรัน | รอระยะ M/C: รัน FR-16 FR-17 FR-18 บน GPU · คุณภาพโมเดลบนชุดวัดผลลับ |
