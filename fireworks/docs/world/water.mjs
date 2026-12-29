import * as T from 'three';
import {Pass, View, genTarget} from '../pass.mjs';
import {Random} from '../random.mjs';
import {air} from './air.mjs';

// The bay. A second camera under the water draws the whole scene upside down, and every ripple
// looks up a slightly different spot in that picture. Far away the ripples get smaller than a
// pixel. All they can do there is smear the picture up and down, which gives each light its long
// streak on the water.
const smears = 8;

export class Water {
  constructor(renderer, uniforms) {
    this.renderer = renderer;
    this.camera = new T.PerspectiveCamera();
    this.mirror = new View(renderer);
    this.smeared = Array.from({length: smears}, () => genTarget(4));
    this.smear = new Pass(renderer, smear, {source: {value: null}, texel: {value: new T.Vector2()}});
    this.ripples = genRipples(renderer);
    this.uniforms = {
      ...uniforms, mirror: {value: this.mirror.texture}, mirrorDepth: {value: this.mirror.depthTexture}, clip: {value: new T.Vector2()}, smeared: {value: this.smeared.map(({texture}) => texture)}, mirrorMatrix: {value: new T.Matrix4()},
      ripples: {value: this.ripples.texture}, mirrorTall: {value: 4},
    };
    this.surface = new T.Mesh(new T.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), new T.ShaderMaterial({uniforms: this.uniforms, vertexShader: waterVertex, fragmentShader: waterFragment}));
    this.surface.frustumCulled = false;
  }

  // For a picture of this size. The view in the water gets a `share` of its width and height.
  resize(width, height, share) {
    const wide = Math.round(width * share), tall = Math.round(height * share);
    Object.assign(this, {width, height});
    this.mirror.setSize(wide, tall);
    this.smeared.forEach((target, i) => target.setSize(wide, Math.max(1, tall >> i + 1)));
    this.uniforms.mirrorTall.value = tall;
  }

  // Whether there's any water in the picture: something in it has to lie below the horizon.
  inView({matrixWorld, projectionMatrixInverse}) {
    const eye = new T.Vector3().setFromMatrixPosition(matrixWorld);
    return [[-1, -1], [1, -1], [-1, 1], [1, 1]].some(([x, y]) => new T.Vector3(x, y, 1).applyMatrix4(projectionMatrixInverse).applyMatrix4(matrixWorld).y < eye.y);
  }

  // Everything above the water, seen from below it. `render` draws it into the target. A ripple can
  // reflect something high up that the eye itself doesn't see, so this camera sees from just under the
  // horizon to 46 degrees up, whichever way the eye is tilted. It stays level, like a lens that is only
  // shifted. That keeps upright things upright, so smearing the picture up and down smears each light
  // along itself.
  reflect(eye, render) {
    const {camera, smear: pass, mirror, smeared} = this, ahead = eye.getWorldDirection(new T.Vector3()).setY(0).normalize();
    camera.position.set(eye.position.x, -eye.position.y, eye.position.z);
    camera.lookAt(ahead.add(camera.position));
    camera.updateMatrixWorld();
    Object.assign(camera, {near: eye.near, far: eye.far});
    this.uniforms.clip.value.set(eye.near, eye.far);
    // To the sides it sees what the eye sees and a little more.
    const [wide, , , , , , , , aside] = eye.projectionMatrix.elements, [left, right] = [aside - 1.15, aside + 1.15].map(edge => edge / wide * eye.near);
    camera.projectionMatrix.makePerspective(left, right, 1.04 * eye.near, -.07 * eye.near, eye.near, eye.far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    this.uniforms.mirrorMatrix.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    render(camera, mirror);
    smeared.forEach((target, i) => {
      const from = i ? smeared[i - 1] : mirror, halved = Math.max(0, Math.log2(this.height / 2 / from.height));
      pass.uniforms.source.value = from.texture;
      // The rougher the water, the more a light spreads to the sides as well. It spreads equally far whatever size this view has.
      pass.uniforms.texel.value.set(halved ** 2 * .6 / this.width, 1 / from.height);
      pass.draw(target);
    });
  }
}

// Halve the height again and again, and nearly leave the width alone.
const smear = `
in vec2 at; out vec4 result;
uniform sampler2D source;
uniform vec2 texel;
vec3 near(float x, float y) { return min(texture(source, at + vec2(x, y) * texel).rgb, 40.); }
void main() {
  result = vec4(near(0., 0.) * .3 + (near(-1., -1.) + near(1., 1.)) * .11 + (near(1., -1.) + near(-1., 1.)) * .11 + (near(-1.6, -2.4) + near(1.6, 2.4)) * .065 + (near(1.6, -2.4) + near(-1.6, 2.4)) * .065, 1.);
}`;

// A tile of ripples as slopes, made from many small waves that all fit the tile. It also
// stores the squares of the slopes. Averaged over a wide area, the two tell how rough the
// water is there.
function genRipples(renderer) {
  const random = new Random(11), waves = Array.from({length: 54}, () => {
    const turn = random.range(-1.25, 1.25) + Math.PI / 2, long = 2 + 24 * random.next() ** 1.6;
    const x = Math.round(Math.cos(turn) * long), y = Math.round(Math.sin(turn) * long), size = Math.hypot(x, y) || 1;
    return new T.Vector4(x, y, .5 / size ** .8, random.range(0, 6.283));
  });
  const target = genTarget(512, 512, {generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, anisotropy: 8});
  const pass = new Pass(renderer, `
    in vec2 at; out vec4 result;
    uniform vec4 waves[54];
    void main() {
      vec2 slope = vec2(0.);
      for (int i = 0; i < 54; i++) slope += waves[i].xy / length(waves[i].xy) * waves[i].z * cos(6.2831853 * dot(waves[i].xy, at) + waves[i].w);
      result = vec4(slope, slope * slope);
    }`, {waves: {value: waves}});
  return {texture: target.texture, build: () => pass.draw(target)};
}

