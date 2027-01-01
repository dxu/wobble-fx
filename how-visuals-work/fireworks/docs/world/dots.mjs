import * as T from 'three';
import {air} from './air.mjs';

// Every small light in the bay: street lamps, windows on the hills, beacons, cars. Each is one
// dot with a size in metres. A dot smaller than a pixel is drawn larger and dimmer.
export class Dots {
  places = []; colors = []; looks = []; travels = [];
  place = new T.Matrix4();
  // `blink` is how many seconds pass from one flash to the next. `travel` carries a dot along a
  // line and back to its start: {by, speed, start}, in metres and metres per second.
  add(at, color, size, {blink = 0, travel} = {}) {
    const by = travel ? new T.Vector3(...travel.by) : new T.Vector3();
    this.places.push(...new T.Vector3(...at).applyMatrix4(this.place));
    this.colors.push(...color);
    this.looks.push(size, blink, travel ? travel.speed / by.length() : 0, travel?.start ?? 0);
    this.travels.push(...by);
  }
  build(uniforms) {
    const geometry = Object.assign(new T.InstancedBufferGeometry(), {instanceCount: this.places.length / 3});
    geometry.setAttribute('position', new T.Float32BufferAttribute([-1.7321, -1, 0, 1.7321, -1, 0, 0, 2, 0], 3));
    const add = (name, list, size) => geometry.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(list), size));
    add('at', this.places, 3); add('color', this.colors, 3); add('look', this.looks, 4); add('travel', this.travels, 3);
    const mesh = new T.Mesh(geometry, new T.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor,
      vertexShader: `
        attribute vec3 at, color, travel;
        attribute vec4 look; // size, seconds between flashes, trips per second, where it starts
        uniform float tall, time, haze;
        varying vec2 vDot;
        varying vec3 vColor;
        void main() {
          vec3 here = at + travel * fract(look.w + time * look.z);
          vec4 seen = viewMatrix * vec4(here, 1.);
          float pixel = -seen.z * 2. / (projectionMatrix[1][1] * tall), drawn = max(look.x, pixel * 1.1);
          vDot = position.xy * 1.25;
          seen.xy += vDot * drawn;
          seen.z += drawn * 2.; // in front of whatever it's fixed to
          gl_Position = projectionMatrix * seen;
          float lit = look.y > 0. ? smoothstep(.62, .7, fract(time / look.y + look.w)) * (1. - smoothstep(.9, 1., fract(time / look.y + look.w))) : 1.;
          vColor = color * lit * look.x * look.x / (drawn * drawn) * exp(seen.z * haze);
        }`,
      fragmentShader: `
        varying vec2 vDot;
        varying vec3 vColor;
        void main() { gl_FragColor = vec4(vColor * exp(-dot(vDot, vDot) * 2.6), 0.); }`,
    }));
    return Object.assign(mesh, {frustumCulled: false, renderOrder: 3});
  }
}
