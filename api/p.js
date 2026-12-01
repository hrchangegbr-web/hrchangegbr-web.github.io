// Go-between for the Change portal: some iPhones block the portal from talking to Google directly,
// so the app talks to this address and it passes everything to the portal server unchanged.
const EXEC = 'https://script.google.com/macros/s/AKfycby3-ug73lkNZkuNkZeN8d8oUTe8WWQv8DrIWhFOjG-N5yMU92zmqoNzv463bK0PYJ4Piw/exec';
const ALLOW = ['https://hrchangegbr-web.github.io'];
const crypto = require('crypto');
// The office network check: the portal server only trusts an address signed with this shared key.
function sign(body, req) {
  const key = process.env.CLOCK_SECRET; if (!key) return body;
  try {
    const b = JSON.parse(body); if (!b || typeof b !== 'object') return body;
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim(), ts = String(Date.now());
    b.net = { ip, ts, sig: crypto.createHmac('sha256', key).update(ip + '|' + ts).digest('hex') };
    return JSON.stringify(b);
  } catch (e) { return body; }
}

module.exports = async (req, res) => {
  const o = req.headers.origin || '';
  res.setHeader('Access-Control-Allow-Origin', ALLOW.includes(o) ? o : ALLOW[0]);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  try {
    let r;
    if (req.method === 'POST') {
      let body = req.body;
      if (body == null) body = await new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)); });
      if (typeof body !== 'string') body = Buffer.isBuffer(body) ? body.toString('utf8') : JSON.stringify(body);
      body = sign(body, req);
      r = await fetch(EXEC, { method: 'POST', body, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow' });
    } else {
      const q = req.url.indexOf('?') >= 0 ? req.url.slice(req.url.indexOf('?')) : '';
      r = await fetch(EXEC + q, { redirect: 'follow' });
    }
    const t = await r.text();
    res.statusCode = r.status;
    res.setHeader('Content-Type', r.headers.get('content-type') || 'text/plain; charset=utf-8');
    res.end(t);
  } catch (e) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: false, err: 'No connection to the portal server. Try again.' }));
  }
};
