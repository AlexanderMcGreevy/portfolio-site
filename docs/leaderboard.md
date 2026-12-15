# BlockHead arcade leaderboard

PINHEAD (pinball), HEAD·INKO (plinko) and Bust Bowling all share one global top-10 board per game. The in-scene "HIGH SCORES" board in the basement shows the PINHEAD list.

- **API:** `api/scores.js` is one Vercel serverless function that uses Upstash Redis through its REST API (plain `fetch`, so there are no packages and no `package.json`).
- **Client:** `lab/bust/game/leaderboard.js`. Each arcade page sets `window.BUST_SCORES_URL = '/api/scores'`.
- **No backend:** the function answers 503 and the boards quietly fall back to this browser's own scores. The site works with or without a backend.

## Turn it on (about 2 minutes, free tier)

1. In the Vercel dashboard, open this project and go to **Storage**. Choose **Create Database** (or **Connect Store**), pick **Upstash for Redis** from the Marketplace, take the **free** plan, and connect it to this project for all environments. This adds the `KV_REST_API_URL` and `KV_REST_API_TOKEN` env vars. The function also accepts `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` if you set those yourself from an Upstash console database.
2. **Redeploy** (Deployments → ⋯ → Redeploy), so the function picks up the new env vars.
3. Check it: `https://<your-domain>/api/scores?game=pinball` should return `[]`, not `{"error":"no scores backend"}`. After a game, the board footer says **top 10 · world** instead of **top 10 · this browser**.

Make sure the branch is deployed first. Preview deployments of `leaderboard-api` work too, as long as the store is connected to the Preview environment.

## Contract

| Call | Result |
|---|---|
| `GET /api/scores?game=pinball` | `[{ name, score, at }]`, best first, top 10. Cached 10 s at the edge (`s-maxage=10`). |
| `POST /api/scores` with `{ game, name, score }` | `200 { ok, best }` |
| No env vars | `503`, so the client stays local |
| Bad game, score or initials | `400` |
| More than 10 POSTs a minute from one IP | `429` |
| Redis error | `502` |

**Storage:**

- `scores:<game>` is a sorted set. The member is the initials, added with `ZADD GT`, so each set of initials keeps only its best score. The set is trimmed to the top 100.
- `at:<game>` is a hash from initials to the time that best score was set.
- `rl:<ip>:<minute>` holds the rate-limit counters, which expire after 60 s.

## Cheap anti-cheat (it's a portfolio toy, not a bank)

- **Allowed games:** `pinball`, `plinko` and `bowl`.
- **Score caps:** pinball 10,000,000, plinko 200,000, bowl 150. Five frames with no bonus balls tops out at 120. Change the caps in `MAX` at the top of `api/scores.js`.
- **Initials:** cleaned to `[A-Z0-9]{1,3}` on the server, and cleaned again in the client before they're drawn.
- **Rate limit:** 10 POSTs a minute per IP.

Anyone who reads the source can still post a believable fake score. To wipe a game's board, delete `scores:<game>` and `at:<game>` in the Upstash data browser.
