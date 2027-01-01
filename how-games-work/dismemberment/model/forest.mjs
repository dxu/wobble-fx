// Makes the forest the page loads: node forest.mjs WATER_LAB
// WATER_LAB is the folder of https://github.com/dxu/wobble-fx/tree/main/how-graphics-work/realistic-water. It has the same scans, packed
// with meshoptimizer and saved as WebP from the originals. This takes over the ones we use, and halves the pictures that are finer
// than anyone can see here. Needs Google Chrome and a playwright-core package.
import {copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const from = resolve(process.argv[2], 'docs/assets'), to = fileURLToPath(new URL('../docs/assets/', import.meta.url));
const whole = ['dead_tree_trunk_02', 'dry_branches_medium_01', 'fern_02', 'forest_ground_04', 'grass_medium_01', 'moss_01', 'mossy_rock', 'rock_moss_set_01', 'rock_moss_set_02', 'shrub_02', 'shrub_sorrel_01', 'tree_stump_02'];
const halved = file => /_2k\.webp$|woodland\/(bark|fir-a).*\.webp$|forest_ground_04\/ao/.test(file);

const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core');
const browser = await chromium.launch({channel: 'chrome', headless: true}), page = await browser.newPage();
async function picture(file) {
  if (!halved(file)) return copyFileSync(join(from, file), join(to, file));
  const data = await page.evaluate(async ([data, quality]) => {
    const image = await createImageBitmap(await (await fetch(data)).blob(), {colorSpaceConversion: 'none'}), canvas = new OffscreenCanvas(image.width / 2, image.height / 2), g = canvas.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(image, 0, 0, canvas.width, canvas.height);
    const bytes = new Uint8Array(await (await canvas.convertToBlob({type: 'image/webp', quality})).arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(text);
  }, ['data:image/webp;base64,' + readFileSync(join(from, file)).toString('base64'), /nor/.test(file) ? .90 : .84]);
  writeFileSync(join(to, file), Buffer.from(data, 'base64'));
}
for (const name of whole) {
  rmSync(join(to, name), {recursive: true, force: true});
  for (const file of readdirSync(join(from, name), {recursive: true})) {
    const path = join(name, file);
    if (statSync(join(from, path)).isDirectory()) continue;
    mkdirSync(join(to, path, '..'), {recursive: true});
    if (path.endsWith('.webp')) await picture(path); else copyFileSync(join(from, path), join(to, path));
  }
}
// The trees keep their own trunks, which have far fewer triangles.
for (const file of readdirSync(join(from, 'woodland')).filter(file => file.endsWith('.webp'))) {
  await picture('woodland/' + file);
}
await browser.close();
writeFileSync(join(to, 'forest.hdr'), halve(readFileSync(join(from, 'forest.hdr'))));

// A Radiance picture at half the size. Every pixel is three numbers that share an exponent, and each row is packed by itself.
function halve(file) {
  const head = file.indexOf('\n\n') + 2, end = file.indexOf('\n', head), [, high, wide] = file.toString('latin1', head, end).match(/-Y (\d+) \+X (\d+)/).map(Number), light = new Float32Array(wide * high * 3);
  let at = end + 1;
  for (let y = 0; y < high; y++) {
    const row = new Uint8Array(wide * 4);
    at += 4;
    for (let part = 0; part < 4; part++) for (let x = 0; x < wide;) {
      const count = file[at++];
      if (count > 128) { row.fill(file[at++], part * wide + x, part * wide + x + count - 128); x += count - 128; }
      else { row.set(file.subarray(at, at + count), part * wide + x); at += count; x += count; }
    }
    for (let x = 0; x < wide; x++) for (let c = 0; c < 3; c++) light[3 * (y * wide + x) + c] = row[c * wide + x] * 2 ** (row[3 * wide + x] - 136);
  }
  const w = wide / 2, h = high / 2, out = [Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`)];
  for (let y = 0; y < h; y++) {
    const row = [0, 1, 2, 3].map(() => new Uint8Array(w));
    for (let x = 0; x < w; x++) {
      const color = [0, 1, 2].map(c => [0, 1].flatMap(dy => [0, 1].map(dx => light[3 * ((2 * y + dy) * wide + 2 * x + dx) + c])).reduce((a, b) => a + b) / 4), top = Math.max(...color);
      if (top < 1e-32) continue;
      const power = Math.floor(Math.log2(top)) + 1;
      color.forEach((v, c) => { row[c][x] = Math.min(255, v * 2 ** (8 - power)); });
      row[3][x] = power + 128;
    }
    out.push(Buffer.from([2, 2, w >> 8, w & 255]), ...row.map(pack));
  }
  return Buffer.concat(out);
}
function pack(row) {
  const out = [], same = i => { let n = 1; while (n < 127 && row[i + n] === row[i]) n++; return n; };
  for (let i = 0; i < row.length;) {
    const run = same(i);
    if (run > 3) { out.push(128 + run, row[i]); i += run; continue; }
    let n = 0;
    while (n < 128 && i + n < row.length && same(i + n) <= 3) n++;
    out.push(n, ...row.subarray(i, i + n));
    i += n;
  }
  return Buffer.from(out);
}
