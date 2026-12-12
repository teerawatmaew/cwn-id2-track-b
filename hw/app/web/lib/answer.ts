// Turn a Chat Completions reply into {label, p_pct, summary_th} (DESIGN 5.3). Used by the
// Dispatcher and the eval scripts alike. The model never prints a confidence number:
// conf comes from the logprobs of the tokens that spell the label value.
import { LABELS, pPct, textLength } from './rules';
import type { Label } from './rules';

export interface TokenLogprob {
  token: string;
  logprob: number;
}

export interface RawAnswer {
  text: string;
  logprobs: TokenLogprob[];
  completion_tokens: number | null;
}

export interface Answer {
  label: Label;
  p_pct: number;
  summary_len: number;
}

export type ParseResult =
  | { ok: true; answer: Answer; label: Label; confPct: number; pPct: number; summaryTh: string; summaryLen: number; raw: RawAnswer }
  | { ok: false; error: string; raw: RawAnswer | null };

const LABEL_VALUE = /"label"\s*:\s*"([^"]+)"/d;

/** conf_pct = ⌊exp(Σ logprob) × 100⌋ clamped to 0–100. */
export function confPctFromLogprobs(logprobs: number[]): number {
  const sum = logprobs.reduce((a, b) => a + b, 0);
  const pct = Math.floor(Math.exp(sum) * 100);
  return Math.min(100, Math.max(0, Number.isFinite(pct) ? pct : 0));
}

/** Tokens whose character range overlaps the label value in the joined token text. */
export function labelTokens(tokens: TokenLogprob[]): TokenLogprob[] | null {
  const text = tokens.map((t) => t.token).join('');
  const m = LABEL_VALUE.exec(text);
  const span = m?.indices?.[1];
  if (!span) return null;
  const [start, end] = span;
  const picked: TokenLogprob[] = [];
  let pos = 0;
  for (const t of tokens) {
    const a = pos;
    pos += t.token.length;
    if (a < end && pos > start) picked.push(t);
  }
  return picked.length ? picked : null;
}

/** Parse message content plus logprobs.content into an answer. Any problem → ok: false (G5 failure). */
export function parseAnswer(content: unknown, logprobs: unknown, completionTokens: number | null = null): ParseResult {
  if (typeof content !== 'string') return { ok: false, error: 'missing content', raw: null };
  let obj: unknown;
  try {
    obj = JSON.parse(content);
  } catch {
    return { ok: false, error: 'content is not JSON', raw: { text: content, logprobs: [], completion_tokens: completionTokens } };
  }
  const fail = (error: string, lp: TokenLogprob[] = []): ParseResult => ({
    ok: false,
    error,
    raw: { text: content, logprobs: lp, completion_tokens: completionTokens },
  });
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return fail('content is not a JSON object');
  const { label, summary_th: summaryTh } = obj as Record<string, unknown>;
  if (typeof label !== 'string' || !LABELS.includes(label as Label)) return fail('label must be damaged or undamaged');
  if (typeof summaryTh !== 'string') return fail('summary_th must be a string');

  if (!Array.isArray(logprobs)) return fail('missing logprobs');
  const tokens = logprobs.filter(
    (t): t is TokenLogprob => !!t && typeof t.token === 'string' && typeof t.logprob === 'number',
  );
  const picked = labelTokens(tokens);
  if (!picked) return fail('label value not found in logprobs');

  const confPct = confPctFromLogprobs(picked.map((t) => t.logprob));
  const p = pPct(label as Label, confPct);
  const summaryLen = textLength(summaryTh);
  const raw: RawAnswer = {
    text: content,
    logprobs: picked.map(({ token, logprob }) => ({ token, logprob })),
    completion_tokens: completionTokens,
  };
  return {
    ok: true,
    answer: { label: label as Label, p_pct: p, summary_len: summaryLen },
    label: label as Label,
    confPct,
    pPct: p,
    summaryTh,
    summaryLen,
    raw,
  };
}

/** Parse a full (non-stream) /v1/chat/completions response body. */
export function parseCompletion(body: unknown): ParseResult {
  const b = body as {
    choices?: { message?: { content?: unknown }; logprobs?: { content?: unknown } | null }[];
    usage?: { completion_tokens?: unknown };
  } | null;
  const choice = b?.choices?.[0];
  if (!choice) return { ok: false, error: 'no choices in response', raw: null };
  const ct = b?.usage?.completion_tokens;
  return parseAnswer(choice.message?.content, choice.logprobs?.content, typeof ct === 'number' ? ct : null);
}
