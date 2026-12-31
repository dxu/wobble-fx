import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {breakdown} from './breakdown.mjs';
import {Launches} from './fire/launches.mjs';
import {portrait} from './fire/portrait.mjs';
import {colorsFor, palette} from './fire/program.mjs';
import {shells} from './fire/shells.mjs';
import {longest, spell, tidy} from './fire/words.mjs';
import {genLab} from './lab.mjs';
import {Pace} from './pace.mjs';
import {qualities} from './quality.mjs';
import {Random} from './random.mjs';
import {blend, shift, shotAt, views, widen} from './views.mjs';

const canvas = document.querySelector('canvas'), params = new URLSearchParams(location.search), find = selector => document.querySelector(selector);
const touch = matchMedia('(pointer: coarse)').matches, reduced = matchMedia('(prefers-reduced-motion: reduce)');
const quality = Object.hasOwn(qualities, params.get('quality')) ? params.get('quality') : touch ? 'phone' : 'full', lab = genLab(canvas, qualities[quality]);
const {switches} = lab, camera = new T.PerspectiveCamera(46, 1, .5, 14000), random = new Random(Date.now()), clamp = T.MathUtils.clamp;

// ── The sky ── `clock` is the one time that everything follows. It can stand still and run
// backward, because the sky is worked out from it anew for every picture.
const sky = new Launches(), kinds = Object.keys(shells).filter(key => key !== 'mine'); // mines are for the finale
let clock = 4, speed = 1, picked = null; // the shell people launch, or null for a surprise
function launch(at) {
  if (speed <= 0) setSpeed(1);
  const burst = sky.soonest(clock, clock + 1.15), key = picked ?? random.pick(kinds);
  sky.hush(clock, 5);
  sky.add(clock, [{shell: shells[key], at, burst, climb: burst - clock, size: random.range(.9, 1.1), seed: Math.floor(random.next() * 1e6), colors: colorsFor(key, random)}]);
}
// A place in the middle of the view, or up to this far to the side of it.
const somewhere = aside => shot === views.Bridge ? [110 + random.range(-.6, .6) * aside, random.range(320, 380), -1720] : [random.range(-1, 1) * aside, random.range(210, 280), -740];
find('#finale').onclick = () => {
  finish();
  setSpeed(1);
  if (shot === views.Bridge) look(views.Bay); // it bursts on the other side
  sky.finale(clock, narrow());
};

// ── The camera ── It glides through a view until someone takes hold of it.
const orbit = new OrbitControls(camera, canvas);
Object.assign(orbit, {enablePan: false, enableDamping: true, dampingFactor: .09, minDistance: 40, maxDistance: 700, minPolarAngle: .5, maxPolarAngle: 2.6, rotateSpeed: -.28, zoomSpeed: .6});
// The left button and one finger belong to the sky, so looking around takes the right button,
// Shift, or two fingers.
orbit.mouseButtons = {LEFT: null, MIDDLE: T.MOUSE.DOLLY, RIGHT: T.MOUSE.ROTATE};
orbit.touches = {ONE: null, TWO: T.TOUCH.DOLLY_ROTATE};
let shot = views.Bay, guided = true, since = 0, place = null, from = null, tour = null;
const buttons = Object.keys(views).map(name => {
  const button = Object.assign(document.createElement('button'), {type: 'button', textContent: name});
  button.onclick = () => look(views[name]);
  find('nav').append(button);
  return button;
});
function look(next) {
  from = reduced.matches || !place ? null : {...place, eye: camera.position.clone(), aim: orbit.target.clone()};
  shot = next;
  since = 0;
  guided = true;
  Object.keys(views).forEach((name, i) => buttons[i].setAttribute('aria-pressed', String(views[name] === shot)));
}
function letGo() {
  if (!guided) return;
  guided = false;
  // Close to the eye, turning around this point feels like turning your head.
  orbit.target.copy(camera.position).add(camera.getWorldDirection(new T.Vector3()).multiplyScalar(place.reach));
  buttons.forEach(button => button.setAttribute('aria-pressed', 'false'));
}
orbit.addEventListener('start', letGo);
const free = () => 1 - 2 * room.x / innerWidth;
function moveCamera(seconds, progress) {
  since += seconds;
  if (guided) {
    place = shot(reduced.matches ? 0 : tour ? progress : since);
    const settle = T.MathUtils.smootherstep(since, 0, 1.4);
    if (from && settle < 1) place = blend(from, place, settle);
    camera.position.copy(place.eye);
    camera.lookAt(place.aim);
    widen(camera, place.field, free());
    orbit.target.copy(place.aim);
  } else orbit.update();
  // Never dip into the water. Lifting the point it circles as well lets it look up from down there.
  const lift = Math.max(0, 3 - camera.position.y);
  camera.position.y += lift;
  if (!guided) orbit.target.y += lift;
  // On a phone the controls cover the bottom, so lift the bridge above them.
  const lower = innerHeight > innerWidth ? .62 : innerHeight < 481 ? .5 : 1;
  shift(camera, place.down * lower, innerWidth, innerHeight, room);
}

