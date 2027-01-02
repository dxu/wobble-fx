import {DefaultLoadingManager} from 'three';
import {genBreakdown} from './breakdown.mjs';
import {genLab} from './lab.mjs';
import {Pace} from './pace.mjs';
import {drawn} from './pass.mjs';
import {genPointer} from './pointer.mjs';
import {speedOf} from './speed.mjs';
import {genSpots} from './spots.mjs';
import {genRenderer, levels, reachable} from './stage.mjs';
import {Tour} from './tour.mjs';
import {Trial} from './trial.mjs';
import {Operator, views} from './views.mjs';

// The page: how finely everything is drawn, the buttons, and a clock.
const query = new URLSearchParams(location.search),
  canvas = document.querySelector('canvas'),
  button = id => document.getElementById(id);

// ---- While it loads ---- someone with a slow phone can see that it moves. Files ask for more files, so their number is only known at the end.
const status = document.querySelector('#status'),
  growing = status.textContent,
  files = 80; // about how many there are
let shown = 0;
function told(share) {
  if (status.classList.contains('failed')) return;
  shown = Math.max(shown, 5 * Math.round(20 * share));
  status.textContent = `${growing}, ${shown}%`;
}
DefaultLoadingManager.onProgress = (file, done, all) => told((0.4 * done) / Math.max(all, files));
// ---- How finely it is drawn ---- from `levels`, and how sharply within that, from 1 down. Which shaders to build and how much to load
// depends on it, so that comes first.
const renderer = genRenderer(canvas),
  trial = new Trial(canvas, () => {
    status.textContent = 'This device ran out of memory. Please close other tabs and apps, and try again.';
    status.classList.add('failed');
  }),
  asked = levels.find(({name}) => name === query.get('level'));
let level = asked ?? (trial.fell ? levels[0] : pickLevel(speedOf(renderer))),
  sharpness = 1;
function pickLevel(speed) {
  return levels.findLast(({needs}) => speed >= needs);
}
const phone = query.has('phone') || (!query.has('full') && (level.small || matchMedia('(pointer: coarse)').matches));
const lab = await genLab(renderer, level, phone),
  {stage, monster, balls, camera, eye, step, look, draw} = lab;
// `ease`: see stage.mjs
function setLevel(next, ease = false) {
  level = next;
  stage.setLevel(level, ease);
  if (!ease) for (const one of monster.crowd) one.refine(level.fine);
  resize();
}
function resize() {
  const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(level.pixels / innerWidth / innerHeight)) * sharpness;
  camera.aspect = innerWidth / innerHeight;
  stage.resize(Math.round(innerWidth * ratio), Math.round(innerHeight * ratio));
  look();
}
// How many milliseconds one picture takes, once everything is loaded. Reading a pixel back waits until it is done.
function time(count) {
  const gl = stage.renderer.getContext(),
    pixel = new Uint8Array(4),
    all = Array.from({length: count}, () => {
      const start = performance.now();
      draw();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return performance.now() - start;
    });
  return Math.min(...all.slice(1));
}
setLevel(level);
DefaultLoadingManager.onProgress = () => {};
await lab.warm(share => told(0.4 + 0.6 * share));
// The ways to draw it. It starts with this level's, and can also go up by one. With a level in the address, it stays at that one.
const looks = asked
    ? [{level, sharpness: 1}]
    : [...[...reachable(level)].reverse().map(level => ({level, sharpness: 1})), ...[0.75, 0.55].map(sharpness => ({level: levels[0], sharpness}))],
  first = looks.find(look => look.level === level);
const wear = look => {
    sharpness = look.sharpness;
    setLevel(look.level, true);
  },
  pace = new Pace(looks, {first, wear, time: () => time(2)});
for (const look of [...looks.filter(look => look !== first), first]) {
  wear(look);
  draw();
  await drawn(renderer);
} // each once, so that none of them is new in the middle of a game

