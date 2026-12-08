(() => {
  'use strict';

  const width = 600, height = 630;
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
  let won = false, fallen = false, frameId = 0, lastTime = 0, fallSpeed = 0, frameScale = 1;
  const pose = { ...stance(grips), ends: grips.map(hold => ({ x: hold.x, y: hold.y })) };

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function joint(body, index) {
    return { x: body.x + limbs[index].x, y: body.y + limbs[index].y };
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
    // Project the resting hips back into each planted limb's reach.
    for (let pass = 0; pass < 8; pass++) {
      grabbed.forEach((hold, index) => {
        if (!hold) return;
        const base = joint(center, index);
        const length = distance(base, hold);
        const reach = limbs[index].reach - 2;
        if (length > reach) {
          const excess = (length - reach) / length;
          center.x += (hold.x - base.x) * excess;
          center.y += (hold.y - base.y) * excess;
        }
      });
    }
    center.y = Math.min(center.y, 559);
    return center;
  }

  function canGrab(hold, body) {
    if (!!hold.foot !== (selected >= 2) || hold === grips[selected]) return false;
    if (!hold.finish && grips.includes(hold)) return false;
    const base = joint(body, selected);
    const matching = hold.finish && grips.includes(hold);
    if (distance(base, hold) > limbs[selected].reach + (matching ? 22 : 0)) return false;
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

  function updateReach() {
    const body = stance(grips);
    reachable = new Set(won || fallen ? [] : route.filter(hold => canGrab(hold, body)));
    for (const hold of route) {
      const available = reachable.has(hold);
      hold.button.tabIndex = available ? 0 : -1;
      hold.button.setAttribute('aria-disabled', String(!available));
    }
    releaseButton.disabled = won || fallen || !grips[selected];
    draw();
  }

  function select(index, announce = true) {
    if (won || fallen) return;
    selected = index;
    buttons.forEach((button, id) => button.setAttribute('aria-pressed', String(id === index)));
    updateReach();
    if (announce) {
      status.textContent = limbs[index].name + (reachable.size ? ' selected. Aim for a highlighted hold.' : ' selected. Move another limb to get within reach.');
    }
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
      if (!won && !fallen) status.textContent = 'Out of reach. Try a highlighted hold or move a foot.';
      draw();
      return;
    }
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

  function release() {
    if (releaseButton.disabled) return;
    grips[selected] = null;
    fallen = !grips[0] && !grips[1];
    if (fallen) {
      grips.fill(null);
      status.textContent = 'Back on the mat. Reset to try again.';
      document.getElementById('reset').focus({ preventScroll: true });
    } else {
      status.textContent = limbs[selected].name + ' released. Grab another hold when you’re ready.';
    }
    updateReach();
    animate();
  }

  function reset(focusControls = false) {
    grips = [...start];
    won = fallen = false;
    fallSpeed = 0;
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
    if (!won && !fallen) draw();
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
  backdrop.width = width * 2;
  backdrop.height = height * 2;
  const paint = backdrop.getContext('2d');
  paint.scale(2, 2);
  drawWall(paint);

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
    if (hold) return { x: hold.x, y: hold.y };
    const base = joint(body, index);
    const side = index % 2 ? 1 : -1;
    return { x: base.x + side * (fallen ? 36 : 27), y: base.y + (index < 2 ? 47 : fallen ? 27 : 91) };
  }

  function bend(base, end, sign, max) {
    const dx = end.x - base.x, dy = end.y - base.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    const offset = Math.min(36, Math.sqrt(Math.max(0, (max / 2) ** 2 - (length / 2) ** 2)));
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
    const torso = [[x-27,y-46],[x+24,y-47],[x+19,y-22],[x+16,y+6],[x-17,y+8],[x-24,y-20]];
    polygon(ctx,torso,'#2f2b26');
    polygon(ctx,torso.map(([a,b])=>[x+(a-x)*.87,y+(b-y)*.91]),'#e8e1bb');
    polygon(ctx,[[x-12,y-41],[x+19,y-42],[x+16,y-12],[x-4,y-10]],'#f9efc8');
    line(ctx,[{x:x-11,y:y-17},{x:x+10,y:y-18}],'#66857c',3);

    ctx.save();
    ctx.translate(x, y);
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
    context.setTransform(frameScale, 0, 0, frameScale, 0, 0);
    context.drawImage(backdrop, 0, 0, width, height);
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
  }

  function animate(now) {
    if (now === undefined) {
      if (!frameId) frameId = requestAnimationFrame(animate);
      return;
    }
    frameId = 0;
    const dt = lastTime ? Math.min(.04,(now-lastTime)/1000) : .016;
    const goal = stance(grips);
    const ease = reduced.matches ? 1 : 1 - Math.exp(-14 * dt);
    if (fallen && !reduced.matches) {
      fallSpeed += 1460 * dt;
      pose.y = Math.min(goal.y, pose.y + fallSpeed * dt);
    } else {
      pose.y += (goal.y-pose.y) * ease;
    }
    pose.x += (goal.x-pose.x) * ease;
    let moving = distance(pose,goal) > .3;
    pose.ends.forEach((end,index) => {
      const next = restingEnd(pose,grips[index],index);
      end.x += (next.x-end.x) * ease;
      end.y += (next.y-end.y) * ease;
      moving ||= distance(end,next) > .3;
    });
    draw();
    lastTime = moving ? now : 0;
    if (moving) frameId = requestAnimationFrame(animate);
  }

  function resize() {
    frameScale = Math.min(2,Math.max(1,wall.clientWidth / width * devicePixelRatio));
    scene.width = Math.round(width * frameScale);
    scene.height = Math.round(height * frameScale);
    draw();
  }

  new ResizeObserver(resize).observe(wall);
  renderProjects();
  updateReach();
  resize();
})();
