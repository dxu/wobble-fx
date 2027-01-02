import * as T from 'three';

// Building a shader takes long enough to notice, and this page has about sixty. Built one after the other, each
// when something first needs it, they stop everything for that long. So the page asks for all of them at once, which lets the
// browser work on them side by side, and draws nothing before they are done.

// Each job has `what` gets drawn and the picture it goes `into`, since a shader for the screen, which is `null`, is a different one.
// `scene`: what lights it, if that isn't the thing itself. `dressed`: changes its materials for as long as a function runs.
// `told` hears what share of them is done.
export async function buildShaders(renderer, camera, jobs, told = () => {}) {
  const target = renderer.getRenderTarget();
  for (const {what, into, scene, dressed = null} of jobs) {
    const build = () => renderer.compile(what, camera, scene);
    renderer.setRenderTarget(into);
    if (dressed) dressed(build);
    else {
      build();
      seenBySun(what, scene ?? what, build);
    }
  }
  renderer.setRenderTarget(target);
  // Some browsers stop everything until the one that was asked about is done. So this asks about one at a time.
  const all = renderer.info.programs.slice();
  for (const [i, program] of all.entries()) {
    let asked;
    do {
      asked = performance.now();
      if (program.isReady()) break;
      await new Promise(done => setTimeout(done, 4));
    } while (true);
    told((i + 1) / all.length);
    if (performance.now() - asked > 8) await new Promise(done => setTimeout(done));
  }
}

// Shadows have shaders of their own, which Three.js only picks once it draws them. For as long as `then` runs, everything that
// casts a shadow wears what Three.js would pick: without fog, and seen from behind. Everything else wears nothing, or its shaders would be
// built once more, without the fog.
function seenBySun(what, scene, then) {
  const worn = [],
    {fog} = scene;
  let casts = false;
  what.traverse(mesh => {
    const {material} = mesh;
    if (!material) return;
    worn.push([mesh, material]);
    if (!mesh.castShadow) {
      mesh.material = null;
      return;
    }
    casts = true;
    const {map, alphaMap, alphaTest, side} = material;
    if (!mesh.customDepthMaterial && !darks.has(material)) darks.set(material, new T.MeshDepthMaterial());
    mesh.material = Object.assign(mesh.customDepthMaterial ?? darks.get(material), {map, alphaMap, alphaTest, side: behind[side]});
  });
  if (casts) {
    scene.fog = null;
    then();
    scene.fog = fog;
  }
  for (const [mesh, material] of worn) mesh.material = material;
}
const darks = new Map(),
  behind = {[T.FrontSide]: T.BackSide, [T.BackSide]: T.FrontSide, [T.DoubleSide]: T.DoubleSide};
