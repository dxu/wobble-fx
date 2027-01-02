import * as T from 'three';
import {draw, drawn} from './pass.mjs';

// Soft light from the sky reaches open ground, but not the gap under a fern. Take
// depth pictures of the clearing from sixteen directions, once, and store how much
// sky each point can see. Every material then dims its ambient light by it.
const reach = {width: 14, floor: -0.94, layer: 0.067}; // meters covered, and per layer
const cell = 240,
  layers = 64;

// Gives the picture they end up in, `shaders` for buildShaders, and `bake`, which draws it. `told` hears how far it is, from 0 to 1.
export function genSkylight(renderer, scene) {
  const views = 16,
    side = 4,
    tile = 448;
  const pictures = new T.WebGLRenderTarget(side * tile, side * tile, {depthTexture: new T.DepthTexture(side * tile, side * tile, T.UnsignedIntType)});
  const camera = new T.OrthographicCamera(-9, 9, 9, -9, 0.1, 36.1),
    center = new T.Vector3(0, 1.2, 0),
    matrices = [];
  const plain = new Map();
  // For as long as `then` runs, everything that can block the sky is drawn as nothing but its outline.
  function dressed(then) {
    const restore = [],
      {background} = scene,
      shadows = renderer.shadowMap.enabled;
    scene.background = null;
    renderer.shadowMap.enabled = false;
    scene.traverse(mesh => {
      if (!mesh.isMesh) return;
      const {material, visible} = mesh;
      restore.push(() => Object.assign(mesh, {material, visible}));
      if (!plain.has(material))
        plain.set(
          material,
          new T.MeshBasicMaterial({side: T.DoubleSide, alphaMap: material.alphaMap ?? null, alphaTest: material.alphaTest, colorWrite: false}),
        );
      mesh.material = plain.get(material);
      mesh.visible = visible && (mesh.castShadow || !mesh.isInstancedMesh);
    });
    then();
    for (const undo of restore) undo();
    scene.background = background;
    renderer.shadowMap.enabled = shadows;
  }

  const access = new T.WebGLRenderTarget(cell * 8, cell * 8, {format: T.RedFormat, depthBuffer: false});
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: {views: {value: matrices}, depths: {value: pictures.depthTexture}},
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `
      uniform sampler2D depths;
      uniform mat4 views[${views}];
      void main() {
        vec2 page = floor(gl_FragCoord.xy / ${cell}.), spot = fract(gl_FragCoord.xy / ${cell}.) - .5;
        vec3 p = vec3(spot.x * ${reach.width}., (page.x + 8. * page.y) * ${reach.layer} + ${reach.floor}, spot.y * ${reach.width}.);
        float open = 0.;
        for (int i = 0; i < ${views}; i++) {
          vec3 seen = (views[i] * vec4(p, 1.)).xyz * .5 + .5;
          vec2 tile = vec2(float(i % ${side}), float(i / ${side}));
          float depth = texture2D(depths, (tile + clamp(seen.xy, .002, .998)) / ${side}.).r;
          open += 1. - smoothstep(.012, .091, (seen.z - depth) * 36.);
        }
        gl_FragColor = vec4(open / ${views}., 0., 0., 1.);
      }`,
    }),
  );
  quad.frustumCulled = false;

  async function bake(told) {
    scene.updateMatrixWorld(true);
    renderer.setRenderTarget(pictures);
    renderer.clear();
    for (let i = 0; i < views; i++) {
      const up = (i + 0.6) / views,
        flat = Math.sqrt(1 - up * up),
        angle = i * 2.39996323;
      camera.position
        .set(flat * Math.sin(angle), up, flat * Math.cos(angle))
        .multiplyScalar(18)
        .add(center);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      matrices.push(new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      pictures.viewport.set((i % side) * tile, Math.floor(i / side) * tile, tile, tile);
      renderer.autoClear = false;
      dressed(() => draw(renderer, scene, pictures, camera));
      renderer.autoClear = true;
      await drawn(renderer);
      told((0.8 * (i + 1)) / views);
    }
    access.scissorTest = true;
    for (let row = 0; row < 8; row++) {
      access.scissor.set(0, row * cell, 8 * cell, cell);
      draw(renderer, quad, access);
      await drawn(renderer);
    }
    renderer.setRenderTarget(null);
    told(1);
    for (const material of plain.values()) material.dispose();
    pictures.dispose();
    quad.material.dispose();
    quad.geometry.dispose();
  }
  return {
    texture: access.texture,
    shaders: [
      {what: scene, into: pictures, dressed},
      {what: quad, into: access},
    ],
    bake,
  };
}

