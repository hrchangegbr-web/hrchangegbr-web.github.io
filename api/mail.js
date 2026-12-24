// Reads the HR@change-gbr.com mailbox (and Team@change-gbr.com when acct is 'team') for the portal's Hiring tab. It never deletes anything for good; the only move is act 'trash' (Salma's Delete button), which puts a conversation in the mailbox Trash.
// The only things it writes: a reply Salma sends from the portal (act 'send') goes out through the mailbox's own SMTP and a copy is put in Sent,
// and an email Salma opens in the portal is marked as read in the mailbox (act 'seen'), or back to unread when she asks (act 'unseen').
// act 'codes' reads (read-only) the sign-in code emails of the last minutes, so employees get them through the portal.
// act 'box' reads (read-only) the Sent or Trash folder so the portal keeps a copy of everything there, attachments included.
// Called only by the portal server (Apps Script) with the shared key MAIL_KEY. The mailbox password lives only in Vercel (MAIL_PASS).
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const MailComposer = require('nodemailer/lib/mail-composer');
const SMTP_HOST = process.env.SMTP_HOST || 'smtp.titan.email';
// Which mailbox: the default is HR@change-gbr.com (MAIL_USER / MAIL_PASS); acct 'team' is Team@change-gbr.com (MAIL2_USER / MAIL2_PASS).
// Each password lives only in Vercel, typed there by Salma. A reply always goes out from the same mailbox the email came to.
function acctOf(b) {
  if (b && b.acct === 'team') return { user: process.env.MAIL2_USER, pass: process.env.MAIL2_PASS, name: process.env.MAIL2_NAME || 'Change Team', env: 'MAIL2_USER / MAIL2_PASS' };
  return { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS, name: process.env.MAIL_NAME || 'Change HR', env: 'MAIL_USER / MAIL_PASS' };
}

const HOST = process.env.MAIL_HOST || 'imap.titan.email';
const MAX_MSGS = 25;              // per call, per folder
const PIECE = 3 * 1024 * 1024;    // attachment bytes per answer (base64 stays under Vercel's 4.5 MB limit)
const MAX_TOTAL = 3 * 1024 * 1024; // email text per answer; the rest comes on the next call

