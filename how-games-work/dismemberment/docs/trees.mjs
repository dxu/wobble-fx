import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {genDice} from './dice.mjs';
import {wedges} from './forest.mjs';

// Old trees around the clearing. Trunks are scans, bent to a grown curve. Branches,
// twigs and folded leaves are built here. The same trees stood around the pond in
// the water breakdown: https://github.com/dxu/wobble-fx/tree/main/how-graphics-work/realistic-water

const turn = Math.PI * 2;
const vector = (x, y, z) => new T.Vector3(x, y, z);

// `matte`: without any shine, see `levels` in stage.mjs
export async function genTrees(scene, ground, matte) {
  const loader = new T.TextureLoader(),
    load = file => loader.loadAsync('assets/woodland/' + file);
  const [bark, barkNormal, leafMap, ...scans] = await Promise.all([
    load('bark_diff.webp'),
    load('bark_nor_gl.webp'),
    load('leaf.webp'),
    trunkScan(load, 'fir-a', matte),
    trunkScan(load, 'fir-b', matte),
  ]);
  bark.colorSpace = leafMap.colorSpace = T.SRGBColorSpace;
  for (const texture of [bark, barkNormal, leafMap]) texture.anisotropy = 8;
  bark.wrapS = bark.wrapT = barkNormal.wrapS = barkNormal.wrapT = T.RepeatWrapping;
  const wood = surface(matte, 0.91, {
    map: bark,
    normalMap: barkNormal,
    normalScale: new T.Vector2(1.45, 1.45),
    vertexColors: true,
  });
  const leaf = surface(matte, 0.78, {
    map: leafMap,
    alphaMap: leafOutline(leafMap),
    alphaTest: 0.45,
    side: T.DoubleSide,
    vertexColors: true,
    color: 0xe3f0cb,
    emissiveMap: leafMap,
    emissive: 0x94ae64,
    emissiveIntensity: 0.09,
  });

  const random = genDice(79812);
  // Two trees with detail, three plain ones, two shrubs, and three for the far mist.
  const models = Array.from({length: 10}, (_, i) =>
    treeModel(genDice(14239 + i * 734), {detail: i < 2, shrub: i === 5 || i === 6, far: i > 6, scan: scans[i]}),
  );
  const copies = models.map(() => []);
  const put = (model, x, z, scale, stretch = 1, angle = random() * turn) => copies[model].push({x, z, scale, stretch, angle});

  // Five old trees frame the clearing. None stands between the clearing and the sun.
  put(0, 3.4, -7.0, 1.12, 1.02, 0.88);
  put(1, -9.2, 1.2, 1.05, 1.04, 2.1);
  put(0, 1.4, 7.2, 1.1, 0.95, 4.65);
  put(1, -1.4, -11.6, 1.05, 1.16, -0.4);
  put(1, 7.0, 1.9, 0.95, 1.14, -0.8);
  // Then rings of forest, fading into mist.
  for (const [row, [r, count]] of [
    [9.4, 15],
    [13, 22],
    [18, 30],
    [24, 36],
    [32, 42],
  ].entries()) {
    for (let i = 0; i < count; i++) {
      const a = (turn * (i + 0.34 * row + (random() - 0.5) * 0.75)) / count;
      if (row === 0 && a > 3.4 && a < 4.2) continue;
      const d = r + (random() - 0.5) * (row === 0 ? 1.9 : 4.1);
      put((row < 2 ? 2 : 7) + Math.floor(random() * 3), Math.cos(a) * d, Math.sin(a) * d, 0.68 + random() * 0.54, 0.92 + random() * 0.34);
    }
  }
  for (let i = 0; i < 60; i++) {
    const a = i * 2.399963 + random() * 0.35,
      d = 7.4 + random() * 20;
    if (d < 11 && Math.sin(a) < -0.2 && Math.cos(a) < -0.2) continue;
    put(5 + Math.floor(random() * 2), Math.cos(a) * d, Math.sin(a) * d, 0.55 + random() * 0.58, 0.63 + random() * 0.44);
  }

  const dummy = new T.Object3D(),
    tint = new T.Color();
  models.forEach((model, i) => {
    for (const wedge of wedges(copies[i], ({x, z}) => [x, z])) {
      const parts = [new T.InstancedMesh(model.wood, wood, wedge.length), new T.InstancedMesh(model.leaves, leaf, wedge.length)];
      if (scans[i]) parts.push(new T.InstancedMesh(scans[i].geometry, scans[i].material, wedge.length));
      wedge.forEach(({x, z, scale, stretch, angle}, j) => {
        dummy.position.set(x, ground(x, z) - 0.08, z);
        dummy.rotation.set((random() - 0.5) * 0.1, angle, (random() - 0.5) * 0.1);
        dummy.scale.set(scale, scale * stretch, scale);
        dummy.updateMatrix();
        for (const part of parts) part.setMatrixAt(j, dummy.matrix);
        parts[0].setColorAt(j, tint.setRGB(0.9 + 0.1 * random(), 0.9 + 0.1 * random(), 0.88 + 0.1 * random()));
        parts[1].setColorAt(j, tint.setRGB(0.69 + 0.27 * random(), 0.76 + 0.24 * random(), 0.62 + 0.28 * random()));
      });
      for (const part of parts) {
        // Only the nearest trees throw shadows into the clearing.
        part.castShadow = i < 2;
        part.receiveShadow = true;
        part.computeBoundingSphere();
        part.name = 'Tree';
        scene.add(part);
      }
    }
  });
}

