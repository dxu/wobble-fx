import * as T from 'three';
import {sunWay} from './skylight.mjs';

// How the orange is lit: the sun with its shadow, and the light of the sky and the
// trees around the clearing, taken from a photo of a real forest.
// The forest itself uses Three.js's own lights. The numbers here match them.
const sunColor = new T.Color(0xffdfa8).multiplyScalar(7.6),
  above = new T.Color(0xd4ecff).multiplyScalar(0.9),
  below = new T.Color(0x849c63).multiplyScalar(0.9);
const glsl = ({r, g, b}) => `vec3(${[r, g, b].map(v => v.toFixed(4)).join(', ')})`;

// Smooth noise comes from a small 3D picture of random numbers: one lookup instead of
// eight random numbers.
export function genNoise(n = 64) {
  const data = new Uint16Array(n ** 3);
  let seed = 9;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed ^ (seed >>> 15), 1 | seed) + 0x6d2b79f5) | 0;
    const t = seed ^ (seed + Math.imul(seed ^ (seed >>> 7), 61 | seed));
    data[i] = T.DataUtils.toHalfFloat(((t ^ (t >>> 14)) >>> 0) / 4294967296);
  }
  const noise = new T.Data3DTexture(data, n, n, n);
  Object.assign(noise, {
    format: T.RedFormat,
    type: T.HalfFloatType,
    wrapS: T.RepeatWrapping,
    wrapT: T.RepeatWrapping,
    wrapR: T.RepeatWrapping,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    unpackAlignment: 2,
    needsUpdate: true,
  });
  return noise;
}

// Soft light from every direction, squeezed into nine colors. After Ravi Ramamoorthi and
// Pat Hanrahan, "An Efficient Representation for Irradiance Environment Maps", 2001.
export function genSkyLight({image: {data, width, height}}) {
  const sums = Array.from({length: 9}, () => new T.Vector3()),
    stride = 8,
    color = new T.Vector3();
  for (let y = stride / 2; y < height; y += stride)
    for (let x = stride / 2; x < width; x += stride) {
      const down = ((y + 0.5) / height) * Math.PI,
        turn = ((x + 0.5) / width - 0.5) * 2 * Math.PI,
        o = 4 * (y * width + x),
        flat = Math.sin(down);
      const a = flat * Math.cos(turn),
        b = Math.cos(down),
        c = flat * Math.sin(turn),
        size = flat * ((Math.PI * stride) / height) * ((2 * Math.PI * stride) / width);
      color.set(...[0, 1, 2].map(i => Math.min(40, T.DataUtils.fromHalfFloat(data[o + i])))).multiplyScalar(size);
      // The last number says how much of each wave is left once a matte surface has blurred it.
      [
        0.282095,
        0.488603 * b,
        0.488603 * c,
        0.488603 * a,
        1.092548 * a * b,
        1.092548 * b * c,
        0.315392 * (3 * c * c - 1),
        1.092548 * a * c,
        0.546274 * (a * a - b * b),
      ].forEach((wave, i) => sums[i].addScaledVector(color, wave * [1, 2 / 3, 2 / 3, 2 / 3, 0.25, 0.25, 0.25, 0.25, 0.25][i]));
    }
  return new Float32Array(sums.flatMap(sum => [...sum]));
}

export const noiseCode = `uniform highp sampler3D noiseMap;
// Hash without Sine by David Hoskins (MIT), https://www.shadertoy.com/view/4djSRW
float h13(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); return textureLod(noiseMap, (i + f * f * (3. - 2. * f) + .5) / 64., 0.).r; }
float fbm(vec3 x) { return n3(x) * .5 + n3(x * 2.03 + 7.) * .27 + n3(x * 4.1 + 3.) * .15 + n3(x * 8.3) * .08; }
float ridge(vec3 x) { return 1. - abs(2. * n3(x) - 1.); }`;

export const maxLumps = 12; // round shapes that darken what's next to them

