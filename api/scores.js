// Global high scores for the BlockHead arcade (bust/arcade/leaderboard.js talks to this).
// GET  /api/scores?game=<id>[&n=50] -> [{ name, score, at }]  best first, top n (default 10, at most 50)
// POST /api/scores { game, name, score } -> 200
// Storage: any Redis. Either a REDIS_URL (redis:// or rediss://, what Vercel's Redis store injects; spoken to over a
// tiny built-in RESP client, so no packages) or Upstash's REST API (UPSTASH_REDIS_REST_* or KV_REST_API_*).
// scores:<game> is a sorted set (member = the player's name, up to 8 letters/digits, GT keeps each player's best), at:<game> is a hash of
// name -> when that best was set. No Redis configured -> 503, and the games fall back to this browser's scores.
const net = require('net'), tls = require('tls');
const GAMES = new Set(['pinball', 'plinko', 'bowl']); /* allowlist; no score caps */
const PER_MIN = 10, KEEP = 100, MAX_N = 50, NAME_MAX = 8; /* NAME_MAX matches bust/arcade/leaderboard.js */
let TCP, REST, TOKEN; /* read from the env on each request (see the handler) */
function config() {
  const env = process.env;
  TCP = env.REDIS_URL || Object.keys(env).filter(k => k.endsWith('_REDIS_URL') && /^rediss?:/.test(env[k])).map(k => env[k])[0];
  REST = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL; TOKEN = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  return TCP || (REST && TOKEN);
}

// one RESP reply from buffer b at byte i -> [value, next], or null if it hasn't all arrived yet
function reply(b, i) {
  const e = b.indexOf('\r\n', i); if (e < 0) return null;
  const t = String.fromCharCode(b[i]), line = b.toString('utf8', i + 1, e), n = e + 2;
  if (t === '+') return [line, n];
  if (t === '-') return [new Error(line), n];
  if (t === ':') return [Number(line), n];
  if (t === '$') { const len = +line; if (len < 0) return [null, n]; return b.length < n + len + 2 ? null : [b.toString('utf8', n, n + len), n + len + 2]; }
  if (t === '*') { const len = +line; if (len < 0) return [null, n]; const out = []; let j = n; for (let k = 0; k < len; k++) { const r = reply(b, j); if (!r) return null; out.push(r[0]); j = r[1]; } return [out, j]; }
  throw new Error('bad redis reply');
}
// send a pipeline over one short-lived connection, with AUTH first when the URL has a password
function tcp(cmds) {
  const u = new URL(TCP), all = [...cmds];
  if (u.password) all.unshift(u.username ? ['AUTH', decodeURIComponent(u.username), decodeURIComponent(u.password)] : ['AUTH', decodeURIComponent(u.password)]);
  const wire = all.map(c => '*' + c.length + '\r\n' + c.map(a => { a = String(a); return '$' + Buffer.byteLength(a) + '\r\n' + a + '\r\n'; }).join('')).join('');
  return new Promise((resolve, reject) => {
    const o = { host: u.hostname, port: +u.port || 6379 };
    const sock = u.protocol === 'rediss:' ? tls.connect({ ...o, servername: u.hostname }) : net.connect(o);
    let buf = Buffer.alloc(0), pos = 0; const out = [];
    sock.setTimeout(5000, () => sock.destroy(new Error('redis timeout')));
    sock.on('error', reject);
    sock.on('data', d => {
      buf = Buffer.concat([buf, d]);
      try { for (let r; out.length < all.length && (r = reply(buf, pos));) { out.push(r[0]); pos = r[1]; } } catch (e) { sock.destroy(); return reject(e); }
      if (out.length === all.length) { sock.end(); resolve(out.slice(all.length - cmds.length)); }
    });
    sock.write(wire);
  });
}
async function rest(cmds) {
  const r = await fetch(REST.replace(/\/$/, '') + '/pipeline', { method: 'POST', headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: JSON.stringify(cmds) });
  if (!r.ok) throw new Error('redis ' + r.status);
  return (await r.json()).map(x => x.error ? new Error(x.error) : x.result);
}
async function redis(cmds) {
  const out = TCP ? await tcp(cmds) : await rest(cmds);
  for (const x of out) if (x instanceof Error) throw x;
  return out;
}

module.exports = async function handler(req, res) {
  if (!config()) return res.status(503).json({ error: 'no scores backend' });
  try {
    if (req.method === 'GET') {
      const game = String(req.query.game || '');
      if (!GAMES.has(game)) return res.status(400).json({ error: 'unknown game' });
      const n = Math.max(1, Math.min(MAX_N, Math.floor(Number(req.query.n)) || 10));
      const [flat] = await redis([['ZREVRANGE', 'scores:' + game, 0, n - 1, 'WITHSCORES']]);
      const names = flat.filter((_, i) => i % 2 === 0);
      const [ats] = names.length ? await redis([['HMGET', 'at:' + game, ...names]]) : [[]];
      res.setHeader('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=30');
      return res.status(200).json(names.map((name, i) => ({ name, score: Number(flat[i * 2 + 1]), at: Number(ats[i]) || 0 })));
    }
    if (req.method === 'POST') {
      let b = req.body || {}; if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
      const game = String(b.game || ''), name = String(b.name || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, NAME_MAX), score = Number(b.score);
      if (!GAMES.has(game) || !name || !Number.isSafeInteger(score) || score <= 0) return res.status(400).json({ error: 'bad score' });
      const ip = String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || 'unknown').split(',')[0].trim();
      const rl = 'rl:' + ip + ':' + Math.floor(Date.now() / 60000);
      const [n] = await redis([['INCR', rl], ['EXPIRE', rl, 60]]);
      if (n > PER_MIN) return res.status(429).json({ error: 'slow down' });
      const [changed] = await redis([['ZADD', 'scores:' + game, 'GT', 'CH', score, name], ['ZREMRANGEBYRANK', 'scores:' + game, 0, -(KEEP + 1)]]);
      if (changed) await redis([['HSET', 'at:' + game, name, Date.now()]]);
      return res.status(200).json({ ok: true, best: !!changed });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    return res.status(502).json({ error: 'scores backend failed' });
  }
};
