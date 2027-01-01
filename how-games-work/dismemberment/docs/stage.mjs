import * as T from 'three';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {Backdrop} from './backdrop.mjs';
import {genForest} from './forest.mjs';
import {genNoise, genSkyLight} from './light.mjs';
import {amber, meltShader} from './liquid.mjs';
import {draw, drawn, pass, vertexShader} from './pass.mjs';
import {buildShaders} from './shaders.mjs';
import {genSkylight, sunWay, useSkylight} from './skylight.mjs';

// The stage draws the clearing and whichever orange is standing in it. A frame is:
//   solid   the forest and the orange
//   wet     the same picture with juice in front, melted together from soft balls
//   air     sunbeams in the mist
//   glow    light spilling from the brightest parts
//   finish  lens blur, then everything above, developed like film
// Hit zones and the health bar go on top, untouched by any of it.

// How finely all of that is drawn. `pixels`: how many at most. `samples`: how often each edge is looked at. `taps` and `beams`:
// steps of the lens blur and the sunbeams. `juice`: how big its picture is next to the scene's. `shadows`: how wide the sun's
// picture is. `trees`: whether they are drawn every time, or once on a backdrop. `plants`: how many of the others there are, up to 1. `shade`: after how
// many pictures his shadow is drawn again. `glow`: how many times the picture is made smaller for it. `corners`: how many small round things have, up to 1. `matte`: whether the
// scenery goes without shine. `small`: whether he is the smaller model. `lean`: whether his own pictures are the smallest ones, to go
// easy on memory.
// `fine`: see solid.mjs. `needs`: how fast the graphics chip has to be, see speed.mjs.
export const levels = [
  {
    name: 'lowest',
    needs: 0,
    pixels: 0.5e6,
    samples: 0,
    taps: 4,
    beams: 6,
    juice: 0.5,
    shadows: 1024,
    shade: 2,
    trees: false,
    plants: 0.35,
    glow: 3,
    corners: 0.3,
    matte: true,
    small: true,
    lean: true,
    fine: 0,
  },
  {
    name: 'low',
    needs: 35,
    pixels: 0.8e6,
    samples: 2,
    taps: 6,
    beams: 10,
    juice: 0.5,
    shadows: 1536,
    shade: 2,
    trees: false,
    plants: 0.6,
    glow: 4,
    corners: 0.4,
    matte: true,
    small: true,
    fine: 0,
  },
  {
    name: 'middle',
    needs: 130,
    pixels: 1.5e6,
    samples: 4,
    taps: 10,
    beams: 16,
    juice: 0.5,
    shadows: 2048,
    shade: 1,
    trees: false,
    plants: 1,
    glow: 5,
    corners: 0.5,
    matte: false,
    small: false,
    fine: 2,
  },
  {
    name: 'high',
    needs: 380,
    pixels: 2.6e6,
    samples: 4,
    taps: 20,
    beams: 40,
    juice: 1,
    shadows: 3072,
    shade: 1,
    trees: true,
    plants: 1,
    glow: 5,
    corners: 1,
    matte: false,
    small: false,
    fine: 6,
  },
];
export function genRenderer(canvas) {
  let renderer;
  try {
    renderer = new T.WebGLRenderer({canvas, antialias: false, powerPreference: 'high-performance'});
  } catch (error) {
    // Safari on iOS 16.7 can get stuck: it gives a page WebGL and takes it away at once, every time. See https://bugs.webkit.org/show_bug.cgi?id=262628
    throw canvas.getContext('webgl2')?.isContextLost() ? new Error('WebGL is stuck') : error;
  }
  if (!['EXT_color_buffer_float', 'EXT_color_buffer_half_float'].some(name => renderer.extensions.has(name)))
    throw new Error("This WebGL can't draw into floating-point textures");
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  return renderer;
}
// Which levels it can change to later: all the simpler ones, and one finer. What only the others need isn't kept.
export const reachable = level => levels.slice(0, levels.indexOf(level) + 2);
// `level`: the one to start with. Its `samples`, `shadows`, `corners` and `fine` stay for good, see `ease`. `phone`: whether the forest's
// pictures are half as large, which a small screen doesn't show.
export async function genStage(renderer, level, phone = false) {
  const scene = new T.Scene(),
    liquids = new T.Scene(),
    overlay = new T.Scene(),
    breeze = {value: 0};
  let shown = null;
  scene.background = new T.Color(0x86ab98);
  scene.fog = new T.FogExp2(0x46695d, 0.06);
  const sun = new T.DirectionalLight(0xffdfa8, 7.6);
  sun.position.copy(sunWay).multiplyScalar(19);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {left: -7, right: 7, top: 7, bottom: -7, near: 0.1, far: 40});
  Object.assign(sun.shadow, {bias: -0.00016, normalBias: 0.008, radius: 2.4});
  scene.add(sun, new T.HemisphereLight(0xd4ecff, 0x849c63, 0.9));

  // The ground shows the juice of whichever orange is on stage, and the shade under it.
  const juice = {
    juiceMap: {value: null},
    juiceArea: {value: new T.Vector4(0, 0, 1, 1)},
    juiceColor: {value: amber},
    underMap: {value: null},
    juiceSoft: {value: true},
    blockers: {value: Array.from({length: 8}, () => new T.Vector4(0, 9, 0, 0))},
  };
  const lost = []; // A model loads without a picture it couldn't get. Don't start like that.
  T.DefaultLoadingManager.onError = file => lost.push(file);
  if (phone) T.DefaultLoadingManager.setURLModifier(file => file.replace(/^assets\/(.+\.webp)$/, 'assets/half/$1'));
  const later = reachable(level),
    most = Math.max(...later.map(({plants}) => plants)), // the largest share of the plants it will ever draw
    [sky] = await Promise.all([new HDRLoader().loadAsync('assets/forest.hdr'), genForest(scene, juice, {...level, plants: most})]);
  if (lost.length) throw new Error('Missing ' + lost.join(', '));
  Object.assign(sky, {
    mapping: T.EquirectangularReflectionMapping,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    wrapS: T.RepeatWrapping,
    needsUpdate: true,
  });
  const colors = genSkyLight(sky),
    bright = 0.62;
  // A matte surface only needs the soft light from all around, and nine colors are enough for that. Three.js wants them as they are
  // before a matte surface blurs them.
  if (level.matte)
    scene.add(new T.LightProbe(new T.SphericalHarmonics3().fromArray(colors.map((v, i) => v / (i < 3 ? 1 : i < 12 ? 2 / 3 : 1 / 4))), bright));
  else Object.assign(scene, {environment: sky, environmentIntensity: bright});
  // Whatever still shines mirrors the sky by itself then.
  const mirror = thing => {
    if (level.matte)
      thing.traverse(({material}) => {
        if (material?.isMeshStandardMaterial) Object.assign(material, {envMap: sky, envMapIntensity: material.envMapIntensity * bright});
      });
  };
  mirror(scene);

  const skylight = genSkylight(renderer, scene),
    scenery = new Set();
  scene.traverse(({isMesh, material}) => {
    if (isMesh) scenery.add(material);
  });
  for (const material of scenery) useSkylight(material, skylight.texture, breeze);
  let still = [];
  scene.traverse(mesh => {
    if (mesh.isMesh && mesh.castShadow) still.push(mesh);
  });
  const copy = genShadowCopy(scene, sun),
    trees = scene.children.filter(({name}) => name === 'Tree'),
    plants = scene.children.filter(({isMesh, name, material}) => isMesh && name !== 'Tree' && material.alphaTest);
  for (const {isInstancedMesh, count, geometry, userData} of plants) userData.all = isInstancedMesh ? count : geometry.index.count / 3;
  const backdrop = new Backdrop(renderer, scene, trees, phone ? 768 : 1024);
  let prepared = false,
    pictures = 0;

  const target = (options = {}) => new T.WebGLRenderTarget(4, 4, {type: T.HalfFloatType, depthBuffer: false, ...options});
  const withDepth = samples => target({depthBuffer: true, samples, depthTexture: new T.DepthTexture(4, 4, T.UnsignedIntType)});
  const solid = withDepth(level.samples),
    wet = withDepth(0),
    air = target(),
    glow = Array.from({length: 5}, () => target());
  const spot = {value: new T.Vector4(0, 0, 0, 1)},
    spotShow = {value: 0}; // where a green glow asks you to look, how big it is, and how strong
  const view = {
    spot,
    spotShow,
    picture: {value: null},
    depth: {value: null},
    air: {value: air.texture},
    glow: {value: glow[0].texture},
    sunDepth: {value: null},
    sunMatrix: {value: sun.shadow.matrix},
    fromClip: {value: new T.Matrix4()},
    eye: {value: new T.Vector3()},
    pixel: {value: new T.Vector2()},
    range: {value: new T.Vector2()},
    focus: {value: 2},
    blur: {value: 1},
    taps: {value: 20},
    beams: {value: 40},
  };
  const juiceView = {
    ...view,
    solid: {value: solid.texture},
    solidDepth: {value: solid.depthTexture},
    surface: {value: null},
    place: {value: null},
    calmSurface: {value: null},
    calmPlace: {value: null},
    sky: {value: sky},
    sunWay: {value: sunWay},
    amber: {value: amber},
    viewToWorld: {value: new T.Matrix4()},
    pixelAngle: {value: 1},
    wet: {value: false},
  };
  const melt = pass(meltShader, juiceView, {depthTest: true, depthWrite: true, depthFunc: T.AlwaysDepth});
  melt.renderOrder = -1;
  liquids.add(melt);
  const shafts = pass(shaftShader, view),
    finish = pass(finishShader, view, {toneMapped: true});
  const step = {source: {value: null}, texel: {value: new T.Vector2()}, first: {value: 0}};
  const down = pass(downShader, step),
    up = pass(upShader, step, {blending: T.AdditiveBlending, transparent: true});

  // What the orange's own shaders need to be lit like the forest.
  const shared = {
    spot,
    spotShow,
    pulse: {value: new T.Vector4(0, 0, 0, 99)},
    pulseShow: {value: 0},
    noiseMap: {value: genNoise()},
    skyMap: {value: sky},
    skyLight: {value: colors},
    shade: {value: null},
    shadeView: {value: sun.shadow.matrix},
    shadeTaps: {value: level.fine ? 12 : 6},
  };

  // Builds every shader there is, also those for `more`, and then works out the light that never changes. Nothing can be drawn before.
  // `told` hears how far it is, from 0 to 1.
  async function prepare(camera, more, told = () => {}) {
    const passes = [
      [finish, null],
      [overlay, null],
      [shafts, air],
      [down, glow[0]],
      [up, glow[0]],
      [liquids, wet],
    ].map(([what, into]) => ({what, into}));
    await buildShaders(renderer, camera, [{what: scene, into: solid}, ...skylight.shaders, ...passes, ...more.map(job => ({into: solid, ...job}))], share =>
      told(0.7 * share),
    );
    await skylight.bake(share => told(0.7 + 0.2 * share));
    freezeShadows(renderer, scene, sun, still, copy, level.shadows);
    await drawn(renderer);
    await backdrop.paint();
    told(1);
    if (!later.some(({trees}) => trees)) {
      backdrop.fell();
      still = still.filter(({parent}) => parent);
    }
    prepared = true;
    setLevel(level);
  }
  // Draws everything more or less finely from here on. What isn't solid any more is made again when it is needed.
  // `ease`: only change what takes no time, for the middle of a game. New edges, shadows or rays would stop it for a moment.
  function setLevel(next, ease = false) {
    if (ease) next = {...next, samples: level.samples, shadows: level.shadows, fine: level.fine};
    if (prepared && next.shadows !== level.shadows) freezeShadows(renderer, scene, sun, still, copy, next.shadows);
    if (next.samples !== solid.samples) {
      solid.samples = next.samples;
      solid.dispose();
    }
    if (prepared) backdrop.show(!next.trees);
    for (const plant of plants) {
      const count = Math.ceil((plant.userData.all * next.plants) / most);
      if (plant.isInstancedMesh) plant.count = count;
      else plant.geometry.setDrawRange(0, 3 * count);
    }
    view.beams.value = next.beams;
    juice.juiceSoft.value = next.fine > 0;
    level = next;
  }
  function resize(width, height) {
    renderer.setSize(width, height, false);
    solid.setSize(width, height);
    wet.setSize(width, height);
    air.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
    glow.forEach((level, i) => level.setSize(Math.ceil(width / 2 ** (i + 1)), Math.ceil(height / 2 ** (i + 1))));
    view.pixel.value.set(1 / width, 1 / height);
  }

  // `focus` is how far away the picture is sharp. `blur` scales the lens blur, and `taps` is how finely it is drawn.
  function render(camera, {time = 0, focus = 2, blur = 1, taps = level.taps} = {}) {
    breeze.value = time;
    camera.updateMatrixWorld();
    view.fromClip.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
    view.eye.value.setFromMatrixPosition(camera.matrixWorld);
    view.range.value.set(camera.near, camera.far);
    view.focus.value = focus;
    view.blur.value = blur;
    view.taps.value = taps;

    renderer.shadowMap.needsUpdate = !sun.shadow.map || pictures++ % level.shade === 0;
    draw(renderer, scene, solid, camera);
    view.sunDepth.value = shared.shade.value = sun.shadow.map.depthTexture;
    view.picture.value = solid.texture;
    view.depth.value = solid.depthTexture;
    if (shown.liquid.count || shown.flashes.visible) {
      juiceView.wet.value = shown.liquid.count > 0;
      juiceView.viewToWorld.value.copy(camera.matrixWorld);
      juiceView.pixelAngle.value = (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2))) / (solid.height * level.juice);
      [juiceView.surface.value, juiceView.place.value] = shown.liquid.sum.textures;
      [juiceView.calmSurface.value, juiceView.calmPlace.value] = shown.liquid.calm.textures;
      if (shown.liquid.count) shown.liquid.draw(renderer, camera, solid, level.juice);
      draw(renderer, liquids, wet, camera);
      view.picture.value = wet.texture;
      view.depth.value = wet.depthTexture;
    }
    draw(renderer, shafts, air);
    const rounds = glow.slice(0, level.glow);
    rounds.forEach((level, i) => {
      const source = i ? glow[i - 1] : {texture: view.picture.value, width: solid.width, height: solid.height};
      step.source.value = source.texture;
      step.texel.value.set(1 / source.width, 1 / source.height);
      step.first.value = i ? 0 : 1;
      draw(renderer, down, level);
    });
    renderer.autoClear = false;
    for (let i = rounds.length - 1; i > 0; i--) {
      step.source.value = glow[i].texture;
      step.texel.value.set(1 / glow[i].width, 1 / glow[i].height);
      draw(renderer, up, glow[i - 1]);
    }
    renderer.autoClear = true;
    draw(renderer, finish, null);
    renderer.autoClear = false;
    draw(renderer, overlay, null, camera);
    renderer.autoClear = true;
  }

  return {
    get level() {
      return level;
    },
    renderer,
    scene,
    liquids,
    overlay,
    prepare,
    setLevel,
    resize,
    render,
    shared,
    wet,
    behind: solid.texture,
    light: material => useSkylight(material, skylight.texture, breeze),
    mirror,
    // Put one orange on stage and take the last one off.
    show(orange) {
      if (shown) {
        scene.remove(shown.group);
        liquids.remove(shown.flashes);
      }
      if (shown?.overlay) overlay.remove(shown.overlay.group);
      shown = orange;
      scene.add(orange.group);
      liquids.add(orange.flashes);
      if (orange.overlay) overlay.add(orange.overlay.group);
      juice.juiceMap.value = orange.juice.map.texture;
      juice.underMap.value = orange.under.map.texture;
      juice.juiceArea.value.copy(orange.juice.area);
      juice.blockers.value = orange.blockers;
    },
  };
}

