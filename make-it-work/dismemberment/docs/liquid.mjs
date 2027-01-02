import * as T from 'three';
import {draw, pass, send} from './pass.mjs';

// All the juice in the air is drawn as soft balls. Where balls overlap their softness
// adds up, and only the places where the sum is high enough are drawn. So neighbors
// melt together into ropes and sheets, and come apart into drops when they spread.
// These are "metaballs", worked out on the screen instead of in 3D.

export const amber = new T.Color(0xff850c); // The color of juice.
const most = 7000;

export class Liquid {
  // `flat`: draws every ball as a square that works out how round it would be there. That is 2 triangles instead of 320.
  constructor(flat = false) {
    this.count = 0;
    this.balls = new T.InstancedMesh(
      flat ? new T.PlaneGeometry(2, 2) : new T.IcosahedronGeometry(1, 2),
      new T.ShaderMaterial({
        glslVersion: T.GLSL3,
        defines: flat ? {FLAT: 1} : {},
        uniforms: {solidDepth: {value: null}, range: {value: new T.Vector2()}, scale: {value: 1}},
        vertexShader: ballVertex,
        fragmentShader: ballFragment,
        transparent: true,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneFactor,
        depthTest: false,
        depthWrite: false,
      }),
      most,
    );
    this.balls.frustumCulled = false;
    this.balls.instanceMatrix.setUsage(T.DynamicDrawUsage);
    [this.sum, this.half, this.calm] = [0, 1, 2].map(() => new T.WebGLRenderTarget(4, 4, {count: 2, type: T.HalfFloatType, depthBuffer: false}));
    this.blur = pass(blurFragment, {surface: {value: null}, place: {value: null}, stride: {value: new T.Vector2()}}, {glslVersion: T.GLSL3});
  }

  start() {
    this.count = 0;
  }

  // Balls can be stretched along a direction, to fill the gaps in a thin strand.
  add(at, radius, way = null, long = 1) {
    if (this.count === most || radius < 2e-4) return;
    if (way) turn.setFromUnitVectors(up, along.copy(way).normalize());
    else turn.identity();
    const wide = radius * 1.28; // The threshold trims this back to the radius asked for.
    this.balls.setMatrixAt(
      this.count++,
      matrix.compose(at, turn, size.set(wide / Math.sqrt(long) ** 0.6, wide * long, wide / Math.sqrt(long) ** 0.6)),
    );
  }

  finish() {
    this.balls.count = this.count;
    send(this.balls.instanceMatrix, this.count);
  }

  // Add up every ball in front of the solid scene. Then make a calmer, blurred copy,
  // so a crowd of small balls shades like one smooth surface. It can be smaller than the scene by `scale`, since only the
  // sum gets blurry and not the edge of the juice.
  draw(renderer, camera, solid, scale = 1) {
    const width = Math.ceil(solid.width * scale),
      height = Math.ceil(solid.height * scale);
    if (this.sum.width !== width || this.sum.height !== height) for (const target of [this.sum, this.half, this.calm]) target.setSize(width, height);
    this.balls.material.uniforms.solidDepth.value = solid.depthTexture;
    this.balls.material.uniforms.scale.value = scale;
    this.balls.material.uniforms.range.value.set(camera.near, camera.far);
    renderer.setRenderTarget(this.sum);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.balls, camera);
    const {surface, place, stride} = this.blur.material.uniforms,
      reach = (height / 1350) * 1.7; // as wide for any size
    for (const [from, to, x, y] of [
      [this.sum, this.half, reach / width, 0],
      [this.half, this.calm, 0, reach / height],
    ]) {
      [surface.value, place.value] = from.textures;
      stride.value.set(x, y);
      draw(renderer, this.blur, to);
    }
  }
}
const turn = new T.Quaternion(),
  matrix = new T.Matrix4(),
  up = new T.Vector3(0, 1, 0),
  along = new T.Vector3(),
  size = new T.Vector3();

