// Leaderboard for the bust games. Local (this browser) by default.
// To make it global, point it at a scores API: set window.BUST_SCORES_URL before loading a game, or add ?scores=<url>.
// The API it expects:  GET  <url>?game=<id>          -> [{ name, score, at }]  (best first)
//                      POST <url>  { game, name, score } -> 200
const API = new URLSearchParams(location.search).get('scores') || window.BUST_SCORES_URL || null;
const KEY = g => 'bust-board-' + g;
const clean = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || '???';

function localTop(game) { try { return JSON.parse(localStorage.getItem(KEY(game)) || '[]'); } catch { return []; } }
function localSave(game, list) { try { localStorage.setItem(KEY(game), JSON.stringify(list.slice(0, 50))); } catch { } }

export const isGlobal = () => !!API;
export async function top(game, n = 10) {
  if (API) { try { const r = await fetch(`${API}?game=${encodeURIComponent(game)}`); if (r.ok) return (await r.json()).slice(0, n); } catch { } }
  return localTop(game).slice(0, n);
}
export async function submit(game, name, score) {
  const entry = { name: clean(name), score: Math.floor(score), at: Date.now() };
  const list = localTop(game); list.push(entry); list.sort((a, b) => b.score - a.score); localSave(game, list);
  if (API) { try { await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ game, name: entry.name, score: entry.score }) }); } catch { } }
  return entry;
}
export async function qualifies(game, score, n = 10) { const t = await top(game, n); return score > 0 && (t.length < n || score > t[t.length - 1].score); }
export function lastInitials() { try { return localStorage.getItem('bust-initials') || ''; } catch { return ''; } }
export function rememberInitials(s) { try { localStorage.setItem('bust-initials', clean(s)); } catch { } }
export { clean };
