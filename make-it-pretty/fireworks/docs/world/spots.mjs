import * as T from 'three';
import {Pass, genTarget} from '../pass.mjs';
import {scramble} from '../random.mjs';

// Smooth random spots, for worn paint and for wood. There's a random number at every whole number, and between them it blends. Working
// those out for every pixel takes long, so they're worked out once, for this many whole numbers across and up. Then they repeat, but only the
// finest spots get that far.
const wide = 4096, tall = 1024, left = 512, low = 64; // `left` and `low` are how many of them lie below 0

export function genSpots(renderer) {
  const target = genTarget(wide, tall, {format: T.RedFormat, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping}), pass = new Pass(renderer, `
    in vec2 at; out vec4 result;
    ${scramble}
    void main() {
      ivec2 cell = ivec2(gl_FragCoord.xy);
      if (cell.x >= ${wide - left}) cell.x -= ${wide};
      if (cell.y >= ${tall - low}) cell.y -= ${tall};
      result = vec4(chance(uint(cell.x + 4096), uint(cell.y + 4096)));
    }`);
  return {texture: target.texture, build: () => pass.draw(target)};
}

export const spots = `
uniform sampler2D spotTable;
// From 0 to 1, one spot per whole number.
float spots(vec2 at) {
  vec2 cell = floor(at), part = at - cell;
  // The graphics chip blends between neighbors in a straight line, so bend that line before it does.
  part *= part * (3. - 2. * part);
  return textureLod(spotTable, (cell + part + .5) / vec2(${wide}., ${tall}.), 0.).r;
}`;
