import * as T from 'three';
import {ground} from './forest.mjs';
import {draw, send} from './pass.mjs';

// The ground is darker right under everything that lies on it. This is a small picture of the ground
// from above, white where the sky reaches it, with a soft dark spot for each loose piece.
const most = 1600,
  pixels = 1024;

export class Under {
  constructor(area) {
    this.map = new T.WebGLRenderTarget(pixels, pixels, {depthBuffer: false});
    const square = new T.InstancedBufferGeometry();
    square.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    square.setIndex([0, 1, 2, 0, 2, 3]);
    this.places = new T.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(T.DynamicDrawUsage); // x, z, how wide, how dark
    square.setAttribute('place', this.places);
    this.spots = new T.Mesh(
      square,
      new T.ShaderMaterial({
        uniforms: {area: {value: area}},
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: T.DoubleSide,
        toneMapped: false,
        blending: T.CustomBlending,
        blendSrc: T.ZeroFactor,
        blendDst: T.OneMinusSrcColorFactor, // each spot takes its share of what is left
        vertexShader: `attribute vec4 place; uniform vec4 area; varying vec2 vSpot; varying float vDark;
        void main() {
          vSpot = position.xy;
          vDark = place.w;
          gl_Position = vec4((place.xy + position.xy * place.z - area.xy) / area.z * vec2(2., -2.), 0., 1.);
        }
        `,
        fragmentShader:
          'varying vec2 vSpot; varying float vDark; void main() { float d = max(0., 1. - dot(vSpot, vSpot)); gl_FragColor = vec4(vec3(vDark * d * sqrt(d)), 1.); }',
      }),
    );
    this.spots.frustumCulled = false;
    this.count = this.was = 0;
    this.fresh = true;
  }
  start() {
    this.count = 0;
  }
  // Something about `size` big, with its middle at `at`. The higher it is, the less it darkens.
  add(at, size) {
    if (this.count === most) return;
    const high = Math.max(0, at.y - ground(at.x, at.z)),
      dark = 0.92 * Math.exp((-high / size) * 0.55);
    if (dark > 0.02) this.places.setXYZW(this.count++, at.x, at.z, size * 1.5 + high * 0.5, dark);
  }
  paint(renderer) {
    if (!this.count && !this.was && !this.fresh) return;
    this.fresh = false;
    this.was = this.count;
    send(this.places, this.count);
    this.spots.geometry.instanceCount = this.count;
    const {autoClear} = renderer;
    renderer.setRenderTarget(this.map);
    renderer.setClearColor(0xffffff, 1);
    renderer.clear();
    renderer.autoClear = false;
    if (this.count) draw(renderer, this.spots, this.map);
    renderer.setRenderTarget(null);
    renderer.autoClear = autoClear;
  }
}
