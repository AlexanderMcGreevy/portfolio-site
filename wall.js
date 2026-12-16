(() => {
  'use strict';

  const width = 600, height = 630;
  const hangLimit = 1.4;
  const limbs = [
    { name: 'Left hand', x: -25, y: -41, reach: 150 },
    { name: 'Right hand', x: 25, y: -41, reach: 150 },
    { name: 'Left foot', x: -14, y: 2, reach: 132 },
    { name: 'Right foot', x: 14, y: 2, reach: 132 }
  ];
  const route = [
    { id: 'left-step', x: 221, y: 551, foot: true, label: 'Left starting foothold' },
    { id: 'right-step', x: 333, y: 546, foot: true, label: 'Right starting foothold' },
    { id: 'left-start', x: 237, y: 464, label: 'Left starting handhold' },
    { id: 'right-start', x: 341, y: 459, label: 'Right starting handhold' },
    { id: 'privacy', x: 411, y: 384, project: 'obscurafy', label: 'Obscurafy project hold' },
    { id: 'inside-edge', x: 274, y: 475, foot: true, label: 'Inside foothold' },
    { id: 'sidepull', x: 265, y: 328, label: 'Left sidepull' },
    { id: 'side-step', x: 361, y: 421, foot: true, label: 'Right foothold' },
    { id: 'social', x: 381, y: 242, project: 'clast', label: 'Clast project hold' },
    { id: 'high-step', x: 222, y: 364, foot: true, label: 'High left foothold' },
    { id: 'ledge', x: 319, y: 215, label: 'Upper ledge' },
    { id: 'finish', x: 319, y: 150, finish: true, label: 'Finish hold' }
  ];
  const holdById = Object.fromEntries(route.map(hold => [hold.id, hold]));
  const start = ['left-start', 'right-start', 'left-step', 'right-step'].map(id => holdById[id]);
  const projectIds = route.flatMap(hold => hold.project ? [hold.project] : []);
  const projects = new Map(window.CONTENT.projects.map(project => [project.id, project]));
  const found = new Set();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  const scene = document.getElementById('scene');
  const context = scene.getContext('2d');
  const wall = document.getElementById('wall');
  const targets = document.getElementById('holds');
  const buttons = [...document.querySelectorAll('[data-limb]')];
  const finish = document.getElementById('finish');
  const again = document.getElementById('again');
  const status = document.getElementById('status');
  const releaseButton = document.getElementById('release');
  const projectList = document.getElementById('projects');
  const discoveryLink = document.getElementById('discovery-link');

  let grips = [...start], selected = 1, reachable = new Set(), aimed = null, pointer = null;
  let won = false, fallen = false, frameId = 0, lastTime = 0, frameScale = 1;
  let hangTime = 0, hangWarning = false;
  const moves = new Array(limbs.length).fill(null);
  const pose = {
    ...stance(grips), vx: 0, vy: 0, angle: 0, spin: 0,
    ends: grips.map(hold => ({ x: hold.x, y: hold.y, vx: 0, vy: 0 }))
  };

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function joint(body, index) {
    const { x, y } = limbs[index];
    const angle = body.angle || 0;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    return { x: body.x + x * cos - y * sin, y: body.y + x * sin + y * cos };
  }

  function projectToHolds(body, grabbed, passes, margin = 0) {
    for (let pass = 0; pass < passes; pass++) {
      grabbed.forEach((hold, index) => {
        if (!hold) return;
        const base = joint(body, index);
        const length = distance(base, hold);
        const reach = limbs[index].reach - margin;
        if (length > reach) {
          const excess = (length - reach) / length;
          body.x += (hold.x - base.x) * excess;
          body.y += (hold.y - base.y) * excess;
        }
      });
    }
  }

  function stance(grabbed) {
    const hands = grabbed.slice(0, 2).filter(Boolean);
    const feet = grabbed.slice(2).filter(Boolean);
    if (!hands.length) return { x: pose.x, y: 566 };
    const mean = (holds, key) => holds.reduce((sum, hold) => sum + hold[key], 0) / holds.length;
    const center = { x: mean(hands, 'x'), y: mean(hands, 'y') + 98 };
    if (feet.length) {
      center.x = center.x * .59 + mean(feet, 'x') * .41;
      center.y = center.y * .57 + (mean(feet, 'y') - 59) * .43;
    }
    projectToHolds(center, grabbed, 8, 2);
    center.y = Math.min(center.y, 559);
    return center;
  }

  function canGrab(hold, body) {
    if (!!hold.foot !== (selected >= 2) || hold === grips[selected]) return false;
    if (!hold.finish && grips.includes(hold)) return false;
    const base = joint(body, selected);
    const matching = hold.finish && grips.includes(hold);
    const reach = limbs[selected].reach + (matching ? 22 : 0);
    const stretch = distance(base, hold);
    if (stretch > reach) return false;
    // A stretched move needs a stable stance. Short moves stay available while swinging.
    if (!reduced.matches && stretch > reach * .83 && distance(joint(pose, selected), hold) > reach + 9) return false;
    const next = grips.map((grip, index) => index === selected ? hold : grip);
    const nextBody = stance(next);
    return next.every((grip, index) => !grip || distance(joint(nextBody, index), grip) <= limbs[index].reach + 4);
  }

  for (const hold of route) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'hold';
    button.style.left = hold.x / width * 100 + '%';
    button.style.top = hold.y / height * 100 + '%';
    button.setAttribute('aria-label', hold.label);
    button.dataset.hold = hold.id;
    button.addEventListener('click', event => {
      if (event.detail === 0) grab(hold);
    });
    button.addEventListener('focus', () => draw());
    button.addEventListener('blur', () => draw());
    targets.append(button);
    hold.button = button;
  }

  function updateReach(body = stance(grips)) {
    const next = new Set(won || fallen ? [] : route.filter(hold => canGrab(hold, body)));
    for (const hold of route) {
      const available = next.has(hold);
      if (hold.button.hasAttribute('aria-disabled') && available === reachable.has(hold)) continue;
      hold.button.tabIndex = available ? 0 : -1;
      hold.button.setAttribute('aria-disabled', String(!available));
    }
    reachable = next;
    releaseButton.disabled = won || fallen || !grips[selected];
  }

  function select(index, announce = true) {
    if (won || fallen) return;
    selected = index;
    buttons.forEach((button, id) => button.setAttribute('aria-pressed', String(id === index)));
    updateReach();
    if (announce) {
      status.textContent = limbs[index].name + (reachable.size ? ' selected. Aim for a highlighted hold.' : ' selected. Settle the swing or move another limb.');
    }
    draw();
  }

  function renderProjects() {
    const fragment = document.createDocumentFragment();
    for (const [index, id] of projectIds.entries()) {
      const project = projects.get(id);
      const article = document.createElement('article');
      const title = document.createElement('div');
      article.className = 'project';
      article.id = 'wall-project-' + id;
      title.className = 'project-title';
      const icon = project.shots?.find(shot => shot.kind === 'logo');
      if (found.has(id) && icon) {
        const image = document.createElement('img');
        image.src = icon.src;
        image.alt = '';
        title.append(image);
      } else {
        const marker = document.createElement('span');
        marker.className = 'project-marker';
        marker.textContent = String(index + 1).padStart(2, '0');
        marker.setAttribute('aria-hidden', 'true');
        title.append(marker);
      }
      title.append(project.title);
      article.append(title);
      if (found.has(id)) {
        const details = document.createElement('div');
        details.className = 'project-details';
        const shot = project.shots?.find(item => item.kind !== 'logo');
        if (shot) {
          const screenshot = document.createElement('img');
          screenshot.src = shot.src;
          screenshot.alt = shot.alt;
          details.append(screenshot);
        }
        const summary = document.createElement('p');
        summary.textContent = project.one;
        details.append(summary);
        const link = document.createElement('a');
        link.href = 'index.html#p-' + project.id;
        link.textContent = 'View project ↗';
        article.append(details, link);
      } else {
        const clue = document.createElement('p');
        clue.textContent = 'Grab its taped hold to reveal this project.';
        article.append(clue);
      }
      fragment.append(article);
    }
    projectList.replaceChildren(fragment);
    document.getElementById('project-count').textContent = found.size + ' / ' + projectIds.length;
  }

  function grab(hold) {
    if (!reachable.has(hold)) {
      if (!won && !fallen) status.textContent = 'Out of reach. Settle the swing or move a foot.';
      draw();
      return;
    }
    const end = pose.ends[selected];
    const length = distance(end, hold);
    moves[selected] = { x: end.x, y: end.y, elapsed: 0, duration: .13 + Math.min(length, 220) * .00065 };
    grips[selected] = hold;
    status.textContent = limbs[selected].name + ' placed on ' + hold.label.toLowerCase() + '.';
    if (hold.project && !found.has(hold.project)) {
      found.add(hold.project);
      renderProjects();
      status.textContent = projects.get(hold.project).title + ' discovered.';
      discoveryLink.href = '#wall-project-' + hold.project;
      discoveryLink.hidden = false;
    }
    if (hold.finish) {
      won = grips[0] === hold && grips[1] === hold;
      status.textContent = won ? 'You topped out!' : 'Match the finish with your other hand.';
      if (won) {
        finish.hidden = false;
        again.focus({ preventScroll: true });
      }
    }
    updateReach();
    animate();
  }

  function fall(message) {
    fallen = true;
    grips.fill(null);
    moves.fill(null);
    hangTime = 0;
    hangWarning = false;
    status.textContent = message;
    document.getElementById('reset').focus({ preventScroll: true });
  }

  function release() {
    if (releaseButton.disabled) return;
    grips[selected] = null;
    moves[selected] = null;
    if (!grips[0] && !grips[1]) {
      fall('Back on the mat. Reset to try again.');
    } else {
      status.textContent = limbs[selected].name + ' released. Grab another hold when you’re ready.';
    }
    updateReach();
    animate();
  }

  function reset(focusControls = false) {
    grips = [...start];
    won = fallen = false;
    moves.fill(null);
    hangTime = 0;
    hangWarning = false;
    Object.assign(pose, stance(grips), { vx: 0, vy: 0, angle: 0, spin: 0 });
    pose.ends.forEach((end, index) => Object.assign(end, { x: grips[index].x, y: grips[index].y, vx: 0, vy: 0 }));
    aimed = pointer = null;
    finish.hidden = true;
    select(1, false);
    status.textContent = 'Right hand selected. Try the highlighted hold.';
    if (focusControls) buttons[1].focus({ preventScroll: true });
    animate();
  }

  buttons.forEach((button, index) => {
    button.addEventListener('pointerdown', event => {
      if (event.pointerType === 'touch') select(index);
    });
    button.addEventListener('click', () => select(index));
  });
  releaseButton.addEventListener('click', release);
  document.getElementById('reset').addEventListener('click', () => reset());
  again.addEventListener('click', () => reset(true));

  function wallPoint(event) {
    const rect = wall.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width * width, y: (event.clientY - rect.top) / rect.height * height };
  }

  function nearestHold(point) {
    const rect = wall.getBoundingClientRect();
    let closest = null, best = 26;
    for (const hold of route) {
      const d = Math.hypot((point.x - hold.x) * rect.width / width, (point.y - hold.y) * rect.height / height);
      if (d < best && reachable.has(hold)) { best = d; closest = hold; }
    }
    return closest;
  }

  /* pointermove can fire faster than the screen refreshes: draw once per frame, and leave it to animate() when it's running */
  let drawQ = 0;
  const queueDraw = () => { if (!drawQ && !frameId) drawQ = requestAnimationFrame(() => { drawQ = 0; if (!frameId) draw(); }); };
  wall.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || won || fallen) return;
    pointer = event.pointerId;
    wall.setPointerCapture(pointer);
    aimed = wallPoint(event);
    draw();
  });
  wall.addEventListener('pointermove', event => {
    if (pointer !== event.pointerId && event.pointerType !== 'mouse') return;
    aimed = wallPoint(event);
    if (!won && !fallen) queueDraw();
  });
  wall.addEventListener('pointerup', event => {
    if (event.pointerId !== pointer) return;
    const hold = nearestHold(wallPoint(event));
    pointer = aimed = null;
    grab(hold);
  });
  wall.addEventListener('lostpointercapture', () => {
    pointer = aimed = null;
    draw();
  });
  wall.addEventListener('pointerleave', () => {
    if (pointer === null) { aimed = null; draw(); }
  });

  const limbKeys = { q: 0, w: 1, a: 2, s: 3 };
  let heldKey = null;
  document.addEventListener('keydown', event => {
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || won || fallen) return;
    if (event.target.matches('a, input, textarea, select, [contenteditable]')) return;
    const key = event.key.toLowerCase();
    if (Object.hasOwn(limbKeys, key)) {
      event.preventDefault();
      heldKey = key;
      select(limbKeys[key]);
    } else if (key === 'x') {
      event.preventDefault();
      release();
    }
  });
  document.addEventListener('keyup', event => {
    if (event.key.toLowerCase() !== heldKey) return;
    heldKey = null;
    if (aimed && pointer === null) {
      const hold = nearestHold(aimed);
      if (hold) grab(hold);
    }
  });
  window.addEventListener('blur', () => { heldKey = null; });
  document.querySelector('.game').addEventListener('keydown', event => {
    const direction = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
    if (!direction || !reachable.size || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const choices = [...reachable];
    const index = choices.findIndex(hold => hold.button === document.activeElement);
    const next = index < 0 ? 0 : (index + direction + choices.length) % choices.length;
    choices[next].button.focus({ preventScroll: true });
  });

  const backdrop = document.createElement('canvas');
  function line(ctx, points, color, size) {
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.stroke();
  }

  function polygon(ctx, points, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fill();
  }

  function drawGrip(ctx, x, y, radius, color, variant) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(variant * 2.4) * .42);
    const shape = [[-1,.18],[-.75,-.53],[-.23,-.67],[.55,-.42],[.98,-.02],[.62,.57],[-.31,.56]];
    const points = shape.map(([a, b]) => [a * radius, b * radius]);
    polygon(ctx, points.map(([a,b]) => [a + 2,b + 4]), '#29221fa0');
    polygon(ctx, points, color);
    polygon(ctx, [[-.72 * radius, -.43 * radius], [-.19 * radius, -.64 * radius], [.57 * radius, -.4 * radius], [.1 * radius, -.16 * radius], [-.58 * radius, -.09 * radius]], '#ffffff47');
    polygon(ctx, [[-.93 * radius, .16 * radius], [-.31 * radius, .53 * radius], [.6 * radius, .55 * radius], [.9 * radius, .03 * radius], [.35 * radius, .18 * radius]], '#261b234a');
    ctx.fillStyle = '#2d2b28';
    ctx.beginPath();
    ctx.arc(0, 0, radius > 14 ? 2.6 : 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawWall(ctx) {
    const wood = ctx.createLinearGradient(0, 0, 560, 610);
    wood.addColorStop(0, '#caa477');
    wood.addColorStop(.58, '#af805a');
    wood.addColorStop(1, '#9d6d4d');
    ctx.fillStyle = wood;
    ctx.fillRect(0, 0, width, height);
    polygon(ctx, [[0,0],[181,0],[221,193],[117,391],[0,428]], '#6648425e');
    polygon(ctx, [[600,0],[488,0],[445,204],[499,397],[600,447]], '#4a384353');
    polygon(ctx, [[181,0],[488,0],[445,204],[221,193]], '#f6d9a951');
    polygon(ctx, [[221,193],[445,204],[499,397],[117,391]], '#ecc18a28');
    polygon(ctx, [[0,428],[117,391],[499,397],[600,447],[600,582],[0,582]], '#4f34252d');

    let seed = 43077;
    const random = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 3900; i++) {
      const x = random() * width, y = random() * 590;
      ctx.fillStyle = random() > .5 ? '#fbe7bc25' : '#4a2d2223';
      ctx.fillRect(x, y, .3 + random(), 1 + random() * 10);
    }
    for (let row = 27; row < 580; row += 36) {
      for (let col = 29; col < width; col += 36) {
        const x = col + (row % 2 ? 0 : 18);
        ctx.fillStyle = '#eabf9169'; ctx.fillRect(x, row + 1, 3, 2);
        ctx.fillStyle = '#573b33a8'; ctx.fillRect(x, row, 2, 2);
      }
    }
    const seams = [
      [{x:181,y:0},{x:221,y:193},{x:117,y:391},{x:81,y:582}],
      [{x:488,y:0},{x:445,y:204},{x:499,y:397},{x:530,y:582}],
      [{x:0,y:147},{x:221,y:193},{x:445,y:204},{x:600,y:157}],
      [{x:0,y:428},{x:117,y:391},{x:499,y:397},{x:600,y:447}]
    ];
    seams.forEach(points => line(ctx,points,'#35261d73',1.4));

    const extras = [[70,95],[116,184],[80,280],[145,356],[93,455],[115,531],[167,117],[208,266],[168,291],[121,61],[259,64],[387,83],[455,132],[519,102],[535,199],[479,269],[550,305],[459,369],[553,417],[494,485],[537,550],[441,520],[196,512],[176,445],[301,286],[414,307],[241,196],[489,67],[347,71],[94,370],[165,225]];
    const colors = ['#79728d','#718681','#bf9c61','#a66e6d'];
    extras.forEach(([x,y],i) => drawGrip(ctx,x,y,7 + (i * 17 % 13),colors[i % colors.length],i));
    for (const [index, hold] of route.entries()) {
      const r = hold.foot ? 9 : hold.finish ? 27 : hold.project ? 19 : 15;
      ctx.save();
      ctx.translate(hold.x, hold.y);
      if (hold.finish || hold.project || hold.id.endsWith('start')) {
        ctx.rotate(hold.project ? -.14 : -.08);
        const tape = hold.finish ? 'TOP' : hold.project === 'obscurafy' ? '01' : hold.project ? '02' : 'START';
        ctx.font = 'bold 11px monospace';
        const w = hold.finish || hold.id.endsWith('start') ? 43 : 25;
        const top = hold.finish ? -35 : hold.project ? -33 : 12;
        ctx.fillStyle = hold.project ? '#f1b3ee' : '#f8ecbe';
        ctx.fillRect(-w / 2, top, w, 16);
        ctx.fillStyle = '#2a2525';
        ctx.textAlign = 'center';
        ctx.fillText(tape, 0, top + 12);
      }
      ctx.restore();
      drawGrip(ctx,hold.x,hold.y,r,hold.project ? '#e99be1' : '#f89560',index + 1);
    }

    const mat = ctx.createLinearGradient(0, 575, 0, 630);
    mat.addColorStop(0,'#404844');
    mat.addColorStop(1,'#29312e');
    polygon(ctx, [[0,582],[600,582],[600,630],[0,630]], mat);
    line(ctx,[{x:0,y:584},{x:600,y:584}],'#74776a',3);
    for (const x of [162, 358, 524]) line(ctx,[{x,y:586},{x:x-32,y:630}],'#1e2422',2);
  }

  function restingEnd(body, hold, index) {
    if (hold) return hold;
    const base = joint(body, index);
    const side = index % 2 ? 1 : -1;
    const trail = Math.max(-24, Math.min(24, body.vx * .075));
    return {
      x: base.x + side * (fallen ? 36 : index < 2 ? 24 : 12) - trail,
      y: base.y + (index < 2 ? 54 : fallen ? 27 : 105)
    };
  }

  function bend(base, end, sign, max) {
    const dx = end.x - base.x, dy = end.y - base.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    const offset = Math.min(max * .32, Math.sqrt(Math.max(0, (max / 2) ** 2 - (length / 2) ** 2)));
    return { x: (base.x + end.x) / 2 - dy / length * offset * sign, y: (base.y + end.y) / 2 + dx / length * offset * sign };
  }

  function drawClimber(ctx) {
    const { x, y } = pose;
    ctx.fillStyle = '#30262445';
    ctx.beginPath(); ctx.ellipse(x + 11, Math.min(603,y + 55), 36, 12, -.06, 0, Math.PI * 2); ctx.fill();
    for (const index of [2, 3, 0, 1]) {
      const base = joint(pose, index), end = pose.ends[index];
      const elbow = bend(base, end, (index % 2 ? 1 : -1) * (index < 2 ? -1 : 1), limbs[index].reach);
      const points = [base, elbow, end];
      const active = index === selected && !fallen && !won;
      line(ctx, points, '#2c2724', index < 2 ? 19 : 21);
      line(ctx, points, index < 2 ? '#cf9c7a' : '#414b4a', index < 2 ? 13 : 15);
      if (index >= 2) line(ctx, [end,{ x:end.x + (index === 2 ? -10 : 10), y:end.y + 1 }], '#272923', 12);
      if (active) {
        ctx.strokeStyle = '#e3f88b'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(end.x,end.y,12,0,Math.PI * 2); ctx.stroke();
      }
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(pose.angle);
    const torso = [[-27,-46],[24,-47],[19,-22],[16,6],[-17,8],[-24,-20]];
    polygon(ctx,torso,'#2f2b26');
    polygon(ctx,torso.map(([a,b])=>[a*.87,b*.91]),'#e8e1bb');
    polygon(ctx,[[-12,-41],[19,-42],[16,-12],[-4,-10]],'#f9efc8');
    line(ctx,[{x:-11,y:-17},{x:10,y:-18}],'#66857c',3);

    // The head faces the wall: neck, ears, and a swept-back, tapered haircut.
    polygon(ctx,[[-8,-56],[8,-55],[9,-46],[4,-43],[-6,-44],[-9,-48]],'#aa7657');
    ctx.fillStyle = '#322a25';
    ctx.beginPath();
    ctx.moveTo(-16,-59);
    ctx.bezierCurveTo(-21,-70,-13,-79,-4,-80);
    ctx.bezierCurveTo(6,-83,17,-76,18,-66);
    ctx.bezierCurveTo(18,-54,12,-49,2,-48);
    ctx.bezierCurveTo(-9,-48,-15,-53,-16,-59);
    ctx.fill();
    ctx.fillStyle = '#cf9c7a';
    ctx.beginPath();
    ctx.ellipse(-14,-58,4,6,-.23,0,Math.PI*2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(14,-58,4,5,.28,0,Math.PI*2);
    ctx.fill();
    ctx.fillStyle = '#94704c';
    ctx.beginPath();
    ctx.moveTo(-13,-59);
    ctx.bezierCurveTo(-18,-68,-11,-77,-3,-78);
    ctx.bezierCurveTo(7,-80,15,-73,15,-65);
    ctx.bezierCurveTo(15,-59,10,-56,9,-53);
    ctx.lineTo(4,-51);
    ctx.bezierCurveTo(1,-52,-1,-54,-4,-54);
    ctx.bezierCurveTo(-9,-54,-11,-55,-13,-59);
    ctx.fill();
    ctx.fillStyle = '#bb9565';
    ctx.beginPath();
    ctx.moveTo(-14,-66);
    ctx.bezierCurveTo(-14,-75,-5,-80,3,-77);
    ctx.bezierCurveTo(9,-76,13,-72,14,-67);
    ctx.bezierCurveTo(5,-73,-5,-67,-12,-62);
    ctx.closePath();
    ctx.fill();
    line(ctx,[{x:-11,y:-67},{x:-5,y:-73},{x:2,y:-75},{x:7,y:-74}],'#dac096',1.5);
    line(ctx,[{x:-7,y:-63},{x:1,y:-68},{x:9,y:-69}],'#a17a50',1.6);
    line(ctx,[{x:-10,y:-60},{x:-5,y:-64},{x:0,y:-65}],'#b18b5e',1);
    line(ctx,[{x:5,y:-56},{x:10,y:-59},{x:12,y:-63}],'#7f5c3d',1.2);
    ctx.restore();
  }

  function draw() {
    context.resetTransform();
    context.drawImage(backdrop, 0, 0);
    context.setTransform(frameScale, 0, 0, frameScale, 0, 0);
    const hover = aimed ? nearestHold(aimed) : null;
    for (const hold of reachable) {
      context.strokeStyle = hold === hover || hold.button === document.activeElement ? '#faffb7' : '#e0f68a';
      context.lineWidth = hold === hover ? 4 : 2;
      context.beginPath(); context.arc(hold.x,hold.y,hold.finish ? 34 : hold.foot ? 16 : 24,0,Math.PI * 2); context.stroke();
    }
    if (aimed && pointer !== null && !won && !fallen) {
      const endpoint = hover || aimed;
      context.save();
      context.setLineDash([4, 5]);
      line(context,[joint(pose,selected),endpoint],hover ? '#ebff9d' : '#f8e8cc9c',2);
      context.restore();
    }
    drawClimber(context);
    if (hangTime > 0) {
      const hand = grips[0] || grips[1];
      context.strokeStyle = '#ffad7e';
      context.lineWidth = 3;
      context.beginPath();
      context.arc(hand.x, hand.y, 19, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - hangTime / hangLimit));
      context.stroke();
    }
  }

  function animate(now) {
    if (now === undefined) {
      if (!frameId) frameId = requestAnimationFrame(animate);
      return;
    }
    frameId = 0;
    const dt = lastTime ? Math.min(.04,(now-lastTime)/1000) : .016;
    const hanging = !won && !fallen && (!!grips[0] !== !!grips[1]) && !grips[2] && !grips[3];
    hangTime = hanging ? hangTime + dt : 0;
    if (!hanging) hangWarning = false;
    if (hangTime > .45 && !hangWarning) {
      status.textContent = 'Grip slipping. Get a foot back on or grab with your other hand.';
      hangWarning = true;
    }
    if (hangTime >= hangLimit) fall('Your grip slipped. Reset to try again.');

    const goal = stance(grips);
    const flex = !reduced.matches;
    const feet = Number(!!grips[2]) + Number(!!grips[3]);
    const support = grips.map((hold, index) => moves[index] ? null : hold);
    const braced = Number(!!support[2]) + Number(!!support[3]);
    let resting = goal;
    if (!flex) {
      Object.assign(pose, goal, { vx: 0, vy: 0, angle: 0, spin: 0 });
    } else if (fallen) {
      pose.vx *= Math.exp(-6 * dt);
      pose.vy += 1460 * dt;
      pose.x = Math.max(34, Math.min(width - 34, pose.x + pose.vx * dt));
      pose.y = Math.min(566, pose.y + pose.vy * dt);
      if (pose.y >= 566) pose.vx = pose.vy = 0;
      pose.angle *= Math.exp(-8 * dt);
    } else {
      const pivot = grips[0] && grips[1] ? (grips[0].x + grips[1].x) / 2 : (grips[0] || grips[1]).x;
      // A planted foot damps the swing. With no foot support the hips pendulum under the hands.
      const stiffness = 92 + 20 * braced;
      const damping = 9 + 3.5 * braced;
      for (let part = 0; part < 3; part++) {
        const step = dt / 3;
        const drag = Math.exp(-damping * step);
        const lean = Math.max(-.26, Math.min(.26, (pose.x - pivot) * .0027 + pose.vx * .0011));
        pose.spin = (pose.spin + (lean - pose.angle) * 104 * step) * drag;
        pose.angle += pose.spin * step;
        resting = { x: goal.x, y: goal.y + (feet - braced) * 4, angle: pose.angle };
        projectToHolds(resting, support, 5);
        pose.vx = (pose.vx + (resting.x - pose.x) * stiffness * step) * drag;
        pose.vy = (pose.vy + (resting.y - pose.y) * stiffness * step) * drag;
        const previousX = pose.x, previousY = pose.y;
        pose.x += pose.vx * step;
        pose.y += pose.vy * step;
        projectToHolds(pose, support, 3);
        pose.vx = (pose.x - previousX) / step;
        pose.vy = (pose.y - previousY) / step;
      }
    }

    let moving = distance(pose, resting) > .6 || Math.hypot(pose.vx, pose.vy) > 1.4 || Math.abs(pose.spin) > .025;
    pose.ends.forEach((end, index) => {
      const hold = grips[index];
      const move = moves[index];
      const next = restingEnd(pose, hold, index);
      if (flex && move) {
        move.elapsed += dt;
        const phase = Math.min(1, move.elapsed / move.duration);
        const progress = phase * phase * (3 - 2 * phase);
        const bow = Math.sin(Math.PI * phase);
        end.x = move.x + (next.x - move.x) * progress + (index % 2 ? 1 : -1) * bow * 11;
        end.y = move.y + (next.y - move.y) * progress - bow * (index < 2 ? 15 : 21);
        if (phase === 1) moves[index] = null;
      } else if (hold || !flex) {
        end.x = next.x;
        end.y = next.y;
        moves[index] = null;
      } else {
        const drag = Math.exp(-10 * dt);
        end.vx = (end.vx + (next.x - end.x) * 98 * dt) * drag;
        end.vy = (end.vy + (next.y - end.y) * 98 * dt) * drag;
        end.x += end.vx * dt;
        end.y += end.vy * dt;
      }
      if (flex && (moves[index] || !hold)) {
        const base = joint(pose, index);
        const length = distance(base, end), reach = limbs[index].reach;
        if (length > reach) {
          end.x = base.x + (end.x - base.x) * reach / length;
          end.y = base.y + (end.y - base.y) * reach / length;
        }
      }
      if (hold || !flex) end.vx = end.vy = 0;
      moving ||= !!moves[index] || distance(end, next) > .6 || Math.hypot(end.vx, end.vy) > 1.4;
    });
    moving ||= hangTime > 0;
    updateReach(goal);
    draw();
    lastTime = moving ? now : 0;
    if (moving) frameId = requestAnimationFrame(animate);
  }

  function resize() {
    const scale = Math.min(2, Math.max(1, wall.clientWidth / width * devicePixelRatio));
    if (backdrop.width === Math.round(width * scale) && backdrop.height === Math.round(height * scale)) return;
    frameScale = scale;
    scene.width = Math.round(width * frameScale);
    scene.height = Math.round(height * frameScale);
    backdrop.width = scene.width;
    backdrop.height = scene.height;
    const paint = backdrop.getContext('2d');
    paint.scale(frameScale, frameScale);
    drawWall(paint);
    draw();
  }

  new ResizeObserver(resize).observe(wall);
  renderProjects();
  updateReach();
  resize();
})();
