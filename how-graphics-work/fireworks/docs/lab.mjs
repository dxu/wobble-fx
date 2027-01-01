import * as T from 'three';
import {Lamps} from './fire/lamps.mjs';
import {Show} from './fire/show.mjs';
import {Smoke} from './fire/smoke.mjs';
import {Picture} from './picture.mjs';
import {Switches} from './switches.mjs';
import {genAir} from './world/air.mjs';
import {genBarges} from './world/barges.mjs';
import {genBillows} from './world/billows.mjs';
import {genBridge} from './world/bridge.mjs';
import {genCity} from './world/city.mjs';
import {Dots} from './world/dots.mjs';
import {genHills} from './world/hills.mjs';
import {genPilings} from './world/pilings.mjs';
import {genSky} from './world/sky.mjs';
import {genSpots} from './world/spots.mjs';
import {Water} from './world/water.mjs';

// The bay at night, ready to draw at any moment. `q` is one of the `qualities`.
export function genLab(screen, q) {
  const renderer = new T.WebGLRenderer({canvas: screen, antialias: false, depth: false, powerPreference: 'high-performance'});
  // `picture.mjs` turns light into screen colors by itself.
  renderer.outputColorSpace = T.LinearSRGBColorSpace;
  const switches = new Switches(), lamps = new Lamps(), spots = genSpots(renderer), billows = genBillows(renderer), {lumps, curls, waves, bends} = billows;
  const shared = {...genAir(lamps), spotTable: {value: spots.texture}, lumps: {value: lumps}, curls: {value: curls}, waves: {value: waves}, bends: {value: bends}, ...switches.layers, time: {value: 0}, wind: {value: new T.Vector3(4, 0, -.8)}, tall: {value: 4}, shutter: {value: 1 / 60}};
  const water = new Water(renderer, shared), smoke = new Smoke(renderer, shared, q.march, q.sheet), show = new Show(shared, q), picture = new Picture(renderer, q.samples);
  const scene = new T.Scene(), dots = new Dots();
  const hills = genHills(shared, dots), city = genCity(shared, dots), bridge = genBridge(shared, dots), barges = genBarges(shared, dots), pilings = genPilings(shared);
  scene.add(genSky(shared), hills, city, bridge, barges, pilings, water.surface, dots.build(shared));
  // Draw what's nearest first. Then nobody works out what it hides.
  [pilings, barges, bridge, city, hills].forEach((thing, i) => thing.traverse(one => { if (one.isMesh && !one.material.transparent) one.renderOrder = i - 5; }));
  billows.build();
  spots.build();
  water.ripples.build();

  // Solid things first, then the smoke in front of them, then everything that glows.
  function fill(camera, view, mirrored) {
    const {soft} = view;
    shared.tall.value = view.height;
    view.draw(scene, camera);
    smoke.draw(camera, soft, mirrored);
    renderer.autoClear = false;
    show.simplify(mirrored);
    renderer.setRenderTarget(soft);
    renderer.render(show, camera);
    renderer.autoClear = true;
  }

  // Draw one moment. `launches` is what show.mjs reads.
  function expose(values, {camera, launches, time}, ring) {
    switches.wear(values);
    shared.time.value = time;
    const {lights, puffs} = show.pose(launches, time);
    lamps.set(lights, values.light);
    smoke.set(puffs);
    if (values.reflections > 0 && water.inView(camera)) {
      water.surface.visible = false;
      water.reflect(camera, (below, view) => fill(below, view, true));
      water.surface.visible = true;
    }
    fill(camera, picture.light, false);
    // Like a camera, let in less light when the whole sky is burning.
    const total = lights.reduce((sum, {power}) => sum + power, 0);
    picture.draw({bloom: values.bloom, exposure: 1 / (1 + Math.max(0, total - 200000) / 1300000), ring});
  }

  return {
    shared, switches,
    resize(width, height) {
      renderer.setSize(width, height, false);
      picture.resize(width, height);
      water.resize(width, height, q.mirror);
      smoke.resize(Math.round(width * q.smoke), Math.round(height * q.smoke));
    },
    draw(moment) {
      const {ring, was, now} = switches, {camera} = moment;
      camera.updateMatrixWorld();
      if (!ring) return expose(now, moment);
      const {x, y} = new T.Vector3(...ring.from).project(camera), middle = {x: x * .5 + .5, y: y * .5 + .5};
      // Far enough to reach the corner that's farthest away.
      const reach = Math.hypot(Math.max(middle.x, 1 - middle.x) * camera.aspect, Math.max(middle.y, 1 - middle.y));
      expose(was, moment);
      expose(now, moment, {...middle, far: reach * ring.far ** 1.7});
    },
  };
}
