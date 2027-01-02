import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from './vendor/meshopt_decoder.mjs';
import {genDice} from './dice.mjs';
import {sunWay} from './skylight.mjs';
import {genTrees} from './trees.mjs';

// The scenery: a small clearing in a mossy wood. Nothing in here knows about the
// orange, except that the ground can hold its juice.

const {sin, cos, hypot, max, min, PI} = Math;
export const clearing = 4.0; // meters from the middle to the first tall plants

// Height of the forest floor. Flat enough to walk on, then rising into banks.
export function ground(x, z) {
  const r = hypot(x, z),
    a = Math.atan2(x, z),
    out = max(0, r - clearing);
  const roll = 0.016 * sin(1.7 * x + 0.6) * cos(1.3 * z) + 0.008 * sin(3.9 * x - 2.6 * z);
  return roll + 0.3 * Math.tanh(out * 0.45) + 0.05 * out + min(1, out * 0.4) * (0.22 * sin(x * 0.8 - z * 0.6) + 0.3 * sin(a * 3.1 + 2) ** 2);
}

const loader = new T.TextureLoader();
async function image(name, color = false) {
  const texture = await loader.loadAsync('assets/' + name);
  if (color) texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  return texture;
}

// `corners`, `matte` and `plants`: see `levels` in stage.mjs
export async function genForest(scene, juice, {corners, matte, plants}) {
  const [litter, litterNormal, litterShade, moss, mossNormal] = await Promise.all([
    image('forest_ground_04/color.webp', true),
    image('forest_ground_04/normal.webp'),
    image('forest_ground_04/ao.webp'),
    image('mossy_rock/color.webp', true),
    image('mossy_rock/normal.webp'),
  ]);
  // Seen at a slant, one lookup takes up to that many.
  if (matte) for (const texture of [litter, litterNormal, litterShade, moss, mossNormal]) texture.anisotropy = 2;
  scene.add(floor({litter, litterNormal, litterShade, moss, mossNormal}, juice, corners, matte));
  await Promise.all([plant(scene, {moss, mossNormal}, corners < 1 ? plants : 0, matte), genTrees(scene, ground, matte)]);
}

// ---- Floor -----------------------------------------------------------------

function floor(maps, juice, corners, matte) {
  const geometry = new T.PlaneGeometry(2, 2, Math.ceil(240 * corners), Math.ceil(240 * corners));
  geometry.rotateX(-PI / 2);
  const {position, uv} = geometry.attributes,
    spread = t => 6 * t + 44 * t ** 9;
  for (let i = 0; i < position.count; i++) {
    const x = spread(position.getX(i)),
      z = spread(position.getZ(i));
    position.setXYZ(i, x, ground(x, z), z);
    uv.setXY(i, x * 0.34, z * 0.34);
  }
  geometry.computeVertexNormals();
  const looks = {map: maps.litter, normalMap: maps.litterNormal},
    material = matte
      ? new T.MeshLambertMaterial(looks)
      : new T.MeshPhysicalMaterial({...looks, roughness: 0.95, clearcoat: 1, clearcoatRoughness: 0.07});
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, juice, {
      litterShade: {value: maps.litterShade},
      moss: {value: maps.moss},
      mossNormal: {value: maps.mossNormal},
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 land;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nland = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + floorInputs)
      .replace('#include <map_fragment>', matte ? floorColor(plainMoss, juiceIfAny) : floorColor(richMoss, juiceHere))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(roughness, .60, wet), .72, pool);')
      .replace('#include <normal_fragment_maps>', floorNormal)
      .replace('#include <clearcoat_normal_fragment_maps>', 'clearcoatNormal = normalize(mix(nonPerturbedNormal, juiceNormal, wet));')
      .replace(
        '#include <lights_physical_fragment>',
        '#include <lights_physical_fragment>\nmaterial.clearcoat = pool * .30 + .05 * wet;\nmaterial.clearcoatRoughness = .16;',
      )
      .replace(
        '#include <lights_fragment_end>',
        '#include <lights_fragment_end>\nfloat below = underneath(land); reflectedLight.indirectDiffuse *= below; reflectedLight.indirectDiffuse *= mix(vec3(1.), vec3(1.15, .92, .35), pool); reflectedLight.indirectSpecular *= mix(vec3(1.), vec3(.9, .55, .22), pool); reflectedLight.directDiffuse *= mix(1., below, .45);',
      )
      // Only a matte material has none of the above that is about shine. Then juice gets a simple one: the sun, and the sky where you look along it.
      .replace('#include <opaque_fragment>', `${matte ? floorShine : ''}\n#include <opaque_fragment>`);
  };
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'Forest floor';
  mesh.receiveShadow = true;
  return mesh;
}