const ballVertex = `
#ifdef FLAT
// A long ball seen from the side is an ellipse. 'vSpot': where this is in it, across and along. 'vShort': its width against its length, squared
out vec2 vSpot; out float vFar, vThick; flat out float vShort;
void main() {
  vec3 along = mat3(viewMatrix) * instanceMatrix[1].xyz, middle = (viewMatrix * vec4(instanceMatrix[3].xyz, 1.)).xyz;
  float wide = length(instanceMatrix[0].xyz), side = length(along.xy);
  vec2 way = side > 1e-6 ? along.xy / side : vec2(0., 1.);
  float tilt = along.z / length(along), reach = sqrt(side * side + wide * wide * tilt * tilt);
  vSpot = position.xy; vThick = wide; vFar = -middle.z; vShort = wide * wide / (reach * reach);
  gl_Position = projectionMatrix * vec4(middle + vec3(way * position.y * reach + vec2(way.y, -way.x) * position.x * wide, 0.), 1.);
}
#else
out vec3 vNormalView;
out float vFar, vThick;
void main() {
  mat3 place = mat3(instanceMatrix);
  vec3 squared = vec3(dot(place[0], place[0]), dot(place[1], place[1]), dot(place[2], place[2]));
  vNormalView = mat3(viewMatrix) * (place * (normal / squared));
  vThick = sqrt(squared.x);
  vec4 view = viewMatrix * instanceMatrix * vec4(position, 1.);
  vFar = -view.z;
  gl_Position = projectionMatrix * view;
}
#endif`;
const ballFragment = `
uniform sampler2D solidDepth;
uniform vec2 range; // near and far
uniform float scale; // how much smaller this picture is than the scene
#ifdef FLAT
in vec2 vSpot; in float vFar, vThick; flat in float vShort;
#else
in vec3 vNormalView;
in float vFar, vThick;
#endif
layout(location = 0) out vec4 surface; // unused, unused, thickness, softness
layout(location = 1) out vec4 place;   // distance from the eye
void main() {
  // Compare with the solid scene by hand, since this picture has no depth of its own.
  float depth = texelFetch(solidDepth, ivec2(gl_FragCoord.xy / scale), 0).r, behind = range.x * range.y / (range.y - depth * (range.y - range.x));
#ifdef FLAT
  float front = 1. - dot(vSpot, vSpot); if (front <= 0.) discard;
  float far = vFar - vThick * sqrt(front), soft = front / (1. - vSpot.y * vSpot.y * (1. - vShort)); if (far > behind + .012) discard;
#else
  if (vFar > behind + .012 || !gl_FrontFacing) discard;
  vec3 N = normalize(vNormalView);
  float soft = N.z * N.z, far = vFar;
#endif
  surface = vec4(0., 0., 2.2 * vThick * soft, soft); // A little flatter than a true ball, so its rim doesn't sparkle.
  place = vec4(far * soft, 0., 0., 0.);
}`;

const blurFragment = `
uniform sampler2D surface, place;
uniform vec2 stride;
layout(location = 0) out vec4 calmSurface;
layout(location = 1) out vec4 calmPlace;
void main() {
  calmSurface = calmPlace = vec4(0.);
  float total = 0.;
  for (int i = -4; i <= 4; i++) {
    float weight = exp(-float(i * i) / 7.);
    calmSurface += texture(surface, vUv + stride * float(i)) * weight;
    calmPlace += texture(place, vUv + stride * float(i)) * weight;
    total += weight;
  }
  calmSurface /= total;
  calmPlace /= total;
}`;

