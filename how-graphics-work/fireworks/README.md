# Fireworks

[![A gold and a blue firework over the Golden Gate Bridge at night, with San Francisco behind it](cover.jpg)](https://dxu.github.io/wobble-fx/fireworks/)

**[Open the demo](https://dxu.github.io/wobble-fx/fireworks/)** or [watch the video](https://x.com/wobsobby/status/2138032689106313654).

This interactive Three.js sky is a ball of white dots under twelve layers. Together they turn it into shells that burst, droop, glitter and crackle over the Golden Gate Bridge, and light up everything below them. When you switch a layer, the change spreads from the latest burst as a ring, so you see before and after side by side.

There are no models, photos or texture files in here. The bridge, San Francisco, the hills, the old pier, the water and the smoke are all made in code. The page downloads about 2.3 MB, most of it Three.js.

## Try it

- **Press Play breakdown.** It strips the sky to flat dots and adds one layer at a time. Pause to study a layer while the shells keep going up.
- **Launch your own.** Click the sky and a shell bursts there. Drag for a whole row. Pick its type at the bottom.
- **Press Finale.**
- **Drag Time to the left.** The show slows down, stands still, and then runs backward.
- **Write a name in the sky.** Afterwards, Copy link gives you an address that opens with that name.
- Look around with the right button, or with Shift and drag. Scroll to move closer. On a touch screen, use two fingers for both.

On a keyboard, select the picture first. The arrow keys then look around and Space launches a shell. Escape leaves the tour. If your device asks for reduced motion, the camera stays still and layers switch without the ring.

## The twelve layers

| Layer | What it does | Without it |
| --- | --- | --- |
| Air drag | Slows every spark down with the square of its speed, so a burst opens fast and then hangs | Sparks drift apart forever |
| Trails | Draws the path each spark just took, fading toward its old end | Loose dots |
| Gravity | Pulls sparks and trails down, more and more as they burn | A stiff ball |
| Color over lifetime | Starts every spark white-hot, then shows its color, then lets it die as an ember | One flat color |
| Bloom | Spreads the light of very bright spots into the dark around them | Sparks look painted on |
| Randomness | Gives each spark its own speed, direction, brightness and lifetime | A perfect dandelion |
| Glitter | Breaks trails into grains that twinkle and fall | Lines drawn with a pen |
| Crackle | Ends the sparks of a chrysanthemum, a willow or a letter with a few tiny flashes, each at its own moment | They only fade out |
| Rising tail | Sends the shell up from the barge on a tail of gold sparks | Bursts come from nowhere |
| Dynamic lighting | Lets up to eight bursts light the bridge, the city, the pier and the haze. The bridge's towers and its road cast shadows | Fireworks look pasted on |
| Reflections | Mirrors the whole sky in the water and lets the ripples stretch it into streaks | The water is a blue floor |
| Volumetric smoke | Leaves a cloud where each shell burst, which later bursts light from the side | Clean, empty air |

Glitter needs Trails, so its switch is grayed out while Trails is off.

## Nothing is simulated

No spark remembers where it was a frame ago. The shader takes the seconds since the burst and works out the place with one line for the flight and one for the fall:

```js
flown  = carry * log(1 + speed * t / carry)
fallen = carry * log(cosh(t * sqrt(.6 * 9.81 / carry)))
```

`speed` is how fast a spark leaves, and `carry` is how far it flies until the air has taken 63% of its speed. That's why time can stop or run backward, and why a trail needs no memory: it's the same formula, asked about earlier moments.

Each line is exact by itself. Adding them up is a shortcut, and the .6 makes up for most of what it misses. Against a step-by-step simulation, the willow's sparks are off by 1% of the burst's size after 2 seconds, 4% after 4 and 7% after 6. Run `node tools/check-flight.mjs` to see it.

## The shells

Every shell is a list of arrows, one per spark, and a few numbers for how those sparks burn. **Chrysanthemum**, **Willow**, **Peony**, **Palm**, **Crossette**, **Ring**, **Heart**, **Strobe** and **Ball** are entries in [shells.mjs](docs/fire/shells.mjs), and adding one adds a button. A letter is one too: its arrows point at spots inside the letter. The ball is the striped one from our other labs. You only see the sparks on its near side, and those in its shade are dimmer, as on a real ball. It's the last shell of the finale.

## Where to start in the code

Read [flight.mjs](docs/fire/flight.mjs) first. It's the two lines above. Then read [sparks.mjs](docs/fire/sparks.mjs), which draws a shell's heads, trails, glitter and crackle from them.

| File | Role |
| --- | --- |
| [shells.mjs](docs/fire/shells.mjs) | What makes a willow a willow |
| [show.mjs](docs/fire/show.mjs) | Turns a list of launches and a moment into shells to draw, lights and smoke |
| [launches.mjs](docs/fire/launches.mjs), [program.mjs](docs/fire/program.mjs) | What's in the sky: the show that runs by itself, the finale, the breakdown, what people launch, and how fast bursts may follow each other |
| [lamps.mjs](docs/fire/lamps.mjs), [air.mjs](docs/world/air.mjs) | How bursts light things, and how haze glows around them |
| [smoke.mjs](docs/fire/smoke.mjs), [billows.mjs](docs/world/billows.mjs) | The smoke, and the noise that shapes it |
| [words.mjs](docs/fire/words.mjs) | Names as sparks |
| [water.mjs](docs/world/water.mjs) | The mirrored sky and the ripples |
| [bridge.mjs](docs/world/bridge.mjs), [tower.mjs](docs/world/tower.mjs), [steel.mjs](docs/world/steel.mjs), [spots.mjs](docs/world/spots.mjs) | The Golden Gate Bridge: its road, truss and cables, its towers and what they shade, and its riveted, painted steel |
| [city.mjs](docs/world/city.mjs), [hills.mjs](docs/world/hills.mjs), [barges.mjs](docs/world/barges.mjs), [pilings.mjs](docs/world/pilings.mjs), [sky.mjs](docs/world/sky.mjs) | The bay |
| [mason.mjs](docs/world/mason.mjs), [wires.mjs](docs/world/wires.mjs), [dots.mjs](docs/world/dots.mjs) | What the bay is built from: solids, thin lines and small lights |
| [picture.mjs](docs/picture.mjs), [pass.mjs](docs/pass.mjs) | Bloom, exposure and the ring between before and after |
| [lab.mjs](docs/lab.mjs) | Puts it all together and draws one moment |
| [main.mjs](docs/main.mjs) | The page: the clock, the pointer and the controls |
| [views.mjs](docs/views.mjs) | Where the camera stands, and the shifted lens that keeps the towers upright |
| [breakdown.mjs](docs/breakdown.mjs), [layers.mjs](docs/layers.mjs), [switches.mjs](docs/switches.mjs) | The Layers panel and the tour, the list they go by, and the switches the shaders read |
| [quality.mjs](docs/quality.mjs), [pace.mjs](docs/pace.mjs) | What each setting spends, and drawing fewer pixels when frames come late |

## Run it

There's no build step. From this folder:

```bash
python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Then open http://127.0.0.1:8000/. Add `?quality=phone` to see the lighter version that phones get.

If frames keep coming late, the page draws fewer pixels.

## Flashing

More than three large flashes in a second can harm people with photosensitive epilepsy ([WCAG 2.3.1](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html)). However fast you tap, bursts start at no more than three moments in any second, and each one swells instead of switching on. The letters of a name follow each other faster, but each is small. Strobe blinks spark by spark, never all at once. A program that counts large flashes found at most one in any second, even with someone hammering the sky with clicks during the finale. This isn't a certified test.

## Your words stay yours

The name you write sits behind the `#` of the address, which browsers don't send to the server. It's cut to 20 characters and drawn only as sparks. The page never sends or stores it.

## Facts and sources

- **The words.** The ones about particles are what game engines call them: [color over lifetime](https://docs.unity.com/en-us/engine/current/manual/visual-effects/particle-systems/particle-system-modules/part-sys-color-over-life-module), [trails](https://docs.unity.com/en-us/engine/current/manual/visual-effects/particle-systems/particle-system-modules/part-sys-trails-module) and [drag](https://docs.unity.com/en-us/engine/current/manual/visual-effects/particle-systems/particle-system-modules/part-sys-limit-vel-over-life-module) in Unity, [randomness](https://docs.godotengine.org/en/stable/classes/class_particleprocessmaterial.html) in Godot, and [bloom](https://dev.epicgames.com/documentation/en-us/unreal-engine/bloom-in-unreal-engine) in Unreal. Glitter, crackle, rising tail and the shell types are what fireworks makers say, in the glossaries of [Finale 3D](https://finale3d.com/documentation/vdl-effect-glossary/), [Montreal's fireworks competition](https://montreal-fireworks.com/pyro_glossary.html) and the [American Pyrotechnics Association](https://pyro.memberclicks.net/display-fireworks).
- **Air drag.** Researchers filmed a burning star that left a mortar at 91 m/s. Drag that grows with the square of the speed fits its path best with a coefficient of 0.5 ([Ooki and others, 2006](https://www.jes.or.jp/mag/stem/Vol.67/documents/Vol.67,No.1,p.43-47.pdf)). That works out to a `carry` of 74 m for their star, and the willow here uses 72. The logarithm is equation 2.11 in [Zohdi, 2016](https://frg.berkeley.edu/wp-content/uploads/2018/10/127.pdf). No measured speed for stars that leave a bursting shell turned up, so the demo's speeds are chosen by eye.
- **Shell names.** A peony has no visible trails and a chrysanthemum does. A willow's long gold trails droop. A palm is a few big stars with thick trails. In a crossette every star breaks into about four. This follows the [Finale glossary](https://finale3d.com/documentation/vdl-effect-glossary/) and [Motegi Fireworks](https://www.mr-motegi.jp/eng/fireworks/guide/guide.html).
- **Color.** Gold and silver come from hot specks, such as charcoal, iron or titanium. Red, green and blue come from hot gas ([Pyrotechnic colorant](https://en.wikipedia.org/wiki/Pyrotechnic_colorant)). Real stars that change color are built in layers.
- **The bridge.** Its spans, towers, width, cables and ropes have the sizes on the [Golden Gate Bridge's own site](https://www.goldengate.org/bridge/history-research/statistics-data/design-construction-stats/). How high the cross beams sit and how the legs step in is measured from photos, and the ribs, the folds in the beams and the floodlights are drawn after them by eye. The city and the hills are only roughly where they belong, and much closer. The old pier isn't there at all.
- **Streaks on water.** Ripples are small mirrors that tilt in every direction, and a low light gives a long, narrow streak ([Shaw, 1999](https://www.montana.edu/jshaw/documents/Glitter_patterns_OPN1999.pdf)).

## Credits

[Three.js and its orbit controls](docs/vendor/THREE-LICENSE.txt) are bundled under the MIT license. The layers, arrow and code icons are from [Feather](https://feathericons.com/) by Cole Bemis ([MIT](docs/vendor/FEATHER-LICENSE.txt)).

Some short formulas come from other people. Each is also named in a comment where it's used.

| Formula | From | License |
| --- | --- | --- |
| Random numbers | [lowbias32](https://github.com/skeeto/hash-prospector) by Chris Wellons | Public domain |
| The fine pattern that hides steps in the smoke and in dark shades | [Interleaved gradient noise](https://www.iryoku.com/next-generation-post-processing-in-call-of-duty-advanced-warfare/) by Jorge Jimenez, which Three.js also uses | MIT, in Three.js |
| The heart | [Heart curve](https://mathworld.wolfram.com/HeartCurve.html) on MathWorld | A published curve |

These are published methods, written from scratch here: Steven Worley's cell noise, Christophe Schlick's formula for how much water mirrors at a slant, and the shine of the bridge's paint, after [Brian Karis](https://blog.selfshadow.com/publications/s2013-shading-course/karis/s2013_pbs_epic_notes_v2.pdf) and [Earl Hammon](https://www.gdcvault.com/play/1024478/PBR-Diffuse-Lighting-for-GGX).

## License

[MIT](LICENSE)