export const lightCode = `
uniform highp sampler2DShadow shade;
uniform mat4 shadeView;
uniform int shadeTaps; // how often a shadow's soft edge is looked at
uniform sampler2D skyMap;
uniform vec3 skyLight[9];
uniform vec4 lumpFrom[${maxLumps}], lumpTo[${maxLumps}];
uniform vec4 pulse; // where a wave of light started, and how far it has come
uniform float pulseShow;
const vec3 SUN = vec3(${sunWay
  .toArray()
  .map(v => v.toFixed(5))
  .join(', ')}), SUNLIGHT = ${glsl(sunColor)};

float shadow(vec3 P, vec3 N) {
  vec3 c = (shadeView * vec4(P + N * .007, 1.)).xyz;
  if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1.) return 1.;
  float sum = 0., turn = 6.2832 * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584))));
  for (int i = 0; i < shadeTaps; i++) {
    float r = sqrt((float(i) + .5) / float(shadeTaps)) * .0012, t = turn + float(i) * 2.39996;
    sum += texture(shade, vec3(c.xy + r * vec2(cos(t), sin(t)), c.z - .00016));
  }
  return sum / float(shadeTaps);
}
// How much of the sky a spot still sees past his body, arms and legs
float nook(vec3 P, vec3 N) {
  float open = 1.;
  for (int i = 0; i < ${maxLumps}; i++) {
    vec3 a = lumpFrom[i].xyz, ab = lumpTo[i].xyz - a;
    float t = clamp(dot(P - a, ab) / max(dot(ab, ab), 1e-6), 0., 1.), R = mix(lumpFrom[i].w, lumpTo[i].w, t);
    if (R <= 0.) continue;
    vec3 d = a + ab * t - P; float l = length(d); if (l < R * 1.2) continue; d /= l;
    open *= 1. - .85 * clamp(dot(N, d) * .7 + .3, 0., 1.) * min(1., R * R / (l * l));
  }
  return clamp(open, .05, 1.);
}
float ggx(float nh, float a) { a *= a; float d = nh * nh * (a - 1.) + 1.; return a / (3.14159 * d * d); }
float visible(float nl, float nv, float a) { float k = a * .5; return .25 / ((nl * (1. - k) + k) * (nv * (1. - k) + k)); }
// The sun's mirror image on a surface. It has some size, which softens it.
float gleam(vec3 N, vec3 V, vec3 L, float rough, float size, float f0) {
  float nl = dot(N, L);
  if (nl <= 0.) return 0.;
  vec3 H = normalize(L + V);
  float a = max(rough * rough, .004), wide = min(1., a + size), nv = max(dot(N, V), .06);
  return nl * ggx(max(dot(N, H), 0.), wide) * visible(nl, nv, a) * (f0 + (1. - f0) * pow(1. - max(dot(V, H), 0.), 5.));
}
// What a surface mirrors: the forest, blurred as much as the surface is rough
vec3 around(vec3 d, float rough) {
  vec2 at = vec2(atan(d.z, d.x) * .15915494 + .5, asin(clamp(d.y, -1., 1.)) * .31830989 + .5);
  return min(textureLod(skyMap, at, clamp(log2(1. + 1300. * rough * rough), 0., 9.)).rgb, vec3(14.)) * .62;
}
// Soft light from all around that reaches a surface facing N
vec3 ambient(vec3 N) {
  vec3 e = skyLight[0] * .282095 + .488603 * (skyLight[1] * N.y + skyLight[2] * N.z + skyLight[3] * N.x) + 1.092548 * (skyLight[4] * N.x * N.y + skyLight[5] * N.y * N.z + skyLight[7] * N.x * N.z)
    + skyLight[6] * .315392 * (3. * N.z * N.z - 1.) + skyLight[8] * .546274 * (N.x * N.x - N.y * N.y);
  return max(e, vec3(0.)) * .62 + mix(${glsl(below)}, ${glsl(above)}, .5 + .5 * N.y) * .3183;
}
float sunNow = 1.; // how much sun reached the last thing that was lit
struct Skin { vec3 color, soak; float rough, shine, open; }; // soak: how far each color of light travels under the surface
vec3 lightUp(vec3 P, vec3 N, vec3 round, vec3 V, Skin s) {
  float seen = sunNow = shadow(P, round); vec3 soft = normalize(mix(N, round, .6));
  vec3 direct = max(vec3(0.), (vec3(mix(dot(N, SUN), dot(soft, SUN), .7), mix(dot(N, SUN), dot(soft, SUN), .35), dot(N, SUN)) + s.soak) / (1. + s.soak));
  direct *= direct * .25 + .75;
  vec3 sum = s.color * (SUNLIGHT * .3183 * seen * direct + ambient(normalize(mix(N, round, .3))) * s.open);
  sum += SUNLIGHT * seen * (gleam(N, V, SUN, s.rough, .012, .042) * .75 + gleam(N, V, SUN, min(1., s.rough * 2.2), .02, .042) * .35) * s.shine;
  vec3 R = reflect(-V, N); float nv = max(0., dot(N, V)), F = .042 + (max(1. - s.rough, .042) - .042) * pow(1. - nv, 5.);
  sum += around(R, s.rough) * F * s.open * s.shine * .8;
  if (pulseShow > 0.) {
    float off = distance(P, pulse.xyz) - pulse.w;
    sum = mix(sum, vec3(.06, 1.15, .52), pulseShow * min(1., .92 * exp(-off * off * 5200.) + (off < 0. ? .30 * exp(off * 16.) : 0.)));
  }
  return sum;
}`;