// The forest never moves, so draw the shadows of everything in it that is `still` once. After that, start every shadow
// map from that `copy` and add only the orange.
function freezeShadows(renderer, scene, sun, still, copy, size) {
  const {shadow} = sun,
    {saved} = copy.customDepthMaterial.uniforms,
    moving = [];
  shadow.map?.dispose();
  copy.userData.map?.dispose();
  shadow.mapSize.set(size, size);
  shadow.map = copy.userData.map = new T.WebGLRenderTarget(size, size, {depthTexture: new T.DepthTexture(size, size, T.UnsignedIntType)});
  saved.value = shadow.map.depthTexture;
  scene.traverse(mesh => {
    if (mesh.isMesh && mesh.castShadow && !still.includes(mesh)) {
      moving.push(mesh);
      mesh.castShadow = false;
    }
  });
  const shown = still.map(({visible}) => visible);
  for (const mesh of still) mesh.castShadow = mesh.visible = true;
  renderer.shadowMap.needsUpdate = true;
  // Three.js draws shadows as part of a picture, so take a tiny one, from so high up that nothing is in it.
  const small = new T.WebGLRenderTarget(4, 4),
    camera = new T.PerspectiveCamera();
  camera.position.y = 1e4;
  camera.updateMatrixWorld();
  draw(renderer, scene, small, camera);
  renderer.setRenderTarget(null);
  small.dispose();
  shadow.map = null; // Three.js makes a fresh one for the frames to come.
  still.forEach((mesh, i) => {
    mesh.castShadow = false;
    mesh.visible = shown[i];
  });
  for (const mesh of moving) mesh.castShadow = true;
  copy.castShadow = true;
}
function genShadowCopy(scene, sun) {
  // Shadows are drawn from back faces. A flat copy has none, so let it use both.
  const copy = pass('void main() {}', {}, {side: T.DoubleSide});
  copy.customDepthMaterial = new T.ShaderMaterial({
    uniforms: {saved: {value: null}},
    vertexShader,
    fragmentShader: 'varying vec2 vUv; uniform sampler2D saved; void main() { gl_FragDepth = texture2D(saved, vUv).r; gl_FragColor = vec4(1.); }',
  });
  copy.castShadow = true;
  copy.layers.set(1); // Seen by the sun's camera, never by ours.
  sun.shadow.camera.layers.enable(1);
  scene.add(copy);
  return copy;
}

