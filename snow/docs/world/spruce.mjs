import * as T from 'three';
import {look} from './look.mjs';
import {layerReads} from '../switches.mjs';
import {genBough, needleTexture} from './bough.mjs';
import {seeded} from '../random.mjs';

// The spruces close by. Each is a trunk with a few hundred copies of six boughs. Every bough
// carries its own load of snow, which can slide off and let the bough spring up.

// Where boughs grow: in rings around the trunk, long ones low down and short ones near the
// top, each a bit off. Loaded boughs hang steeply.
function placeBoughs(random, {height, reach}, full) {
  const list = [], lean = random() * 6.283, thin = random() * 6.283, droop = random() * .16;
  for (let y = .02 * height; y < height;) {
    const t = y / height, gap = (.44 - .27 * t) / full * (.6 + .8 * random()), around = Math.max(3, Math.round((7.4 - 3.6 * t) * full + 1.6 * (random() - .5))), start = random() * 6.283;
    for (let k = 0; k < around; k++) {
      if (random() < .12) continue; // a gap where a bough broke off
      const turn = start + (k + .8 * (random() - .5)) / around * 6.283;
      // Old trees are lopsided: fuller on one side, with gaps that wind around the trunk.
      const fuller = 1 + .20 * Math.cos(turn - lean) - .38 * Math.max(0, Math.cos(turn - thin + t * 9)) ** 4;
      const long = (reach * (1 - t) ** .86 + .03 + .13 * Math.min(1, (1 - t) * 9)) * (.45 + .80 * random()) * fuller;
      const dip = .24 + droop + .42 * (1 - t) - .9 * Math.max(0, t * 10 - 9) + (random() - .5) * .34;
      const from = y + (random() - .5) * gap * .7, load = random() < .20 ? .10 + .25 * random() : .55 + .75 * random();
      // A bough that hangs down into the snow on the ground holds none of its own.
      const buried = y - (Math.sin(dip) + .3) * long < .05 * height - .25;
      list.push({y: from, turn, long, dip, load: buried ? .001 : load});
    }
    y += gap;
  }
  return list;
}

const motion = `
in vec4 grow; // height on the trunk, turn, length, how far it dips
in vec4 base; // foot of the tree, size of the load
in float dropped; // when its snow slid off, in seconds. Below zero, when it began to pile up again
uniform float clock, gust;
${layerReads}
out vec3 place, facing;
out float heavy, piled;
// Once the ring has reached a tree, its snow piles up over about half a second, from the top down.
float pileUp() {
  if (coverLayer.x == coverLayer.y) return coverLayer.y;
  float late = fract(grow.y * 7.3) + 1.2 * (1. - min(1., grow.x / 10.));
  return mix(coverLayer.x, coverLayer.y, smoothstep(late, late + 2.2, log(sweep.z / max(.3, distance(base.xz, sweep.xy)))));
}
// Without its load the bough swings up and bounces.
vec3 bend(vec3 p, out float loaded) {
  float cover = piled = pileUp();
  float since = clock - dropped, gone = dropped > 0. ? clamp(since * 5., 0., 1.) : 0.;
  if (dropped < 0.) gone = 1. - smoothstep(0., 5., clock + dropped);
  loaded = cover * (1. - gone * .93);
  float lift = dropped > 0. && since > 0. ? 1. - exp(-since * 2.6) * cos(since * 10.) : 0.;
  float dip = grow.w - (1. - cover) * .24 - lift * .30 * smoothstep(0., .4, since * 3.);
  // Boughs rock in the wind, the bare ones most.
  dip += .007 * sin(clock * 1.7 + grow.y * 3. + base.x) * (1. + min(gust, 4.)) * (1.4 - loaded);
  float c = cos(dip), s = sin(dip);
  return vec3(p.x * c + p.y * s, p.y * c - p.x * s, p.z);
}
vec3 stand(vec3 p) {
  float c = cos(grow.y), s = sin(grow.y);
  return vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s);
}`;

// A picture of a tree keeps what it is made of and which way it faces, so the forest far
// away can be lit like the trees close by.
const pictured = `
layout(location = 0) out vec4 result;
#ifdef PICTURE
layout(location = 1) out vec4 surface;
#endif`;

const KINDS = 6; // how many different boughs there are

