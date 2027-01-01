import * as T from 'three';
import {genNoise, noiseCode} from './light.mjs';
import {draw, pass} from './pass.mjs';

// How fast the graphics chip is right now, in billions of noise lookups a second. That is most of what his shaders do. It takes
// a moment, and only then does the page know which shaders to build.
export function speedOf(renderer) {
  const size = 256,
    rounds = 48,
    target = new T.WebGLRenderTarget(size, size, {depthBuffer: false}),
    noiseMap = {value: genNoise()},
    gl = renderer.getContext(),
    pixel = new Uint8Array(4);
  const work = pass(
    `${noiseCode} void main() { vec3 x = vec3(gl_FragCoord.xy * .37, 1.); float sum = 0.; for (int i = 0; i < ${rounds}; i++) { sum += n3(x); x = x.yzx * 1.03 + sum; } gl_FragColor = vec4(sum); }`,
    {noiseMap},
  );
  // Reading a pixel back waits until everything is drawn.
  const once = count => {
    const start = performance.now();
    for (let i = 0; i < count; i++) draw(renderer, work, target);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return performance.now() - start;
  };
  once(1); // builds the shader
  // More and more at once, until a try takes a few milliseconds at the best speed so far: a chip that has slept wakes up slowly. Another
  // program can get in the way of any of them, so they go on for a while.
  let count = 1,
    best = 0,
    tries = [];
  for (const start = performance.now(); performance.now() - start < (tries.length < 6 ? 400 : 120); ) {
    const ms = once(count);
    best = Math.max(best, count / Math.max(1, ms));
    tries.push(count / ms);
    const next = Math.min(4096, count * 8, Math.round(best * 5));
    if (next > count * 1.5) {
      count = next;
      tries = [];
    }
  }
  best = remember(gl, best);
  // When another program uses the chip as well, less of it is left for this page. But that can pass, so at least a third counts.
  const free = Math.min(1, Math.max(1 / 3, tries.length / tries.reduce((sum, speed) => sum + best / speed, 0)));
  renderer.setRenderTarget(null);
  for (const thing of [target, work.geometry, work.material, noiseMap.value]) thing.dispose();
  return (best * free * size ** 2 * rounds) / 1e6;
}
// A chip doesn't get slower, only busier. So the best speed it ever had here counts, if the browser can keep that.
function remember(gl, best) {
  const info = gl.getExtension('WEBGL_debug_renderer_info'),
    key = 'speed of ' + gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  try {
    best = Math.max(best, Number(localStorage.getItem(key)) || 0);
    localStorage.setItem(key, best);
  } catch {} // a private window may not allow it
  return best;
}
