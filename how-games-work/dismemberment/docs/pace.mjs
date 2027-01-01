// Keeps the page smooth. It draws on an even beat, and more simply when pictures take too long.
//
// Even matters as much as fast: a screen that shows 240 pictures a second would otherwise get one after 8, 12 and 16
// milliseconds in turns, and that looks worse than one every 16. So a picture is always due after the same number of beats.
const {max, min, round, floor} = Math,
  fast = 1000 / 120,
  normal = 1000 / 60,
  slow = 1000 / 30; // milliseconds from one picture to the next
const middle = list => list.sort((a, b) => a - b)[floor(list.length / 2)];

export class Pace {
  // `looks`: ways to draw it, the finest first. `first`: the one it wears now. `wear` puts one on, and `time` says how many
  // milliseconds a picture takes, which stops everything until one is done.
  constructor(looks, {first = looks[0], wear, time}) {
    // The first steps only draw less often, then come the simpler looks, and the last one gives up on 60 a second.
    // `most`: how long a picture may take on average before it goes to the next step.
    const steps = [
      {gap: fast, look: looks[0], most: 10.5},
      ...looks.map((look, i) => ({gap: normal, look, most: looks[i + 1] ? 19.5 : 27})),
      {gap: slow, look: looks.at(-1), most: Infinity},
    ];
    // `beat`: how long this screen shows a picture. `trial`: the step it just left, to see whether that was a good idea. `stay`: until
    // when it doesn't try that again, unless pictures take much longer than they did then.
    Object.assign(this, {
      steps,
      wear,
      time,
      at: first === looks[0] ? 0 : 1 + looks.indexOf(first),
      beat: normal,
      wait: 4000,
      calm: 0,
      trial: null,
      stay: {until: 0, mean: 0},
    });
    this.#forget();
    document.addEventListener('visibilitychange', () => this.#forget());
  }
  // How many beats a picture gets on a step. On most screens, the first two steps are the same.
  #beats({gap}) {
    return max(1, round(gap / this.beat));
  }
  #forget() {
    Object.assign(this, {gaps: [], beats: [], since: null, drawn: null, last: null});
  }
  #go(to) {
    const {steps, at} = this;
    this.at = max(0, min(steps.length - 1, to));
    if (steps[this.at].look !== steps[at].look) this.wear(steps[this.at].look);
    this.#forget();
  }

  // Learns how often this screen shows a picture, and draws less often from the start if a picture takes long.
  async start() {
    const beats = [];
    await new Promise(done => {
      let last = 0;
      const next = now => {
        if (last) beats.push(now - last);
        last = now;
        if (beats.length < 16) requestAnimationFrame(next);
        else done();
      };
      requestAnimationFrame(next);
      setTimeout(done, 600);
    });
    if (beats.length > 5) this.beat = max(2, min(slow, middle(beats)));
    if (!this.at && !this.#canBeFast()) this.#go(1);
  }
  // Broken into pieces, he takes about twice as long.
  #canBeFast() {
    return this.time() * 2 < fast;
  }
  // Asked on every beat: whether a picture is due. `now` is when this beat began.
  due(now) {
    if (this.last !== null) this.beats.push(now - this.last);
    this.last = now;
    if (this.drawn !== null && now - this.drawn < (this.#beats(this.steps[this.at]) - 0.5) * this.beat) return false;
    if (this.drawn !== null) this.gaps.push(now - this.drawn);
    this.drawn = now;
    this.since ??= now;
    if (now - this.since > 500 && this.gaps.length > 3) this.#judge(now);
    return true;
  }
  #judge(now) {
    const {gaps, beats, beat, steps, at, trial} = this,
      usual = middle(gaps),
      screen = middle(beats),
      even = gaps.filter(ms => ms < 250 || usual > 150),
      mean = even.reduce((sum, ms) => sum + ms, 0) / even.length; // a single long pause has nothing to do with how it draws
    this.fps = 1000 / mean;
    Object.assign(this, {gaps: [], beats: [], since: now});
    // A browser hardly ever calls a page that nobody can see, which says nothing about how long its pictures take.
    if (usual > 150 && this.time() < usual / 3) return;
    // The window can move to a quicker screen. Beats that get longer say nothing, since slow pictures do that too.
    if (screen < beat * 0.9) {
      this.beat = max(2, screen);
      return;
    }

    const late = mean > max(steps[at].most, this.#beats(steps[at]) * beat * 1.17);
    if (trial && now > trial.until) {
      this.trial = null;
      // Simpler pictures didn't come any sooner, so something else is in the way, such as another program that needs the graphics chip.
      // Then they can just as well look good.
      if (trial.at < at && steps[trial.at].look !== steps[at].look && mean > trial.mean * 0.85) {
        this.stay = {until: now + 20000, mean};
        return this.#go(trial.at);
      }
      // Finer ones were too much, so it will be a while before it tries them again.
      if (trial.at > at && late) {
        this.wait = min(60000, this.wait * 2);
        this.calm = now;
        return this.#go(trial.at);
      }
    }
    if (late) {
      this.calm = now;
      if (trial || (at && now < this.stay.until && mean < this.stay.mean * 1.5)) return;
      this.trial = {at, mean, until: now + 900};
      this.#go(at + (at && mean > normal * 3 ? 3 : at && mean > normal * 1.8 ? 2 : 1));
    } else if (at && now - this.calm > this.wait) {
      this.calm = now;
      // There has to be time left for it. Asking costs a picture or two, so it doesn't ask often.
      if (at === 1 ? !this.#canBeFast() : this.time() > normal * 0.6) {
        this.wait = min(60000, this.wait * 2);
        return;
      }
      this.trial = {at, mean, until: now + 900};
      this.#go(at - 1);
    }
  }
}
