// All measurements are in a 64 px drawing. Each drawing's (0, 0) is
// the point on the stone. The hammer rotates around the end of its grip.
export const tools = [
  { id: 'hammer', name: 'Club hammer', material: 'Steel / walnut', rest: -28, lift: -6, hit: -45, ms: 114 },
  { id: 'bell', name: 'Bell mallet', material: 'Brass / ebony', rest: -31, lift: -15, hit: -45, ms: 94 },
  { id: 'claw', name: 'Claw chisel', material: 'Steel / cord', ms: 66 },
  { id: 'pair', name: 'Hammer & chisel', material: 'Steel / oak', rest: -39, lift: -17, hit: -61, ms: 105 },
];

const turn = a => 'rotate(' + a + 'deg)';
const slide = n => 'translateY(' + n + 'px)';

export function makeTool(tool) {
  const root = document.createElement('span');
  root.className = 'implement ' + tool.id;
  root.setAttribute('aria-hidden', 'true');
  const part = (file, style) => {
    const image = new Image(64, 64);
    image.src = new URL(file + '.svg', import.meta.url);
    image.alt = '';
    image.draggable = false;
    Object.assign(image.style, style);
    root.append(image);
    return image;
  };
  const paired = tool.id === 'pair';
  let blade, striker;
  if (paired || tool.id === 'claw') {
    blade = part(paired ? 'flat' : 'claw', {
      left: '-32px', top: '-61px', transformOrigin: '32px 61px',
      rotate: paired ? '29deg' : '39deg', transform: slide(paired ? 0 : -5)
    });
  }
  if (tool.hit) {
    // The face is 20 px left and 42 px up from the grip. For the pair,
    // aim it at the chisel cap, 57 px along the shaft from the blade.
    const a = tool.hit * Math.PI / 180, shaft = 29 * Math.PI / 180;
    const scale = paired ? .65 : 1;
    const x = scale * (20 * Math.cos(a) - 42 * Math.sin(a)) + (paired ? 57 * Math.sin(shaft) : 0);
    const y = scale * (20 * Math.sin(a) + 42 * Math.cos(a)) - (paired ? 57 * Math.cos(shaft) : 0);
    striker = part(tool.id === 'bell' ? 'bell' : 'hammer', {
      left: x - 24 + 'px', top: y - 54 + 'px', transformOrigin: '24px 54px',
      scale: String(scale), transform: turn(tool.rest)
    });
  }

  // Animate only the small image. The fracture and its sound share a
  // single contact event, independent of the WebGL frame rate.
  function swing(contact, done = () => {}, speed = 1) {
    const driver = striker || blade;
    const pose = striker ? turn : slide;
    const { rest = -5, lift = -17, hit = 0, ms } = tool;
    const animation = driver.animate([
      { transform: pose(rest), easing: 'ease-out' },
      { transform: pose(lift), offset: .35, easing: 'cubic-bezier(.48,0,.83,.53)' },
      { transform: pose(hit) }
    ], { duration: ms * speed, fill: 'forwards' });
    animation.onfinish = () => {
      contact();
      animation.cancel();
      if (paired) blade.animate({ transform: [slide(0), slide(2), slide(-1), slide(0)] }, 125 * speed);
      const recoil = driver.animate([
        { transform: pose(hit), offset: 0 },
        { transform: pose(hit), offset: .12, easing: 'ease-out' },
        { transform: pose(rest + (rest - hit) * .35), offset: .63, easing: 'ease-in-out' },
        { transform: pose(rest) }
      ], 170 * speed);
      recoil.onfinish = done;
    };
  }
  return { root, swing };
}
