import * as T from 'three';
import {drawn} from './pass.mjs';

// The trees all stand further away than you can walk. So instead of drawing a million triangles again for every frame, paint
// them once, from the middle of the clearing, on the inside of a big ball around it.
const from = new T.Vector3(0, 1, 0),
  far = 10; // where they were painted from, and how big the ball is, in meters

export class Backdrop {
  // `trees`: what goes on it. `size`: how many pixels wide each of the six sides is.
  constructor(renderer, scene, trees, size = 1024) {
    this.trees = trees;
    this.picture = new T.WebGLCubeRenderTarget(size, {type: T.HalfFloatType});
    this.ball = new T.Mesh(
      new T.SphereGeometry(far, 48, 32),
      new T.ShaderMaterial({
        side: T.BackSide,
        toneMapped: false,
        uniforms: {picture: {value: this.picture.texture}},
        vertexShader: 'varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `varying vec3 way; uniform samplerCube picture; void main() { gl_FragColor = vec4(textureCube(picture, way - vec3(${from.toArray().join('., ')}.)).rgb, 1.); }`,
      }),
    );
    this.ball.visible = false;
    this.ball.frustumCulled = false;
    scene.add(this.ball);
    Object.assign(this, {renderer, scene});
  }
  // Only once the light on the trees is worked out
  async paint() {
    const {renderer, scene} = this;
    const camera = new T.CubeCamera(0.1, 80, this.picture);
    const hidden = scene.children.filter(
      thing => thing.visible && !thing.isLight && thing.layers.isEnabled(0) && thing.name !== 'Forest floor' && !this.trees.includes(thing),
    );
    camera.position.copy(from);
    for (const thing of hidden) thing.visible = false;
    renderer.shadowMap.needsUpdate = true;
    camera.coordinateSystem = renderer.coordinateSystem;
    camera.updateCoordinateSystem();
    camera.updateMatrixWorld();
    for (const [side, eye] of camera.children.entries()) {
      renderer.setRenderTarget(this.picture, side);
      renderer.render(scene, eye);
      await drawn(renderer);
    }
    renderer.setRenderTarget(null);
    for (const thing of hidden) thing.visible = true;
  }
  // Throws the trees away once they are painted, if nothing will ever draw them again
  fell() {
    for (const tree of this.trees) {
      const {geometry, material} = tree;
      for (const picture of ['map', 'normalMap', 'alphaMap', 'emissiveMap']) material[picture]?.dispose();
      geometry.dispose();
      material.dispose();
      tree.removeFromParent();
    }
    this.trees = [];
  }
  show(on) {
    this.ball.visible = on;
    for (const tree of this.trees) tree.visible = !on;
  }
}