// ── The tour ── Each step has its own camera and its own shells.
function onStep(key) {
  tour = key;
  look(key ? t => shotAt(key, t) : views.Bay);
  setSpeed(1);
  if (key === 'flat') sky.clear(clock, 9);
  else if (!key) sky.resume(clock);
}
// A tall screen shows less to the sides.
const narrow = () => Math.min(1, camera.aspect * free() / 1.5);
// A layer spreads from the burst that shows it best: the latest one in the sky.
function burstNow() {
  const open = sky.at(clock).filter(({burst}) => burst < clock && burst > clock - 3);
  return open.length ? open.reduce((a, b) => a.burst > b.burst ? a : b).at : [0, 240, -700];
}
const {advance, finish} = breakdown(changes => switches.set(changes, reduced.matches ? null : burstNow()), onStep);

// ── Names ── The word sits behind the # of the address. Browsers keep that part to themselves, so
// no server ever sees it, and it's only ever drawn as sparks.
const form = find('#name'), [input, send] = form.children;
let written = null, copied = false; // the last word that went up, and whether its link was copied
input.maxLength = longest;
const linked = () => { try { return tidy(decodeURIComponent(location.hash.slice(1))); } catch { return ''; } };
function write(text) {
  const word = tidy(text);
  if (!word) return false;
  finish();
  setSpeed(1);
  look(views.Bay);
  sky.clear(clock, 9);
  // As wide as the screen shows at that distance.
  const wide = Math.min(620, 2 * Math.tan(camera.fov * Math.PI / 360) * camera.aspect * 560 * free() * .86);
  sky.add(clock, spell(word, {at: [0, 250, -700], room: [wide, 210], burst: clock + 2.2, colors: random.next() < .5 ? ['#ffc46a'] : palette.map(([color]) => color)}));
  written = word;
  copied = false;
  label();
  return true;
}
const isWritten = () => written !== null && tidy(input.value) === written;
function label() { send.textContent = !isWritten() ? 'Launch' : copied ? 'Copied' : 'Copy link'; }
input.oninput = label;
form.onsubmit = async event => {
  event.preventDefault();
  if (!isWritten()) {
    if (!write(input.value)) return input.focus();
    input.blur();
    history.replaceState(history.state, '', '#' + encodeURIComponent(written));
    return;
  }
  const url = location.origin + location.pathname + '#' + encodeURIComponent(written);
  try { await navigator.clipboard.writeText(url); copied = true; label(); }
  catch { prompt('Copy this link', url); }
};
addEventListener('hashchange', () => write(linked()));

// ── The pointer ── A tap launches a shell to that spot, and dragging launches a row of them.
const ray = new T.Raycaster();
let press = null;
function spotAt({clientX, clientY}) {
  const box = canvas.getBoundingClientRect();
  ray.setFromCamera(new T.Vector2((clientX - box.left) / box.width * 2 - 1, 1 - (clientY - box.top) / box.height * 2), camera);
  // In front of the bridge or behind it, whichever this is closer to.
  const {origin, direction} = ray.ray, off = place => place.clone().sub(origin).normalize().dot(direction), [front, behind] = [new T.Vector3(0, 240, -720), new T.Vector3(100, 300, -1740)], over = off(front) > off(behind) ? front : behind;
  const at = ray.ray.at(Math.max(180, over.clone().sub(origin).dot(direction)), new T.Vector3());
  return [clamp(at.x, -520, 620), clamp(at.y, 120, 520), over === front ? clamp(at.z, -1000, -420) : clamp(at.z, -1950, -1560)];
}
// Two fingers look around, and until both are up again neither launches anything.
const down = new Set();
let gesture = false;
canvas.addEventListener('pointerdown', event => {
  if (event.shiftKey) { orbit.mouseButtons.LEFT = T.MOUSE.PAN; return; } // with Shift held, OrbitControls turns panning into looking around
  orbit.mouseButtons.LEFT = null;
  down.add(event.pointerId);
  gesture ||= down.size > 1;
  if (event.button || gesture) { press = null; return; }
  press = {id: event.pointerId, x: event.clientX, y: event.clientY, row: false};
  canvas.setPointerCapture(event.pointerId);
}, true);
canvas.addEventListener('pointermove', event => {
  if (press?.id !== event.pointerId || Math.hypot(event.clientX - press.x, event.clientY - press.y) < 90) return;
  if (!press.row) launch(spotAt({clientX: press.x, clientY: press.y}));
  Object.assign(press, {x: event.clientX, y: event.clientY, row: true});
  launch(spotAt(event));
});
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, event => {
  if (press?.id === event.pointerId && !press.row && type === 'pointerup') launch(spotAt(event));
  press = null;
  down.delete(event.pointerId);
  if (!down.size) gesture = false;
}, true);
canvas.addEventListener('contextmenu', event => event.preventDefault());
canvas.addEventListener('keydown', event => {
  if (event.code === 'Space') {
    event.preventDefault();
    if (!event.repeat) launch(somewhere(240));
  } else if (event.key.startsWith('Arrow')) {
    event.preventDefault();
    letGo();
    const around = new T.Spherical().setFromVector3(camera.position.clone().sub(orbit.target));
    around.theta += event.key === 'ArrowLeft' ? .1 : event.key === 'ArrowRight' ? -.1 : 0;
    around.phi = clamp(around.phi + (event.key === 'ArrowUp' ? .07 : event.key === 'ArrowDown' ? -.07 : 0), .5, 2.6);
    camera.position.setFromSpherical(around).add(orbit.target);
    orbit.update();
  }
});

