// How far off is the formula in docs/fire/flight.mjs? This flies the willow's sparks the slow way, in
// steps of a ten-thousandth of a second with real air drag, and compares.
//   node tools/check-flight.mjs
import {fallen, flown} from '../docs/fire/flight.mjs';

const speed = 205, carry = 72, weight = 9.81; // the willow's numbers in docs/fire/shells.mjs

const formula = (angle, t) => {
  const far = flown(speed, carry, t);
  return [far * Math.cos(angle), far * Math.sin(angle) - fallen(carry, t)];
};
function simulate(angle, seconds, visit) {
  const step = 1e-4;
  let x = 0, y = 0, vx = speed * Math.cos(angle), vy = speed * Math.sin(angle);
  for (let i = 0; i <= Math.round(seconds / step); i++) {
    if (i % 500 === 0) visit(i * step, x, y);
    const drag = Math.hypot(vx, vy) / carry; // grows with speed, so the force grows with its square
    vx -= drag * vx * step;
    vy -= (weight + drag * vy) * step;
    x += vx * step;
    y += vy * step;
  }
}
const angles = Array.from({length: 13}, (_, i) => (i * 15 - 90) * Math.PI / 180);
for (const seconds of [1, 2, 3, 4, 6]) {
  let sum = 0, count = 0;
  for (const angle of angles) simulate(angle, seconds, (t, x, y) => { if (t < seconds - .001) return; const [a, b] = formula(angle, t); sum += Math.hypot(a - x, b - y); count++; });
  const radius = formula(0, seconds)[0], miss = sum / count;
  console.log(`after ${seconds} s: the burst reaches ${radius.toFixed(0)} m, the formula is off by ${miss.toFixed(1)} m on average (${(miss / radius * 100).toFixed(0)}%)`);
}
console.log(`half the speed is gone after ${(carry / speed).toFixed(2)} s`);
