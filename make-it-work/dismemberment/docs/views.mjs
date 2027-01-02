// The camera's guided views. It glides from one to the next, until someone takes hold of it.
const smooth = t => t * t * t * (t * (t * 6 - 15) + 10),
  mix = (a, b, t) => a + (b - a) * t,
  clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// As in lab.mjs: how far around him and above him in degrees, how far away in meters, and what it looks at: to his left, above
// the ground, and in front of him. `drift` keeps it going around him, that many degrees a second.
export const views = {
  front: {yaw: -14, pitch: 5, gap: 2.95, at: [0, 0.53, 0]},
  orbit: {yaw: 40, pitch: 10, gap: 3.15, at: [0, 0.5, 0], drift: 11},
  overhead: {yaw: -10, pitch: 47, gap: 3.2, at: [0, 0.36, 0]},
};

const GLIDE = 1.1; // seconds
export class Operator {
  // `calm` is a media query. While it matches, the camera cuts instead of gliding.
  constructor(eye, calm) {
    Object.assign(this, {eye, calm, room: 1, gliding: null});
    this.view = null; // the guided view, or null while someone else holds the camera
  }
  // How much further away than a wide window needs, for a narrow one
  fit(room) {
    this.eye.gap *= room / this.room;
    this.room = room;
  }
  go(view, glides = !this.calm.matches) {
    const {eye} = this,
      from = {yaw: mod(eye.yaw - view.yaw) + view.yaw, pitch: eye.pitch, gap: eye.gap / this.room, at: eye.at.toArray()};
    this.view = view;
    this.turned = 0;
    this.gliding = {from, time: glides ? 0 : GLIDE};
    this.step(0);
  }
  letGo() {
    this.view = this.gliding = null;
  }
  // Turn and tilt by hand, in degrees
  turn(yaw, pitch) {
    this.letGo();
    this.eye.yaw += yaw;
    this.eye.pitch = clamp(this.eye.pitch + pitch, 0, 55);
  }
  zoom(times) {
    this.letGo();
    this.eye.gap = clamp(this.eye.gap * times, 1.1, 5.5 * this.room);
  }
  step(dt) {
    const {view, gliding, eye, room} = this;
    if (!view || (!gliding && !view.drift)) return;
    if (!this.calm.matches) this.turned += dt * (view.drift ?? 0);
    const t = gliding ? smooth(Math.min(1, (gliding.time += dt) / GLIDE)) : 1,
      {from} = gliding ?? {from: view};
    eye.yaw = mix(from.yaw, view.yaw, t) + this.turned;
    eye.pitch = mix(from.pitch, view.pitch, t);
    eye.gap = mix(from.gap, view.gap, t) * room;
    eye.at.set(...view.at.map((x, i) => mix(from.at[i], x, t)));
    if (t === 1) this.gliding = null;
  }
}
const mod = angle => ((((angle + 180) % 360) + 360) % 360) - 180;
