import * as T from 'three';

// A full-screen pass: a shader that runs once for every pixel of a picture.
export function pass(fragmentShader, uniforms, options) {
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader: 'varying vec2 vUv;\n' + fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    ...options,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  return mesh;
}

// Draw a pass, or anything else, into a render target. `null` is the screen.
export function draw(renderer, what, target, camera = flat) {
  renderer.setRenderTarget(target);
  renderer.render(what, camera);
}

// Waits until the graphics chip is done with everything so far. iOS takes WebGL away from a page that keeps the chip busy for too long in one
// go, so whatever takes long is handed out in portions, with this after each. When the chip never answers, this gives WebGL back, and the page
// hears about that like about any other loss.
export async function drawn(renderer) {
  const gl = renderer.getContext(),
    done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0),
    start = performance.now();
  gl.flush();
  do {
    await new Promise(next => setTimeout(next));
    if (performance.now() - start > 8000) gl.getExtension('WEBGL_lose_context')?.loseContext();
  } while (done && !gl.isContextLost() && gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED);
  gl.deleteSync(done);
}

// Sends only the first `count` of a list to the graphics chip, such as the places of the drops there are right now.
export function send(attribute, count) {
  if (!count) return;
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count * attribute.itemSize);
  attribute.needsUpdate = true;
}

export const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
