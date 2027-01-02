import * as T from 'three';
import {ground} from './forest.mjs';
import {draw, pass} from './pass.mjs';

// Juice in the air, and juice on the ground. In the air it is drops, and threads between
// neighbors that were thrown together. A thread thins as it stretches and then snaps, so
// a splash leaves as a sheet, turns into fingers and ends as drops. Where a drop lands it
// adds a soft bump to a picture of the ground seen from above, and the floor's shader
// turns that picture into wet, shiny puddles.

const most = {drops: 6000, stamps: 2048};
const area = {x: 0, z: 0, width: 12, pixels: 2048};

export class Juice {
  constructor() {
    this.random = Math.random;
    this.drops = [];
    this.stamps = [];
    this.map = new T.WebGLRenderTarget(area.pixels, area.pixels, {type: T.HalfFloatType, format: T.RedFormat, depthBuffer: false});
    this.area = new T.Vector4(area.x, area.z, area.width, 1 / area.pixels);
    this.dried = 0;
    this.fresh = true;

    // Every stamp is one small square, drawn with adding turned on.
    const square = new T.InstancedBufferGeometry();
    square.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    square.setIndex([0, 1, 2, 0, 2, 3]);
    this.places = new T.InstancedBufferAttribute(new Float32Array(most.stamps * 4), 4).setUsage(T.DynamicDrawUsage); // x, z, width, length
    this.shapes = new T.InstancedBufferAttribute(new Float32Array(most.stamps * 3), 3).setUsage(T.DynamicDrawUsage); // direction, depth
    square.setAttribute('place', this.places);
    square.setAttribute('form', this.shapes);
    this.stamper = new T.Mesh(
      square,
      new T.ShaderMaterial({
        uniforms: {area: {value: this.area}},
        blending: T.AdditiveBlending,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: T.DoubleSide,
        vertexShader: `attribute vec4 place; attribute vec3 form; uniform vec4 area; varying vec2 vSpot; varying float vDeep;
        void main() {
          vSpot = position.xy; vDeep = form.z;
          vec2 along = form.xy, across = vec2(-along.y, along.x);
          vec2 p = place.xy + across * position.x * place.z + along * position.y * place.w;
          gl_Position = vec4((p - area.xy) / area.z * vec2(2., -2.), 0., 1.);
        }`,
        fragmentShader: `varying vec2 vSpot; varying float vDeep;
        void main() { float d = max(0., 1. - dot(vSpot, vSpot)); gl_FragColor = vec4(vDeep * d * d, 0., 0., 1.); }`,
      }),
    );
    this.stamper.frustumCulled = false;
    this.drier = pass(
      'uniform float keep; void main() { gl_FragColor = vec4(0., 0., 0., keep); }',
      {keep: {value: 1}},
      {transparent: true, blending: T.CustomBlending, blendSrc: T.ZeroFactor, blendDst: T.SrcAlphaFactor},
    );
  }