function same(a, b) { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function addr(list) { return ((list && list.value) || []).map(a => ({ name: a.name || '', email: String(a.address || '').toLowerCase() })); }
function refs(m) { const r = m.references; return (Array.isArray(r) ? r : r ? [r] : []).concat(m.inReplyTo ? [m.inReplyTo] : []); }

// the attachments the portal keeps (small inline logos / signature images are left out); the same order is used to fetch one later
function attList(m) { return (m.attachments || []).filter(a => !(a.related && /^image\//.test(a.contentType || '') && a.size < 30000)); }

const BIG = 3 * 1024 * 1024; // emails bigger than this are read part by part (text first, attachments listed only)
// walks the MIME tree of a big email: its text parts and its attachments
function walk(node, out) {
  if (!node) return out;
  if (node.childNodes && node.childNodes.length) { node.childNodes.forEach(n => walk(n, out)); return out; }
  const type = String(node.type || '').toLowerCase(), disp = String(node.disposition || '').toLowerCase();
  // file names can come encoded (filename*=utf-8''Portfolio%20(mini).pdf), as Yahoo does for names with spaces or brackets
  const pick = (o, k) => { if (!o) return ''; if (o[k]) return String(o[k]); const e = o[k + '*']; if (!e) return ''; try { return decodeURIComponent(String(e).replace(/^[^']*'[^']*'/, '')); } catch (x) { return String(e); } };
  const name = pick(node.dispositionParameters, 'filename') || pick(node.parameters, 'name');
  if (!name && disp !== 'attachment' && (type === 'text/plain' || type === 'text/html')) out.text.push({ part: node.part || '1', type, charset: (node.parameters && node.parameters.charset) || 'utf-8' });
  else if (name || disp === 'attachment' || (type && !/^(text|multipart)\//.test(type))) { // any file part counts, even without a name
    if (!name) node = Object.assign({}, node, { dispositionParameters: { filename: 'attachment.' + ((type.split('/')[1] || 'bin').replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'bin') } }); if (!(node.id && /^image\//.test(type) && (node.size || 0) < 40000)) out.atts.push({ part: node.part || '1', name: name || node.dispositionParameters.filename, mime: type || 'application/octet-stream', size: Math.round((node.size || 0) * (String(node.encoding || '').toLowerCase() === 'base64' ? 0.74 : 1)) }); }
  return out;
}
async function streamText(stream, max) { const ch = []; let n = 0; for await (const c of stream) { ch.push(c); n += c.length; if (n > max) break; } return Buffer.concat(ch); }
async function readBig(client, uid) {
  const meta = await client.fetchOne(String(uid), { envelope: true, bodyStructure: true, headers: ['references', 'in-reply-to'] }, { uid: true });
  const e = meta.envelope || {}, tree = walk(meta.bodyStructure, { text: [], atts: [] });
  let text = '', html = '';
  for (const t of tree.text) {
    try { const d = await client.download(String(uid), t.part, { uid: true, maxBytes: 400000 }); const buf = await streamText(d.content, 400000); const str = buf.toString('utf8'); if (t.type === 'text/html') html = html || str; else text = text || str; } catch (x) {}
  }
  const hdr = String(meta.headers || ''), refsH = (hdr.split(/\r?\n(?=\S)/).find(l => /^references:/i.test(l)) || '');
  const refs = (refsH.match(/<[^>]+>/g) || []).concat(e.inReplyTo ? [e.inReplyTo] : []);
  const ad = l => (l || []).map(a => ({ name: a.name || '', email: String(a.address || '').toLowerCase() }));
  return { uid, id: e.messageId || '', refs, date: e.date ? new Date(e.date).toISOString() : '', from: ad(e.from)[0] || {}, to: ad(e.to), subject: e.subject || '', text: text.slice(0, 60000), html: html.slice(0, 300000), atts: tree.atts.map((a, i) => Object.assign({ i }, a)) };
}

async function readFolder(client, path, since, withAtt, budget, max) {
  const out = [], lock = await client.getMailboxLock(path, { readOnly: true }), t0 = Date.now();
  try {
    const st = client.mailbox, top = st.uidNext ? st.uidNext - 1 : 0;
    if (since < 0) since = 0; // -1: read the whole folder from the start (catch-up of older mail)
    else if (!since) since = Math.max(0, top - 60); // first run: only the latest 60 messages
    if (top <= since) return { msgs: out, last: since, more: false };
    const uids = (await client.search({ uid: (since + 1) + ':*' }, { uid: true }) || []).filter(u => u > since).sort((a, b) => a - b).slice(0, max || MAX_MSGS);
    let last = since;
    for (const uid of uids) {
      if (out.length && (budget.used > MAX_TOTAL || Date.now() - t0 > 30000)) break; // the rest comes on the next call
      const sz = await client.fetchOne(String(uid), { size: true }, { uid: true });
      if (!sz) { last = uid; continue; }
      if (sz.size > BIG) { // big email (videos, large files): read its text and list its attachments without downloading them
        let m = null; try { m = await readBig(client, uid); } catch (x) {}
        if (m) { if (!withAtt) m.atts = []; budget.used += m.text.length + m.html.length; out.push(m); }
        last = uid; continue;
      }
      const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
      if (!msg || !msg.source) { last = uid; continue; }
      const m = await simpleParser(msg.source);
      // attachments: names and sizes only; the portal then fetches each file on its own (act 'att'), so none is ever skipped for size
      const atts = withAtt ? attList(m).map((a, i) => ({ i, name: a.filename || 'attachment', mime: a.contentType || 'application/octet-stream', size: a.size })) : [];
      const text = String(m.text || '').slice(0, 60000), html = String(m.html || '').slice(0, 300000);
      budget.used += text.length + html.length;
      out.push({ uid, id: m.messageId || '', refs: refs(m), date: m.date ? m.date.toISOString() : '', from: addr(m.from)[0] || {}, to: addr(m.to), subject: m.subject || '', text, html, atts });
      last = uid;
    }
    return { msgs: out, last, more: last < top };
  } finally { lock.release(); }
}

// one piece of one attachment (base64), so files of any size can be copied in parts under Vercel's answer limit
async function readAtt(client, uid, i, off, len, part, path) {
  const lock = await client.getMailboxLock(path || 'INBOX', { readOnly: true });
  try {
    if (part) { // big email: download just this attachment, up to the piece asked for
      const d = await client.download(String(uid), String(part), { uid: true, maxBytes: off + len });
      const buf = await streamText(d.content, off + len), end = Math.min(buf.length, off + len), size = Number((d.meta && d.meta.expectedSize) || 0);
      return { ok: true, name: (d.meta && d.meta.filename) || 'attachment', mime: (d.meta && d.meta.contentType) || 'application/octet-stream', size, data: buf.subarray(off, end).toString('base64'), done: buf.length < off + len };
    }
    const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
    if (!msg || !msg.source) return { ok: false, err: 'This email is no longer in the mailbox.' };
    const a = attList(await simpleParser(msg.source))[i];
    if (!a) return { ok: false, err: 'Attachment not found.' };
    const end = Math.min(a.content.length, off + len);
    return { ok: true, name: a.filename || 'attachment', mime: a.contentType || 'application/octet-stream', size: a.content.length, data: a.content.subarray(off, end).toString('base64'), done: end >= a.content.length };
  } finally { lock.release(); }
}

// the real folder name of Sent / Trash in this mailbox
async function boxPath(client, box) {
  const all = await client.list(), want = box === 'trash' ? '\\Trash' : '\\Sent', re = box === 'trash' ? /trash|deleted/i : /sent/i;
  return ((all.find(b => b.specialUse === want) || all.find(b => re.test(b.path)) || {}).path) || '';
}

// every message UID still in a folder (no content): lets the portal drop emails that were deleted from the mailbox
async function listUids(client, path, query) {
  const lock = await client.getMailboxLock(path, { readOnly: true });
  try { return ((await client.search(query || { all: true }, { uid: true })) || []).sort((a, b) => a - b); } finally { lock.release(); }
}

// sends one reply from HR@change-gbr.com and keeps a copy in Sent, exactly like replying from webmail
async function sendMail(client, sentPath, b, A) {
  const to = String(b.to || '').trim(), subject = String(b.subject || '').slice(0, 300), text = String(b.text || '');
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) return { ok: false, err: 'Wrong email address.' };
  if (!text.trim()) return { ok: false, err: 'The message is empty.' };
  const esc = x => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const opts = { from: { name: A.name, address: A.user }, to, subject, text,
    html: '<div style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-wrap">' + esc(text) + '</div>' + (b.quote ? '<br><blockquote style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex;color:#555;white-space:pre-wrap">' + esc(String(b.quote).slice(0, 20000)) + '</blockquote>' : ''),
    inReplyTo: b.inReplyTo || undefined, references: (b.references || []).filter(Boolean).slice(-20) };
  const raw = await new MailComposer(opts).compile().build();
  const id = (String(raw).match(/^Message-ID:\s*(<[^>]+>)/mi) || [])[1] || '';
  const smtp = nodemailer.createTransport({ host: SMTP_HOST, port: 465, secure: true, auth: { user: A.user, pass: A.pass } });
  await smtp.sendMail({ envelope: { from: A.user, to: [to] }, raw });
  try { await client.append(sentPath, raw, ['\\Seen']); } catch (e) {}
  return { ok: true, id };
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
  const A = acctOf(body);
  if (!A.user || !A.pass) return send(500, { ok: false, err: 'Mailbox is not set up yet in Vercel (' + A.env + ').' });
  const client = new ImapFlow({ host: HOST, port: 993, secure: true, auth: { user: A.user, pass: A.pass }, logger: false, socketTimeout: 40000 });
  try {
    await client.connect();
    if (body.act === 'ping') { const boxes = (await client.list()).map(b => b.path + (b.specialUse ? ' ' + b.specialUse : '')); return send(200, { ok: true, boxes }); }
    if (body.act === 'trash') { // Salma pressed Delete in the portal: the emails of that conversation go to the mailbox Trash (not erased; they can still be restored from Trash)
      const trash = await boxPath(client, 'trash'); if (!trash) return send(500, { ok: false, err: 'The mailbox has no Trash folder.' });
      const uids = (body.uids || []).map(Number).filter(n => n > 0), norm = x => String(x || '').replace(/[<>]/g, '').trim().toLowerCase(), mids = new Set((body.mids || []).map(norm).filter(Boolean)), moved = { inbox: 0, other: 0 };
      if (uids.length) { const lk = await client.getMailboxLock('INBOX'); try { const r = await client.messageMove(uids.join(','), trash, { uid: true }); moved.inbox = r && r.uidMap ? r.uidMap.size : uids.length; } catch (e) {} finally { lk.release(); } }
      if (mids.size) { // copies kept elsewhere (Sent, Archive, other folders), found by their Message-ID
        for (const bx of await client.list()) {
          if (bx.path === trash || bx.path === 'INBOX' || (bx.flags && bx.flags.has && bx.flags.has('\\Noselect'))) continue;
          const lk = await client.getMailboxLock(bx.path); const hit = [];
          try { if (client.mailbox.exists) for await (const m of client.fetch('1:*', { uid: true, envelope: true })) { if (m.envelope && mids.has(norm(m.envelope.messageId))) hit.push(m.uid); } if (hit.length) { await client.messageMove(hit.join(','), trash, { uid: true }); moved.other += hit.length; } } catch (e) {} finally { lk.release(); }
        }
      }
      return send(200, { ok: true, moved });
    }
    if (body.act === 'seen' || body.act === 'unseen') { // mark as read / unread: only the 'seen' flag, nothing is moved or deleted
      const uids = (body.uids || []).map(Number).filter(u => u > 0).slice(0, 200);
      if (uids.length) { const lk = await client.getMailboxLock('INBOX'); try { if (body.act === 'seen') await client.messageFlagsAdd(uids.join(','), ['\\Seen'], { uid: true }); else await client.messageFlagsRemove(uids.join(','), ['\\Seen'], { uid: true }); } finally { lk.release(); } }
      return send(200, { ok: true, n: uids.length });
    }
    if (body.act === 'raw') { // one slice of one MIME part exactly as stored (still base64): fast for big files, nothing is downloaded twice
      const path = body.path ? String(body.path) : body.box ? await boxPath(client, body.box) : 'INBOX', len = Math.min(3600000, Number(body.len) || 3600000), off = Number(body.off) || 0;
      const lk = await client.getMailboxLock(path, { readOnly: true });
      try {
        const m = await client.fetchOne(String(body.uid), { bodyParts: [{ key: String(body.part), start: off, maxLength: len }] }, { uid: true });
        const v = m && m.bodyParts ? [...m.bodyParts.values()][0] : null;
        if (!v) return send(404, { ok: false, err: 'This email is no longer in the mailbox.' });
        let info = {}; if (!off) { try { const st = await client.fetchOne(String(body.uid), { bodyStructure: true }, { uid: true }); const at = walk(st.bodyStructure, { text: [], atts: [] }).atts.find(x => x.part === String(body.part)); if (at) info = { name: at.name, mime: at.mime, size: at.size }; } catch (e) {} }
        return send(200, Object.assign({ ok: true, data: v.toString('latin1'), got: v.length, done: v.length < len }, info));
      } finally { lk.release(); }
    }
    if (body.act === 'codes') { // sign-in codes (Claude, Magnific, Microsoft...) that arrived in the last few minutes; read-only, nothing is marked as read
      const mins = Math.min(60, Number(body.mins) || 20), since = Date.now() - mins * 60000, pats = (body.from || []).map(x => new RegExp(String(x), 'i')), out = [];
      const lk = await client.getMailboxLock('INBOX', { readOnly: true });
      try {
        const top = client.mailbox.uidNext ? client.mailbox.uidNext - 1 : 0, lo = Math.max(1, top - 40);
        const cands = [];
        for await (const m of client.fetch(lo + ':*', { uid: true, envelope: true, internalDate: true }, { uid: true })) {
          const d = new Date(m.internalDate || (m.envelope && m.envelope.date) || 0).getTime(), f = ((m.envelope && m.envelope.from) || []).map(a => String(a.address || '').toLowerCase()).join(' ');
          if (d >= since && pats.some(r => r.test(f))) cands.push(m.uid);
        }
        for (const uid of cands.slice(-15)) {
          const msg = await client.fetchOne(String(uid), { source: true, internalDate: true }, { uid: true }); if (!msg || !msg.source) continue;
          const m = await simpleParser(msg.source), h = k => String((m.headers && m.headers.get(k) && (m.headers.get(k).text || m.headers.get(k))) || '');
          const txt = String(m.text || '').trim() || String(m.html || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
          const links = (String(m.html || '').match(/href="(https:[^"]+)"/gi) || []).map(x => x.slice(6, -1).replace(/&amp;/g, '&')).slice(0, 15);
          out.push({ uid, at: new Date(msg.internalDate || m.date || Date.now()).toISOString(), from: (addr(m.from)[0] || {}).email || '', to: addr(m.to).map(a => a.email), cc: addr(m.cc).map(a => a.email), delivered: [h('delivered-to'), h('x-forwarded-to'), h('x-original-to'), h('x-forwarded-for')].join(' ').toLowerCase(), subject: m.subject || '', text: txt.slice(0, 4000), links });
        }
      } finally { lk.release(); }
      return send(200, { ok: true, codes: out });
    }
    if (body.act === 'struct') { // debugging: size and MIME layout of one email (no content)
      const path = body.path || 'INBOX', lk = await client.getMailboxLock(path, { readOnly: true });
      try { const m = await client.fetchOne(String(body.uid), { size: true, bodyStructure: true }, { uid: true }); const strip = n => n ? { type: n.type, part: n.part, size: n.size, disposition: n.disposition, dp: n.dispositionParameters, params: n.parameters, id: n.id, kids: (n.childNodes || []).map(strip) } : null; return send(200, { ok: true, size: m && m.size, tree: m && strip(m.bodyStructure), walked: m && walk(m.bodyStructure, { text: [], atts: [] }) }); } finally { lk.release(); }
    }
    if (body.act === 'find') { // where is one email now? looks in every folder by its Message-ID (read-only)
      const mid = String(body.mid || '').trim(), hits = [];
      if (mid) for (const bx of await client.list()) { if (bx.flags && bx.flags.has && bx.flags.has('\\Noselect')) continue; try { const lk = await client.getMailboxLock(bx.path, { readOnly: true }); try { if (!client.mailbox.exists) continue; const want = mid.replace(/[<>]/g, '').toLowerCase(); for await (const m of client.fetch('1:*', { uid: true, envelope: true })) { if (String((m.envelope && m.envelope.messageId) || '').replace(/[<>]/g, '').toLowerCase() === want) hits.push({ path: bx.path, uid: m.uid }); } } finally { lk.release(); } } catch (e) {} }
      return send(200, { ok: true, hits, boxes: (await client.list()).map(b => b.path) });
    }
    if (body.act === 'att') { const path = body.path ? String(body.path) : body.box ? await boxPath(client, body.box) : ''; const r = await readAtt(client, Number(body.uid), Number(body.i) || 0, Number(body.off) || 0, Math.min(PIECE, Number(body.len) || PIECE), body.part || '', path); return send(r.ok ? 200 : 404, r); }
    if (body.act === 'box') { // Sent or Trash, oldest first from 'since' (-1 = the whole folder); read-only
      const path = await boxPath(client, body.box);
      if (!path) return send(200, { ok: true, msgs: [], last: 0, more: false, none: true });
      const since = Number(body.since); const r = await readFolder(client, path, since > 0 ? since : -1, true, { used: 0 }, Math.min(10, Number(body.max) || 6));
      return send(200, Object.assign({ ok: true, path }, r));
    }
    const sent = ((await client.list()).find(b => b.specialUse === '\\Sent') || {}).path || 'Sent';
    if (body.act === 'send') { const r = await sendMail(client, sent, body, A); return send(r.ok ? 200 : 400, r); }
    const budget = { used: 0 };
    const inbox = await readFolder(client, 'INBOX', Number(body.inbox) || 0, true, budget, Number(body.max) || 0);
    const out = await readFolder(client, sent, Number(body.sent) || 0, false, budget);
    if (body.list) inbox.all = await listUids(client, 'INBOX');
    if (body.unseen) inbox.unseen = await listUids(client, 'INBOX', { seen: false }); // emails still unread in the mailbox (blue dot in the portal)
    send(200, { ok: true, inbox, sent: out });
  } catch (e) {
    send(502, { ok: false, err: String((e && (e.responseText || e.message)) || e).slice(0, 300) });
  } finally { try { await client.logout(); } catch (e) {} }
};