export class Spruces {
  // `fine` is how many cells wide the snow on a bough is, `full` how many boughs there are,
  // where 1 is plenty.
  constructor(world, trees, ground, {fine, full}) {
    const random = seeded(11);
    Object.assign(this, {trees, group: new T.Group(), casters: [], stands: [], falling: [], random: seeded(21)});
    this.uniforms = {...world.uniforms, needles: {value: needleTexture(random)}};
    const kinds = Array.from({length: KINDS}, () => { const {snow, needles} = genBough(random, fine); return [snow, needles]; });
    this.looks = [[this.snowMaterial(), this.snowMaterial('SHADOW'), this.snowMaterial('PICTURE')], [this.needleMaterial(), this.needleMaterial('SHADOW'), this.needleMaterial('PICTURE')]];
    trees.forEach((tree, index) => {
      // Snow has buried the lowest boughs.
      tree.y = ground(tree.x, tree.z) - tree.height * .05;
      tree.boughs = placeBoughs(random, tree, full);
      // A young tree is as thick as an old one, with less room for it.
      if (tree.height < 5) tree.boughs.push(...placeBoughs(seeded(5), tree, full));
      const box = new T.Box3(), lists = kinds.map(() => []), room = tree.reach * 1.5 + .5;
      box.expandByPoint(new T.Vector3(tree.x - room, tree.y - 1, tree.z - room)).expandByPoint(new T.Vector3(tree.x + room, tree.y + tree.height + 1, tree.z + room));
      for (const one of tree.boughs) { const list = lists[Math.floor(random() * KINDS)]; one.at = list.length; list.push(one); }
      lists.forEach((list, kind) => {
        if (!list.length) return;
        const own = {
          grow: new T.InstancedBufferAttribute(new Float32Array(list.flatMap(one => [one.y, one.turn, one.long, one.dip])), 4),
          base: new T.InstancedBufferAttribute(new Float32Array(list.flatMap(one => [tree.x, tree.y, tree.z, one.load])), 4),
          dropped: new T.InstancedBufferAttribute(new Float32Array(list.length), 1),
        };
        list.forEach(one => { one.dropped = own.dropped; });
        kinds[kind].forEach((shape, part) => {
          const geometry = new T.InstancedBufferGeometry();
          geometry.index = shape.index;
          for (const [name, attribute] of Object.entries({...shape.attributes, ...own})) geometry.setAttribute(name, attribute);
          geometry.instanceCount = list.length;
          geometry.boundingSphere = box.getBoundingSphere(new T.Sphere());
          const made = new T.Mesh(geometry, this.looks[part][0]);
          made.userData = {tree: index, part};
          this.group.add(made);
          this.casters.push([made, this.looks[part][1]]);
          this.stands.push({made, part, middle: box.getCenter(new T.Vector3())});
        });
      });
      const trunk = new T.Mesh(new T.CylinderGeometry(.04, 1, 1, 9, 6).translate(0, .5, 0), this.barkMaterial());
      trunk.position.set(tree.x, tree.y - .3, tree.z);
      trunk.scale.set(tree.height * .010 + .02, tree.height * .97 + .3, tree.height * .010 + .02);
      trunk.userData = {tree: index, part: 2};
      this.group.add(trunk);
      this.casters.push([trunk, new T.ShaderMaterial({vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'void main() { gl_FragColor = vec4(1.); }'})]);
    });
    this.barkPicture = this.barkMaterial('PICTURE');
  }

  // Do something with the trees while they show what they're made of.
  inPicture(act) {
    const real = this.group.children.map(child => child.material);
    for (const child of this.group.children) child.material = child.userData.part === 2 ? this.barkPicture : this.looks[child.userData.part][2];
    act(this.group);
    this.group.children.forEach((child, i) => { child.material = real[i]; });
  }
  // Draw one tree from the side into a picture of what it's made of.
  photograph(renderer, index, camera, target) {
    for (const child of this.group.children) child.visible = child.userData.tree === index;
    renderer.setRenderTarget(target);
    this.inPicture(group => renderer.render(group, camera));
    for (const child of this.group.children) child.visible = true;
  }