// ---- The camera ----
const operator = new Operator(eye, matchMedia('(prefers-reduced-motion: reduce)')),
  viewButtons = [...document.querySelectorAll('nav button')];
eye.edge = 3.6;
const beside = matchMedia('(min-width: 941px)');
function fit() {
  camera.setViewOffset(innerWidth, innerHeight, beside.matches ? 80 : 0, 0, innerWidth, innerHeight); // he makes room for the panel
  resize();
  operator.fit(Math.max(1, 0.75 / camera.aspect)); // step back on a narrow screen
}
addEventListener('resize', fit);
operator.go(views.front, false);
fit();
for (const each of viewButtons) each.onclick = () => operator.go(views[each.dataset.view]);

// ---- The breakdown and the buttons ----
const spots = genSpots(monster),
  tour = new Tour(lab, spots, operator, key => breakdown.turnOn(key));
const breakdown = genBreakdown({
  on: monster.on,
  tour,
  onStart: () => setSlow(false),
  onEnd: () => {
    operator.go(views.front);
    putBack();
  },
});
// Whoever does something to him has to be able to look at it, so the breakdown waits.
function touch(act) {
  return (...where) => {
    if (breakdown.touring) {
      breakdown.pause();
      tour.close();
      tour.touched = true;
    }
    act(...where);
  };
}
const putBack = () => monster.reassemble();
let slow = false,
  xray = false;
function setSlow(on) {
  slow = on;
  button('slow').setAttribute('aria-pressed', on);
}
button('slow').onclick = () => setSlow(!slow);
// Shows what players never see: the points physics moves, the balls that hide his skin, and so on
button('xray').onclick = () => {
  xray = !xray;
  button('xray').setAttribute('aria-pressed', xray);
};
button('peel').onclick = touch(() => monster.peelOff());
button('back').onclick = touch(putBack);
const pointer = genPointer({
  canvas,
  blade: button('blade'),
  monster,
  camera,
  operator,
  shoot: touch(lab.shoot),
  slice: touch(lab.slice),
  putBack: touch(putBack),
});

// The buttons follow what happens to him.
const last = {};
function follow() {
  const {shared, belt, home, burst, loose, wounds} = monster,
    now = {
      hurt: !home && !!(loose.length || wounds.length || belt || shared.peeled.value),
      peels: !home && !burst && !belt && !shared.peeled.value,
      view: operator.view,
    };
  if (now.hurt !== last.hurt) button('back').disabled = !now.hurt;
  if (now.peels !== last.peels) button('peel').disabled = !now.peels;
  if (now.view !== last.view) for (const each of viewButtons) each.setAttribute('aria-pressed', views[each.dataset.view] === now.view);
  Object.assign(last, now);
}

// ---- The clock ----
await pace.start();
let before = null;
document.querySelector('main').classList.add('ready');
status.hidden = true;
trial.passed();
stage.renderer.setAnimationLoop(now => {
  if (!pace.due(now)) return;
  const dt = Math.min(0.034, (now - (before ?? now)) / 1000),
    share = slow ? 0.12 : 1;
  before = now;
  pointer.step(now, dt);
  breakdown.step();
  const rate = tour.step(dt * share) * share; // how fast his time runs
  operator.step(dt);
  // What players never see fades in and out. In the breakdown it only shows where the words are about it.
  const near = (value, goal) => value + (goal - value) * (1 - Math.exp(-dt * 12)),
    {zones, marks, own} = monster;
  zones.show = zones.bar = near(zones.show, +(breakdown.touring ? tour.shows('zones') : monster.on.zones));
  // Which pieces hold on to each other only matters once some are gone.
  for (const key in marks.show) marks.show[key] = near(marks.show[key], +((xray && (key !== 'links' || own.crumbled.value)) || tour.shows(key)));
  Object.assign(balls.wake, {ball: slow ? balls.newest : null, strength: 1});
  step(dt * rate);
  look(dt);
  draw();
  follow();
});
