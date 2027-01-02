import {layers} from './layers.mjs';

// Switches the layers. A change starts at a burst and spreads over the picture as a ring, so for
// a moment both versions stand side by side. While that lasts, the lab draws every frame twice.
const seconds = .75;

export class Switches {
  // The shaders read these: 1 is on, 0 is off.
  layers = Object.fromEntries(layers.map(({key}) => [key, {value: 1}]));
  was = Object.fromEntries(layers.map(({key}) => [key, 1]));
  now = {...this.was};
  ring = null; // where it started, and how far it has come, from 0 to 1

  // Turn some layers on or off. The ring starts at `from`, a place in the sky. Without one it
  // happens at once.
  set(changes, from = null) {
    const changed = Object.entries(changes).some(([key, on]) => this.now[key] !== +on);
    if (!changed) return;
    this.was = {...this.now};
    for (const [key, on] of Object.entries(changes)) this.now[key] = +on;
    this.ring = from && {from, far: 0};
  }
  step(passed) {
    if (this.ring && (this.ring.far += passed / seconds) >= 1) this.ring = null;
  }
  wear(values) { for (const key in values) this.layers[key].value = values[key]; }
}
