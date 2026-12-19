// The arcade's high score board, full screen: opens when you click the board on the basement's back wall.
// A tab per game, each game's top 50 in a scrolling list (the first 10 places always shown, dashes when empty), and
// whether that's the world's list or this browser's.
// Esc, the ×, or a click outside the panel closes it; ← → switch games. Markup and styles live in bust.html (#scores).
import { GAMES, BOARD, top, isGlobal } from './leaderboard.js';

export function mountBoardView(root = document.getElementById('scores')) {
  if (!root) return null;
  const panel = root.querySelector('.panel'), tabs = root.querySelector('[role=tablist]'), list = root.querySelector('ol'), foot = root.querySelector('.foot'), close = root.querySelector('.x');
  let open = false, game = GAMES[0].id, back = null, req = 0, hideT = 0;
  tabs.innerHTML = GAMES.map(g => `<button type="button" role="tab" data-board="${g.id}" style="--c:${g.color}">${g.title}</button>`).join('');
  const buttons = [...tabs.querySelectorAll('button')];

  async function render(id) {
    game = id; const n = ++req, g = GAMES.find(g => g.id === id);
    buttons.forEach(b => { const on = b.dataset.board === id; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
    root.style.setProperty('--c', g.color); list.setAttribute('aria-label', `${g.title} top ${BOARD}`); list.classList.add('dim');
    const rows = await top(id, BOARD).catch(() => []);
    if (n !== req) return; // a newer tab was picked while this one loaded
    // names are already cleaned to A-Z/0-9 by leaderboard.js
    list.innerHTML = Array.from({ length: Math.max(10, rows.length) }, (_, i) => { const e = rows[i];
      return e ? `<li><b>${i + 1}</b><span>${e.name}</span><em>${e.score.toLocaleString()}</em></li>`
        : `<li class="empty"><b>${i + 1}</b><span>---</span><em>${i === 0 ? 'be the first' : '—'}</em></li>`; }).join('');
    foot.textContent = `top ${BOARD} · ${isGlobal() ? 'world' : 'this browser'}`;
    list.scrollTop = 0; list.classList.remove('dim');
  }
  const step = d => { const i = GAMES.findIndex(g => g.id === game), next = GAMES[(i + d + GAMES.length) % GAMES.length].id; render(next); buttons.find(b => b.dataset.board === next)?.focus(); };

  // while open, every key belongs to the panel (so the arcade behind doesn't pick machines); Tab stays inside it
  function onKey(e) {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); hide(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); step(e.key === 'ArrowLeft' ? -1 : 1); }
    else if (e.key === 'Tab') {
      const f = [close, buttons.find(b => b.tabIndex === 0), list], i = f.indexOf(document.activeElement);
      e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  }

  // origin: where the board is on screen, so the panel grows out of it
  function openView(id, origin) {
    if (open) return; open = true; back = document.activeElement; clearTimeout(hideT);
    root.style.setProperty('--dx', origin ? `${origin.x - innerWidth / 2}px` : '0px');
    root.style.setProperty('--dy', origin ? `${origin.y - innerHeight / 2}px` : '0px');
    root.hidden = false; void root.offsetWidth; root.classList.add('on');
    addEventListener('keydown', onKey, true);
    render(GAMES.some(g => g.id === id) ? id : GAMES[0].id); close.focus({ preventScroll: true });
  }
  function hide() {
    if (!open) return; open = false; root.classList.remove('on');
    removeEventListener('keydown', onKey, true);
    hideT = setTimeout(() => { root.hidden = true; }, 300);
    back?.focus?.({ preventScroll: true });
  }

  close.addEventListener('click', hide);
  root.addEventListener('click', e => { if (!panel.contains(e.target)) hide(); });
  tabs.addEventListener('click', e => { const b = e.target.closest('button'); if (b) render(b.dataset.board); });
  return { open: openView, close: hide, get isOpen() { return open; } };
}
