import {scramble} from '../random.mjs';
import {spots} from './spots.mjs';
import {towerShade} from './tower.mjs';

// The bridge's painted steel. Its color comes from the light that lands on the paint, and on top of that the
// paint has a dull shine, which is as white as the lamp that makes it.
export const genSteel = ({road, span, lampsFrom, lampEvery}) => `
uniform mat4 toBridge;
${scramble}
${towerShade}
${spots}
// The shine of one lamp, after "Real Shading in Unreal Engine 4" by Brian Karis, with Earl Hammon's shortcut for
// how rough paint shades itself. \`wide\` is the lamp's size over its distance, and spreads the shine.
float shineOf(vec3 normal, vec3 toEye, vec3 toLamp, float rough, float wide) {
  vec3 middle = normalize(toLamp + toEye);
  float smoothness = rough * rough, a = min(1., smoothness + wide * .3), turned = max(0., dot(normal, middle)), eye = max(.05, dot(normal, toEye)), lamp = max(.001, dot(normal, toLamp));
  float spread = turned * turned * (a * a - 1.) + 1.;
  return smoothness * smoothness / (spread * spread) * (.04 + .96 * pow(1. - max(0., dot(toEye, middle)), 5.)) * .5 / mix(2. * eye * lamp, eye + lamp, a) * lamp;
}
// ── Plates ── The towers are stacks of cells a little over a metre wide. Two rows of rivets run up along every
// wall between two cells, one row runs across every metre and a half, and every eighth one is a joint: a dark gap
// between two more rows. The edges of a plate carry a raised strip with rivets of its own. \`walls\` is 0 on top of a
// beam, which has no cells under it.
// How much of a pixel a line fills. Far away it's thinner than one.
float line(float off, float wide, float pixel) { return (1. - smoothstep(wide * .5, max(wide, pixel) * .5 + pixel * .5, abs(off))) * min(1., wide / pixel); }
// How far it is to the nearest of many lines, and that line's number.
float toLine(float at, float every, out float number) { number = floor(at / every + .5); return at - number * every; }
struct Plate { vec2 lean; float dark; };
Plate plateAt(float across, float up, vec4 edge, float pixel, float walls) {
  Plate plate = Plate(vec2(0.), 0.);
  float side = min(edge.x, edge.y), end = min(edge.z, edge.w), wide = edge.x + edge.y, near = 1. - smoothstep(.035, .085, pixel), wall, layer, spot;
  float cell = toLine(across, 1.07, wall), level = toLine(up, 1.525, layer), inner = smoothstep(.42, .5, side) * step(1.6, wide), joint = mod(layer, 8.) == 0. ? 1. : 0.;
  // The strips along the edges, and the step down from them to the plate.
  float strip = line(side - .34, .1, pixel) * step(1.2, wide), rim = line(end - .3, .09, pixel) * step(1.2, edge.z + edge.w), gap = joint * line(level, .17, pixel) * step(1.2, wide);
  plate.lean += vec2((edge.x < edge.y ? 1. : -1.) * strip, (edge.z < edge.w ? 1. : -1.) * rim) * .5 * (.3 + .7 * near);
  plate.lean.y -= joint * sign(level) * line(abs(level) - .1, .1, pixel) * .5 * (.3 + .7 * near);
  // Rivets: along the edges, along the walls of the cells, across, and next to the joints.
  // Where a pixel is larger than a rivet, all that's left of a row is a thin darker line.
  float beside = toLine(up, .24, spot), along = toLine(across, .24, spot), domes = 0.;
  vec2 rivets[4] = vec2[](vec2(side - .17, beside), vec2(abs(cell) - .13, beside), vec2(along, level), vec2(along, abs(level) - .3));
  float there[4] = float[](1., inner * walls, inner * (1. - joint) * .5 * walls, joint * step(.42, side));
  for (int i = 0; i < 4; i++) {
    float off = length(rivets[i]), row = i < 2 ? rivets[i].x : rivets[i].y;
    plate.lean -= rivets[i] / .058 * .5 * (1. - smoothstep(.058 - pixel * .5, .058 + pixel * .7, off)) * there[i] * near;
    domes = max(domes, mix(line(row, .13, pixel), 1. - smoothstep(.06, .1 + pixel, off), near) * there[i]);
  }
  plate.dark = max(max(.55 * max(strip, rim), .85 * gap), .46 * domes);
  // Here and there a hatch into the tower.
  float part = floor(up / 6.1), place = (floor(chance(uint(int(part) + 90), uint(int(wide) + 7)) * 5.) - 2.) * 1.07;
  if (walls > 0. && wide > 5. && abs(place) < wide * .5 - 1.4) {
    vec2 hatch = abs(vec2(across - place, up - part * 6.1 - 3.05)) - vec2(.4, .62);
    float frame = max(hatch.x, hatch.y);
    plate.dark = mix(plate.dark, .1, 1. - smoothstep(-.12, -.06, frame)) + .75 * line(frame, .13, pixel);
  }
  return plate;
}
// ── Wear ── Painters go over the bridge all the time, one patch after another. So it has newer and older
// patches with hard edges, chalky places, and dirt and rust that run down from the joints.
float blotches(vec2 at) { return spots(at) * .5 + spots(at * 2.1 + 17.) * .28 + spots(at * 4.4 + 5.) * .15 + spots(at * 9.7 + 31.) * .07; }
vec3 worn(vec3 paint, float across, float up, uint face, float open, float pixel, out float rough) {
  float fine = 1. - smoothstep(.2, .9, pixel), row = floor(up / 12.2), number;
  vec2 at = vec2(across + float(face % 97u) * 13.7, up);
  float sheet = chance(uint(int(row) + 64), face), old = blotches(at * vec2(.21, .13)), fresh = smoothstep(.53, .56, blotches(at * vec2(.16, .11) + 60.)), chalk = smoothstep(.55, .64, blotches(at * vec2(.5, .34) + 9.)), grain = blotches(at * vec2(2.2, 1.6) + 3.), rust = smoothstep(.70, .76, blotches(at * vec2(1.3, .8) + 40.)) * fine;
  paint *= (.88 + .2 * sheet) * (.74 + .52 * old) * mix(1., .84 + .32 * grain, fine);
  paint = mix(paint, vec3(.50, .135, .075) * (.85 + .2 * grain), fresh * .32);
  paint = mix(paint, vec3(dot(paint, vec3(.5))) * vec3(1.25, .95, .85) + paint * .45, chalk * .26);
  // Every streak starts at a joint, has a length of its own and gets thinner on its way down.
  float lane = toLine(at.x, .31, number), below = fract(-up / 12.2) * 12.2, reach = pow(chance(uint(int(number) + 4096), uint(int(row) + 640)), 3.) * 9. + .3;
  float drip = (1. - smoothstep(.02, .16, abs(lane) * (1. + below / reach))) * (1. - smoothstep(reach * .3, reach, below)) * step(.35, chance(uint(int(number) + 96), face + 11u)) * fine;
  paint = mix(mix(paint, vec3(.105, .040, .026), drip * .5), vec3(.13, .045, .022), rust * .5);
  rough = .42 + .2 * old + .18 * chalk - .14 * fresh + .2 * rust;
  return paint * mix(.5, 1., smoothstep(.2, .85, open));
}
// \`open\` is how much of its surroundings a place sees, and \`edge\` how far the four edges of its plate are. A
// cable has none.
vec3 steel(vec3 paint, vec3 normal, float open, vec4 edge) {
  vec3 own = (toBridge * vec4(vWorld, 1.)).xyz, toEye = normalize(cameraPosition - vWorld);
  vec3 place = vec3(own.x > ${span / 2}. ? own.x - ${span}. : own.x, own.yz);
  bool level = abs(normal.y) > .7, plated = edge.x < 900.;
  float up = own.y - ${road}., rough = .52, along = abs(normal.x) > abs(normal.z) ? own.z : own.x, tall = level ? own.z : own.y;
  float pixel = max(length(vec2(dFdx(along), dFdy(along))), length(vec2(dFdx(tall), dFdy(tall))));
  // From across the bay all of that is smaller than a pixel, and only the large patches are left.
  if (paint.r > paint.b * 3. && pixel > .95) paint *= .74 + .52 * spots(vec2(along * .21, tall * .13));
  else if (paint.r > paint.b * 3.) {
    uint face = uint(int(sign(normal.x) + 3. * sign(normal.z)) + 8 + int(floor(along / 11.)) * 9 + 4000);
    paint = worn(paint, along, tall, face, open, pixel, rough);
    if (plated) {
      Plate plate = plateAt((edge.x - edge.y) * .5, tall, edge, pixel, level ? 0. : 1.);
      // Between its rivets no plate is quite flat.
      vec2 at = vec2(along * .8, tall * .55), bulge = vec2(spots(at) - spots(at + vec2(1.1, 0.)), spots(at + 50.) - spots(at + vec2(50., 51.1))) * .045;
      vec2 lean = plate.lean * min(1., .3 / pixel) + bulge;
      vec3 right = normalize(cross(level ? vec3(0., 0., 1.) : vec3(0., 1., 0.), normal));
      normal = normalize(normal - right * lean.x - cross(normal, right) * lean.y);
      paint *= 1. - min(.9, plate.dark);
    }
  }
  vec3 light = airAt(vec3(normal.x, .25, normal.z)) * 3. * open, mirrored = reflect(-toEye, normal);
  vec3 shine = airAt(mirrored) * (.04 + .5 * pow(1. - max(0., dot(normal, toEye)), 5.)) * open;
  for (int i = 0; i < lampCount; i++) {
    vec3 way = lampAt[i].xyz - vWorld;
    float far = length(way), facing = dot(normal, way / far);
    if (facing <= 0.) continue;
    vec3 lands = lampColor[i] * 2.5 / (far * far + lampAt[i].w * lampAt[i].w * .35 + 3000.);
    if (max(lands.r, max(lands.g, lands.b)) < 2e-4) continue; // too dim to see, so its shadows don't matter
    lands *= reaches(place + normal * .06, way / far, far, lampAt[i].w);
    light += lands * facing;
    shine += lands * shineOf(normal, toEye, way / far, rough, lampAt[i].w / far);
  }
  // Lit places light the steel around them.
  light *= mix(.55, 1., open);
  // Street lamps light the road, and what stands next to it.
  vec3 toLamp = vec3(${lampsFrom}. + floor((own.x - ${lampsFrom}.) / ${lampEvery}. + .5) * ${lampEvery}. - own.x, ${road + 9.4} - own.y, sign(own.z) * 10. - own.z);
  light += vec3(1., .60, .22) * 52. * max(0., dot(normal, normalize(toLamp)) * .8 + .2) / (dot(toLamp, toLamp) + 14.) * smoothstep(-2., 0., up) * (1. - smoothstep(4., 16., up));
  // Floodlights stand in the road on both sides of each tower and shine up its front and its back. Another
  // pair shines at the legs under the road.
  if (abs(place.x) < 40.) for (int side = -1; side < 2; side += 2) {
    vec3 way = normalize(vec3(float(side) * 30. - place.x, up > 0. ? -up * .55 - 4. : -up * .4 - 4., sign(own.z) * 11. - own.z));
    float beam = up > 0. ? .34 + 1.9 * exp(-up / 44.) : 1.3 * exp(up / 30.) * smoothstep(-6., -12., up), facing = max(0., dot(normal, way));
    vec3 lands = vec3(1., .55, .19) * beam * smoothstep(40., 9., abs(place.x)) * mix(.35, 1., open);
    light += lands * facing;
    shine += lands * shineOf(normal, toEye, way, rough, .3);
  }
  return paint * light + shine;
}`;