// Teach a material to read the baked light, and leaves to sway in the breeze.
export function useSkylight(material, skylight, breeze) {
  const before = material.onBeforeCompile,
    key = material.customProgramCacheKey(),
    leafy = !!material.alphaMap;
  material.customProgramCacheKey = () => key + (leafy ? ' leaf' : '') + ' skylight';
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    Object.assign(shader.uniforms, {skylight: {value: skylight}, breeze});
    shader.vertexShader =
      'varying vec3 vPlace;\nuniform float breeze;\n#ifdef USE_INSTANCING\n#define TALL position.y\n#else\nattribute float tall;\n#define TALL tall\n#endif\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      vPlace = cameraPosition + (vec4(mvPosition.xyz, 0.) * viewMatrix).xyz;
      ${
        leafy
          ? `float sway = sin(vPlace.x * 1.63 + vPlace.z * .54 + breeze * 1.27) + .43 * sin(vPlace.z * 2.1 - breeze * .82 + vPlace.y * .74);
      sway *= .008 * smoothstep(.04, .46, TALL) * (.38 + .62 * smoothstep(.16, 1.6, vPlace.y));
      mvPosition.xyz += mat3(viewMatrix) * vec3(sway, sway * .14, sway * .26);
      gl_Position = projectionMatrix * mvPosition;`
          : ''
      }`,
      );
    // A leaf right in front of the lens would hide everything, so leave it out.
    if (leafy)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (distance(vPlace, cameraPosition) < 1.1) discard;',
      );
    shader.fragmentShader =
      skyAccess +
      shader.fragmentShader.replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
      vec3 facing = normalize((vec4(normal, 0.) * viewMatrix).xyz);
      float open = .29 + .71 * smoothstep(.04, .46, skyAccess(vPlace + vec3(0., .038, 0.) + facing * .048));
      float deep = smoothstep(4.6, 9.5, length(vPlace.xz)); // the canopy closes over the woods
      reflectedLight.indirectDiffuse *= mix(vec3(.52, .65, .71), vec3(1., 1.04, 1.07), open) * open;
      reflectedLight.indirectSpecular *= .28 + .72 * open;
      reflectedLight.directDiffuse *= mix(1., .36, deep);
      reflectedLight.directSpecular *= mix(1., .52, deep);
      totalEmissiveRadiance *= open;
      ${material.isMeshLambertMaterial && !leafy ? sheen : ''}
      ${
        leafy
          ? `float through = pow(max(0., dot(normalize(vPlace - cameraPosition), sunWay)), 2.);
      totalEmissiveRadiance += diffuseColor.rgb * vec3(.94, 1.32, .42) * (.056 + through * .48) * open;`
          : ''
      }`,
      );
  };
  material.needsUpdate = true;
}

// Even rough ground mirrors a little of the sky, most of all where you look along it. A matte material doesn't, so this adds it.
const sheen =
  'reflectedLight.indirectDiffuse += vec3(.066, .056, .050) * (.55 + 1.9 * pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.)) * (.28 + .72 * open);';

export const sunWay = new T.Vector3(-7.2, 7.2, -5.6).normalize(); // toward the sun
const skyAccess = `
varying vec3 vPlace;
uniform sampler2D skylight;
const vec3 sunWay = vec3(${sunWay
  .toArray()
  .map(v => v.toFixed(5))
  .join(', ')});
float skyLayer(vec2 spot, float layer) {
  return texture2D(skylight, (spot + vec2(mod(layer, 8.), floor(layer / 8.))) / 8.).r;
}
float skyAccess(vec3 p) {
  vec2 spot = p.xz / ${reach.width}. + .5;
  float layer = clamp((p.y - ${reach.floor}) / ${reach.layer}, 0., ${layers - 1}. - .01);
  float open = mix(skyLayer(spot, floor(layer)), skyLayer(spot, floor(layer) + 1.), fract(layer));
  return mix(open, .43, max(smoothstep(5.7, 6.9, max(abs(p.x), abs(p.z))), smoothstep(2.4, 3.2, p.y)));
}
`;
