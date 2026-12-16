import { tools, makeTool } from './tools.js';

export function mountTray(initial, choose) {
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = new URL('trial.css', import.meta.url);
  document.head.append(css);
  const tray = document.createElement('nav');
  tray.className = 'tool-tray';
  tray.setAttribute('aria-label', 'Carving tools');
  document.body.append(tray);

  const buttons = tools.map((tool, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = tool.name;
    button.setAttribute('aria-keyshortcuts', i + 1);
    button.innerHTML = '<kbd>' + (i + 1) + '</kbd><span class="name">' + ['Hammer','Mallet','Claw','Pair'][i] + '</span>';
    button.append(makeTool(tool).root);
    button.onclick = () => select(tool);
    tray.append(button);
    return button;
  });
  function select(tool) {
    choose(tool);
    buttons.forEach((btn, i) => btn.setAttribute('aria-pressed', tool === tools[i]));
  }
  select(initial);
  window.addEventListener('keydown', e => {
    if (e.altKey || e.metaKey || e.ctrlKey || document.body.matches('.release,.arcade')) return;
    const tool = tools[Number(e.key) - 1];
    if (tool) select(tool);
  });
}
