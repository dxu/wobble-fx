const tick = 1 / 60;

// When frames keep coming late, draw fewer pixels. If three cuts bring them no sooner, then
// something else sets the pace, such as a battery saver, so take the pixels back.
export class Pace {
  sharp = 1; // the share of the pixels that are drawn
  #gap = tick;
  #before = 0;
  #cuts = 0;
  #wait = 2;
  #done = false;
  // Call it with the seconds since the last frame. It returns whether `sharp` has changed.
  step(gap) {
    if (this.#done || gap > .3) return false;
    this.#gap += (gap - this.#gap) * .06;
    if ((this.#wait -= gap) > 0) return false;
    if (this.#gap < this.#before * .9) this.#cuts = 0;
    if (this.#gap < tick * 1.3 || this.sharp < .25) return false;
    if (this.#cuts === 3) { this.sharp /= .72 ** 3; this.#done = true; return true; }
    if (!this.#cuts) this.#before = this.#gap;
    this.sharp *= .72;
    this.#cuts++;
    this.#wait = 1.5;
    return true;
  }
}
