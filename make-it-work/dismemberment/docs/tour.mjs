import * as T from 'three';

// What happens to him in the breakdown, one step for every layer. A step first shows him without its layer. Then the layer turns
// on, and he gets into the same trouble again. All times are in seconds.
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  ease = t => {
    t = clamp(t);
    return t * t * (3 - 2 * t);
  };
const all = (from, every, spots, how) => spots.map((spot, i) => [from + i * every, spot, how]);

// The pieces that have to go before nothing holds the top of his head any more: a band under his eyes, and then, as long as there
// still is a way from piece to piece between his stem and his legs, the one on that way that is closest to the band.
function bandOf({cracks: {cells}, gone, stemCell, limbCells}) {
  const high = ({at}) => Math.abs(at.y - 0.6),
    band = new Set(cells.filter(cell => cell.at.y > 0.515 && cell.at.y < 0.69));
  for (;;) {
    const from = new Map([[stemCell, null]]);
    for (const [cell] of from) for (const next of cell.beside) if (!from.has(next) && !band.has(next) && !gone[next.i]) from.set(next, cell);
    const way = [];
    for (let cell = limbCells.slice(2).find(cell => from.has(cell)); cell; cell = from.get(cell)) way.push(cell);
    const between = way.filter(cell => cell !== stemCell && !limbCells.includes(cell, 2));
    if (!between.length) return band;
    band.add(between.reduce((a, b) => (high(b) < high(a) ? b : a)));
  }
}
// A row of shots that take those pieces away, from one side to the other. Each of them is a target and what its ball does there.
export function cutLoose(monster, on) {
  const {rig} = monster;
  let band = null;
  const left = () => {
    const {gone} = monster.shatter;
    band ??= bandOf(monster.shatter);
    return [...band].filter(c => !gone[c.i]).sort((a, b) => a.at.x - 0.4 * a.at.z - b.at.x + 0.4 * b.at.z);
  };
  return Array.from({length: 16}, () => [
    () => {
      const [cell] = left();
      return cell ? cell.at.clone().applyMatrix4(rig.matrices[rig.id.top]) : on(0, 0.47)();
    },
    {
      dud: true,
      then: (way, at) => {
        const cells = left().slice(0, 4);
        if (!cells.length) return;
        for (const c of cells) monster.crumble(c.at, way, {deep: 2, most: 1, reach: 0.001});
        monster.shove(at, way.clone().multiplyScalar(0.45), null);
        monster.react('pulp', {name: 'ball', p: at, x: cells[0].at, bone: rig.id.top}, way);
      },
    },
  ]);
}