const waterVertex = `
varying vec3 vWorld;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
}`;

const waterFragment = air + `
varying vec3 vWorld;
uniform sampler2D mirror, mirrorDepth, smeared[${smears}], ripples;
uniform vec2 clip; // the nearest and the farthest the lower camera sees
uniform mat4 mirrorMatrix;
uniform float time, mirrorTall, reflections;
uniform vec3 still;
vec3 smearedAt(vec2 at, float level) {
  // GLSL can't pick a texture by number, so walk through them.
  vec3 low = texture2D(mirror, at).rgb, high = low;
  int first = int(floor(level));
  ${Array.from({length: smears}, (_, i) => `if (first == ${i}) high = texture2D(smeared[${i}], at).rgb; if (first == ${i + 1}) low = texture2D(smeared[${i}], at).rgb;`).join('\n  ')}
  if (first >= ${smears}) return texture2D(smeared[${smears - 1}], at).rgb;
  return mix(low, high, fract(level));
}
// Where in the picture something lies that is this far away along the mirrored line of sight.
vec2 lookUp(vec3 way, float far) { vec4 at = mirrorMatrix * vec4(vWorld + way * far, 1.); return at.xy / at.w; }
void main() {
  vec3 toWater = vWorld - cameraPosition;
  float far = length(toWater);
  vec3 way = toWater / far;
  // Ripples of four sizes cross each other, and a slow swell rolls underneath.
  vec4 a = texture2D(ripples, vWorld.xz / 23. + time * vec2(.013, .021)), b = texture2D(ripples, vWorld.zx / 7.3 + time * vec2(-.045, .028)), c = texture2D(ripples, vWorld.xz / 97. + time * vec2(-.004, .009)), d = texture2D(ripples, vWorld.xz / 2.9 + time * vec2(.07, -.05)), e = texture2D(ripples, vWorld.zx / 1.13 + time * vec2(-.11, .09));
  const vec4 rise = vec4(.080, .062, .070, .046);
  const float least = .034;
  vec2 slope = a.xy * rise.x + b.yx * rise.y + c.xy * rise.z + d.xy * rise.w + e.yx * least;
  // What's left of the waves that are too small to see from here.
  vec2 spread = (a.zw - a.xy * a.xy) * rise.x * rise.x + (b.wz - b.yx * b.yx) * rise.y * rise.y + (c.zw - c.xy * c.xy) * rise.z * rise.z + (d.zw - d.xy * d.xy) * rise.w * rise.w + (e.wz - e.yx * e.yx) * least * least;
  vec3 normal = normalize(vec3(-slope.x, 1., -slope.y));
  vec3 up = reflect(way, normal);
  up.y = abs(up.y);
  // Ripples too small to see, and the wrinkles the wind puts on them, throw the reflection up and down. Looking flat across the water, you
  // mostly see the sides that lean toward you, so on average it comes from much higher up.
  float rough = sqrt(max(0., spread.x + spread.y) + mix(.0007, .003, smoothstep(10., 160., far)));
  up = normalize(up + vec3(0., 2.5 * rough * rough / (rough + abs(way.y)), 0.));
  // Look as far as the bursts first. If there's a boat or the bridge on the way, look again up to there.
  float depth = texture2D(mirrorDepth, clamp(lookUp(up, 700.), .001, .999)).r * 2. - 1., hit = 2. * clip.x * clip.y / (clip.y + clip.x - depth * (clip.y - clip.x)) - far;
  hit = clamp(hit, 4., 700.);
  vec2 at = lookUp(up, hit);
  float level = clamp(log2(max(1., abs(lookUp(normalize(up + vec3(0., rough * 1.5, 0.)), hit).y - at.y) * mirrorTall)), 0., ${smears}.);
  vec3 seen = smearedAt(clamp(at, .001, .999), level);
  // A little brighter than it would be, like in a photo with a long exposure.
  seen *= 1.6;
  // Outside of what the lower camera saw there is only sky.
  vec2 edge = smoothstep(vec2(0.), vec2(.04), at) * smoothstep(vec2(0.), vec2(.04), 1. - at);
  seen = mix(airAt(up), seen, edge.x * edge.y);
  // Water mirrors more the flatter you look across it (Christophe Schlick's approximation).
  float mirrored = .02 + .98 * pow(clamp(1. - max(0., dot(-way, normal)) * .85 - rough * .25, 0., 1.), 5.);
  vec3 color = mix(vec3(.0012, .0036, .0052), seen, mirrored);
  // Without the layer it's a plain blue floor.
  color = mix(still + lampsOn(vWorld, vec3(0., 1., 0.), 0.) * vec3(.012, .022, .034), color, reflections);
  gl_FragColor = vec4(throughAir(color, cameraPosition, vWorld), 1.);
}`;
