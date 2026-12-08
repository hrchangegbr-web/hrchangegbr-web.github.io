// Reads the HR@change-gbr.com mailbox for the portal's Hiring tab. READ-ONLY: it never sends, moves, deletes or marks anything.
// Called only by the portal server (Apps Script) with the shared key MAIL_KEY. The mailbox password lives only in Vercel (MAIL_PASS).
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const crypto = require('crypto');

const HOST = process.env.MAIL_HOST || 'imap.titan.email';
const MAX_MSGS = 25;              // per call, per folder
const MAX_ATT = 7 * 1024 * 1024;  // skip single attachments bigger than this (the portal shows a note instead)
const MAX_TOTAL = 3.5 * 1024 * 1024; // keep each answer well under Vercel's response limit; the rest comes on the next call

function same(a, b) { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function addr(list) { return ((list && list.value) || []).map(a => ({ name: a.name || '', email: String(a.address || '').toLowerCase() })); }
function refs(m) { const r = m.references; return (Array.isArray(r) ? r : r ? [r] : []).concat(m.inReplyTo ? [m.inReplyTo] : []); }

async function readFolder(client, path, since, withAtt, budget) {
  const out = [], lock = await client.getMailboxLock(path, { readOnly: true });
  try {
    const st = client.mailbox, top = st.uidNext ? st.uidNext - 1 : 0;
    if (since < 0) since = 0; // -1: read the whole folder from the start (catch-up of older mail)
    else if (!since) since = Math.max(0, top - 60); // first run: only the latest 60 messages
    if (top <= since) return { msgs: out, last: since, more: false };
    const uids = (await client.search({ uid: (since + 1) + ':*' }, { uid: true }) || []).filter(u => u > since).sort((a, b) => a - b).slice(0, MAX_MSGS);
    let last = since;
    for (const uid of uids) {
      const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
      if (!msg || !msg.source) { last = uid; continue; }
      const m = await simpleParser(msg.source);
      const atts = [];
      if (withAtt) for (const a of m.attachments || []) {
        if (a.related && /^image\//.test(a.contentType || '') && a.size < 30000) continue; // inline logos/signatures
        const big = a.size > MAX_ATT || budget.used + a.size > MAX_TOTAL;
        if (!big) budget.used += a.size;
        atts.push({ name: a.filename || 'attachment', mime: a.contentType || 'application/octet-stream', size: a.size, data: big ? '' : a.content.toString('base64'), skipped: big });
      }
      out.push({ uid, id: m.messageId || '', refs: refs(m), date: m.date ? m.date.toISOString() : '', from: addr(m.from)[0] || {}, to: addr(m.to), subject: m.subject || '', text: String(m.text || '').slice(0, 60000), html: String(m.html || '').slice(0, 300000), atts });
      last = uid;
      if (budget.used > MAX_TOTAL) break;
    }
    return { msgs: out, last, more: last < top };
  } finally { lock.release(); }
}

// every message UID still in a folder (no content): lets the portal drop emails that were deleted from the mailbox
async function listUids(client, path) {
  const lock = await client.getMailboxLock(path, { readOnly: true });
  try { return ((await client.search({ all: true }, { uid: true })) || []).sort((a, b) => a - b); } finally { lock.release(); }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  const send = (code, o) => { res.statusCode = code; res.end(JSON.stringify(o)); };
  if (req.method !== 'POST') return send(405, { ok: false, err: 'POST only' });
  let body = req.body;
  if (body == null) body = await new Promise(ok => { let s = ''; req.on('data', c => (s += c)); req.on('end', () => ok(s)); });
  if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = {}; } }
  if (!process.env.MAIL_KEY || !same(body.key, process.env.MAIL_KEY)) return send(401, { ok: false, err: 'Not allowed.' });
  if (!process.env.MAIL_USER || !process.env.MAIL_PASS) return send(500, { ok: false, err: 'Mailbox is not set up yet in Vercel (MAIL_USER / MAIL_PASS).' });
  const client = new ImapFlow({ host: HOST, port: 993, secure: true, auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS }, logger: false, socketTimeout: 40000 });
  try {
    await client.connect();
    if (body.act === 'ping') { const boxes = (await client.list()).map(b => b.path + (b.specialUse ? ' ' + b.specialUse : '')); return send(200, { ok: true, boxes }); }
    const sent = ((await client.list()).find(b => b.specialUse === '\\Sent') || {}).path || 'Sent';
    const budget = { used: 0 };
    const inbox = await readFolder(client, 'INBOX', Number(body.inbox) || 0, true, budget);
    const out = await readFolder(client, sent, Number(body.sent) || 0, false, budget);
    if (body.list) inbox.all = await listUids(client, 'INBOX');
    send(200, { ok: true, inbox, sent: out });
  } catch (e) {
    send(502, { ok: false, err: String((e && (e.responseText || e.message)) || e).slice(0, 300) });
  } finally { try { await client.logout(); } catch (e) {} }
};