// Walk from the eye to the nearest surface and count the steps the sun can reach.
const shaftShader = `
uniform sampler2D depth;
uniform highp sampler2DShadow sunDepth;
uniform mat4 fromClip, sunMatrix;
uniform vec3 eye;
uniform int beams;
void main() {
  float z = texture2D(depth, vUv).r, steps = float(beams);
  vec4 end = fromClip * vec4(vUv * 2. - 1., z * 2. - 1., 1.);
  vec3 ray = end.xyz / end.w - eye;
  float path = length(ray), sum = 0.;
  ray /= path;
  float reach = max(0., min(path, 13.) - 1.);
  vec3 from = (sunMatrix * vec4(eye + ray, 1.)).xyz, stride = (sunMatrix * vec4(ray * reach / steps, 0.)).xyz;
  // Interleaved gradient noise by Jorge Jimenez, so the steps don't show as bands.
  float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00583))));
  for (int i = 0; i < beams; i++) {
    float k = float(i) + jitter;
    vec3 at = from + stride * k;
    float inside = 1. - smoothstep(.384, .5, max(abs(at.x - .5), abs(at.y - .5)));
    float height = eye.y + ray.y * (1. + k * reach / steps);
    sum += texture(sunDepth, at) * inside * mix(.25, 1., smoothstep(.05, .9, height)) * smoothstep(0., 2.4, k * reach / steps);
  }
  float toward = max(0., dot(ray, vec3(${sunWay
    .toArray()
    .map(v => v.toFixed(4))
    .join(', ')})));
  gl_FragColor = vec4(sum * reach / steps * (.0052 + .036 * pow(toward, 3.)) * vec3(1., .86, .58), 1.);
}`;

