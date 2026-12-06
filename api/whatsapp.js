// WhatsApp Cloud API (Meta) adapter. Same engine, real number.
// This is the upgrade path once a spare number + Meta developer app exist.
//
// Env vars:
//   WHATSAPP_VERIFY_TOKEN      - any string you choose, pasted into Meta's webhook settings
//   WHATSAPP_APP_SECRET        - the Meta app secret, used to verify X-Hub-Signature-256
//   WHATSAPP_ACCESS_TOKEN      - from the Meta app (WhatsApp > API setup)
//   WHATSAPP_PHONE_NUMBER_ID   - from the Meta app (WhatsApp > API setup)
//
// Meta webhook URL: https://<your-domain>/api/whatsapp
//
// Every POST must carry a valid X-Hub-Signature-256 over the bytes Meta sent.
// A request that does not verify is rejected before the body is parsed and
// before any handler runs.

const crypto = require('crypto');
const { handleMessage, newSession } = require('../lib/engine');
const { llmReply } = require('../lib/llm');

const sessions = global.__waSessions || (global.__waSessions = new Map());
const TTL_MS = 6 * 60 * 60 * 1000;
const SIGNATURE_HEADER = 'x-hub-signature-256';

function getSession(waId) {
  const hit = sessions.get(waId);
  if (hit && Date.now() - hit.touched < TTL_MS) {
    hit.touched = Date.now();
    return hit.session;
  }
  const session = newSession();
  sessions.set(waId, { session, touched: Date.now() });
  return session;
}

async function sendText(to, body) {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body },
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    console.error('WhatsApp send failed', res.status, err);
  }
}

// The signature covers the exact bytes Meta sent. A plain Node server hands us
// the raw string, Vercel may hand over an already-parsed object, so we keep
// every byte-string we can still produce and accept only an exact match. A
// match proves the bytes we hold are the bytes that were signed: if the two
// differed, the HMACs would differ too.
function bodyCandidates(req) {
  const out = [];
  if (Buffer.isBuffer(req.body)) out.push(req.body);
  else if (typeof req.body === 'string') out.push(Buffer.from(req.body, 'utf8'));
  if (req.rawBody) out.push(Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.from(String(req.rawBody), 'utf8'));
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    out.push(Buffer.from(JSON.stringify(req.body), 'utf8'));
  }
  return out;
}

function signatureMatches(req, secret) {
  const header = req.headers && (req.headers[SIGNATURE_HEADER] || req.headers['X-Hub-Signature-256']);
  if (typeof header !== 'string' || header.slice(0, 7) !== 'sha256=') return false;
  const given = Buffer.from(header.slice(7).trim(), 'hex');
  if (given.length !== 32) return false;
  return bodyCandidates(req).some((buf) => {
    const expected = crypto.createHmac('sha256', secret).update(buf).digest();
    return crypto.timingSafeEqual(expected, given);
  });
}

module.exports = async function handler(req, res) {
  // Webhook verification (one-time, in Meta dashboard)
  if (req.method === 'GET') {
    const q = req.query || {};
    if (q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === process.env.WHATSAPP_VERIFY_TOKEN) {
      res.status(200).send(q['hub.challenge']);
    } else {
      res.status(403).send('Forbidden');
    }
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).send('Method not allowed');
    return;
  }

  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) {
    // Fail closed: without the secret there is no way to tell Meta from anyone
    // else who knows the URL.
    console.error('WHATSAPP_APP_SECRET is not set: refusing webhook POSTs');
    res.status(500).send('app secret not configured');
    return;
  }

  if (!signatureMatches(req, secret)) {
    res.status(401).send('bad signature');
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const entries = (body && body.entry) || [];
    for (const entry of entries) {
      for (const change of entry.changes || []) {
        const value = change.value || {};
        for (const msg of value.messages || []) {
          if (msg.type !== 'text') continue;
          const from = msg.from;
          const text = msg.text && msg.text.body;
          const session = getSession(from);
          const { replies } = await handleMessage(session, text, llmReply);
          for (const r of replies) {
            await sendText(from, r);
          }
        }
      }
    }
  } catch (e) {
    console.error('webhook error', e);
  }
  // always ack fast so Meta does not retry
  res.status(200).send('OK');
};

module.exports.signatureMatches = signatureMatches;
module.exports.bodyCandidates = bodyCandidates;
