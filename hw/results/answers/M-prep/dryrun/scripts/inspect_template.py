"""Check chat template, label masking and label-token logic of train_lora.collate on real samples (no model)."""
import json, sys
from pathlib import Path
sys.path.insert(0, "/work/repo/hw/app/ai/train")
import train_lora as T
from transformers import AutoProcessor
proc = AutoProcessor.from_pretrained(T.BASE_MODEL); tok = proc.tokenizer
split = T.load_split(Path("/root/hw/data")); sp = T.read_system_prompt(Path("/root/hw/data"))
prompt_text = proc.apply_chat_template(T.chat_messages(sp), tokenize=False, add_generation_prompt=True)
print("=== prompt_text (repr tail) ===\n", repr(prompt_text[-260:]))
print("has <think>:", "<think>" in prompt_text, "| vision tokens:", prompt_text.count("<|image_pad|>"), prompt_text.count("<|vision_start|>"))
asst = tok.encode("<|im_start|>assistant\n", add_special_tokens=False)
d = tok.encode(T.LABEL_PREFIX + "damaged", add_special_tokens=False); u = tok.encode(T.LABEL_PREFIX + "undamaged", add_special_tokens=False)
k = next(i for i, (a, b) in enumerate(zip(d, u)) if a != b)
print("asst ids", asst, "| damaged toks", [tok.decode([t]) for t in d], "| undamaged toks", [tok.decode([t]) for t in u], "| k", k)
items = T.limit_items(split["train"], 4)
texts = [prompt_text + T.target_json(it["label"], it["summary_th"]) + "<|im_end|>" for it in items]
imgs = [T.load_image(Path(it["image_path"]), 448) for it in items]
b = proc(text=texts, images=imgs, padding=True, return_tensors="pt")
print("batch keys", list(b.keys()), "input_ids", tuple(b["input_ids"].shape), "pixel_values", tuple(b["pixel_values"].shape), "grid", b["image_grid_thw"].tolist())
print("image tokens per sample:", (b["input_ids"] == tok.convert_tokens_to_ids("<|image_pad|>")).sum(1).tolist())
for row, ids in enumerate(b["input_ids"].tolist()):
    start = next(j + len(asst) for j in range(len(ids) - len(asst), -1, -1) if ids[j:j + len(asst)] == asst)
    n_real = int(b["attention_mask"][row].sum())
    target = tok.decode(ids[start:n_real])
    ok = ids[start:start + k] == d[:k]
    print(f"row {row}: seq {n_real}, loss tokens {n_real - start}, prefix_ok {ok}, label tok at pos {start + k} = {tok.decode([ids[start + k]])!r}, target = {target!r}")
    assert target == T.target_json(items[row]["label"], items[row]["summary_th"]) + "<|im_end|>"
# vLLM-side: the prompt vLLM renders for the OpenAI request (system str + [image_url, text]) must equal the training prompt
msgs = [{"role": "system", "content": sp}, {"role": "user", "content": [{"type": "image", "image": "x"}, {"type": "text", "text": T.USER_TEXT}]}]
alt = proc.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True)
print("OpenAI-shaped messages render identical prompt:", alt == prompt_text)
print("system prompt tokens:", len(tok.encode(sp)), "| target max tokens:", max(len(tok.encode(T.target_json(l, s) + "<|im_end|>")) for l in T.LABELS for s in T.SUMMARY_TEMPLATES[l]))
