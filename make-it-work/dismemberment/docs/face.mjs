import * as T from 'three';
import {eyes} from './parts.mjs';
import {Spring} from './springs.mjs';

// How he feels about all this. He glares at you, winces, stares at what is missing, and
// then glares at you again.
const {sin, exp, max, PI, atan2} = Math,
  clamp = T.MathUtils.clamp,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

export class Face {
  constructor(orange) {
    this.orange = orange;
    this.open = [0.5, 0.46].map(value => ({upper: new Spring(6, 0.6, value), lower: new Spring(6, 0.7, value)}));
    this.sunken = [new Spring(2.6, 0.55), new Spring(2.6, 0.55)];
    this.gaze = V(0, 0, 1);
    this.time = 0;
    this.calm();
  }
  calm() {
    this.mood = {kind: 'calm', since: 9};
    this.clenched = false;
  }
  // `at` is where it hurts. `look` says where the lost part is, for as long as it exists.
  feel(kind, at = null, look = null) {
    if (!this.orange.on.reaction && kind !== 'heal') return;
    if (kind === 'hurt' && this.mood.kind === 'shock' && this.mood.since < 1.1) return;
    // Shot after shot, he winces once and then grits his teeth.
    const again = kind === 'hurt' && this.mood.kind === 'hurt' && this.mood.since < 1.5;
    this.mood = {kind, since: again ? Math.max(0.32, Math.min(0.5, this.mood.since)) : 0, at: at?.clone(), look};
  }

  #express() {
    const {
        time,
        mood: {kind, since: t, at, look},
      } = this,
      idle = {open: [0.52, 0.46], tilt: 0, jaw: 0.05 + 0.03 * sin(time * 2.2), pupil: 0.3};
    if (kind === 'heal') return {...idle, open: [0.9, 0.85], jaw: 0.22};
    if (kind === 'strain' && t < 1.25) return {...idle, open: [0.2, 0.14], tilt: 0.34, jaw: 0.1 + 0.05 * sin(t * 26)};
    if (kind === 'hurt' && t < 0.32) return {...idle, open: [0.1, 0.16], tilt: -0.18, jaw: 0.34};
    if (kind === 'hurt' && t < 1.6) return {...idle, open: [0.44, 0.38], tilt: 0.24, jaw: 0.1};
    if (kind === 'shock' && t < 0.06) return {...idle, open: [0.05, 0.1], jaw: 0.42};
    if (kind === 'shock' && t < 1.45) return {...idle, open: [1.02, 0.98], jaw: 0.3, pupil: 0.17, target: (t > 0.45 && look?.()) || at};
    if (kind === 'shock' && t < 3.4) return {...idle, open: [0.42, 0.36], tilt: 0.3, jaw: 0.14 + 0.05 * sin(t * 30) * exp(-(t - 1.45) * 3)};
    return idle;
  }

  step(dt, viewer) {
    this.time += dt;
    this.mood.since += dt;
    const {orange} = this,
      {rig, walker, shared} = orange,
      top = rig.matrices[rig.id.top],
      back = new T.Matrix3().setFromMatrix4(top).transpose(),
      {open, tilt, jaw, pupil, target} = this.#express();
    const way = (target ?? viewer)
      .clone()
      .sub(V(0, 0.72, 0.24).applyMatrix4(top))
      .normalize()
      .applyMatrix3(back);
    way.set(clamp(way.x, -0.46, 0.46), clamp(way.y, -0.36, 0.4), max(0.8, way.z));
    this.gaze.lerp(way, 1 - exp(-dt * 16));
    walker.jawGoal = this.clenched ? 0 : jaw;
    // Shut his eyes to blink, and whenever he rolls over them.
    const faceDown = walker.gait === 'roll' && way.set(0, 0, 1).transformDirection(top).y < -0.35,
      shut = faceDown ? 0 : this.time % 3.7 < 0.13 ? 0.1 : 1;
    const aim = this.gaze.clone().normalize(),
      look = Math.asin(clamp(aim.y, -0.6, 0.6)) * 0.45;
    eyes.forEach((_, i) => {
      const empty = orange.eyeGone[i],
        side = i ? -1 : 1,
        {upper, lower} = this.open[i],
        wide = upper.step(empty ? 0.5 + 0.05 * sin(this.time * 1.3) : open[i] * shut, dt),
        under = lower.step(empty ? 0.55 : open[i] * shut, dt),
        slant = side * (empty ? -0.16 : tilt);
      const angle = 0.5 - 1.4 * wide - (empty ? 0 : look);
      orange.lids[2 * i].pivot.setFromMatrix4(turn.makeRotationFromEuler(euler.set(angle, 0, slant, 'ZXY')));
      orange.lids[2 * i + 1].pivot.setFromMatrix4(
        turn.makeRotationFromEuler(euler.set(PI + 0.35 + 0.45 * under - (empty ? 0 : look), 0, slant * 0.4, 'ZXY')),
      );
      for (const [k, which] of ['upperLid', 'lowerLid'].entries()) {
        const {elements: e} = orange.lids[2 * i + k].pivot;
        shared[which + i].value.set(e[3], e[4], e[5]);
      }
      shared['hollow' + i].value = Math.max(0, this.sunken[i].step(empty && !orange.home ? 1 : 0, dt)); // an eyelid with nothing under it sags
      orange.eyes.pupils[i].value += (pupil - orange.eyes.pupils[i].value) * (1 - exp(-dt * 18));
      orange.eyes.looks[i].value.setFromMatrix4(turn.lookAt(aim, zero, up));
    });
  }
}
const turn = new T.Matrix4(),
  euler = new T.Euler(),
  zero = V(),
  up = V(0, 1, 0);