function treeModel(random, {detail, shrub, far, scan}) {
  const wood = genBuilder(),
    leaves = genBuilder();
  const height = shrub ? 4 + random() * 1.7 : 9.4 + random() * 2,
    radius = shrub ? 0.1 + random() * 0.09 : 0.29 + random() * 0.19;
  const lean = vector(random() - 0.5, 0, (random() - 0.5) * 0.8);
  const trunkAt = t => vector(lean.x * t * t + Math.sin(t * 4.2) * 0.15, t * height, lean.z * t * t + Math.sin(t * 6.1) * 0.11);
  if (scan) bendTrunk(scan.geometry, height, trunkAt);
  else {
    const trunk = Array.from({length: 19}, (_, i) => trunkAt(i / 18));
    const radii = trunk.map((_, i) => radius * ((1 - i / 19) ** 1.16 + (i < 3 ? 0.65 * Math.exp(-i * 1.1) : 0)));
    tube(wood, [trunk[0].clone().setY(-1.35), ...trunk], [radii[0] * 1.21, ...radii], 12, random);
  }
  const limbs = shrub ? 12 : detail ? 24 : 17;
  for (let i = 0; i < limbs; i++) {
    const t = (shrub ? 0.12 : 0.17) + (i / limbs) * 0.73 + random() * 0.04,
      a = i * 2.399 + random() * 1.1;
    const outward = vector(Math.cos(a), 0, Math.sin(a)),
      side = vector(-Math.sin(a), 0, Math.cos(a)),
      base = trunkAt(t);
    const length = (1.25 + 3.2 * Math.sin(Math.PI * (t - 0.075))) * (0.8 + random() * 0.55) * (shrub ? 0.68 : 1);
    const rise = 0.12 + random() * 1.15 - (1 - t) * 0.53,
      bend = 0.25 + random() * 0.42,
      sag = 0.45 + (1 - t) * 0.75;
    const limbAt = s =>
      base
        .clone()
        .addScaledVector(outward, length * s)
        .addScaledVector(side, Math.sin(s * 2.5) * bend)
        .add(vector(0, (rise + sag) * s - sag * s * s, 0));
    const thick = radius * (0.47 - t * 0.28) * (0.85 + random() * 0.35);
    tube(
      wood,
      Array.from({length: 7}, (_, k) => limbAt(k / 6)),
      [1, 0.86, 0.67, 0.48, 0.31, 0.16, 0.035].map(v => v * thick),
      detail ? 10 : far ? 3 : 5,
      random,
    );
    const forks = detail ? 8 : 6;
    for (let j = 0; j < forks; j++) {
      const f = 0.28 + (j / forks) * 0.69,
        start = limbAt(f);
      const way = outward
        .clone()
        .multiplyScalar(0.28 + random() * 0.65)
        .addScaledVector(side, (j % 2 ? -1 : 1) * (0.73 + random() * 0.55))
        .normalize();
      const end = start
        .clone()
        .addScaledVector(way, (0.82 + 1.1 * random()) * (1.18 - 0.44 * f))
        .add(vector(0, -0.32 + random() * 0.66, 0));
      tube(
        wood,
        [
          start,
          start
            .clone()
            .lerp(end, 0.48)
            .add(vector(0, -0.08, 0)),
          end,
        ],
        [thick * 0.35, thick * 0.16, 0.005],
        detail ? 7 : 3,
        random,
      );
      const sprays = detail ? 7 : 5;
      for (let k = 0; k < sprays; k++) {
        const from = start.clone().lerp(end, 0.27 + (k / sprays) * 0.73),
          az = a + k * 2.4 + random() * 0.7;
        const tip = from.clone().addScaledVector(vector(Math.cos(az), -0.42 + random() * 0.65, Math.sin(az)), 0.34 + random() * 0.51);
        if (detail) tube(wood, [from, tip], [0.008, 0.002], 5, random);
        const count = detail ? 8 : far ? 3 : 6; // Far trees make do with fewer, bigger leaves.
        for (let n = 0; n < count; n++) {
          const along = 0.2 + (n / count) * 0.82,
            theta = az + (n % 2 ? 1 : -1) * (1 + random() * 0.7);
          leafBlade(
            leaves,
            from.clone().lerp(tip, along),
            vector(Math.cos(theta), -0.32 + random() * 0.7, Math.sin(theta)),
            (0.16 + random() * 0.095) * (1.08 - along * 0.19) * (detail ? 0.9 : far ? 1.75 : 1.24),
            random,
            detail,
          );
        }
      }
    }
  }
  return {wood: finish(wood), leaves: finish(leaves)};
}