// ── The controls ──
const slider = find('#time');
function setSpeed(value) {
  speed = value;
  slider.value = speed;
  slider.setAttribute('aria-valuetext', speed === 0 ? 'Frozen' : speed === 1 ? 'Live' : speed < 0 ? 'Rewinding' : 'Slow');
  // The bar fills from the middle, where time stands still.
  const [a, b] = [Math.min(0, speed), Math.max(0, speed)].map(value => `${50 + value * 50}%`);
  slider.style.setProperty('--from', a);
  slider.style.setProperty('--to', b);
}
slider.oninput = () => setSpeed(+slider.value);
slider.ondblclick = () => setSpeed(1);

const chips = [null, ...kinds].map(key => {
  const button = Object.assign(document.createElement('button'), {type: 'button', innerHTML: portrait(key)});
  button.append(key ? shells[key].name : 'Surprise');
  // Show what it looks like right away.
  button.onclick = () => { pick(key); launch(somewhere(90 * narrow())); };
  find('#shells').append(button);
  return {button, key};
});
function pick(key) {
  picked = key;
  chips.forEach(chip => chip.button.setAttribute('aria-pressed', String(chip.key === key)));
}

// ── The clock ──
const pace = new Pace();
let stale = false;
const panel = find('aside'), list = find('#layers'), drawer = matchMedia('(max-width: 665px) and (min-height: 481px)');
// Slide the picture aside, or up on a phone, so an open panel never covers the bursts.
const room = new T.Vector2(), goal = new T.Vector2();
function makeRoom(seconds) {
  if (!panel.classList.contains('open')) goal.set(0, 0);
  else if (drawer.matches) goal.set(0, list.offsetHeight / 2);
  else goal.set(Math.min(159, innerWidth * .125), 0);
  if (reduced.matches || room.distanceTo(goal) < .5) room.copy(goal); else room.lerp(goal, 1 - Math.exp(-seconds * 9));
}
function resize() {
  stale = false;
  const most = quality === 'full' ? 2.3e6 : 9e5, ratio = Math.min(devicePixelRatio, Math.sqrt(most / (innerWidth * innerHeight))) * Math.sqrt(pace.sharp);
  camera.aspect = innerWidth / innerHeight;
  makeRoom(1);
  if (!guided) widen(camera, place.field, free());
  lab.resize(Math.round(innerWidth * ratio), Math.round(innerHeight * ratio));
}
addEventListener('resize', () => { stale = true; });
// A busy graphics chip can drop the page's pictures. Start again, but not over and over.
canvas.addEventListener('webglcontextlost', () => {
  if (Date.now() - (history.state?.lost ?? 0) < 6e4) return;
  history.replaceState({...history.state, lost: Date.now()}, '');
  location.reload();
});
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const gap = (now - last) / 1000, seconds = Math.min(.05, gap);
  // A faster screen refreshes more often than 60 times a second. Skip those in between.
  if (!stale && gap < .01) return;
  last = now;
  // Changing the size of a canvas empties it, so do that right before the next picture.
  if (stale) resize();
  const progress = advance(seconds);
  clock += seconds * speed;
  if (clock < 1) { clock = 1; if (speed < 0) setSpeed(1); }
  if (tour) sky.step(tour, clock, narrow());
  switches.step(seconds);
  makeRoom(seconds);
  moveCamera(seconds, progress);
  draw();
  if (!params.has('quality') && pace.step(gap)) stale = true;
}
function draw() {
  lab.shared.shutter.value = Math.max(.002, Math.abs(speed) / 60);
  lab.draw({camera, launches: sky.at(clock), time: clock});
}

resize();
look(views.Bay);
moveCamera(9, null);
pick(null);
setSpeed(1);
// Draw one of every shell while the page still loads, so that no first launch makes it stutter.
lab.draw({camera, time: 2, launches: Object.values(shells).map((shell, i) => ({shell, at: [0, 250, -700], burst: 1, seed: i, colors: palette[0]}))});
// Someone who opens a link sees its word first, on an empty sky.
write(linked());
draw();
find('main').classList.add('ready');
find('#status').hidden = true;
requestAnimationFrame(frame);
