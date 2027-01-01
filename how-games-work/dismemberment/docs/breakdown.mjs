import {layers, needs} from './layers.mjs';

// The panel of switches, the words in the corner, and the breakdown, which turns the layers on one by one.
// In two halves, so that a narrow screen can put each on a line of its own
const home = {
  name: 'Zombie orange',
  says: ['Tap to shoot, hold to keep firing', 'Swipe to slice, drag to look around'],
  icon: 'M12 7.500a7.500 7.500 0 1 0 0 14.500 7.500 7.500 0 0 0 0-14.500M12 7.500C11 4 14 1.500 19 2c0 4-3 6-7 5.500M8.500 14h2M13.500 14h2M9 18q3-1.800 6 0',
};
const none = {key: 'none', name: 'No layers yet', says: 'He walks, but nothing you do to him shows', icon: home.icon};
const steps = [none, ...layers];
// He would hardly be seen behind his hitboxes, so they only show when you ask for them.
const hidden = 'zones';
const playIcon = {go: 'M5 2.800Q5 1 7 2L18 9Q19 10 18 11L7 18Q5 19 5 17Z', pause: 'M4 2h4v16H4z M12 2h4v16h-4z'};
const find = selector => document.querySelector(selector),
  nameOf = key => layers.find(layer => layer.key === key).name;

// `on` holds which layers he has. `onEnd` is called when the breakdown is over or someone leaves it.
export function genBreakdown({on, tour, onStart, onEnd}) {
  const panel = find('aside'),
    expand = find('#expand'),
    list = find('#layers'),
    rows = find('#rows'),
    all = find('#all'),
    play = find('#play');
  const compact = matchMedia('(max-width: 940px), (max-height: 620px)'),
    drawer = matchMedia('(max-width: 665px) and (min-height: 481px)');
  const switches = new Map();
  let at = null,
    running = false,
    played = false; // `at` is the step on show, or null outside of the breakdown

  function disclose(open) {
    if (!open && panel.contains(document.activeElement)) expand.focus({preventScroll: true});
    expand.setAttribute('aria-expanded', open);
    panel.classList.toggle('open', open);
    list.inert = !open;
  }
  const placeAll = () => (drawer.matches ? rows : find('#panel-head')).append(all);
  drawer.onchange = placeAll;
  compact.onchange = () => disclose(!compact.matches);
  expand.onclick = () => disclose(list.inert);
  document.addEventListener('pointerdown', event => {
    if (compact.matches && !panel.contains(event.target) && !list.inert) disclose(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (at !== null) leave();
    else if (compact.matches) disclose(false);
  });

  for (const {key, name, says, icon} of layers) {
    const row = document.createElement('label');
    row.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg><span>${name}</span><input type="checkbox" role="switch" id="layer-${key}">`;
    rows.append(row);
    const input = row.querySelector('input');
    input.setAttribute('aria-description', says);
    switches.set(key, input);
    input.onchange = () => {
      if (at !== null) leave(false);
      sync();
    };
  }

  // Turning a layer off also grays out the ones that need it. Their switches stay where they are for when it comes back.
  function isOn(key) {
    return switches.get(key).checked && (!needs[key] || needs[key].some(isOn));
  }
  function sync() {
    for (const [key, input] of switches) {
      const row = input.parentElement;
      input.disabled = !!needs[key] && !needs[key].some(isOn);
      row.title = input.disabled ? `Turn on ${needs[key].map(nameOf).join(' or ')} first.` : input.getAttribute('aria-description');
      row.classList.toggle('current', at !== null && key === steps[at].key);
      on[key] = isOn(key);
    }
    all.textContent = anyOn() ? 'Hide all' : 'Show all';
  }
  const anyOn = () => [...switches.values()].some(input => input.checked);
  function setAll(rule) {
    for (const [i, {key}] of layers.entries()) switches.get(key).checked = rule(key, i);
    sync();
  }
  all.onclick = () => {
    const hide = anyOn();
    if (at !== null) leave(false);
    setAll(() => !hide);
  };

  function caption({name, says, icon}) {
    find('h1').textContent = name;
    find('#description').replaceChildren(...[says].flat().map(textContent => Object.assign(document.createElement('span'), {textContent})));
    find('#mark path').setAttribute('d', icon);
  }
  // Every step starts without its own layer. The tour turns it on a moment later.
  function show(index, again = false) {
    at = index;
    setAll((_, i) => i < at - 1);
    caption(steps[at]);
    tour.start(steps[at].key, again);
    if (at && !list.inert) switches.get(steps[at].key).parentElement.scrollIntoView({block: 'nearest'});
  }
  function run(active) {
    running = active;
    tour.held = at !== null && !active;
    play.querySelector('span').textContent = active ? 'Pause' : at !== null ? 'Resume' : played ? 'Replay breakdown' : 'Play breakdown';
    find('#play-icon').setAttribute('d', active ? playIcon.pause : playIcon.go);
  }
  // `whole`: with all of his layers again
  function leave(whole = true) {
    at = null;
    tour.stop();
    caption(home);
    run(false);
    if (whole) setAll(key => key !== hidden);
    else sync();
    onEnd();
  }
  play.onclick = () => {
    if (compact.matches) disclose(false);
    if (at === null) {
      onStart();
      show(0);
    }
    // Whatever you did to him meanwhile, he starts this step over.
    else if (!running && tour.touched) show(at, true);
    run(!running);
  };

  placeAll();
  disclose(!compact.matches);
  caption(home);
  setAll(key => key !== hidden);
  run(false);
  return {
    get touring() {
      return at !== null;
    },
    pause() {
      if (running) run(false);
    },
    turnOn(key) {
      switches.get(key).checked = true;
      sync();
    },
    // Goes on to the next step when it is time.
    step() {
      if (!running || !tour.over) return;
      if (at < steps.length - 1) return show(at + 1);
      played = true;
      leave();
    },
  };
}