const genBuilder = () => ({positions: [], uvs: [], colors: [], indices: []});
function vertex(mesh, point, u, v, [r, g, b]) {
  mesh.positions.push(point.x, point.y, point.z);
  mesh.uvs.push(u, v);
  mesh.colors.push(r, g, b);
}
function finish({positions, uvs, colors, indices}) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// A tapered, slightly lumpy branch with bark running along it.
function tube(mesh, points, radii, sides, random) {
  const first = mesh.positions.length / 3,
    lobes = Array.from({length: sides}, () => random() * 2 - 1),
    phase = random() * turn;
  const start = points[1].clone().sub(points[0]).normalize(),
    up = Math.abs(start.y) > 0.85 ? vector(1, 0, 0) : vector(0, 1, 0);
  let along = random() * 6.7;
  points.forEach((point, i) => {
    if (i) along += point.distanceTo(points[i - 1]) * 1.28;
    const tangent = points[Math.min(i + 1, points.length - 1)]
      .clone()
      .sub(points[Math.max(i - 1, 0)])
      .normalize();
    const across = vector(0, 0, 0).crossVectors(tangent, up).normalize(),
      over = vector(0, 0, 0).crossVectors(tangent, across).normalize();
    for (let j = 0; j <= sides; j++) {
      const angle = (j / sides) * turn,
        lobe = lobes[j % sides];
      const r = radii[i] * (1 + lobe * 0.12 + 0.055 * Math.sin(5 * angle + phase + i * 0.35)),
        tone = 0.75 + 0.13 * lobe + 0.1 * random();
      vertex(
        mesh,
        point
          .clone()
          .addScaledVector(across, Math.cos(angle) * r)
          .addScaledVector(over, Math.sin(angle) * r),
        (j / sides) * Math.max(0.4, radii[0] * turn * 1.28),
        along,
        [tone, tone, tone],
      );
      if (!i || !j) continue;
      const a = first + (i - 1) * (sides + 1) + j - 1,
        b = a + sides + 1;
      mesh.indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  });
}

// Where each photographed leaf sits in the leaf atlas, in pixels.
const leafAtlas = [
  [12, 15, 153, 423],
  [166, 16, 348, 405],
  [366, 24, 500, 386],
  [525, 43, 669, 370],
  [707, 9, 840, 427],
  [218, 580, 368, 1018],
];
function leafBlade(mesh, root, direction, length, random, detail) {
  const [left, top, right, bottom] = leafAtlas[Math.floor(random() * leafAtlas.length)],
    half = length * (0.193 + 0.067 * random());
  const along = direction.normalize(),
    across = vector(0, 1, 0)
      .cross(along)
      .normalize()
      .applyAxisAngle(along, (random() - 0.5) * 2.3);
  const up = along.clone().cross(across),
    bend = 0.07 + random() * 0.13,
    tone = 0.62 + random() * 0.36;
  const color = [tone * (0.94 + random() * 0.11), tone, tone * (0.86 + random() * 0.14)],
    first = mesh.positions.length / 3;
  const rows = detail ? 2 : 1,
    columns = 2;
  for (let j = 0; j <= rows; j++) {
    const t = j / rows,
      middle = root
        .clone()
        .addScaledVector(along, length * t)
        .addScaledVector(up, length * (Math.sin(Math.PI * t) * bend - 0.13 * t * t));
    for (let k = 0; k < columns; k++) {
      const side = (k / (columns - 1)) * 2 - 1;
      vertex(
        mesh,
        middle
          .clone()
          .addScaledVector(across, half * side)
          .addScaledVector(up, -0.065 * Math.abs(side) * length),
        (left + ((right - left) * k) / (columns - 1)) / 1024,
        1 - (bottom + (top - bottom) * t) / 1024,
        color,
      );
      if (!j || !k) continue;
      const a = first + (j - 1) * columns + k - 1,
        b = a + columns;
      mesh.indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
}

async function trunkScan(load, name, matte) {
  const [model, map, normalMap] = await Promise.all([
    new GLTFLoader().loadAsync(`assets/woodland/${name}.gltf`),
    load(name + '-albedo.webp'),
    load(name + '-normal.webp'),
  ]);
  map.colorSpace = T.SRGBColorSpace;
  for (const texture of [map, normalMap]) {
    texture.flipY = false;
    texture.anisotropy = 8;
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
  }
  const material = surface(matte, 0.9, {map, normalMap, color: 0xbcc7b5, normalScale: new T.Vector2(1.1, 1.1)});
  return {geometry: model.scene.children[0].geometry, material};
}

const surface = (matte, roughness, looks) => (matte ? new T.MeshLambertMaterial(looks) : new T.MeshStandardMaterial({...looks, roughness}));

// Slide each slice of a scanned trunk onto the curve its branches were grown from.
function bendTrunk(geometry, height, curve) {
  const {position} = geometry.attributes,
    rows = 40,
    axis = Array.from({length: rows + 1}, () => vector(0, 0, 0));
  geometry.computeBoundingBox();
  const top = geometry.boundingBox.max.y;
  for (let i = 0; i < position.count; i++)
    axis[Math.max(0, Math.round((rows * position.getY(i)) / top))].add(vector(position.getX(i), 1, position.getZ(i)));
  axis.forEach((middle, i) => (middle.y > 0 ? middle.divideScalar(middle.y) : middle.copy(axis[i - 1])));
  for (let i = 0; i < position.count; i++) {
    const t = Math.max(0, position.getY(i) / top),
      row = t * rows,
      to = curve(t),
      widen = 1.35 + 0.33 * (1 - t);
    const from = axis[Math.floor(row)].clone().lerp(axis[Math.ceil(row)], row % 1),
      root = 1 - T.MathUtils.smoothstep(position.getY(i), 0, 0.25);
    position.setXYZ(i, to.x + (position.getX(i) - from.x) * widen, t * height - root * 0.95, to.z + (position.getZ(i) - from.z) * widen);
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

// The leaf photo has a black background. Turn it into a crisp outline.
function leafOutline(texture) {
  const {width, height} = texture.image,
    canvas = document.createElement('canvas'),
    mask = document.createElement('canvas');
  canvas.width = mask.width = width;
  canvas.height = mask.height = height;
  const g = canvas.getContext('2d', {willReadFrequently: true});
  g.drawImage(texture.image, 0, 0);
  const photo = g.getImageData(0, 0, width, height),
    outline = g.createImageData(width, height);
  for (let i = 0; i < photo.data.length; i += 4) {
    const leaf = Math.max(photo.data[i], photo.data[i + 1], photo.data[i + 2]) > 30;
    outline.data.fill(leaf ? 255 : 0, i, i + 3);
    outline.data[i + 3] = 255;
    if (!leaf) photo.data.set([82, 96, 35], i);
  }
  g.putImageData(photo, 0, 0);
  texture.image = canvas;
  texture.needsUpdate = true;
  mask.getContext('2d').putImageData(outline, 0, 0);
  const alpha = new T.CanvasTexture(mask);
  alpha.anisotropy = texture.anisotropy;
  return alpha;
}