const floorInputs = `
varying vec3 land;
uniform sampler2D litterShade, moss, mossNormal;
uniform sampler2D juiceMap;   // how deep the juice is, seen from above
uniform vec4 juiceArea;       // center x, z, width, 1 / pixels
uniform vec3 juiceColor;
float cover(vec2 p) {
  return texture2D(moss, p * .11).g + .55 * texture2D(moss, p * .43 + .3).g;
}
// Big round things close to the ground block the light from the sky above them.
uniform sampler2D underMap;   // how much sky reaches the ground between loose pieces, seen from above
uniform vec4 blockers[8];     // center, radius
float underneath(vec3 p) {
  float open = 1.;
  for (int i = 0; i < 8; i++) {
    vec3 way = blockers[i].xyz - p;
    float far = max(length(way), .001), size = min(1., blockers[i].w / far);
    open *= 1. - .90 * size * size * max(0., (way.y / far + .35) / 1.35);
  }
  vec2 at = (p.xz - juiceArea.xy) / juiceArea.z + .5;
  return open * texture2D(underMap, vec2(at.x, 1. - at.y)).r;
}
// Averaged over a couple of centimeters, so drops that land close together run into one puddle.
uniform bool juiceSoft; // looks at more of the juice around each spot
float deepAt(vec2 at) { return textureLod(juiceMap, at, 0.).r; }
float juiceAt(vec2 p) {
  vec2 at = (p - juiceArea.xy) / juiceArea.z + .5, e = vec2(.017, 0.) / juiceArea.z, d = vec2(.026, -.026) / juiceArea.z;
  at.y = 1. - at.y;
  if (!juiceSoft) return .25 * (deepAt(at + d.xx * .6) + deepAt(at - d.xx * .6) + deepAt(at + d.xy * .6) + deepAt(at - d.xy * .6));
  return .22 * deepAt(at) + .115 * (deepAt(at + e.xy) + deepAt(at - e.xy) + deepAt(at + e.yx) + deepAt(at - e.yx)) + .08 * (deepAt(at + d.xx) + deepAt(at - d.xx) + deepAt(at + d.xy) + deepAt(at - d.xy));
}`;
// `cushion`: the color of moss. `juicy`: gives `juice`, how deep the juice is here, `high`, how far the ground sticks out of it, and `bits`, where pulp would float.
const richMoss = 'mix(texture2D(moss, spot * .72).rgb, texture2D(moss, spot * 2.3 + .4).rgb, .5)',
  plainMoss = 'texture2D(moss, spot * .72).rgb';
const juiceHere =
  'high = mix(shade, texture2D(moss, grit).g * 1.7, .35 + .4 * mossy); juice = juiceAt(spot) * (.80 + .7 * texture2D(moss, spot * .37).g); bits = texture2D(moss, spot * 2.9 + .17).g;';
const juiceIfAny = `juice = juiceAt(spot); vec2 dx = dFdx(spot), dy = dFdy(spot);
  if (juice > .02) { // with less, nothing below shows
    high = mix(shade, textureGrad(moss, grit, dx * 1.44, dy * 1.44).g * 1.7, .35 + .4 * mossy);
    juice *= .80 + .7 * textureGrad(moss, spot * .37, dx * .37, dy * .37).g;
    bits = textureGrad(moss, spot * 2.9 + .17, dx * 2.9, dy * 2.9).g;
  }`;