// The glow: shrink the picture again and again, then add the copies back up. After Jorge
// Jimenez, "Next Generation Post Processing in Call of Duty: Advanced Warfare", 2014.
const downShader = `
uniform sampler2D source;
uniform vec2 texel;
uniform float first;
vec3 at(float x, float y) {
  vec3 c = min(texture2D(source, vUv + vec2(x, y) * texel).rgb, vec3(24.));
  return c / (1. + first * max(c.r, max(c.g, c.b)) * .25); // calm single hot pixels
}
void main() {
  vec3 c = at(0., 0.) * .25 + (at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.)) * .125
    + (at(-2., 0.) + at(2., 0.) + at(0., -2.) + at(0., 2.)) * .0625;
  if (first > .5) c *= smoothstep(.7, 1.7, max(c.r, max(c.g, c.b)));
  gl_FragColor = vec4(c, 1.);
}`;
const upShader = `
uniform sampler2D source;
uniform vec2 texel;
void main() {
  vec3 c = vec3(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
    c += texture2D(source, vUv + vec2(float(x), float(y)) * texel).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.);
  gl_FragColor = vec4(c / 16. * .85, 1.);
}`;

const finishShader = `
uniform sampler2D picture, depth, air, glow;
uniform vec2 pixel, range;
uniform float focus, blur, spotShow;
uniform vec4 spot;
uniform mat4 fromClip;
uniform int taps;
float distanceAt(vec2 uv) { return range.x * range.y / (range.y - texture2D(depth, uv).r * (range.y - range.x)); }
void main() {
  float z = distanceAt(vUv), spread = blur * .0012 * min(6.4, 4.4 * abs(1. - focus / max(.05, z))), weight = 1.;
  vec3 color = texture2D(picture, vUv).rgb;
  vec2 arm = vec2(1., 0.);
  int many = spread < pixel.y ? max(4, taps / 4) : taps; // what is sharp only needs a few
  for (int i = 0; i < many; i++) {
    arm = mat2(-.73737, .67549, -.67549, -.73737) * arm;
    vec2 at = vUv + arm * sqrt((float(i) + .5) / float(many)) * vec2(pixel.x / pixel.y, 1.) * max(.5 * pixel.y, spread);
    // Sharp things in front don't smear into the blur behind them.
    float w = smoothstep(.2, .78, distanceAt(at) / max(.01, z));
    color += texture2D(picture, at).rgb * w;
    weight += w;
  }
  color = color / weight + texture2D(glow, vUv).rgb * .11 + texture2D(air, vUv).rgb;
  if (spotShow > 0.) { // it colors what is there, so you still see all of it
    vec4 place = fromClip * vec4(vUv * 2. - 1., texture2D(depth, vUv).r * 2. - 1., 1.);
    float far = distance(place.xyz / place.w, spot.xyz) / spot.w, near = min(1.5, spotShow) * exp(-.9 * far * far), bright = dot(color, vec3(.45, .50, .05));
    // red goes first, or orange would turn pale
    color = color * mix(vec3(1.), vec3(.03, .70, .40), 1. - exp(-2.6 * near)) + vec3(.0, .72, .30) * near * (bright * .9 + .08);
  }
  vec2 off = vUv - .5;
  color *= 1.03 - .62 * dot(off, off);
  color = mix(vec3(dot(color, vec3(.22, .7, .08))), color, 1.07) * vec3(1.02, 1., .965);
  gl_FragColor = vec4(max(color, vec3(0.)), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
