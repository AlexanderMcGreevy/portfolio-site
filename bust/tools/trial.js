import { tools, makeTool } from './tools.js';

export function mountTools(canvas, initial) {
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = new URL('trial.css', import.meta.url);
  document.head.append(css);
  const tray = document.createElement('nav');
  tray.className = 'tool-tray';
  tray.setAttribute('aria-label', 'Carving tools');
  const pointer = document.createElement('div');
  pointer.className = 'tool-pointer';
  pointer.hidden = true;
  document.body.append(tray, pointer);

  let selected, current, latest;
  const buttons = tools.map((tool, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = tool.name;
    button.setAttribute('aria-keyshortcuts', i + 1);
    button.innerHTML = '<kbd>' + (i + 1) + '</kbd><span class="name">' + ['Hammer','Mallet','Claw','Pair'][i] + '</span>';
    button.append(makeTool(tool).root);
    button.onclick = () => choose(tool);
    tray.append(button);
    return button;
  });
  function choose(tool) {
    selected = tool;
    current = makeTool(tool);
    pointer.replaceChildren(current.root);
    buttons.forEach((btn, i) => btn.setAttribute('aria-pressed', tool === tools[i]));
  }
  choose(tools.find(t => t.id === initial) || tools[0]);
  window.addEventListener('keydown', e => {
    if (e.altKey || e.metaKey || e.ctrlKey || document.body.matches('.release,.arcade')) return;
    const tool = tools[Number(e.key) - 1];
    if (tool) choose(tool);
  });

  function move(e) {
    pointer.hidden = e.pointerType === 'touch';
    canvas.classList.toggle('has-tool', !pointer.hidden);
    if (pointer.hidden) return;
    pointer.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)';
    if (latest && Math.hypot(latest.x - e.clientX, latest.y - e.clientY) > 12) {
      current.root.hidden = false;
      latest = null;
    }
  }
  canvas.addEventListener('pointerenter', move);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerleave', () => { pointer.hidden = true; });

  return (event, contact) => {
    // Anchor each swing at the original click, even if the pointer moves
    // to another face before impact. Quick taps each get one strike.
    const x = event.clientX, y = event.clientY;
    const { root, swing } = makeTool(selected);
    root.classList.add('swing');
    root.style.cssText = 'position:fixed;z-index:4;left:' + x + 'px;top:' + y + 'px';
    if (selected.id === 'pair') root.style.scale = '.86';
    document.body.append(root);
    const active = { x, y };
    latest = active;
    current.root.hidden = true;
    swing(contact, () => {
      root.remove();
      if (latest !== active) return;
      latest = null;
      current.root.hidden = false;
    });
  };
}
