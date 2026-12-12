"""Fake vLLM OpenAI-compatible server for CPU dry runs (NOT part of the repo).
Mimics vLLM response shapes: chat.completion / chat.completion.chunk, logprobs.content[{token,logprob,bytes,top_logprobs}],
usage chunk with choices [] when stream_options.include_usage, then data: [DONE]. Unknown model -> 404 like vLLM.
--max-num-seqs simulates the scheduler slot limit (c1 = 1). Every request is logged (model, image size, user text)."""
import argparse, asyncio, base64, hashlib, io, json, math, random, sys, time
from aiohttp import web
from PIL import Image
from transformers import AutoTokenizer

p = argparse.ArgumentParser()
p.add_argument("--port", type=int, required=True)
p.add_argument("--max-num-seqs", type=int, default=256)
p.add_argument("--ttft-ms", type=float, default=40)
p.add_argument("--tpot-ms", type=float, default=8)
p.add_argument("--log", default=None)
a = p.parse_args()
tok = AutoTokenizer.from_pretrained("Qwen/Qwen3-VL-2B-Instruct")
sem = asyncio.Semaphore(a.max_num_seqs)
SUMS = {"damaged": "พบอาคารที่มีร่องรอยความเสียหายในภาพ", "undamaged": "ภาพแสดงพื้นที่อาคารที่ยังคงสภาพปกติ"}
logf = open(a.log or f"/work/fake_vllm_{a.port}.jsonl", "a")

def err(status, msg, typ):
    return web.json_response({"error": {"message": msg, "type": typ, "param": None, "code": status}}, status=status)

def answer(model, img_bytes):
    h = hashlib.sha256(img_bytes).digest()
    label = "damaged" if h[0] % 2 else "undamaged"
    if model == "base" and h[1] % 10 == 0:
        return "ภาพนี้แสดงอาคาร ไม่สามารถตอบเป็น JSON ได้"  # baseline sometimes ignores the format -> answer null
    return json.dumps({"label": label, "summary_th": SUMS[label]}, ensure_ascii=False)

def pieces(text, rng):
    ids = tok.encode(text, add_special_tokens=False)
    out, prev = [], ""
    for i, t in enumerate(ids):
        full = tok.decode(ids[: i + 1])
        if full.endswith("\ufffd"):
            delta = ""  # incomplete UTF-8 bytes: vLLM holds the text back until the character is complete
        else:
            delta, prev = full[len(prev):], full
        tstr = tok.decode([t])  # vLLM logprob token text (byte pieces of Thai show as U+FFFD)
        lp = -abs(rng.gauss(0, 0.05)) if i != 4 else -abs(rng.gauss(0.08, 0.08))
        out.append((t, delta, {"token": tstr, "logprob": lp, "bytes": list(tstr.encode()), "top_logprobs": [{"token": tstr, "logprob": lp, "bytes": list(tstr.encode())}]}))
    return out

async def health(_): return web.Response(text="")
async def models(_): return web.json_response({"object": "list", "data": [{"id": m, "object": "model", "owned_by": "vllm"} for m in ("base", "stormeye")]})

async def chat(req):
    t_recv = time.time()
    try: body = await req.json()
    except Exception: return err(400, "invalid json", "BadRequestError")
    model = body.get("model")
    if model not in ("base", "stormeye"): return err(404, f"The model `{model}` does not exist.", "NotFoundError")
    msgs = body.get("messages") or []
    try:
        assert msgs[0]["role"] == "system" and isinstance(msgs[0]["content"], str)
        parts = msgs[1]["content"]; img = next(x for x in parts if x["type"] == "image_url"); txt = next(x for x in parts if x["type"] == "text")
        order = [x["type"] for x in parts]
        url = img["image_url"]["url"]; mime, b64 = url.split(",", 1); raw = base64.b64decode(b64)
        size = Image.open(io.BytesIO(raw)).size
    except Exception as e:
        return err(400, f"bad messages: {e}", "BadRequestError")
    top = body.get("top_logprobs")
    if body.get("logprobs") and (top is None or top > 20): return err(400, "top_logprobs must be 0..20", "BadRequestError")
    stream = bool(body.get("stream")); max_tokens = int(body.get("max_tokens") or 16)
    text = answer(model, raw)
    rng = random.Random(hashlib.sha256(raw).hexdigest() + model)
    toks = pieces(text, rng)[:max_tokens]
    text = "".join(d for _, d, _ in toks)
    logf.write(json.dumps({"t": t_recv, "port": a.port, "model": model, "img": size, "mime": mime[:22], "order": order,
                           "user_text": txt["text"], "sys_len": len(msgs[0]["content"]), "stream": stream,
                           "logprobs": body.get("logprobs"), "top_logprobs": top, "temperature": body.get("temperature"),
                           "max_tokens": max_tokens, "include_usage": (body.get("stream_options") or {}).get("include_usage")}, ensure_ascii=False) + "\n"); logf.flush()
    rid = "chatcmpl-" + hashlib.md5(f"{t_recv}{a.port}".encode()).hexdigest()
    created = int(t_recv); want_lp = bool(body.get("logprobs"))
    usage = {"prompt_tokens": 420, "total_tokens": 420 + len(toks), "completion_tokens": len(toks)}
    async with sem:
        await asyncio.sleep(a.ttft_ms / 1000)
        if not stream:
            await asyncio.sleep(a.tpot_ms * len(toks) / 1000)
            return web.json_response({"id": rid, "object": "chat.completion", "created": created, "model": model,
                "choices": [{"index": 0, "message": {"role": "assistant", "content": text, "reasoning_content": None, "tool_calls": []},
                             "logprobs": {"content": [lp for _, _, lp in toks]} if want_lp else None, "finish_reason": "stop", "stop_reason": None}],
                "usage": usage, "prompt_logprobs": None})
        resp = web.StreamResponse(status=200, headers={"content-type": "text/event-stream; charset=utf-8"})
        await resp.prepare(req)
        def ev(obj): return ("data: " + json.dumps(obj, ensure_ascii=False) + "\n\n").encode()
        base = {"id": rid, "object": "chat.completion.chunk", "created": created, "model": model}
        await resp.write(ev({**base, "choices": [{"index": 0, "delta": {"role": "assistant", "content": ""}, "logprobs": None, "finish_reason": None}]}))
        for i, (_, delta, lp) in enumerate(toks):
            if i: await asyncio.sleep(a.tpot_ms / 1000)
            await resp.write(ev({**base, "choices": [{"index": 0, "delta": {"content": delta}, "logprobs": {"content": [lp]} if want_lp else None, "finish_reason": None}]}))
        await resp.write(ev({**base, "choices": [{"index": 0, "delta": {"content": ""}, "logprobs": None, "finish_reason": "stop", "stop_reason": None}]}))
        if (body.get("stream_options") or {}).get("include_usage"):
            await resp.write(ev({**base, "choices": [], "usage": usage}))
        await resp.write(b"data: [DONE]\n\n")
        await resp.write_eof()
        return resp

app = web.Application(client_max_size=64 * 1024 * 1024)
app.add_routes([web.get("/health", health), web.get("/v1/models", models), web.post("/v1/chat/completions", chat)])
web.run_app(app, host="127.0.0.1", port=a.port, print=lambda *x: print(f"fake vllm :{a.port} max_num_seqs={a.max_num_seqs}", flush=True))