const floorColor = (cushion, juicy) => `
  vec2 spot = land.xz;
  float mossy = smoothstep(.20, .36, cover(spot) + .12 * smoothstep(1.2, 4.2, length(spot)));
  vec3 leaves = texture2D(map, vMapUv).rgb * vec3(.62, .60, .46);
  vec3 cushion = ${cushion} * vec3(.36, .60, .20);
  float shade = mix(texture2D(litterShade, vMapUv).r, .92, mossy * .6);
  diffuseColor.rgb = mix(leaves, cushion, mossy * (.55 + .45 * shade)) * pow(shade, 1.5);
  // Nearby drops add up, and only the sum's edge shows. So they merge like liquid. Moss and
  // litter stick out of it: it fills their low spots first, and only a deep pool covers them.
  vec2 grit = spot * 1.44; float high = shade, juice = 0., bits = 0.;
  ${juicy}
  float level = juice - .17 * high, wet = smoothstep(.030, .085, juice), pool = smoothstep(.02, .16, level), deepest = smoothstep(.16, .85, level), brim = 1. - smoothstep(.05, .22, level);
  // Wet ground is darker and takes on the color of the juice. A pool lets some of the ground through.
  vec3 damp = diffuseColor.rgb * vec3(.80, .47, .20), thin = diffuseColor.rgb * vec3(.55, .25, .05) + juiceColor * vec3(.26, .22, .10), thick = juiceColor * vec3(.50, .47, .22);
  float pulp = smoothstep(.60, .74, bits * 1.6) * pool; // bits of pulp float in it
  vec3 soaked = mix(damp, mix(thin, thick, deepest) * (.86 + .34 * pulp), pool);
  diffuseColor.rgb = mix(diffuseColor.rgb, soaked, wet);`;
const floorNormal = `
  vec3 bump = mix(texture2D(normalMap, vNormalMapUv).xyz, texture2D(mossNormal, spot * .72).xyz, mossy) * 2. - 1.;
  vec3 east = normalize((viewMatrix * vec4(1., 0., 0., 0.)).xyz), south = normalize((viewMatrix * vec4(0., 0., 1., 0.)).xyz);
  float pixel = juiceArea.z * juiceArea.w * 1.5;
  vec2 slope = vec2(0.); // which only matters where it is wet
  if (wet > 0.) slope = vec2(juiceAt(spot + vec2(pixel, 0.)) - juiceAt(spot - vec2(pixel, 0.)),
                    juiceAt(spot + vec2(0., pixel)) - juiceAt(spot - vec2(0., pixel))) / (2. * pixel);
  vec3 juiceNormal = normalize(normal - (.0050 + .016 * brim) * (slope.x * east + slope.y * south));
  bump.xy *= mix(1.15, mix(.42, .12, deepest), pool);
  juiceNormal = normalize(juiceNormal + (east * bump.x - south * bump.y) * mix(.9, .30, deepest) + (.05 * pulp) * east);
  normal = normalize(normal * bump.z + east * bump.x - south * bump.y);`;

const floorShine = `
  if (wet > 0.) {
    vec3 toEye = normalize(vViewPosition), mirror = reflect(-toEye, juiceNormal);
    float lit = min(1., dot(reflectedLight.directDiffuse, vec3(2.))), sun = max(0., dot(mirror, directionalLights[0].direction));
    outgoingLight = mix(outgoingLight, outgoingLight * mix(vec3(.62, .46, .18), vec3(.84, .80, .26), lit), wet) + wet * (vec3(.30, .36, .32) * .36 * pow(1. - max(0., dot(toEye, juiceNormal)), 4.) + lit * vec3(1., .88, .66) * (.07 * pow(sun, 10.) + 2.4 * pow(sun, 90.)));
  }`;

// ---- Plants and rocks ------------------------------------------------------

// Load a scan and center each of its parts on the ground.
async function scan(name, leafy = false, matte = false) {
  const [model, alpha] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`assets/${name}/${name}.gltf`),
    leafy ? image(name + '/alpha.webp') : null,
  ]);
  if (alpha) alpha.flipY = false;
  const parts = [],
    dull = new Map();
  model.scene.traverse(({isMesh, geometry, material, quaternion, scale}) => {
    if (!isMesh) return;
    if (matte) {
      // without any shine, which bark, stone and leaves hardly have
      const {name, color, map, normalMap, normalScale} = material;
      if (!dull.has(material)) dull.set(material, new T.MeshLambertMaterial({name, color, map, normalMap, normalScale}));
      material = dull.get(material);
    }
    geometry = geometry
      .clone()
      .applyQuaternion(quaternion)
      .scale(...scale);
    geometry.computeBoundingBox();
    const middle = geometry.boundingBox.getCenter(new T.Vector3()),
      size = geometry.boundingBox.getSize(new T.Vector3());
    geometry.translate(-middle.x, -geometry.boundingBox.min.y, -middle.z);
    Object.assign(material, {transparent: false, depthWrite: true, metalness: 0, roughness: leafy ? 0.85 : 0.95});
    if (leafy) {
      Object.assign(material, {alphaMap: alpha, alphaTest: 0.31, side: T.DoubleSide, emissiveMap: material.map});
      material.color.setRGB(0.85, 1.13, 0.74);
      material.emissive.setRGB(0.061, 0.088, 0.013);
      material.normalScale?.set(0.45, 0.45);
    }
    parts.push({geometry, material, size, copies: []});
  });
  return parts;
}

