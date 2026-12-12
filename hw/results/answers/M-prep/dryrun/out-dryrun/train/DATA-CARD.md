# DATA-CARD · StormEye (M1)

- Dataset: [`jonathan-roberts1/Satellite-Images-of-Hurricane-Damage`](https://huggingface.co/datasets/jonathan-roberts1/Satellite-Images-of-Hurricane-Damage) · CC BY 4.0 · split `train`, 10000 rows (label 0 = damaged: 5000, label 1 = undamaged: 5000)
- Order: each label is numbered separately in file order (first image of a label = position 1).
- Train = positions 401–2,400 of each label · Validation = positions 2,401–2,650 of each label.
- Never used (training, checkpoint selection, prompt tuning): positions 1–400 and 2,651+ of each label.
- seed = 3464132331 (sha256(nonce)[:8]) · images kept as the original JPEG bytes (sha256 in split.json); `id` = 0-based row number in the dataset file.

| split | damaged | undamaged | total |
|---|---:|---:|---:|
| train | 2000 | 2000 | 4000 |
| val | 250 | 250 | 500 |

## summary_th targets

The dataset has no text. Each training target is `{"label": ..., "summary_th": ...}` where summary_th is one of 4 fixed Thai sentences per label, chosen by `row % 4` (no numbers, no confidence):

- `damaged`: ภาพแสดงพื้นที่อาคารที่ได้รับความเสียหายจากพายุ · พบอาคารที่มีร่องรอยความเสียหายในภาพ · พื้นที่อาคารในภาพมีสภาพเสียหายหลังพายุ · ภาพแสดงกลุ่มอาคารที่ได้รับผลกระทบจากน้ำท่วมหรือพายุ
- `undamaged`: ภาพแสดงพื้นที่อาคารที่ยังคงสภาพปกติ · ไม่พบร่องรอยความเสียหายชัดเจนในบริเวณอาคาร · กลุ่มอาคารในภาพดูไม่เสียหายจากพายุ · ภาพแสดงอาคารที่ยังอยู่ในสภาพเรียบร้อย
