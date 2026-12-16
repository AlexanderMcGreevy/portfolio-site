import { tools, makeTool } from './tools.js';

export function mountPointer(canvas, trial) {
  const pointer = document.createElement('div');
  pointer.className = 'tool-pointer';
  pointer.hidden = true;
  document.body.append(pointer);

  let selected, current, latest;
  function choose(tool) {
    selected = tool;
    current = makeTool(tool);
    pointer.replaceChildren(current.root);
  }
  choose(tools.find(t => t.id === trial) || tools[0]);
  // Only the comparison page's ?tools links opt into the other tools.
  if (trial !== null) {
    import('./trial.js').then(({ mountTray }) => mountTray(selected, choose));
  }

  function move(e) {
    if (e.pointerType === 'touch') return hide();
    if (pointer.hidden) {
      pointer.hidden = false;
      canvas.classList.add('has-tool');
    }
    pointer.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)';
    if (latest && Math.hypot(latest.x - e.clientX, latest.y - e.clientY) > 12) {
      current.root.hidden = false;
      latest = null;
    }
  }
  function hide() {
    pointer.hidden = true;
    canvas.classList.remove('has-tool');
  }
  canvas.addEventListener('pointerenter', move);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerleave', hide);

  function swing(event, contact) {
    // Anchor each swing to its click even if the pointer moves before impact.
    const x = event.clientX, y = event.clientY;
    const strike = makeTool(selected);
    strike.root.classList.add('swing');
    strike.root.style.left = x + 'px';
    strike.root.style.top = y + 'px';
    document.body.append(strike.root);
    // Hide overlapping swings without dropping rapid clicks.
    if (latest) latest.root.style.visibility = 'hidden';
    const active = { x, y, root: strike.root };
    latest = active;
    current.root.hidden = true;
    strike.swing(contact, () => {
      strike.root.remove();
      if (latest !== active) return;
      latest = null;
      current.root.hidden = false;
    });
  }

  function dispose() {
    canvas.removeEventListener('pointerenter', move);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerleave', hide);
    hide();
    pointer.remove();
  }
  return { swing, dispose };
}