// The second half: turn the sum into juice, in front of the solid picture. It bends
// what is behind it and soaks up blue, then green, the thicker it is.
export const meltShader = `
uniform sampler2D solid, solidDepth, surface, place, calmSurface, calmPlace, sky;
uniform vec3 sunWay, amber, eye;
uniform mat4 fromClip, viewToWorld;
uniform vec2 range;
uniform float pixelAngle; // how wide one pixel is, one meter away
uniform bool wet;
vec3 skyAt(vec3 way) {
  vec2 at = vec2(atan(way.z, way.x) * .15915494 + .5, asin(clamp(way.y, -1., 1.)) * .31830989 + .5);
  return min(textureLod(sky, at, 0.).rgb, vec3(12.));
}
void main() {
  vec3 behind = texture2D(solid, vUv).rgb;
  gl_FragColor = vec4(behind, 1.);
  gl_FragDepth = texture2D(solidDepth, vUv).r;
  if (!wet) return;
  vec4 crisp = texture2D(surface, vUv), calm = texture2D(calmSurface, vUv);
  float crowd = smoothstep(.45, 1.1, calm.a); // 1 where many balls overlap
  vec4 sum = mix(crisp, calm, crowd);
  sum.a = max(sum.a, calm.a * 1.1);
  float edge = clamp(fwidth(sum.a), .02, .30), shown = smoothstep(.38 - edge, .38 + edge, sum.a);
  if (sum.a < .05 || shown <= 0.) return;

  // The surface tilts where the thickness changes, just like the side of a hill. Near
  // the edge of the melted shape it also rounds off.
  float far = mix(texture2D(place, vUv).r, texture2D(calmPlace, vUv).r, crowd) / mix(crisp.a, calm.a, crowd);
  if (!(far > range.x)) far = texture2D(calmPlace, vUv).r / calm.a;
  vec2 one = 1. / vec2(textureSize(surface, 0));
  vec4 across = mix(texture2D(surface, vUv + vec2(one.x, 0.)) - texture2D(surface, vUv - vec2(one.x, 0.)),
    texture2D(calmSurface, vUv + vec2(one.x, 0.)) - texture2D(calmSurface, vUv - vec2(one.x, 0.)), crowd);
  vec4 upward = mix(texture2D(surface, vUv + vec2(0., one.y)) - texture2D(surface, vUv - vec2(0., one.y)),
    texture2D(calmSurface, vUv + vec2(0., one.y)) - texture2D(calmSurface, vUv - vec2(0., one.y)), crowd);
  vec2 slope = vec2(across.b, upward.b) * .5 / (far * pixelAngle * 2.), fall = vec2(across.a, upward.a);
  float rim = 1. - smoothstep(.38, .85, sum.a);
  vec2 lean = -slope * .9 - fall / max(length(fall), 1e-4) * rim * rim * 1.5;
  vec3 facingUs = normalize(vec3(lean, 1.));
  vec3 N = mat3(viewToWorld) * facingUs;
  vec4 end = fromClip * vec4(vUv * 2. - 1., 0., 1.);
  vec3 V = normalize(eye - end.xyz / end.w);
  float path = min(sum.b * .8, .06), facing = clamp(dot(N, V), 0., 1.);

  vec2 size = vec2(textureSize(solid, 0));
  vec2 bend = -facingUs.xy * min(.05, path * 2.6) * vec2(size.y / size.x, 1.);
  vec3 clear = texture2D(solid, clamp(vUv + bend, .002, .998)).rgb * exp(-path * vec3(.6, 26., 190.));
  // Pulp makes juice cloudy, so light wanders around inside and it glows all over, most
  // of all against the sun. Thick juice glows a deeper orange.
  float lit = .95 + .30 * N.y + 1.15 * max(0., dot(N, sunWay) * .7 + .3) + 2. * pow(max(0., dot(-V, sunWay)), 3.);
  vec3 glow = amber * mix(vec3(1.85, 2.5, 5.), vec3(1.75, 1.12, .6), 1. - exp(-path * 85.));
  vec3 color = mix(clear, glow * lit, 1. - exp(-path * 42.));
  float mirror = .06 + .85 * pow(1. - facing, 3.);
  vec3 bounce = reflect(-V, N);
  float glint = max(0., dot(bounce, sunWay));
  color = mix(color, skyAt(bounce), mirror) + vec3(1., .95, .85) * (16. * pow(glint, 260.) + 1.8 * pow(glint, 48.) + .45 * pow(glint, 12.));
  gl_FragColor.rgb = mix(behind, color, shown);
  if (shown > .5) gl_FragDepth = (range.y / (range.y - range.x)) * (1. - range.x / far);
}`;
