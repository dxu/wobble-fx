import * as T from 'three';
import {Actor} from './actor.mjs';
import {Balls} from './balls.mjs';
import {readMesh} from './body.mjs';
import {ground} from './forest.mjs';
import {Knife} from './knife.mjs';
import {Monster} from './monster.mjs';
import {drawn} from './pass.mjs';
import {genStage} from './stage.mjs';
import {genWeapons} from './weapons.mjs';

const FIELD = 33; // how many degrees the camera sees from top to bottom

// Him in his clearing, with a camera that follows him and all he is shot and cut with. `level`: the one to start with, from stage.mjs.
// `phone` loads the smaller model.
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

export async function genLab(renderer, level, phone) {
  // ---- Load ----------------------------------------------------------------------
  const json = path => fetch(`data/${path}.json`).then(r => r.json());
  const unpack = path => fetch(`data/${path}.gz`).then(r => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  async function sheet(name, color) {
    const texture = await new T.TextureLoader().loadAsync(`data/${name}.webp`);
    return Object.assign(texture, {flipY: false, anisotropy: 8, colorSpace: color ? T.SRGBColorSpace : T.NoColorSpace});
  }
  const size = phone ? 'phone' : 'full',
    small = level.lean ? '-1k' : phone ? '-2k' : '';
  const [stage, bones, corners, index, depthInfo, depth, motion, clip, color, form, more, wrap] = await Promise.all([
    genStage(renderer, level, phone),
    json('bones'),
    unpack(size + '.bin'),
    unpack(size + '-index.bin'),
    json('depth'),
    unpack('depth.bin'),
    json('walk-motion'),
    fetch('data/walk-motion.bin').then(r => r.arrayBuffer()),
    sheet('color' + small, true),
    sheet('form' + small),
    sheet('more' + small),
    sheet('wrap' + (phone ? '-1k' : ''), true),
  ]);
  wrap.wrapS = T.RepeatWrapping;

  const camera = new T.PerspectiveCamera(FIELD, 1, 0.05, 80);
  const monster = new Monster({
    stage,
    bones,
    geometry: readMesh(corners, index),
    depth: new Uint8Array(depth),
    depthInfo,
    sheets: {color, form, more, wrap},
    actor: new Actor(motion, clip),
    phone,
    start: {x: 1.0, z: -1.5, heading: -0.9},
  });
  const {shared, mess} = monster,
    balls = new Balls(monster, stage.behind, {corners: level.corners}),
    knife = new Knife(mess.juice, level.matte ? shared : null);
  monster.group.add(knife.group);
  monster.flashes.add(knife.flashes);

  // ---- Camera ----------------------------------------------------------------------
  // Everything is measured from him: `yaw` around him from his front, `pitch` up, `gap` away in meters, looking at
  // `at`, which is to his left, above the ground, and in front of him. With `edge`, the camera stays that close to the middle of the
  // clearing, or it would end up among the plants. It then sees wider instead, so he stays as large.
  const eye = {yaw: 0, pitch: 4, gap: 2.8, at: V(0, 0.55, 0), heading: monster.heading, spot: monster.place.clone()};
  let clock = 0;
  // How far one can go from a place, which way, until the edge
  function roomBehind(from, way, edge) {
    const a = way.x ** 2 + way.z ** 2,
      b = from.x * way.x + from.z * way.z,
      c = from.x ** 2 + from.z ** 2 - edge ** 2;
    return Math.max(1.2, (Math.sqrt(Math.max(0, b * b - a * c)) - b) / a);
  }
  function look(dt = 0) {
    const soft = dt ? 1 - Math.exp(-dt * 7) : 1,
      turn = monster.heading - eye.heading,
      y = () => eye.heading + (eye.yaw * Math.PI) / 180,
      p = (eye.pitch * Math.PI) / 180;
    eye.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * soft;
    eye.spot.lerp(monster.spot, soft);
    const goal = eye.at
      .clone()
      .applyAxisAngle(V(0, 1, 0), eye.heading)
      .add(eye.spot);
    const way = V(Math.sin(y()) * Math.cos(p), Math.sin(p), Math.cos(y()) * Math.cos(p)),
      gap = eye.edge ? Math.min(eye.gap, roomBehind(goal, way, eye.edge)) : eye.gap;
    camera.position.copy(way).multiplyScalar(gap).add(goal);
    if (eye.edge) camera.fov = (2 * Math.atan((Math.tan((FIELD * Math.PI) / 360) * eye.gap) / gap) * 180) / Math.PI;
    camera.position.y = Math.max(camera.position.y, ground(camera.position.x, camera.position.z) + 0.12);
    camera.lookAt(goal);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    eye.focus = camera.position.distanceTo(goal);
  }
  function step(dt) {
    clock += dt;
    for (const one of monster.crowd) one.step(dt, camera.position);
    balls.step(dt);
    knife.step(dt);
  }
  function draw() {
    shared.whole.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    monster.draw(stage.renderer);
    stage.render(camera, {time: clock, focus: eye.focus});
  }

  // Draws one thing of every kind there is, also those that are hidden for now, such as the knife, a ball, or a hole in his arm. A shader that
  // is built still takes a moment the first time something is drawn with it, and nobody should see that. `told` hears how far it is.
  async function showAll(told) {
    const {juice} = mess,
      {dried} = juice,
      {renderer} = stage,
      back = [],
      kinds = new Map();
    monster.group.add(monster.spares);
    stage.overlay.add(monster.ghosts);
    juice.smear(0, 0, 0.02);
    juice.soak(0.1);
    monster.draw(renderer);
    await drawn(renderer);
    for (const scene of [stage.scene, stage.liquids, stage.overlay])
      scene.traverse(thing => {
        const {visible, frustumCulled, isMesh} = thing;
        back.push(() => Object.assign(thing, {visible, frustumCulled}));
        Object.assign(thing, {visible: !isMesh, frustumCulled: false});
        if (isMesh) kinds.set(kindOf(thing), thing);
      });
    const all = [...kinds.values()];
    for (let i = 0; i < all.length; i += 3) {
      const some = all.slice(i, i + 3);
      for (const mesh of some) mesh.visible = true;
      for (let k = 0; k < stage.level.shade; k++) stage.render(camera); // one of them with shadows
      for (const mesh of some) mesh.visible = false;
      await drawn(renderer);
      told(i / all.length);
    }
    for (const undo of back) undo();
    monster.group.remove(monster.spares);
    stage.overlay.remove(monster.ghosts);
    juice.dried = dried;
  }
  // The same for everything that the graphics chip draws in the same way. Parts of him often have a copy of their material.
  function kindOf({material, castShadow, isInstancedMesh, geometry}) {
    return [material]
      .flat()
      .map(({uuid, isShaderMaterial, vertexShader, fragmentShader, defines, side, blending, transparent, depthWrite, colorWrite}) =>
        isShaderMaterial ? JSON.stringify([vertexShader, fragmentShader, defines, side, blending, transparent, depthWrite, colorWrite]) : uuid,
      )
      .concat(castShadow, isInstancedMesh, Object.keys(geometry.attributes))
      .join();
  }
  // Builds every shader, and then shoots, cuts, halves and bursts him once before anyone sees it, in a tiny picture. `told`: see shaders.mjs
  async function warm(told = () => {}) {
    const {renderer} = stage,
      {x: width, y: height} = renderer.getSize(new T.Vector2());
    await stage.prepare(camera, monster.shaders(stage), share => told(0.7 * share));
    stage.show(monster);
    stage.resize(32, 32);
    step(1e-3);
    look();
    monster.hit(
      monster.strike(
        camera.position,
        monster.center
          .clone()
          .add(V(0, -0.12, 0))
          .sub(camera.position)
          .normalize(),
      ),
      V(0, 0, -1),
    );
    monster.popEye(0, V(0, 0, -1));
    monster.sever(1, {limb: 1, along: 1.3}, V(1, 0, 0));
    monster.halve(0.45, 0, V(1, 0, 0));
    for (let i = 0; i < 3; i++) step(0.016);
    await showAll(share => told(0.7 + 0.25 * share));
    monster.reset();
    if (!phone) {
      monster.explode(V(0, 0, -1));
      for (let i = 0; i < 2; i++) {
        step(0.016);
        draw();
        await drawn(renderer);
      }
      monster.reset();
    }
    mess.clear();
    balls.clear();
    Object.assign(monster.walker, {stagger: 0, stiff: false, held: null, hurry: 1});
    monster.walker.lift.value = monster.walker.squash.velocity = 0;
    stage.resize(width, height);
    step(1e-3);
    look();
    draw();
    await drawn(renderer);
    told(1);
  }
  return {stage, monster, balls, knife, camera, eye, look, step, draw, warm, ...genWeapons({monster, balls, knife, camera})};
}
