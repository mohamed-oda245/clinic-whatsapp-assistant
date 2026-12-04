// Web prototype backend: POST /api/chat { sessionId, text } -> { replies: string[] }
// Powers the WhatsApp-style simulation page in /public.
// Session state is in-memory (fine for a demo); see README for the Redis upgrade.

const { handleMessage, newSession } = require('../lib/engine');
const { llmReply } = require('../lib/llm');
const { withClinic, getClinic, defaultClinic } = require('../lib/clinic');

const sessions = global.__demoSessions || (global.__demoSessions = new Map());
const TTL_MS = 60 * 60 * 1000;

function getSession(id) {
  const hit = sessions.get(id);
  if (hit && Date.now() - hit.touched < TTL_MS) {
    hit.touched = Date.now();
    return hit.session;
  }
  const session = newSession();
  sessions.set(id, { session, touched: Date.now() });
  if (sessions.size > 500) {
    for (const [k, v] of sessions) {
      if (Date.now() - v.touched > TTL_MS) sessions.delete(k);
    }
  }
  return session;
}

const pageHandler = require('../lib/page');
const { objection } = require('../lib/objections');
function leadOf(session){ return { flow: session.flow||null, booking: session.booking||{}, callback: session.callback||{}, handedOff: !!session.handedOff, lang: session.lang||null, turns: session.turns||0 }; }
module.exports = async function handler(req, res) {
  if (req.method === 'GET' && req.query && req.query.page) return pageHandler(req, res);
  if (req.method === 'GET') {
    const slug = String((req.query && req.query.slug) || 'default');
    const c = getClinic(slug) || defaultClinic;
    res.status(200).json({ nameAr: c.nameAr, nameEn: c.nameEn, emoji: c.emoji, chips: c.chips, footerEn: c.footerEn, typeEn: c.typeEn || '', dental: c.dental !== false, greetAr: c.greetAr || null, greetEn: c.greetEn || null });
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'POST only' });
    return;
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const sessionId = String(body.sessionId || 'anon').slice(0, 80);
    const text = String(body.text || '').slice(0, 1000);
    const slug = String(body.slug || 'default').slice(0, 40);
    const session = getSession(sessionId + ':' + slug);
    const c0 = getClinic(slug);
    const obj = objection(text, c0 || defaultClinic, session);
    if (obj) { res.status(200).json({ replies: obj, lead: leadOf(session) }); return; }
    let { replies } = await withClinic(slug, () => handleMessage(session, text, llmReply));
    res.status(200).json({ replies, lead: leadOf(session) });
  } catch (e) {
    res.status(200).json({ replies: ['عذراً، حصل خطأ. جرب تاني من فضلك. / Sorry, something went wrong, please try again.'] });
  }
};
