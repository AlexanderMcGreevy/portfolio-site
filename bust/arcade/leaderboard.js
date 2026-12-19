// Leaderboard for the bust games. Local (this browser) by default.
// To make it global, point it at a scores API: set window.BUST_SCORES_URL before loading a game, or add ?scores=<url>.
// The site's own API is api/scores.js (see docs/leaderboard.md). If it answers with an error (503 = no backend set up) the
// board quietly stays local for the rest of the page.
// The API it expects:  GET  <url>?game=<id>          -> [{ name, score, at }]  (best first)
//                      GET  <url>?game=<id>&n=50     -> the top 50 (the arcade's full-screen board; default is 10)
//                      POST <url>  { game, name, score } -> 200
const API = new URLSearchParams(location.search).get('scores') || window.BUST_SCORES_URL || null;
// the three boards, in the order the arcade's wall board cycles them (colour = each machine's neon)
export const GAMES = [{ id: 'pinball', title: 'PINHEAD', color: '#ff9ad8' }, { id: 'plinko', title: 'HEAD·INKO', color: '#7de9ff' }, { id: 'bowl', title: 'BUST BOWLING', color: '#ffb36b' }];
export const BOARD = 50; // places kept and shown on the full-screen board (the end-of-game card shows the top 10)
let live = null, fresh = false; /* live: null = not tried yet, false = the API failed once, so stay local for this page */
const KEY = g => 'bust-board-' + g;
export const NAME_MAX = 8; // letters/digits in a high-score name (api/scores.js trims to the same)
const clean = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, NAME_MAX) || '???';

function localTop(game) { try { return JSON.parse(localStorage.getItem(KEY(game)) || '[]'); } catch { return []; } }
function localSave(game, list) { try { localStorage.setItem(KEY(game), JSON.stringify(list.slice(0, BOARD))); } catch { } }

const tidy = list => list.map(e => ({ name: clean(e.name), score: Math.floor(+e.score) || 0, at: +e.at || 0 }));
export const isGlobal = () => !!API && live !== false;
export async function top(game, n = 10) {
  if (API && live !== false) {
    try { const r = await fetch(`${API}?game=${encodeURIComponent(game)}${n !== 10 ? '&n=' + n : ''}${fresh ? '&fresh=' + Date.now() : ''}`); /* fresh skips the 10 s edge cache right after you post */
      if (r.ok) { const j = await r.json(); if (Array.isArray(j)) { live = true; fresh = false; return tidy(j).slice(0, n); } } } catch { }
    live = false;
  }
  return localTop(game).slice(0, n);
}
export async function submit(game, name, score) {
  const entry = { name: clean(name), score: Math.floor(score), at: Date.now() };
  const list = localTop(game); list.push(entry); list.sort((a, b) => b.score - a.score); localSave(game, list);
  if (API && live !== false) { try { const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ game, name: entry.name, score: entry.score }) }); if (r.ok) fresh = true; else if (r.status >= 500 || r.status === 404) live = false; } catch { live = false; } }
  return entry;
}
export async function qualifies(game, score, n = BOARD) { const t = await top(game, n); return score > 0 && (t.length < n || score > t[t.length - 1].score); }
export function lastInitials() { try { return localStorage.getItem('bust-initials') || ''; } catch { return ''; } }
export function rememberInitials(s) { try { localStorage.setItem('bust-initials', clean(s)); } catch { } }
export { clean };

// The board on an end-of-game card: the top 10, and when the score you just saved (mine) landed below them, where it
// placed (names can make the top 50, but the card stays short). One fetch, so both come from the same list.
export async function boardHTML(game, mine) {
  const all = await top(game, BOARD);
  let at = mine ? all.findIndex(e => e.name === mine.name && e.score === mine.score) : -1;
  if (mine && at < 0) at = all.findIndex(e => e.name === mine.name); // the API keeps each name's best, which may be an older score
  const rows = all.slice(0, 10).map((e, i) => `<li><b>${String(i + 1).padStart(2, ' ')}.</b> ${e.name} <span>${e.score.toLocaleString()}</span></li>`).join('') || '<li>no scores yet</li>';
  const you = at >= 10 ? `<p>${all[at].name} is #${at + 1} of the top ${BOARD}</p>` : '';
  return `<ol class="board">${rows}</ol>${you}<p style="opacity:.5">top 10 · ${isGlobal() ? 'world' : 'this browser'}</p>`;
}

// The end-of-game card: asks for a name when the score makes the top 50 (the arcade's full board), then shows the top 10.
// card is kit.js's card() (passed in so this file stays free of three.js for the arcade room to import).
export async function endCard(game, score, card, { head, note = '', buttons = [] }) {
  const show = async mine => card(`${head}${note}${await boardHTML(game, mine)}`, buttons);
  if (!(await qualifies(game, score))) return show();
  let done = false;
  const save = async () => { if (done) return; done = true; const v = document.getElementById('ini')?.value || ''; rememberInitials(v); show(await submit(game, v, score)); };
  card(`${head}<p>high score! enter your name</p><input id="ini" maxlength="${NAME_MAX}" autocomplete="off" value="${lastInitials()}" style="font:700 34px Impact,monospace;width:8em;max-width:100%;text-align:center;text-transform:uppercase;letter-spacing:.1em;background:#111;color:#ff8a1a;border:2px solid #ff8a1a;border-radius:8px;padding:4px 0;margin:6px 0">`,
    [['save', save], ['skip', () => { done = true; show(); }]]);
  setTimeout(() => { const el = document.getElementById('ini'); if (!el) return; el.focus(); el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') save(); }); }, 100);
}