// `together`: puts all leaves that share a picture into one mesh for each slice. That is a tenth of the draw calls, and more to load. It says
// how large a share of them to make, and with 0 each plant stays by itself.
async function plant(scene, mossMaps, together, matte) {
  const [rocksA, rocksB, ferns, shrubs, grass, tufts, clover, logs, stumps, twigs] = await Promise.all([
    ...['rock_moss_set_01', 'rock_moss_set_02'].map(name => scan(name, false, matte)),
    ...['fern_02', 'shrub_02', 'grass_medium_01', 'moss_01', 'shrub_sorrel_01'].map(name => scan(name, true, matte)),
    ...['dead_tree_trunk_02', 'tree_stump_02', 'dry_branches_medium_01'].map(name => scan(name, false, matte)),
  ]);
  const rocks = [...rocksA, ...rocksB];
  for (const {material} of [...rocks, ...logs]) growMoss(material, mossMaps);

  const random = genDice(20261224),
    between = (a, b) => a + random() * (b - a),
    any = list => list[Math.floor(random() * list.length)];
  const dummy = new T.Object3D();
  let number = 0;
  function put(part, x, z, width, {turn = random() * 2 * PI, sink = 0.08, tall = 1, lean = 0, y = ground(x, z), tone = 1} = {}) {
    const scale = width / max(part.size.x, part.size.z, 0.58 * part.size.y);
    dummy.scale.set(scale, scale * tall, scale * between(0.88, 1.14));
    dummy.position.set(x, y - scale * tall * part.size.y * sink, z);
    dummy.rotation.set(lean, turn, lean * 0.4, 'YXZ');
    dummy.updateMatrix();
    part.copies.push({
      part,
      number: number++,
      matrix: dummy.matrix.clone(),
      tint: new T.Color(tone * between(0.88, 1.09), tone * between(0.91, 1.05), tone * between(0.86, 1.02)),
    });
  }
  // Angles run clockwise seen from above, from +z.
  const ring = (angle, r) => [r * sin(angle), r * cos(angle)];

  // Landmarks behind the clearing, then a loose wall of boulders all around.
  put(logs[0], -0.7, -5.35, 4.2, {turn: 0.24, sink: 0.22, lean: -0.05, tone: 0.8});
  put(logs[0], 5.3, 0.7, 3.6, {turn: 1.35, sink: 0.28, tone: 0.75});
  put(logs[0], -5.4, 2.6, 3.4, {turn: 2.1, sink: 0.3, tone: 0.75});
  for (const [x, z, w] of [
    [2.75, -4.75, 1.5],
    [-4.7, -3.0, 1.6],
    [4.9, -2.9, 1.9],
    [-3.4, 4.8, 1.5],
    [3.2, 5.0, 1.7],
  ])
    put(stumps[0], x, z, w * 0.72, {sink: 0.2, tall: 1.4});
  for (let i = 0; i < 46; i++) {
    const [x, z] = ring(i * 2.39996, clearing + between(0.35, 2.9) + (i % 5 === 0 ? 1.4 : 0));
    put(any(rocks), x, z, between(0.45, 1.9), {
      sink: between(0.2, 0.45),
      tall: between(0.7, 1.25),
      lean: between(-0.2, 0.2),
      tone: between(0.75, 1.15),
    });
  }
  for (let i = 0; i < 24; i++) {
    const [x, z] = ring(random() * 2 * PI, between(3.1, 4.2));
    put(any(rocksB), x, z, between(0.1, 0.3), {sink: 0.35, tone: between(0.7, 1.1)});
  }
  // Ferns crowd the edge and thin out behind it.
  for (let i = 0; i < 190; i++) {
    const [x, z] = ring(random() * 2 * PI, clearing + between(0.05, 1) ** 1.4 * 5.4);
    put(any(ferns), x, z, between(0.6, 1.45), {tall: between(1, 1.45), lean: between(-0.12, 0.12), tone: between(0.9, 1.4)});
    // Tall shrubs on the sunny side would throw stray shadows across the clearing.
    if (i % 2 && x * sunWay.x + z * sunWay.z < 3)
      put(any(shrubs), x + between(-0.5, 0.5), z + between(-0.5, 0.5), between(0.8, 1.7), {sink: 0.12, tone: between(0.85, 1.25)});
  }
  for (let i = 0; i < 150; i++) {
    const [x, z] = ring(random() * 2 * PI, clearing + between(-0.55, 1.6));
    for (let j = 0; j < 3; j++)
      put(any(grass), x + between(-0.25, 0.25), z + between(-0.25, 0.25), between(0.16, 0.42), {tall: between(0.8, 1.4), sink: 0.1, tone: 1.15});
  }
  // The clearing itself stays low, so a dropped arm is easy to see.
  for (let i = 0; i < 130; i++) {
    const [x, z] = ring(random() * 2 * PI, clearing * Math.sqrt(between(0.05, 1)));
    const patch = sin(1.9 * x + 1.1) + cos(1.7 * z - 0.4),
      count = patch > 0.3 ? 12 : 4;
    for (let j = 0; j < count; j++) {
      const px = x + between(-0.24, 0.24),
        pz = z + between(-0.24, 0.24);
      if (random() < 0.42) put(any(clover), px, pz, between(0.05, 0.12), {sink: 0.05, tall: between(0.6, 1.1), tone: between(0.9, 1.3)});
      else put(any(tufts), px, pz, between(0.05, 0.12), {sink: 0.15, tone: between(0.8, 1.25)});
    }
  }
  for (let i = 0; i < 34; i++) {
    const [x, z] = ring(random() * 2 * PI, between(1.2, 5));
    put(any(twigs), x, z, between(0.18, 0.6), {sink: 0.12, lean: between(-0.1, 0.1), tone: 0.9});
  }

  const place = ({matrix: {elements}}) => [elements[12], elements[14]],
    leaves = [ferns, shrubs, grass, tufts, clover].flat();
  if (together)
    for (const material of new Set(leaves.map(({material}) => material))) {
      material.vertexColors = true;
      material.color.multiplyScalar(brightest);
      const copies = leaves
        .filter(part => part.material === material)
        .flatMap(({copies}) => copies)
        .sort((a, b) => a.number - b.number);
      for (const wedge of wedges(copies, place)) {
        const mesh = new T.Mesh(merge(wedge.slice(0, Math.ceil(wedge.length * together))), material);
        mesh.castShadow = mesh.receiveShadow = true;
        scene.add(mesh);
      }
    }
  for (const {geometry, material, copies} of [rocks, ...(together ? [] : [leaves]), logs, stumps, twigs].flat()) {
    for (const wedge of wedges(copies, place)) {
      const batch = new T.InstancedMesh(geometry, material, wedge.length);
      wedge.forEach(({matrix, tint}, i) => {
        batch.setMatrixAt(i, matrix);
        batch.setColorAt(i, tint);
      });
      batch.castShadow = batch.receiveShadow = true;
      batch.computeBoundingSphere();
      scene.add(batch);
    }
  }
}

