// Makes the smaller pictures that phones load, from the ones in docs: node small.mjs
// The forest's go into docs/assets/half, at half the size. His own sheets get one more size, a quarter, for the slowest phones.
// Needs Google Chrome and a playwright-core package (set PLAYWRIGHT to its folder).
import {mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const docs = fileURLToPath(new URL('../docs/', import.meta.url)), {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core');
const forest = readdirSync(join(docs, 'assets'), {recursive: true}).filter(file => file.endsWith('.webp') && !file.startsWith('half/'));
const jobs = [
  ...forest.map(file => ({from: 'assets/' + file, to: 'assets/half/' + file, share: 1 / 2, quality: /nor/.test(file) ? .9 : .84})),
  ...Object.entries({color: .9, form: .94, more: .86}).map(([name, quality]) => ({from: `data/${name}.webp`, to: `data/${name}-1k.webp`, share: 1 / 4, quality})),
  {from: 'data/wrap.webp', to: 'data/wrap-1k.webp', share: 1 / 2, quality: .92},
];
const browser = await chromium.launch({channel: 'chrome', headless: true});
await Promise.all(Array.from({length: 4}, async () => {
  const page = await browser.newPage();
  for (let job; (job = jobs.pop()); ) {
    const data = await page.evaluate(async ([data, share, quality]) => {
      // Halved step by step, so that every pixel of the original counts
      let image = await createImageBitmap(await (await fetch(data)).blob(), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'});
      for (let left = share; left < 1; left *= 2) {
        const canvas = new OffscreenCanvas(image.width / 2, image.height / 2), g = canvas.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(image, 0, 0, canvas.width, canvas.height);
        image = canvas;
      }
      const bytes = new Uint8Array(await (await image.convertToBlob({type: 'image/webp', quality})).arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(text);
    }, ['data:image/webp;base64,' + readFileSync(join(docs, job.from)).toString('base64'), job.share, job.quality]);
    mkdirSync(dirname(join(docs, job.to)), {recursive: true});
    writeFileSync(join(docs, job.to), Buffer.from(data, 'base64'));
  }
}));
await browser.close();