// view    where the camera goes, see views.mjs
// fresh   whether he is put back together first, which takes a second
// ready   makes sure that he is in the state this step starts from
// flip    when the layer turns on
// shots   [when, at what, how]. See `fire` in weapons.mjs
// swings  [when, a swing of the knife]
// does    [when, what else happens]
// slow    [from, to, how fast his time runs]
// shows   what players never see, and when: [from, to]. See marks.mjs
// opens   how he floats apart: [what, from, open, close, whole again]. See apart.mjs
function genSteps({monster, camera, swingAt}, {on, limb, eyeball, loose}) {
  const off = (limb, along) => ({then: way => monster.sever(limb, {limb, along}, way)}); // breaks it off for sure
  const shoot = spots => {
    for (const spot of spots) {
      const way = spot().sub(camera.position).normalize(),
        hit = monster.strike(camera.position, way);
      if (hit) monster.hit(hit, way);
    }
  };
  const right = () => V(1, 0, 0).applyQuaternion(camera.quaternion),
    left = () => right().negate(),
    down = () => V(0, -1, 0);
  const loseArm = () => {
    if (!monster.cuts[2]) monster.sever(2, {limb: 2, along: 0.62}, V(0, 0, -1), 1, true);
  };
  return {
    none: {
      seconds: 4.4,
      fresh: true,
      view: {yaw: -16, pitch: 5, gap: 2.75, at: [0, 0.53, 0]},
      shots: [
        [1.3, on(0.12, 0.52)],
        [2.0, on(-0.12, 0.66)],
        [2.7, limb('rightFore')],
        [3.3, on(0.05, 0.8)],
      ],
    },
    zones: {
      seconds: 6,
      flip: 1.2,
      view: {yaw: -12, pitch: 5, gap: 2.65, at: [0, 0.52, 0]},
      shows: {zones: [1.2, 5.8]},
      shots: all(2.3, 0.36, [
        limb('rightFore'),
        limb('leftShin', 0.4),
        on(0.12, 0.5),
        limb('rightFore'),
        limb('leftUpper'),
        on(-0.1, 0.78),
        limb('leftShin', 0.4),
        on(0.17, 0.62),
      ]),
    },
    reaction: {
      seconds: 6.6,
      flip: 2.3,
      view: {yaw: 0, pitch: 4, gap: 2.55, at: [0, 0.54, 0]},
      shots: [
        ...all(0.6, 0.6, [on(0.2, 0.6), on(-0.2, 0.56)], {power: 2.1}),
        ...[
          [3.0, on(-0.2, 0.7), -2.6],
          [3.8, on(0.2, 0.72), 2.6],
          [4.6, on(-0.2, 0.62), -2.6],
        ].map(([when, spot, side]) => [when, spot, {power: 3.6, side}]),
      ],
    },
    wounds: {
      seconds: 6.4,
      flip: 2.0,
      view: {yaw: 6, pitch: 3, gap: 2.2, at: [0, 0.57, 0]},
      shows: {mask: [2.0, 6.2]},
      shots: [
        ...all(0.7, 0.5, [on(0.15, 0.52), on(-0.17, 0.6)]),
        ...all(3.0, 0.6, [on(-0.17, 0.6), on(0.21, 0.66), on(-0.13, 0.49), on(0.02, 0.47)]),
      ],
    },
    depth: {
      seconds: 10,
      flip: 1.8,
      view: {yaw: 18, pitch: 13, gap: 2.15, at: [0, 0.71, 0]},
      ready: () => {
        if (!monster.wounds.length) shoot([on(-0.17, 0.6), on(0.21, 0.66), on(-0.13, 0.49), on(0.02, 0.47)]);
      },
      shots: all(2.7, 0.5, Array(5).fill(on(0.05, 0.835))),
      opens: ['layers', 6.0, 6.9, 8.4, 9.2],
    },
    cracks: {
      seconds: 9.6,
      flip: 2.5,
      fresh: true,
      view: {yaw: 8, pitch: 6, gap: 2.95, at: [0, 0.62, 0]},
      shots: [
        ...all(1.3, 0.4, [on(0.19, 0.62), on(-0.16, 0.52)]),
        ...all(7.2, 0.25, [on(0.16, 0.6), on(0.2, 0.54), on(0.08, 0.47), on(0.16, 0.74), on(-0.12, 0.56)], {how: {deep: 2, most: 4, reach: 0.12}}),
      ],
      opens: ['all', 3.7, 4.6, 6.0, 6.7],
    },
    support: {
      seconds: 7.6,
      flip: 3.9,
      fresh: true,
      view: {yaw: 6, pitch: 9, gap: 2.65, at: [0, 0.47, 0.03]},
      shows: {links: [3.0, 4.9]},
      slow: [[3.9, 4.8, 0.45]],
      shots: cutLoose(monster, on).map((shot, i) => [1.3 + i * 0.1, ...shot]),
    },
    split: {
      seconds: 6,
      flip: 2.8,
      fresh: true,
      view: {yaw: 0, pitch: 5, gap: 2.25, at: [-0.08, 0.53, 0]},
      slow: [[4.15, 4.85, 0.25]],
      shots: [
        ...all(1.2, 0.4, Array(3).fill(limb('rightUpper', 0.62))),
        [3.7, limb('rightUpper', 0.62)],
        [4.1, limb('rightUpper', 0.62), off(2, 0.62)],
      ],
    },
    ragdoll: {
      seconds: 6,
      flip: 1.6,
      ready: loseArm,
      view: {yaw: -22, pitch: 11, gap: 2.35, at: [-0.26, 0.36, 0.1]},
      shows: {joints: [1.4, 5.8]},
      shots: [
        [3.5, loose('limb', 2), {power: 0.75}],
        [4.4, loose('limb', 1), {power: 0.7}],
      ],
    },
    cap: {
      seconds: 6,
      flip: 2.0,
      ready: () => {
        loseArm();
        monster.filling = 6;
      },
      view: {yaw: -60, pitch: 7, gap: 1.15, at: [-0.24, 0.6, 0.03]},
      slow: [[3.95, 4.7, 0.28]],
      shots: [[3.9, limb('rightUpper', 0.4), off(2, 0.36)]],
    },
    strands: {
      seconds: 7,
      flip: 2.4,
      view: {yaw: 18, pitch: 4, gap: 2.05, at: [0.24, 0.55, 0.02]},
      slow: [[4.05, 5.5, 0.22]],
      shots: [
        [0.9, limb('leftFore', 0.8)],
        [1.2, limb('leftFore', 0.8), off(1, 1.8)],
        ...all(3.4, 0.3, Array(2).fill(limb('leftUpper', 0.55))),
        [4.0, limb('leftUpper', 0.55), off(1, 0.55)],
      ],
    },
    splatter: {
      seconds: 6.6,
      flip: 2.0,
      view: {yaw: 0, pitch: 21, gap: 2.65, at: [0, 0.38, 0]},
      slow: [[2.9, 3.6, 0.4]],
      shots: [
        ...all(0.7, 0.5, [on(0.14, 0.52), on(-0.15, 0.56)]),
        ...all(2.8, 0.16, [
          on(0.14, 0.52),
          on(-0.15, 0.56),
          on(0.02, 0.47),
          on(0.2, 0.68),
          on(-0.05, 0.83),
          on(0.1, 0.46),
          on(-0.18, 0.64),
          on(0.16, 0.55),
          on(-0.1, 0.48),
          on(0.05, 0.84),
          on(0.2, 0.6),
        ]),
      ],
    },
    rope: {
      seconds: 7.4,
      flip: 2.8,
      fresh: true,
      view: {yaw: 30, pitch: 4, gap: 1.6, at: [0.04, 0.6, 0.1]},
      shows: {joints: [3.6, 6.4]},
      slow: [[4.0, 4.7, 0.3]],
      shots: [
        [1.4, eyeball(1)],
        [3.9, eyeball(0)],
        [6.2, loose('eye')],
      ],
    },
    movement: {
      seconds: 9,
      flip: 3.0,
      fresh: true,
      view: {yaw: -8, pitch: 8, gap: 2.8, at: [0, 0.44, 0]},
      slow: [[6.05, 6.5, 0.4]],
      shots: [
        ...all(1.2, 0.25, Array(2).fill(limb('rightThigh', 0.6))),
        [1.7, limb('rightThigh', 0.6), off(4, 0.6)],
        ...all(5.5, 0.25, Array(2).fill(limb('leftThigh', 0.6))),
        [6.0, limb('leftThigh', 0.6), off(3, 0.6)],
      ],
    },
    slicing: {
      seconds: 11.4,
      flip: 2.4,
      fresh: true,
      view: {yaw: -8, pitch: 11, gap: 2.55, at: [0, 0.47, 0]},
      shows: {plane: [2.8, 7.4]},
      slow: [
        [3.4, 3.7, 0.4],
        [4.1, 4.4, 0.45],
        [4.8, 5.1, 0.5],
        [5.4, 5.7, 0.5],
        [6.0, 6.3, 0.5],
        [6.6, 6.9, 0.5],
        [7.4, 8.4, 0.35],
        [9.6, 10.1, 0.4],
      ],
      swings: [
        [1.4, () => ({...swingAt.cut('belly', right)(), on: null, dry: true})],
        [3.2, swingAt.limb(2, 0.27, V(0.15, -1, 0))],
        [3.9, swingAt.limb(1, 0.27, V(-0.15, -1, 0))],
        [4.6, swingAt.cut('nose', right)],
        [5.2, swingAt.cut('belly', left)],
        [5.8, swingAt.cut('brow', right)],
        [6.4, swingAt.cut('middle', down)],
        [
          9.4,
          () => ({
            at: monster.rig
              .where('leftThigh')
              .lerp(monster.rig.where('rightThigh'), 0.5)
              .add(V(0, -0.03, 0)),
            normal: V(-0.08, 1, 0.1),
            way: right(),
            hand: camera.position,
            on: () => monster.slices.dropBowl(right()),
          }),
        ],
      ],
      does: [[7.3, () => monster.slices.fallApart()]],
    },
  };
}

