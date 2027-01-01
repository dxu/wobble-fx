import * as T from 'three';
import {air} from './air.mjs';
import {scramble} from '../random.mjs';

// The night sky: haze that gets lighter toward the city, thin cloud and a few stars. A burst
// lights the haze around it, and the cloud over it.
export function genSky(uniforms) {
  const own = {...uniforms, clouds: {...uniforms.waves}, fromClip: {value: new T.Matrix4()}, eye: {value: new T.Vector3()}};
  const geometry = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  // It's as far away as can be and drawn after everything solid, so it's only worked out where it shows.
  const sky = new T.Mesh(geometry, new T.ShaderMaterial({
    uniforms: own, depthWrite: false,
    vertexShader: 'uniform mat4 fromClip; uniform vec3 eye; varying vec3 vWay; void main() { gl_Position = vec4(position.xy, 1., 1.); vec4 far = fromClip * gl_Position; vWay = far.xyz / far.w - eye; }',
    fragmentShader: `
      ${air}
      ${scramble}
      varying vec3 vWay;
      uniform vec3 eye;
      uniform mediump sampler3D clouds;
      uniform float tall, time;
      // One star in each cell of a grid around the sky, most of them too faint to see.
      float stars(vec3 way) {
        vec2 at = vec2(atan(way.x, -way.z) * 30., way.y * 38.), cell = floor(at);
        uint id = uint(int(cell.x) + 512) * 1024u + uint(int(cell.y) + 512);
        vec2 off = (at - cell - .15 - .7 * vec2(chance(id, 1u), chance(id, 2u))) * vec2(sqrt(max(.05, 1. - way.y * way.y)), 1.);
        float size = 24. / tall;
        return pow(chance(id, 3u), 16.) * exp(-dot(off, off) / (size * size) * .5) * smoothstep(.10, .5, way.y);
      }
      void main() {
        vec3 way = normalize(vWay);
        way.y = max(way.y, 0.);
        // Thin cloud on a ceiling 900 metres up.
        vec3 there = way * (900. / max(way.y, .035)) + vec3(time * 5., 0., time * -1.);
        float cloud = texture(clouds, vec3(there.xz / 5200., .31)).r * .62 + texture(clouds, vec3(there.xz / 1500., .62)).r * .38;
        cloud = smoothstep(.44, .74, cloud) * smoothstep(.02, .16, way.y);
        vec3 glow = lampsInAir(eye, way, 5000.) * haze * .020;
        vec3 color = airAt(way) * (1. + 1.5 * cloud) + glow * (1. + .9 * cloud) + vec3(.62, .75, 1.) * stars(way) * .45 * (1. - cloud) * exp(-dot(glow, vec3(60.)));
        gl_FragColor = vec4(color, 1.);
      }`,
  }));
  Object.assign(sky, {frustumCulled: false, renderOrder: 1});
  sky.onBeforeRender = (renderer, scene, camera) => {
    own.fromClip.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    own.eye.value.setFromMatrixPosition(camera.matrixWorld);
    sky.material.uniformsNeedUpdate = true;
  };
  return sky;
}
