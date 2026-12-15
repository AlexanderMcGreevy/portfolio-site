// Global high scores for the BlockHead arcade (lab/bust/game/leaderboard.js talks to this).
// GET  /api/scores?game=<id>        -> [{ name, score, at }]  best first, top 10
// POST /api/scores { game, name, score } -> 200
// Storage: Upstash Redis over its REST API. scores:<game> is a sorted set (member = initials, GT keeps each
// player's best), at:<game> is a hash of initials -> when that best was set. No env vars -> 503, and the
// games fall back to this browser's own scores.
const MAX = { pinball: 10000000, plinko: 200000, bowl: 150 }; /* allowlist + the most believable score per game */
const PER_MIN = 10, KEEP = 100;

async function redis(cmds) {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  const r = await fetch(url.replace(/\/$/, '') + '/pipeline', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(cmds) });
  if (!r.ok) throw new Error('redis ' + r.status);
  const out = await r.json();
  for (const x of out) if (x.error) throw new Error(x.error);
  return out.map(x => x.result);
}

module.exports = async function handler(req, res) {
  if (!(process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL) || !(process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN)) return res.status(503).json({ error: 'no scores backend' });
  try {
    if (req.method === 'GET') {
      const game = String(req.query.game || '');
      if (!MAX[game]) return res.status(400).json({ error: 'unknown game' });
      const [flat] = await redis([['ZREVRANGE', 'scores:' + game, 0, 9, 'WITHSCORES']]);
      const names = flat.filter((_, i) => i % 2 === 0);
      const [ats] = names.length ? await redis([['HMGET', 'at:' + game, ...names]]) : [[]];
      res.setHeader('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=30');
      return res.status(200).json(names.map((name, i) => ({ name, score: Number(flat[i * 2 + 1]), at: Number(ats[i]) || 0 })));
    }
    if (req.method === 'POST') {
      let b = req.body || {}; if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
      const game = String(b.game || ''), name = String(b.name || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3), score = Number(b.score);
      if (!MAX[game] || !name || !Number.isInteger(score) || score <= 0 || score > MAX[game]) return res.status(400).json({ error: 'bad score' });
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
