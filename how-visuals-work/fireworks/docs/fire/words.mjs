import {flown} from './flight.mjs';
import {Random} from '../random.mjs';
import {star} from './shells.mjs';

// Writes in the sky. Every letter is one more shell whose arrows point at spots inside the
// letter instead of all around.
//
// The word may come out of a link that a stranger made. It's never put on the page as text.
// It only decides where sparks fly, it's short, and it can hold nothing but letters, digits
// and a few signs.
export const longest = 20;
// `connected` scripts are written as a whole, because their letters join or run from right to left.
const forbidden = /[^\p{L}\p{M}\p{N} '&+!?.♥-]/gu, connected = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Thai}]/u;

export function tidy(text) {
  const clean = String(text ?? '').slice(0, 200).normalize('NFC').replace(/❤️?/gu, '♥').replace(/[‘’]/gu, "'").replace(forbidden, '').replace(/\s+/g, ' ').trim();
  return letters(clean).slice(0, longest).join('').trim();
}
const letters = text => 'Segmenter' in Intl ? Array.from(new Intl.Segmenter().segment(text), ({segment}) => segment) : Array.from(text);

const tall = 110; // pixels, for the drawing that the sparks are picked from
const canvas = document.createElement('canvas'), pen = canvas.getContext('2d', {willReadFrequently: true});
const setFont = () => { pen.font = `800 ${tall}px ui-rounded, "Arial Rounded MT Bold", "Helvetica Neue", Arial, sans-serif`; };

// Spots inside a letter: along its edge first, so it's easy to read, then the space within.
// `gap` is the distance between them in pixels.
function spotsIn(letter, gap) {
  setFont();
  const edge = 8, wide = Math.ceil(pen.measureText(letter).width) + edge * 2, high = Math.round(tall * 1.5);
  Object.assign(canvas, {width: wide, height: high});
  setFont();
  pen.fillText(letter, edge, tall * 1.1);
  const {data} = pen.getImageData(0, 0, wide, high), inside = (x, y) => x >= 0 && y >= 0 && x < wide && y < high && data[(Math.round(y) * wide + Math.round(x)) * 4 + 3] > 127;
  const rim = [], middle = [], random = new Random(3), inset = gap * .32;
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
    if (!inside(x, y)) continue;
    const near = step => [0, 1, 2, 3, 4, 5, 6, 7].every(i => inside(x + step * Math.cos(i * Math.PI / 4), y + step * Math.sin(i * Math.PI / 4)));
    if (near(inset)) (near(inset + 1.5) ? middle : rim).push([x, y]);
  }
  const taken = [];
  for (const [list, apart] of [[rim, gap], [middle, gap], [middle, gap * .84]]) {
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(random.next() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    for (const [x, y] of list) if (taken.every(([a, b]) => (a - x) ** 2 + (b - y) ** 2 > apart * apart)) taken.push([x, y]);
  }
  return taken.map(([x, y]) => [x - wide / 2, tall * .74 - y]);
}

// Launches that write a word. It fits into `room`, in metres, around the spot `at`, and it's
// split over two lines where that makes it larger.
export function spell(text, {at, room, burst, colors, climb = 2}) {
  setFont();
  const width = line => pen.measureText(line).width, line = tall * 1.05, spaces = [...text.matchAll(/ /g)].map(({index}) => [text.slice(0, index), text.slice(index + 1)]);
  const scaleOf = lines => Math.min(room[0] / Math.max(...lines.map(width)), room[1] / (lines.length * line), 1.7);
  const lines = [[text], ...spaces].reduce((a, b) => scaleOf(b) > scaleOf(a) ? b : a), scale = scaleOf(lines);
  const high = tall * scale, gap = Math.max(3.4, Math.min(9, high / 13)), launches = [];
  // Letters burst one after another. A spark's arrow counts how far it gets until a second and a
  // half after the last one, so that they all have the same size when you read them.
  const {speed, carry} = star, count = letters(text).filter(letter => letter !== ' ').length;
  const later = Math.min(.12, 1.3 / count); // seconds from one letter to the next
  lines.forEach((words, row) => {
    setFont();
    let x = -width(words) / 2;
    for (const letter of connected.test(words) ? [words] : letters(words)) {
      setFont();
      const wide = width(letter), i = launches.length, across = (x + wide / 2) * scale;
      x += wide;
      if (letter === ' ') continue;
      const far = flown(speed, carry, 1.5 + (count - 1 - i) * later), spots = spotsIn(letter, gap / scale).map(([u, v]) => [u * scale / far, v * scale / far, 0]);
      launches.push({
        shell: {key: `${letter} ${scale.toFixed(3)} ${count - i}`, flat: true, once: true, power: .8 / Math.sqrt(text.length), parts: [{...star, arrows: () => spots, loose: 0, life: 4.2, lasts: .8, size: .5 + gap * .15, bright: 2, trail: .4, wide: gap * .11, pop: .4, specks: .15, ember: .4}]},
        at: [at[0] + across, at[1] + ((lines.length - 1) / 2 - row) * line * scale, at[2]],
        burst: burst + i * later, climb, seed: 100 + i * 17, colors: [colors[i % colors.length], '#fff1d8'], smoky: .12,
      });
    }
  });
  return launches;
}
