// Webhook gate suite. Usage: node test/webhook.js
// Proves the X-Hub-Signature-256 gate on api/whatsapp.js: a signed body gets
// through, and a tampered body, a missing header, a malformed header or a
// missing app secret are all refused before the body is parsed or answered.
const crypto = require('crypto');

const SECRET = 'test-app-secret';
process.env.WHATSAPP_APP_SECRET = SECRET;
process.env.WHATSAPP_VERIFY_TOKEN = 'verify-me';
delete process.env.GROQ_API_KEY;
delete process.env.GEMINI_API_KEY;
delete process.env.OPENAI_API_KEY;

const webhook = require('../api/whatsapp');

// Every outbound WhatsApp send lands here instead of the network.
let sent = [];
global.fetch = async (url, opts) => {
  sent.push({ url, body: JSON.parse(opts.body) });
  return { ok: true, text: async () => '' };
};

const PAYLOAD = {
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ value: { messages: [{ from: '201000000000', type: 'text', text: { body: 'بكام التبييض؟' } }] } }] }],
};
const RAW = JSON.stringify(PAYLOAD);
const sign = (s) => 'sha256=' + crypto.createHmac('sha256', SECRET).update(s).digest('hex');

function makeRes() {
  const res = { statusCode: 0, body: '' };
  res.status = (c) => ((res.statusCode = c), res);
  res.send = (b) => ((res.body = String(b)), res);
  return res;
}

async function post(body, headers) {
  const req = { method: 'POST', headers: headers || {}, body };
  const res = makeRes();
  await webhook(req, res);
  return res;
}

async function get(query) {
  const req = { method: 'GET', headers: {}, query };
  const res = makeRes();
  await webhook(req, res);
  return res;
}

const cases = [];
const T = (name, run) => cases.push({ name, run });

T('valid signature over the raw body is accepted and answered', async () => {
  sent = [];
  const res = await post(RAW, { 'x-hub-signature-256': sign(RAW) });
  const problems = [];
  if (res.statusCode !== 200) problems.push('status ' + res.statusCode + ' body ' + res.body);
  if (sent.length !== 1) problems.push('expected 1 outbound reply, got ' + sent.length);
  const reply = (sent[0] && sent[0].body && sent[0].body.text && sent[0].body.text.body) || '';
  if (!reply) problems.push('reply was empty');
  if (!/التبييض|whitening|3,500|٣٥٠٠/i.test(reply)) problems.push('reply did not answer the question: ' + reply.slice(0, 80));
  return problems;
});

T('valid signature over the parsed object is accepted (Vercel hands over an object)', async () => {
  sent = [];
  const res = await post(PAYLOAD, { 'x-hub-signature-256': sign(RAW) });
  const problems = [];
  if (res.statusCode !== 200) problems.push('status ' + res.statusCode + ' body ' + res.body);
  if (sent.length !== 1) problems.push('expected 1 outbound reply, got ' + sent.length);
  return problems;
});

T('a tampered body is refused', async () => {
  sent = [];
  const tampered = RAW.replace('بكام التبييض؟', 'بكام التنظيف؟');
  if (tampered === RAW) return ['test payload did not change; fix the case'];
  const res = await post(tampered, { 'x-hub-signature-256': sign(RAW) });
  const problems = [];
  if (res.statusCode !== 401) problems.push('expected 401, got ' + res.statusCode);
  if (sent.length !== 0) problems.push('refused request still sent ' + sent.length + ' reply');
  return problems;
});

T('a parsed object carrying an extra field is refused', async () => {
  sent = [];
  const widened = { ...PAYLOAD, injected: true };
  const res = await post(widened, { 'x-hub-signature-256': sign(RAW) });
  const problems = [];
  if (res.statusCode !== 401) problems.push('expected 401, got ' + res.statusCode);
  if (sent.length !== 0) problems.push('refused request still sent ' + sent.length + ' reply');
  return problems;
});

T('a missing signature header is refused', async () => {
  sent = [];
  const res = await post(RAW, {});
  const problems = [];
  if (res.statusCode !== 401) problems.push('expected 401, got ' + res.statusCode);
  if (sent.length !== 0) problems.push('refused request still sent ' + sent.length + ' reply');
  return problems;
});

T('a malformed signature is refused', async () => {
  const problems = [];
  for (const header of ['', 'sha256=', 'sha256=not-hex', 'sha1=' + 'a'.repeat(40), 'sha256=' + 'a'.repeat(64), 'x'.repeat(70)]) {
    sent = [];
    const res = await post(RAW, { 'x-hub-signature-256': header });
    if (res.statusCode !== 401) problems.push(JSON.stringify(header) + ' gave ' + res.statusCode + ', expected 401');
    if (sent.length !== 0) problems.push(JSON.stringify(header) + ' still sent a reply');
  }
  return problems;
});

T('a missing app secret fails closed', async () => {
  const saved = process.env.WHATSAPP_APP_SECRET;
  const log = console.error;
  delete process.env.WHATSAPP_APP_SECRET;
  console.error = () => {};
  sent = [];
  const res = await post(RAW, { 'x-hub-signature-256': sign(RAW) });
  console.error = log;
  process.env.WHATSAPP_APP_SECRET = saved;
  const problems = [];
  if (res.statusCode !== 500) problems.push('expected 500, got ' + res.statusCode);
  if (sent.length !== 0) problems.push('unsigned request was answered anyway');
  return problems;
});

T('the GET handshake is unchanged', async () => {
  const problems = [];
  const ok = await get({ 'hub.mode': 'subscribe', 'hub.verify_token': 'verify-me', 'hub.challenge': '12345' });
  if (ok.statusCode !== 200 || ok.body !== '12345') problems.push('valid handshake gave ' + ok.statusCode + ' ' + ok.body);
  const bad = await get({ 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': '12345' });
  if (bad.statusCode !== 403) problems.push('wrong token gave ' + bad.statusCode + ', expected 403');
  return problems;
});

(async () => {
  let pass = 0;
  let fail = 0;
  const rows = [];
  for (const c of cases) {
    let problems;
    try {
      problems = await c.run();
    } catch (e) {
      problems = ['ERROR ' + e.message];
    }
    const ok = problems.length === 0;
    ok ? pass++ : fail++;
    rows.push({ name: c.name, ok, problems });
  }
  for (const r of rows) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : '  <- ' + r.problems.join(' | ')));
  console.log(`\nwebhook: ${pass} pass, ${fail} fail, ${rows.length} total`);
  process.exit(fail ? 1 : 0);
})();
