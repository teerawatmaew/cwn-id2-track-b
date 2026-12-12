import http from 'node:http';
import { basename, extname } from 'node:path';

const PORT = Number(process.env.PORT || 8000);
const API_KEY = process.env.AI_API_KEY || 'hw-mock-key';
const DELAY_MS = Math.max(0, Number.parseInt(process.env.MOCK_DELAY_MS || '200', 10) || 0);
const INSTANCE = process.env.MOCK_INSTANCE || 'mock-ai';

const sendJson = (res, status, value) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
};

function parseRequest(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) {
        reject(new Error('request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); } catch (error) { reject(error); }
    });
    req.on('error', reject);
  });
}

function resultFor(req) {
  const filename = basename((req.headers['x-item-filename'] || '').replace(/\\/g, '/'));
  const stem = filename.slice(0, filename.length - extname(filename).length);
  if (/poison/i.test(stem)) return { failure: true };
  const attempt = Number.parseInt(req.headers['x-attempt'] || '1', 10);
  if (/fail2/i.test(stem) && attempt < 3) return { failure: true };
  const match = /^p(\d+)/i.exec(stem);
  const parsed = match ? Number(match[1]) : 10;
  const pPct = Number.isInteger(parsed) && parsed >= 0 && parsed <= 100 ? parsed : 10;
  const label = pPct >= 50 ? 'damaged' : 'undamaged';
  const confPct = label === 'damaged' ? pPct : 100 - pPct;
  const logprob = Math.log(Math.min(confPct + 0.5, 100) / 100);
  const content = JSON.stringify({ label, summary_th: `สรุปจำลอง p${pPct}` });
  const labelStart = content.indexOf(label);
  return {
    model: 'stormeye',
    choices: [{
      index: 0,
      message: { role: 'assistant', content },
      finish_reason: 'stop',
      // Keep the full token text so the web parser can locate the label value span.
      logprobs: { content: [
        { token: content.slice(0, labelStart), logprob: 0, bytes: [...Buffer.from(content.slice(0, labelStart))] },
        { token: label, logprob, bytes: [...Buffer.from(label)] },
        { token: content.slice(labelStart + label.length), logprob: 0, bytes: [...Buffer.from(content.slice(labelStart + label.length))] },
      ] },
    }],
    usage: { prompt_tokens: 1, completion_tokens: [...content].length, total_tokens: [...content].length + 1 },
  };
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/v1/models') {
    if (req.headers.authorization !== `Bearer ${API_KEY}`) return sendJson(res, 401, { error: { message: 'Unauthorized', type: 'authentication_error' } });
    return sendJson(res, 200, { object: 'list', data: [{ id: 'stormeye', object: 'model', owned_by: INSTANCE }] });
  }
  if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
    return sendJson(res, 404, { error: { message: 'Not found', type: 'not_found_error' } });
  }
  if (req.headers.authorization !== `Bearer ${API_KEY}`) return sendJson(res, 401, { error: { message: 'Unauthorized', type: 'authentication_error' } });

  let body;
  try { body = await parseRequest(req); } catch {
    return sendJson(res, 400, { error: { message: 'Invalid JSON request', type: 'invalid_request_error' } });
  }
  await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
  const result = resultFor(req);
  if (result.failure) return sendJson(res, 500, { error: { message: 'Simulated upstream failure', type: 'server_error' } });

  if (body.stream === true) {
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', connection: 'keep-alive' });
    const id = `chatcmpl-${Date.now()}`;
    const created = Math.floor(Date.now() / 1000);
    const chunks = [
      { id, object: 'chat.completion.chunk', created, model: result.model, choices: [{ index: 0, delta: { role: 'assistant' }, logprobs: null, finish_reason: null }] },
      { id, object: 'chat.completion.chunk', created, model: result.model, choices: [{ index: 0, delta: { content: result.choices[0].message.content }, logprobs: result.choices[0].logprobs, finish_reason: null }] },
      { id, object: 'chat.completion.chunk', created, model: result.model, choices: [{ index: 0, delta: {}, logprobs: null, finish_reason: 'stop' }] },
    ];
    for (const chunk of chunks) res.write(`data: ${JSON.stringify(chunk)}\n\n`);
    if (body.stream_options?.include_usage) res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created, model: result.model, choices: [], usage: result.usage })}\n\n`);
    res.end('data: [DONE]\n\n');
    return;
  }
  return sendJson(res, 200, result);
});

server.listen(PORT, '0.0.0.0', () => console.log(`${INSTANCE} listening on ${PORT}; delay=${DELAY_MS}ms`));
