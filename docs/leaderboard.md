# BlockHead arcade leaderboard

PINHEAD (pinball), HEAD·INKO (plinko) and Bust Bowling each have one global board per game. Names are up to 8 letters or digits. A score that makes the top 50 asks for a name, and the end-of-game card shows the top 10. The in-scene "HIGH SCORES" board in the basement cycles through all three (top 5 each, pausing while you point at it); clicking it opens each game's top 50 in a scrolling list (`bust/arcade/board-view.js`).

- **API:** `api/scores.js` is one Vercel serverless function that works with any Redis. It has no packages and no `package.json`. It looks for the connection in this order:
  1. `REDIS_URL`, or any `*_REDIS_URL` that starts with `redis://` or `rediss://`. This is what Vercel's **Redis** store injects. The function talks to it with a small RESP client built on Node's `net` and `tls`.
  2. Upstash's REST API through `fetch`, using `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, or `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
- **Client:** `bust/arcade/leaderboard.js`. Each arcade page sets `window.BUST_SCORES_URL = '/api/scores'`.
- **No backend:** the function answers 503 and the boards quietly fall back to this browser's own scores. The site works with or without a backend.

## Turn it on (about 2 minutes, free tier)

1. In the Vercel dashboard, open this project and go to **Storage**. Connect a Redis database (free plan) to this project for Production and Preview. Either kind works:
   - **Redis:** adds `REDIS_URL`.
   - **Upstash for Redis:** adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
2. **Redeploy** (Deployments → ⋯ → Redeploy), so the function picks up the new env vars.
3. Check it: `https://<your-domain>/api/scores?game=pinball` should return `[]`, not `{"error":"no scores backend"}`. After a game, the board footer says **top 10 · world** instead of **top 10 · this browser**.

Make sure the branch is deployed first. Preview deployments of `leaderboard-api` work too, as long as the store is connected to the Preview environment.

## Contract

| Call | Result |
|---|---|
| `GET /api/scores?game=pinball` | `[{ name, score, at }]`, best first, top 10. Cached 10 s at the edge (`s-maxage=10`). |
| `GET /api/scores?game=pinball&n=50` | The same, top `n` (1–50). The arcade's full-screen board asks for 50. |
| `POST /api/scores` with `{ game, name, score }` | `200 { ok, best }` |
| No env vars | `503`, so the client stays local |
| Unknown game, score not a positive whole number, or empty name | `400` |
| More than 10 POSTs a minute from one IP | `429` |
| Redis error | `502` |

**Storage:**

- `scores:<game>` is a sorted set. The member is the player's name (up to 8 letters or digits), added with `ZADD GT`, so each name keeps only its best score. The set is trimmed to the top 100.
- `at:<game>` is a hash from name to the time that best score was set.
- `rl:<ip>:<minute>` holds the rate-limit counters, which expire after 60 s.

## Cheap anti-cheat (it's a portfolio toy, not a bank)

- **Allowed games:** `pinball`, `plinko` and `bowl`.
- **Scores:** any positive whole number. There are no per-game caps.
- **Initials:** cleaned to `[A-Z0-9]{1,3}` on the server, and cleaned again in the client before they're drawn.
- **Rate limit:** 10 POSTs a minute per IP.

Anyone who reads the source can still post a believable fake score. To wipe a game's board, delete `scores:<game>` and `at:<game>` in the Upstash data browser.
