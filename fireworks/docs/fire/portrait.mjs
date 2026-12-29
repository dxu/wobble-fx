import {Random} from '../random.mjs';
import {palette} from './program.mjs';
import {shells} from './shells.mjs';

const colors = {chrysanthemum: '#7fb2ff', willow: '#ffb05e', peony: '#ff5a48', palm: '#ffb05e', crossette: '#c08aff', ring: '#4fdcf0', heart: '#ff5a86', strobe: '#dfe8ff', ball: '#ff5a14'};

// A shell's own arrows as an icon. Without a key it's a handful of colors.
export function portrait(key) {
  const marks = key ? shells[key].parts.flatMap(marksOf) : palette.slice(0, 6).map(([color], i) => dot(Math.sin(i * Math.PI / 3) * .72, Math.cos(i * Math.PI / 3) * .72, .2, color)).concat(dot(0, 0, .24));
  return `<svg viewBox="-1.15 -1.15 2.3 2.3" aria-hidden="true" style="--spark:${colors[key] ?? '#ffffff'}">${marks.join('')}</svg>`;
}

const dot = (x, y, size, color = 'currentColor') => `<circle cx="${x}" cy="${-y}" r="${size}" style="fill:${color}"/>`;
// About forty of the arrows: lines where a shell has long trails, bent down the longer they burn, crosses
// where its sparks split, and dots for the rest. The ball shows its own colors, and only its near side.
function marksOf({arrows, lasts, split, solid, first}, part) {
  const list = arrows().filter(([, , z]) => !solid || z > 0), share = solid ? 1 : (part ? 12 : 42) / list.length, random = new Random(9), outline = list.every(([, , z]) => z === 0);
  return list.filter((_, i) => split || (outline ? i % 3 === 0 : random.next() < share)).map(([x, y, , a, b]) => {
    if (split) return `<path d="M${x * .2} ${-y * .2}L${x * .62} ${-y * .62}l${a * .34} ${-b * .34}"/>`;
    if (lasts <= .9) return solid ? dot(x, y, .06, first) : dot(x, y, part ? .07 : .085);
    const fall = lasts > 3 ? .5 : 0;
    return `<path d="M${x * .22} ${-y * .22}Q${x * .8} ${-y * .8} ${x} ${fall - y * (1 - fall * .5)}"/>`;
  });
}