  // A knock shakes the snow off in a handful of falls. The top lets go first, and what
  // comes down takes the next boughs along.
  unload(tree) {
    if (tree.unloaded) return;
    const {random} = this;
    tree.unloaded = true;
    const now = this.uniforms.clock.value;
    const falls = Array.from({length: 8}, (_, i) => ({turn: random() * 6.283, up: 1 - (i + random()) / 8, when: .04 + i * .20 + .14 * random()}));
    for (const one of tree.boughs) {
      // Boughs that grow close together let go together.
      const apart = falls.map(({turn, up}) => Math.abs(one.y / tree.height - up) * 2.4 + Math.acos(Math.cos(one.turn - turn)) * .32), first = apart.indexOf(Math.min(...apart));
      this.falling.push({tree, one, when: now + falls[first].when + apart[first] * .22 + .05 * random()});
    }
    this.falling.sort((a, b) => a.when - b.when);
  }
  // Every tree with all its snow, ready to fall the same way again.
  clear() {
    this.random = seeded(21);
    for (const tree of this.trees) this.load(tree);
  }
  // Give a tree its snow back, at once or as if it were falling again.
  load(tree, slowly = false) {
    tree.unloaded = false;
    this.falling = this.falling.filter(drop => drop.tree !== tree);
    for (const one of tree.boughs) { one.dropped.array[one.at] = slowly ? -this.uniforms.clock.value : 0; one.dropped.needsUpdate = true; }
  }
  // Pile snow back on whichever trees lost it. Returns whether any did.
  reload() {
    const bare = this.trees.filter(tree => tree.unloaded);
    for (const tree of bare) this.load(tree, true);
    return bare.length > 0;
  }
  // Let go of every bough whose time has come. `fall` gets where its snow comes loose, which
  // way the bough points and how much there is.
  step(fall) {
    const now = this.uniforms.clock.value;
    while (this.falling.length && this.falling[0].when <= now) {
      const {tree, one} = this.falling.shift();
      one.dropped.array[one.at] = now;
      one.dropped.needsUpdate = true;
      fall(tree, one, this.random);
    }
  }
  // Near trees first, and snow before needles, so whatever they hide costs nothing.
  sort(eye) { for (const {made, part, middle} of this.stands) made.renderOrder = 1 + middle.distanceTo(eye) / 100 + part * .001; }
  get busy() { return this.falling.length > 0; }

  snowMaterial(use = 'COLOR') {
    return new T.ShaderMaterial({
      glslVersion: T.GLSL3, defines: {[use]: 1}, uniforms: this.uniforms, side: T.DoubleSide,
      vertexShader: `in float bare, thick;
        out float depth, along;
        ${motion}
        void main() {
          float loaded, unused; vec3 p = position, n = normal;
          // Measure the swing first, because it decides how much snow is left.
          bend(vec3(0.), loaded);
          float swell = loaded * base.w;
          p.y = bare + (position.y - bare) * swell;
          n = normalize(vec3(n.x, n.y / max(.25, swell), n.z));
          p = stand(bend(p * vec3(grow.z, grow.z * .45 + .45, grow.z), unused));
          facing = stand(bend(n, unused));
          depth = abs(thick) * swell * grow.z; heavy = thick; along = position.x;
          place = p + base.xyz + vec3(0., grow.x, 0.);
          gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.);
          if (swell < .02) gl_Position = vec4(2., 2., 2., 1.);
        }`,
      fragmentShader: `in float depth, along, heavy, piled; in vec3 place, facing;
        ${pictured}
        ${look}
        void main() {
        #ifdef SHADOW
          result = vec4(1.);
        #else
          layersAt(place.xz);
          vec3 up = normalize(facing), view = normalize(cameraPosition - place);
          // Where the rim has crumbled away you look into the hollow shape. Show the snow that fills it.
          bool under = heavy < 0. && gl_FrontFacing;
          if (!gl_FrontFacing) up = normalize(view + vec3(0., .7, 0.));
          if (under) up.y = min(up.y, -.1);
          vec4 crust = crustOn(place, up);
          // The rim crumbles away instead of ending in a clean line.
          float crumbs = clodsOn(place * 1.9, up);
          if (depth < .040 * crumbs * grain) discard;
          up = normalize(up - crust.xyz * .5 - (lumpsOn(place, up) * .28 + lumpsOn(place * 3.1, up) * .18) * grain);
          // Boughs above and needles all around hide the sky, most of it near the trunk and along the rim.
          float open = clamp(.45 + .50 * up.y, .20, .95) * mix(.45, 1., smoothstep(-.05, .75, along)) * mix(.60, 1., smoothstep(.0, .05, depth)) * (under ? .5 : 1.);
        #ifdef PICTURE
          result = vec4(up * .5 + .5, 1.);
          surface = vec4(mix(vec3(.86, .90, .95), vec3(.03, .04, .035), under ? smoothstep(.02, .06, depth) : 0.), open);
        #else
          // On the side that faces away, ask if the sun reaches the other side. Then thin snow glows.
          float sunny = gl_FrontFacing ? pastTrees(place + (dot(up, sun) > 0. ? up * .03 : sun * (.05 + depth * 1.3)), .0009) : 0.;
          vec3 color = snowOnThings(up, view, max(.014, depth * 1.3), open, sunny, crust.w, .9);
          // From below you see the needles it rests on.
          if (under) color = mix(color, vec3(.020, .026, .022) * (.6 + crumbs), smoothstep(.02, .06, depth));
          result = vec4(throughAir(color, cameraPosition, place), 1.);
        #endif
        #endif
        }`,
    });
  }

