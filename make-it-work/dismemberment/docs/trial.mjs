// A phone that runs out of memory closes the page and opens it again, without a word. So a page that starts leaves a note, and takes
// it away once everything is there, or when someone leaves before that. If a note is still there, the last try ended badly.
const name = 'started',
  recent = 10 * 60 * 1000; // milliseconds. After that, nobody is waiting for the same try any more.

export class Trial {
  // `fell`: whether the last try ended badly, so this one should ask for as little as it can. `giveUp` runs when that fails too.
  constructor(canvas, giveUp) {
    this.fell = Date.now() - read() < recent;
    this.over = this.lost = false;
    write(Date.now());
    // With the pictures lost, the next try has to ask for less, so the note stays.
    addEventListener('pagehide', () => (this.lost ? write(Date.now()) : this.passed()));
    // The graphics chip can run out as well. Then the page stays, and its pictures are gone. Much of the clearing is only drawn once,
    // so it has to start again.
    canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
      if (this.fell && !this.over) giveUp();
      else setTimeout(() => location.reload(), 1500);
    });
  }
  passed() {
    this.over = true;
    write(null);
  }
}
// A private window may not allow notes.
function read() {
  try {
    return Number(localStorage.getItem(name));
  } catch {
    return 0;
  }
}
function write(time) {
  try {
    if (time) localStorage.setItem(name, time);
    else localStorage.removeItem(name);
  } catch {}
}
