// What a mouse, fingers and keys do to him and to the camera.
//   tap         shoots
//   hold still  keeps firing
//   swipe       swings the knife, if it is quick and heads for him
//   drag        looks around him
//   pinch       zooms, and so does scrolling
const STILL = 14; // how many pixels a finger may slip and still count as holding still
const QUICK = 0.6; // pixels in a millisecond
const FAR = 30; // pixels before a quick move counts as a swipe
const SURE = 120; // milliseconds until a slow start can't become a swipe any more
const HOLD = 220,
  AGAIN = 0.095; // milliseconds until it keeps firing, and seconds between two shots

// `shoot` and `slice` take points on the screen, from -1 to 1.
export function genPointer({canvas, blade, monster, camera, operator, shoot, slice, putBack}) {
  const fingers = new Map(),
    X = x => (x / innerWidth) * 2 - 1,
    Y = y => 1 - (y / innerHeight) * 2;
  let press = null,
    loading = 0;

  // Whether a swipe from where it began to where it is now leads over him or his arms
  function headsForHim({sx, sy, x, y}) {
    const him = monster.center.clone().project(camera),
      across = (innerHeight * 0.58) / Math.tan((camera.fov * Math.PI) / 360) / monster.center.distanceTo(camera.position);
    const toX = ((him.x + 1) / 2) * innerWidth - sx,
      toY = ((1 - him.y) / 2) * innerHeight - sy,
      long = Math.hypot(x - sx, y - sy) || 1,
      wayX = (x - sx) / long,
      wayY = (y - sy) / long;
    return Math.hypot(toX, toY) < across || (toX * wayX + toY * wayY > 0 && Math.abs(toX * wayY - toY * wayX) < across);
  }
  const letGo = () => {
    press = null;
    blade.style.opacity = 0;
  };
  const spread = () => {
    const [a, b] = fingers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  canvas.addEventListener('pointerdown', e => {
    if (e.button) return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (fingers.size > 1) letGo();
    else press = {id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, since: e.timeStamp, far: 0, kind: null};
  });
  canvas.addEventListener('pointermove', e => {
    const finger = fingers.get(e.pointerId);
    if (!finger) return;
    const was = fingers.size === 2 ? spread() : 0;
    Object.assign(finger, {x: e.clientX, y: e.clientY});
    if (was) operator.zoom(was / Math.max(1, spread()));
    if (press?.id !== e.pointerId) return;
    let dx = e.clientX - press.x,
      dy = e.clientY - press.y;
    press.far += Math.hypot(dx, dy);
    Object.assign(press, {x: e.clientX, y: e.clientY});
    if (press.kind === 'fire' || press.far < STILL) return;
    if (!press.kind) {
      const time = e.timeStamp - press.since; // when the finger moved, not when a busy page gets to hear of it
      if (press.far > FAR && press.far / Math.max(8, time) > QUICK && headsForHim(press)) press.kind = 'slice';
      else if (time < SURE) return;
      else {
        press.kind = 'orbit';
        dx = press.x - press.sx;
        dy = press.y - press.sy;
      } // catches up with the finger
    }
    if (press.kind === 'orbit') operator.turn(-dx * 0.3, dy * 0.2);
    else
      Object.assign(blade.style, {
        opacity: 1,
        left: press.sx + 'px',
        top: press.sy + 'px',
        width: Math.hypot(press.x - press.sx, press.y - press.sy) + 'px',
        transform: `rotate(${Math.atan2(press.y - press.sy, press.x - press.sx)}rad)`,
      });
  });
  function release(e) {
    fingers.delete(e.pointerId);
    if (press?.id !== e.pointerId) return;
    const {kind, sx, sy, far} = press;
    letGo();
    if (e.type !== 'pointerup') return;
    if (!kind && far < STILL) shoot(X(e.clientX), Y(e.clientY));
    if (kind === 'slice') slice(X(sx), Y(sy), X(e.clientX), Y(e.clientY));
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, release);
  canvas.addEventListener('contextmenu', e => e.preventDefault()); // a long press would open one
  canvas.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      operator.zoom(Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.001)));
    },
    {passive: false},
  );

  // Safari sends these for a pinch on a trackpad.
  let pinched = 1;
  canvas.addEventListener('gesturestart', e => {
    e.preventDefault();
    pinched = e.scale;
  });
  canvas.addEventListener('gesturechange', e => {
    e.preventDefault();
    if (fingers.size) return;
    operator.zoom(pinched / e.scale);
    pinched = e.scale;
  });

  const him = () => monster.center.clone().project(camera),
    wild = size => (Math.random() - 0.5) * size;
  const keys = {
    ArrowLeft: () => operator.turn(-8, 0),
    ArrowRight: () => operator.turn(8, 0),
    ArrowUp: () => operator.turn(0, 5),
    ArrowDown: () => operator.turn(0, -5),
    '+': () => operator.zoom(0.9),
    '=': () => operator.zoom(0.9),
    '-': () => operator.zoom(1.1),
    ' ': () => {
      const {x, y} = him();
      shoot(x + wild(0.24) / camera.aspect, y + wild(0.32));
    },
    s: () => {
      const {x, y} = him(),
        wide = 0.75 / camera.aspect;
      slice(x - wide, y - 0.05, x + wide, y - 0.02);
    },
    r: putBack,
  };
  canvas.addEventListener('keydown', e => {
    const does = keys[e.key.length > 1 ? e.key : e.key.toLowerCase()];
    if (!does || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    does();
  });

  return {
    // Hold still, and it keeps firing where you point.
    step(now, dt) {
      if (press && !press.kind && press.far < STILL && now - press.since > HOLD) press.kind = 'fire';
      loading -= dt;
      if (press?.kind === 'fire' && loading < 0) {
        loading = AGAIN;
        shoot(X(press.x), Y(press.y));
      }
    },
  };
}