  needleMaterial(use = 'COLOR') {
    return new T.ShaderMaterial({
      // Far away, a pixel holds some needles and some sky. Cover only that share of it.
      glslVersion: T.GLSL3, defines: {[use]: 1}, uniforms: this.uniforms, side: T.DoubleSide, alphaToCoverage: use === 'COLOR',
      vertexShader: `in float shade;
        out vec2 strip; out float lit; flat out float own;
        ${motion}
        void main() {
          float loaded;
          vec3 p = stand(bend(position * vec3(grow.z, grow.z * .45 + .45, grow.z), loaded));
          facing = stand(bend(normal, loaded));
          own = fract(grow.y * 7.3) * 64.;
          strip = uv; lit = shade * mix(.35, 1.9, smoothstep(.1, 1., position.x)); heavy = loaded;
          place = p + base.xyz + vec3(0., grow.x, 0.);
          gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.);
        }`,
      fragmentShader: `in vec2 strip; in float lit, heavy, piled; flat in float own; in vec3 place, facing;
        ${pictured}
        uniform sampler2D needles;
        ${look}
        void main() {
          layersAt(place.xz);
          cover = piled;
          vec4 needle = texture(needles, strip);
        #ifdef SHADOW
          if (needle.a < .5) discard;
          result = vec4(1.);
        #else
          if (needle.a < .04) discard;
          needle.rgb /= needle.a;
          vec3 up = normalize(facing), view = normalize(cameraPosition - place);
          if (dot(up, view) < 0.) up = -up;
          // Loose snow dusts the needles wherever it can hold on.
          float dust = cover * (.25 + .75 * heavy) * smoothstep(.20, .72, clodsOn(place * 1.3, up) + .25 * up.y) * .62;
          vec3 stuff = mix(mix(needle.rgb, vec3(dot(needle.rgb, vec3(.33))), .30) * .44, vec3(.78, .82, .88), dust);
        #ifdef PICTURE
          if (needle.a < .4) discard;
          result = vec4(up * .5 + .5, 1.);
          surface = vec4(stuff, lit);
        #else
          // A thin spray lets the sun through, so the rim of a tree lights up against it.
          float sunny = pastTrees(place + sun * .10, .0014), around = abs(dot(up, sun)) * .45 + .75 * pow(max(0., dot(-view, sun)), 3.);
          vec3 color = stuff * (sunColor * sunny * around + (skylightOn(up) + bounceOn(up)) * 1.7 * lit);
          // Every bough covers other parts of a pixel, or the same holes would line up through all of them.
          float solid = 1. - pow(1. - needle.a, 3.);
          result = vec4(throughAir(color, cameraPosition, place), solid + (dither(gl_FragCoord.xy + own) - .5) * .5 * solid * (1. - solid) * 4.);
        #endif
        #endif
        }`,
    });
  }

  barkMaterial(use = 'COLOR') {
    return new T.ShaderMaterial({
      glslVersion: T.GLSL3, defines: {[use]: 1}, uniforms: this.uniforms,
      vertexShader: `out vec3 place, facing;
        void main() { vec4 p = modelMatrix * vec4(position, 1.); place = p.xyz; facing = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: `in vec3 place, facing;
        ${pictured}
        ${look}
        void main() {
          layersAt(place.xz);
          vec3 up = normalize(facing);
          vec4 rough = texture(clods, vec2(atan(up.z, up.x) * .5, place.y * .35));
          vec3 bark = mix(vec3(.030, .021, .016), vec3(.10, .078, .062), rough.r);
        #ifdef PICTURE
          result = vec4(up * .5 + .5, 1.);
          surface = vec4(bark, .4);
        #else
          vec3 color = bark * (sunColor * max(0., dot(up, sun)) * pastTrees(place + up * .05, .001) + skylightOn(up) * .6 + bounceOn(up));
          result = vec4(throughAir(color, cameraPosition, place), 1.);
        #endif
        }`,
    });
  }
}
