import * as T from 'three';
import {air} from './air.mjs';

// Cables, ropes, masts and railings: lines with a real thickness in metres. One thinner than a
// pixel is drawn a pixel wide and see-through instead, so it never breaks up into dots.
export class Wires {
  from = []; to = []; looks = [];
  place = new T.Matrix4();
  line(a, b, thick, shade = .3) {
    this.from.push(...new T.Vector3(...a).applyMatrix4(this.place));
    this.to.push(...new T.Vector3(...b).applyMatrix4(this.place));
    this.looks.push(thick, shade);
  }
  // `surface` is GLSL for its color, from `vPaint` and `normal`.
  build(uniforms, {declare = '', surface = 'vPaint * (airAt(vec3(normal.x, .25, normal.z)) * 2.2 + lampsOn(vWorld, normal, .3))'} = {}) {
    const geometry = Object.assign(new T.InstancedBufferGeometry(), {instanceCount: this.looks.length / 2});
    geometry.setAttribute('position', new T.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, -1, 0, 1, 1, 0, 0, 1, 0], 3));
    const add = (name, list, size) => geometry.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(list), size));
    add('from', this.from, 3); add('to', this.to, 3); add('look', this.looks, 2);
    const mesh = new T.Mesh(geometry, new T.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, side: T.DoubleSide,
      vertexShader: `
        attribute vec3 from, to;
        attribute vec2 look; // thickness, and how light its paint is
        uniform float tall;
        varying vec3 vWorld, vAlong;
        varying float vPaint, vShare, vSide;
        void main() {
          vec3 at = mix(from, to, position.x);
          vWorld = at; vAlong = normalize(to - from); vPaint = look.y; vSide = position.y;
          vec4 a = viewMatrix * vec4(from, 1.), b = viewMatrix * vec4(to, 1.), here = mix(a, b, position.x);
          vec2 way = b.xy * a.z - a.xy * b.z;
          way = length(way) > 1e-6 ? normalize(way) : vec2(0., 1.);
          float pixel = -here.z * 2. / (projectionMatrix[1][1] * tall), drawn = max(look.x, pixel * 1.2);
          vShare = look.x / drawn;
          // Nobody can see one this thin.
          if (vShare < .07) { gl_Position = vec4(9.); return; }
          here.xy += vec2(-way.y, way.x) * position.y * drawn * .5;
          gl_Position = projectionMatrix * here;
        }`,
      fragmentShader: `
        varying vec3 vWorld, vAlong;
        varying float vPaint, vShare, vSide;
        ${air}
        ${declare}
        void main() {
          // It's round, so it turns toward the eye in the middle and away at its sides.
          vec3 toEye = normalize(cameraPosition - vWorld), side = normalize(cross(vAlong, toEye)), normal = normalize(cross(side, vAlong) * sqrt(max(0., 1. - vSide * vSide)) + side * vSide);
          gl_FragColor = vec4(throughAir(${surface}, cameraPosition, vWorld), vShare);
        }`,
    }));
    return Object.assign(mesh, {frustumCulled: false, renderOrder: 2});
  }
}
