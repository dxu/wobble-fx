import {Mason} from './mason.mjs';

// The barges the shells are fired from: five in front of the bridge and three behind it. Low and dark, with
// a few work lights.
export const barges = [...[-300, -150, 0, 150, 300].map(x => [x, 2, -700]), [-150, 2, -1720], [60, 2, -1780], [280, 2, -1850]];

export function genBarges(uniforms, dots) {
  const solid = new Mason(), rust = [.035, .032, .032];
  dots.place.identity();
  for (const [x, , z] of barges) {
    // A flat hull whose ends rise out of the water.
    const outline = [[-26, 2], [-21, -.6], [21, -.6], [26, 2]], side = way => outline.map(([along, y]) => [x + along, y, z + way * 7]);
    solid.loft([side(1), side(-1)], rust);
    const [a, b, c, d] = side(1), [e, f, g, h] = side(-1);
    solid.quad(a, b, c, d, rust); solid.quad(h, g, f, e, rust); solid.quad(a, d, h, e, rust);
    for (const along of [-22, 22]) dots.add([x + along, 4, z + 6], [7, 3.4, 1.2], .35);
  }
  return solid.build(uniforms);
}