// One geometry with every copy where it stands. `tall`: how high each corner is on its own plant, which says how far it sways. The numbers
// are as short as they can be, and only the graphics chip keeps them.
const brightest = 2; // what a tint of 255 stands for
const forget = function () {
  this.array = null;
};
function merge(copies) {
  const count = copies.reduce((sum, {part}) => sum + part.geometry.attributes.position.count, 0),
    geometry = new T.BufferGeometry(),
    corners = copies.reduce((sum, {part}) => sum + part.geometry.index.count, 0),
    index = new (count > 65535 ? Uint32Array : Uint16Array)(corners),
    turn = new T.Matrix3(),
    plain = new Map();
  const position = new Float32Array(3 * count),
    normal = new Int8Array(4 * count),
    uv = new Float32Array(2 * count),
    color = new Uint8Array(4 * count).fill(255),
    tall = new Float32Array(count);
  let o = 0,
    c = 0;
  // Half a million corners, so everything is written out number by number.
  for (const {part, matrix, tint} of copies) {
    if (!plain.has(part)) plain.set(part, unpacked(part.geometry));
    const {at, facing, picture, own} = plain.get(part),
      first = o,
      m = matrix.elements,
      t = turn.getNormalMatrix(matrix).elements,
      [red, green, blue] = tint.toArray().map(v => (v / brightest) * 255);
    for (let i = 0; i < at.length; i += 3, o++) {
      const x = at[i],
        y = at[i + 1],
        z = at[i + 2],
        nx = facing[i],
        ny = facing[i + 1],
        nz = facing[i + 2],
        a = t[0] * nx + t[3] * ny + t[6] * nz,
        b = t[1] * nx + t[4] * ny + t[7] * nz,
        d = t[2] * nx + t[5] * ny + t[8] * nz,
        size = 127 / (Math.sqrt(a * a + b * b + d * d) || 1);
      position[3 * o] = m[0] * x + m[4] * y + m[8] * z + m[12];
      position[3 * o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      position[3 * o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      normal[4 * o] = a * size;
      normal[4 * o + 1] = b * size;
      normal[4 * o + 2] = d * size;
      color[4 * o] = red;
      color[4 * o + 1] = green;
      color[4 * o + 2] = blue;
      tall[o] = y;
    }
    uv.set(picture, 2 * first);
    for (let i = 0; i < own.length; i++) index[c++] = first + own[i];
  }
  const list = [
    ['position', position, 3],
    ['normal', normal, 4, true],
    ['uv', uv, 2],
    ['color', color, 4, true],
    ['tall', tall, 1],
  ];
  for (const [name, array, size, small] of list) geometry.setAttribute(name, new T.BufferAttribute(array, size, small));
  geometry.setIndex(new T.BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  for (const attribute of [geometry.index, ...Object.values(geometry.attributes)]) attribute.onUpload(forget);
  return geometry;
}

// A scan's numbers as they are. In the file they are shortened and mixed with each other, and taking them out again costs more than using them.
function unpacked({attributes: {position, normal, uv}, index}) {
  const list = (from, size) => {
    const to = new Float64Array(size * from.count);
    for (let i = 0; i < from.count; i++) for (let k = 0; k < size; k++) to[size * i + k] = from.getComponent(i, k);
    return to;
  };
  return {at: list(position, 3), facing: list(normal, 3), picture: list(uv, 2), own: index.array};
}

// Sort things around the clearing into slices, like a cake. Three.js skips a batch
// that is entirely out of view, so slices behind the camera cost nothing.
export function wedges(things, place, count = 10) {
  const slices = Array.from({length: count}, () => []);
  for (const thing of things) slices[Math.floor((Math.atan2(...place(thing)) / (2 * PI) + 0.5) * count) % count].push(thing);
  return slices.filter(({length}) => length);
}

// Moss settles on whatever faces up.
function growMoss(material, {moss, mossNormal}) {
  material.customProgramCacheKey = () => 'mossy';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {moss: {value: moss}, mossNormal: {value: mossNormal}});
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 worldP, worldN;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
        worldP = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;
        worldN = normalize(mat3(modelMatrix * instanceMatrix) * normal);`,
    );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 worldP, worldN;\nuniform sampler2D moss, mossNormal;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 weights = pow(abs(normalize(worldN)), vec3(4.));
        weights /= weights.x + weights.y + weights.z;
        vec3 at = worldP * 1.6;
        vec3 cushion = texture2D(moss, at.xz).rgb * weights.y + texture2D(moss, at.zy).rgb * weights.x + texture2D(moss, at.xy).rgb * weights.z;
        vec3 pores = texture2D(mossNormal, (at.xy + at.zy * vec2(.82, -.4)) * 1.35).rgb - .5;
        float spot = texture2D(moss, at.xz * .39 + at.y * .18).g;
        float growth = smoothstep(.02, .73, worldN.y + .92 * spot - .26 + pores.x * .43);
        vec3 stone = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.22, .68, .1))), .5) * vec3(.80, .84, .92) * (.8 + .83 * pores.y);
        diffuseColor.rgb = mix(stone, cushion * vec3(.55, .98, .36) * (.8 + 1.07 * pores.x), growth * .87);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize(normal + tbn * vec3(pores.xy * (.22 + growth * .65), 0.));`,
      );
  };
}
