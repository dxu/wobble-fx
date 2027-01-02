// A real actor's zombie walk, from the 100STYLE recordings by Ian Mason (CC BY 4.0). Gives every joint's turn at any moment.
import * as T from 'three';
export class Actor {
  constructor(info, raw) {
    const n = info.names.length;
    Object.assign(this, info);
    this.turns = new Int16Array(raw, 0, info.frames * n * 4);
    this.places = new Float32Array(raw.slice(info.frames * n * 8));
    this.id = Object.fromEntries(info.names.map((a, i) => [a, i]));
    this.now = info.names.map(() => new T.Quaternion());
    this.root = new T.Vector3();
    this.seconds = info.frames / info.fps;
    let sum = 0;
    for (let i = 0; i < info.frames; i++) sum += this.places[3 * i + 1];
    this.height = sum / info.frames;
  }
  joint(name) {
    return this.now[this.id[name]];
  }
  at(t) {
    const F = this.frames,
      f = (((t * this.fps) % F) + F) % F,
      i = Math.floor(f),
      k = f - i,
      j = (i + 1) % F,
      n = this.names.length,
      p = this.places;
    for (let c = 0; c < n; c++) {
      a.fromArray(this.turns, 4 * (i * n + c));
      b.fromArray(this.turns, 4 * (j * n + c));
      if (a.dot(b) < 0) b.set(-b.x, -b.y, -b.z, -b.w);
      this.now[c].set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k, a.w + (b.w - a.w) * k).normalize();
    }
    const z = j ? p[3 * j + 2] : p[3 * i + 2] + p[3 * i + 2] - p[3 * i - 1];
    this.root.set(
      p[3 * i] + (p[3 * j] - p[3 * i]) * k,
      p[3 * i + 1] + (p[3 * j + 1] - p[3 * i + 1]) * k,
      p[3 * i + 2] + (z - p[3 * i + 2]) * k + Math.floor((t * this.fps) / F) * this.travel,
    );
  }
}
const a = new T.Quaternion(),
  b = new T.Quaternion();