  // `tied` is the neighbor this drop still hangs on to.
  // `even`: how thick the thread starts out. It gathers into beads of `size` as it flies.
  #throw(at, velocity, size, tied = null, even = size) {
    const drop = {at, velocity, size, even, tied, beside: null, age: 0, landed: false};
    if (this.drops.length < most.drops) this.drops.push(drop);
    return drop;
  }

  // Throw juice from a point. `way` is the average velocity in meters a second.
  splash(at, way, {count = 20, ropes = 0, spread = 1, size = 0.008, around = 0.02} = {}) {
    const {random} = this,
      any = (reach = 1) => new T.Vector3(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).multiplyScalar(reach);
    for (let i = 0; i < count; i++) {
      const speed = any(spread * Math.sqrt(random())).addScaledVector(way, 0.35 + 0.9 * random());
      this.#throw(at.clone().add(any(around)), speed, size * (0.25 + 1.05 * random() ** 4));
    }
    for (let i = 0; i < ropes; i++) {
      // The front of a rope is faster than its tail, so it stretches as it flies.
      const from = at.clone().add(any(around)),
        aim = any(spread * 1.1).add(way),
        bend = any(0.35 * spread),
        thick = size * (0.4 + 0.8 * random() ** 2),
        links = 14;
      let tied = null;
      for (let n = 0; n < links; n++) {
        const t = n / links,
          speed = aim
            .clone()
            .multiplyScalar(0.45 + 0.75 * t)
            .addScaledVector(bend, Math.sin(t * 3 + i));
        tied = this.#throw(
          from.clone().addScaledVector(aim, 0.012 * t),
          speed,
          thick * (0.35 + 1.1 * random() ** 3 + 0.6 * t ** 6),
          tied,
          thick * (0.62 + 0.25 * Math.sin(t * 5 + i)),
        );
      }
    }
  }

  // Send a sheet of juice up from the edge of a cut. Its rim is uneven, so it grows
  // the fingers you see on a splash crown.
  crown(at, facing, radius, push) {
    const {random} = this,
      across = new T.Vector3(0.31, 0.52, 0.79).cross(facing).normalize(),
      over = facing.clone().cross(across);
    const waves = [2, 3, 5, 9, 14].map(count => ({count, phase: random() * 7, size: 0.4 + 0.8 * random()}));
    const around = Math.round(620 * radius),
      rows = 9;
    for (let i = 0; i < around; i++) {
      const angle = (i / around) * Math.PI * 2,
        out = across.clone().multiplyScalar(Math.cos(angle)).addScaledVector(over, Math.sin(angle));
      const wave = waves.reduce((sum, {count, phase, size}) => sum + size * Math.sin(count * angle + phase), 0) / 2.6;
      const speed = facing
        .clone()
        .multiplyScalar((1.35 + 0.75 * wave) * (0.7 + 1.5 * radius))
        .addScaledVector(out, 0.35 + 0.8 * radius)
        .add(push);
      const any = reach => new T.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(reach * speed.length()),
        stray = any(0.22),
        thick = 0.6 + 0.9 * random() ** 2;
      let tied = null;
      for (let row = 0; row < rows; row++) {
        const t = (row + random()) / rows;
        tied = this.#throw(
          at
            .clone()
            .addScaledVector(out, radius * (0.96 + 0.04 * t))
            .addScaledVector(facing, 0.012 * t),
          speed
            .clone()
            .addScaledVector(stray, t)
            .multiplyScalar(0.1 + 0.95 * t)
            .addScaledVector(out, 0.25 * t * t)
            .add(any(0.05)),
          thick * (0.0032 + 0.0052 * random() ** 2 + 0.0045 * t ** 8),
          tied,
        );
      }
    }
  }

  // Juice that a blade drags along: a thin sheet in the plane of the cut. `out` points away from the
  // middle of the cut, `way` is where the blade goes, `normal` stands on the cut.
  // `beside` is what this gave for the spot next to it. The two hang together like a net, until it tears.
  sheet(at, out, way, normal, much = 1, beside = null) {
    const {random} = this,
      rows = 10,
      fingers = [];
    for (let i = 0; i < Math.round(5 * much); i++) {
      const aim = way
          .clone()
          .multiplyScalar(0.7 + 1.5 * random() * much)
          .addScaledVector(out, 0.35 + 0.75 * random())
          .addScaledVector(normal, 0.28 + 0.55 * (random() - 0.5)),
        thick = 0.003 + 0.004 * random() ** 2,
        bend = (random() - 0.5) * 0.7;
      const finger = [];
      let tied = null;
      for (let row = 0; row < rows; row++) {
        const t = row / rows,
          speed = aim
            .clone()
            .multiplyScalar(0.12 + 0.95 * t)
            .addScaledVector(normal, bend * t * t)
            .add(new T.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(0.1));
        tied = this.#throw(
          at
            .clone()
            .addScaledVector(out, 0.01 * t)
            .addScaledVector(way, 0.014 * t),
          speed,
          thick * (0.45 + 1.3 * random() ** 3 + 0.8 * t ** 8),
          tied,
          thick * 0.85,
        );
        tied.beside = beside?.[i]?.[row] ?? null;
        finger.push(tied);
      }
      fingers.push(finger);
    }
    for (let i = 0; i < 9 * much; i++)
      this.#throw(
        at.clone(),
        way
          .clone()
          .multiplyScalar(2.6 * random() * much)
          .addScaledVector(out, 1.5 * random())
          .addScaledVector(normal, 0.3 + 1.1 * (random() - 0.5)),
        0.0015 + 0.0045 * random() ** 3,
      );
    return fingers;
  }

  // Leave juice on the ground without throwing a drop.
  smear(x, z, size, deep = 0.5, way = null) {
    const long = way ? Math.min(1.6, 1 + way.length() * 0.3) : 1,
      a = way ? Math.atan2(way.x, way.z) : 0;
    this.stamps.push([x, z, size, size * long, Math.sin(a), Math.cos(a), deep]);
  }

  step(dt) {
    this.dried += dt;
    this.drops = this.drops.filter(drop => {
      drop.age += dt;
      drop.velocity.y -= 9.8 * dt;
      drop.velocity.multiplyScalar(1 - 0.35 * dt);
      drop.at.addScaledVector(drop.velocity, dt);
      const {x, y, z} = drop.at;
      if (y > ground(x, z)) return drop.age < 6;
      drop.landed = true;
      // The faster it lands, the wider it spreads, with fingers and specks around it.
      const {velocity, size} = drop,
        flat = new T.Vector3(velocity.x, 0, velocity.z),
        wide = size * (2.5 + 0.6 * velocity.length()),
        {random} = this;
      const deep = Math.min(1, size / 0.0075); // a small drop only wets the ground
      this.smear(x, z, wide, deep, flat);
      const fingers = size > 0.0045 ? 5 + Math.floor(random() * 7) : 0;
      for (let i = 0; i < fingers; i++) {
        const way = new T.Vector3()
            .setFromCylindricalCoords(1, random() * 7, 0)
            .addScaledVector(flat, 0.4)
            .normalize(),
          far = wide * (0.5 + 0.5 * random() ** 2);
        this.stamps.push([x + way.x * far * 0.7, z + way.z * far * 0.7, wide * (0.24 + 0.2 * random()), far * 0.75, way.x, way.z, 0.6 * deep]);
        if (random() < 0.6) this.smear(x + way.x * far * 2.4, z + way.z * far * 2.4, wide * (0.12 + 0.2 * random()), deep);
      }
      return false;
    });
  }

  // What lies on the ground sinks in, faster than it would by itself.
  soak(dt) {
    this.dried += dt * 70;
  }

  clear() {
    this.drops = [];
    this.stamps = [];
    this.fresh = true;
  }

  // Hand every drop and thread to the liquid. Fast drops stretch, slow ones wobble back
  // to round.
  fill(liquid) {
    for (const drop of this.drops) {
      const {at, velocity, age} = drop,
        beads = Math.min(1, Math.max(0, (age - 0.05) / 0.26)),
        size = drop.even + (drop.size - drop.even) * beads * beads,
        fast = Math.min(1.2, velocity.length() * 0.17),
        wobble = size > 0.005 ? 0.14 * Math.sin(age * 42 + size * 9e4) : 0;
      liquid.add(at, size, velocity, 1 + fast + wobble);
      for (const side of ['tied', 'beside']) {
        const other = drop[side];
        if (!other) continue;
        const long = thread.copy(other.at).sub(at).length(),
          thin =
            Math.min(size, other.even + (other.size - other.even) * beads * beads) *
            Math.min(1, Math.sqrt((2.2 * size) / long)) *
            (side === 'tied' ? 1 : 0.8);
        if (other.landed || thin < 0.001 + 0.12 * size) drop[side] = null;
        else if (long > size * 0.6)
          for (const t of [0.25, 0.5, 0.75]) liquid.add(middle.copy(at).lerp(other.at, t), thin * 1.15, thread, Math.max(1, (long / thin) * 0.24));
      }
    }
  }

  // Paint what landed since the last frame.
  paint(renderer) {
    const {autoClear} = renderer;
    renderer.setRenderTarget(this.map);
    renderer.autoClear = false;
    if (this.fresh) {
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      this.fresh = false;
    }
    if (this.dried > 0.4) {
      this.drier.material.uniforms.keep.value = Math.exp(-this.dried / 70);
      draw(renderer, this.drier, this.map);
      this.dried = 0;
    }
    while (this.stamps.length) {
      const batch = this.stamps.splice(0, most.stamps);
      batch.forEach(([x, z, wide, long, dx, dz, deep], i) => {
        this.places.setXYZW(i, x, z, wide, long);
        this.shapes.setXYZ(i, dx, dz, deep);
      });
      this.places.needsUpdate = this.shapes.needsUpdate = true;
      this.stamper.geometry.instanceCount = batch.length;
      draw(renderer, this.stamper, this.map);
    }
    renderer.setRenderTarget(null);
    renderer.autoClear = autoClear;
  }
}
const thread = new T.Vector3(),
  middle = new T.Vector3();