export class Tour {
  // `turnOn` is called when the layer of a step turns on.
  constructor(lab, spots, operator, turnOn) {
    Object.assign(this, {lab, about: spots.about, operator, turnOn, steps: genSteps(lab, spots)});
    this.now = null; // the step on show
    this.held = false; // whether the script waits. His world goes on
    this.touched = false; // whether someone else did something to him since the step began
  }

  // `again`: from the start once more, whatever happened to him
  start(key, again = false) {
    const step = this.steps[key],
      {monster} = this.lab;
    this.close();
    Object.assign(this, {key, now: step, clock: 0, touched: false, side: 0.26});
    this.todo = [
      ...(step.shots ?? []).map(([when, spot, how]) => [when, () => this.#fire(spot(), how)]),
      ...(step.swings ?? []).map(([when, plan]) => [when, () => this.#swing(plan())]),
      ...(step.does ?? []),
      ...(step.flip ? [[step.flip, () => this.turnOn(key)]] : []),
    ].sort((a, b) => a[0] - b[0]);
    monster.mortal = false; // he has to last until the end
    monster.filling = null; // the usual pace
    monster.zones.heal();
    if (again) monster.restore();
    else if (step.fresh) monster.reassemble();
    if (key === 'none') monster.mess.clear();
    step.ready?.();
    this.operator.go(step.view);
  }
  stop() {
    this.close();
    this.now = this.key = null;
    this.held = false;
    this.lab.monster.mortal = true;
    this.lab.monster.filling = null;
  }
  // Closes him if he floats apart, and puts out the glow.
  close() {
    const {
      monster: {apart, shared},
    } = this.lab;
    apart.end();
    shared.crackShow.value = shared.spotShow.value = shared.pulseShow.value = 0;
    shared.pulse.value.w = 99;
  }
  get over() {
    return !!this.now && this.clock >= this.now.seconds;
  }
  shows(mark) {
    const [from, to] = this.now?.shows?.[mark] ?? [];
    return this.clock >= from && this.clock < to;
  }

  // Gives how fast his time runs right now.
  step(dt) {
    if (!this.now || this.held) return 1;
    this.clock += dt;
    while (this.todo[0]?.[0] <= this.clock) this.todo.shift()[1]();
    this.#open();
    this.#glow();
    return (this.now.slow ?? []).reduce(
      (pace, [from, to, slow]) => Math.min(pace, 1 + (slow - 1) * ease((this.clock - from) / 0.08) * (1 - ease((this.clock - to) / 0.3))),
      1,
    );
  }
  #fire(at, how = {}) {
    this.side = -this.side;
    const {fire, camera} = this.lab;
    if (!fire(at, {side: this.side, down: 0.16, ...how})) how.then?.(at.clone().sub(camera.position).normalize(), at); // nothing there to hit
  }
  #swing(plan) {
    this.lab.knife.swing(plan);
    this.lab.monster.marks.slice(plan);
  }
  // He floats apart and closes again. He lets go softly and snaps shut.
  #open() {
    const [what, from, open, close, whole] = this.now.opens ?? [],
      {
        clock,
        lab: {
          monster: {apart, shared},
        },
      } = this;
    if (what === 'all') shared.crackShow.value = ease((clock - this.now.flip) / 0.3) * (1 - ease((clock - from) / 0.6)); // once he opens, you see them anyway
    if (!what || clock < from) return;
    if (clock > whole) {
      apart.end();
      return;
    }
    apart.start(what);
    apart.amount = clock < close ? ease((clock - from) / (open - from)) : 1 - ((clock - close) / (whole - close)) ** 2.2;
  }
  // Shortly before a layer turns on, a green glow comes up where it is going to change something. Then a wave of light runs over him from there.
  #glow() {
    const {
        now: {flip},
        clock,
        lab: {
          monster: {
            shared: {pulse, pulseShow, spot, spotShow},
          },
        },
      } = this,
      t = clock - flip;
    if (!flip || t < -0.6 || t > 0.8) {
      spotShow.value = pulseShow.value = 0;
      pulse.value.w = 99;
      return;
    }
    const [where, size] = this.about[this.key],
      {x, y, z} = where();
    spotShow.value = t < 0 ? 0.75 * ease((t + 0.55) / 0.4) : (1 + 0.5 * ease(t / 0.05)) * (1 - ease((t - 0.05) / 0.4));
    pulseShow.value = t > 0 ? 1 - ease((t - 0.25) / 0.35) : 0;
    spot.value.set(x, y, z, size);
    pulse.value.set(x, y, z, t > 0 ? 0.02 + 0.85 * t : 99);
  }
}
