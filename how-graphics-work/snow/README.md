# Snow

[![A striped ball ploughs through deep powder in a spruce clearing, with the low sun behind it](cover.jpg)](https://dxu.github.io/wobble-fx/snow/)

**[Open the demo](https://dxu.github.io/wobble-fx/snow/)** or [watch the video](https://x.com/wobsobby/status/2137306964044697632).

This interactive Three.js clearing is a flat white floor under twelve layers. Together they turn it into powder that sparkles, holds your footprints and fills back in. When you switch a layer, the change spreads over the ground as a ring, so you see before and after side by side.

There are no models, photos or texture files in here. The snow, crystals, trees, mountains and sky are all made in code. The page downloads about 2.5 MB, most of it Three.js.

## Try it

- **Press Play breakdown.** It strips the scene to the bare floor and adds one layer at a time. Pause to study a layer while the snow keeps falling.
- **Draw in the snow.** Drag to draw, click to leave a boot print, and click ahead of the last print to walk.
- **Throw the ball.** Knock it into the trunk of the big spruce on the right and the snow comes off the branches.
- **Change the light.** Pick one of five, or drag the sky to move the sun yourself.
- **Raise the wind.** Loose snow starts to stream along the ground.
- **Press Fresh snow.** A flurry buries your tracks and loads the trees again.
- Look around with the right button, or with Shift and drag. Scroll to zoom. On a touch screen, use two fingers for both.

On a keyboard, select the picture first. The arrow keys then look around and Space drops the ball. Escape leaves the tour. If your device asks for reduced motion, the camera stays still and layers switch without the ring.

## The twelve layers

| Layer | What it does | Without it |
| --- | --- | --- |
| Skylight | Lights the shade with the blue sky, because the sun can't reach it | Shade is gray |
| Snowdrifts | Shapes slow rises, soft banks and worn ledges, with hollows around the trunks | The ground is a sheet of paper |
| Accumulation | Piles snow on whatever faces the sky: branches and a ball that lies still | Only the floor is white |
| Deformation | Presses a trench under whatever touches the snow and pushes up a rim. Edges too steep to stand break off in clumps | Things float on top |
| Subsurface scattering | Lets light soak in and come out nearby, so thin rims glow | It looks like plaster |
| Crystal grains | Covers it in ice plates, stars and needles, with crumbs where it was disturbed. Near the lens they are real 3D shapes | It's smooth up close |
| Glints | Flashes each crystal when one of its faces mirrors the sun into the lens | It never sparkles |
| Powder | Throws clumps that drag tails of dust, which billow and settle | Things land without a sound |
| Snowfall | Gives every flake its own size, speed and sway | The air is empty |
| Spindrift | Streams loose snow along the ground in ribbons that fly on past every crest | Wind can't be seen |
| Refill | Lets wind and new snow wear down the rims and fill the trenches | Every track stays forever |
| Ice halo | Rings the sun, because floating crystals bend its light by 22 degrees | The sky is plain |

Refill needs Deformation, so its switch is grayed out while Deformation is off.

## The five lights

**Golden hour**, **Noon**, **Sunset**, **Moonlight** and **Whiteout** are a few numbers each: where the sun stands, how hazy or overcast it is, and what weather goes with it. The sky, the shade, the haze and the color of the snow all follow from those. They're in [lights.mjs](docs/world/lights.mjs), and adding an entry adds a button. The two colors on it are in [style.css](docs/style.css).

## Where to start in the code

Read [ground.mjs](docs/snow/ground.mjs) first. Its fragment shader is the whole look of the surface, one step at a time. Then read [tracks.mjs](docs/snow/tracks.mjs) for how the snow remembers what touched it.

| File | Role |
| --- | --- |
| [field.mjs](docs/snow/field.mjs) | The snow as a map seen from above, and the order in which it's worked out |
| [drifts.mjs](docs/snow/drifts.mjs), [land.mjs](docs/world/land.mjs) | The shape of untouched snow, and of the ground under it |
| [tracks.mjs](docs/snow/tracks.mjs) | Pressing, rims, slumping and refilling |
| [light.mjs](docs/snow/light.mjs), [shade.mjs](docs/world/shade.mjs) | Shadows, light that soaks through, and shade from trees |
| [ground.mjs](docs/snow/ground.mjs), [crystals.mjs](docs/snow/crystals.mjs), [stars.mjs](docs/snow/stars.mjs), [sparkle.mjs](docs/snow/sparkle.mjs) | The surface up close: grain, crumbs, 3D crystals and glints |
| [flow.mjs](docs/powder/flow.mjs), [cloud.mjs](docs/powder/cloud.mjs), [grains.mjs](docs/powder/grains.mjs) | Powder: how the air moves the dust, how the dust is lit, and the grains and clumps |
| [flakes.mjs](docs/snow/flakes.mjs), [stream.mjs](docs/snow/stream.mjs) | Falling and drifting snow |
| [sky.mjs](docs/world/sky.mjs), [lights.mjs](docs/world/lights.mjs) | The sky, the halo and the haze, and the five lights |
| [spruce.mjs](docs/world/spruce.mjs), [bough.mjs](docs/world/bough.mjs), [forest.mjs](docs/world/forest.mjs) | The trees close by, their boughs, and the thousands far away |
| [mountains.mjs](docs/world/mountains.mjs), [erosion.mjs](docs/world/erosion.mjs) | The peaks, and the rivers that carved them |
| [ball.mjs](docs/world/ball.mjs) | The ball: rolling, sinking and getting dusted |
| [sight.mjs](docs/sight.mjs), [chances.mjs](docs/snow/chances.mjs) | Leaving out what the camera can't see, and the flakes and grains that don't show |
| [picture.mjs](docs/picture.mjs) | Lens blur, glow, the star around the sun, and the final colors |
| [switches.mjs](docs/switches.mjs), [layers.mjs](docs/layers.mjs), [breakdown.mjs](docs/breakdown.mjs) | The ring that spreads a layer, the layers' names, and the tour |
| [lab.mjs](docs/lab.mjs), [main.mjs](docs/main.mjs), [quality.mjs](docs/quality.mjs) | How the parts connect, the camera and pointer, and the two quality settings |

## How the snow works

The snow is a map seen from above. A sharp map covers the 14 metres around the middle, with cells 7 mm wide, and a coarser one covers the 110 metres around it. Every cell stores a height and a slope. Tracks add how far the snow moved, how hard it's packed and how much loose snow lies on it.

1. **Press.** Whatever moved through the snow lowers the cells under it and raises the ones beside it.
2. **Slump.** For about a second, snow that is too steep slides to the next cell. Packed snow stands steeper than loose snow, and how steep changes from place to place, so an edge breaks in pieces.
3. **Light.** From each cell the shader walks toward the sun to see what's in the way and how much snow the light has to cross. It also looks around to see how much sky is open.
4. **Draw.** The camera then only looks up the light, whatever the angle. The crystals tip the surface this way and that.
5. **Bury.** Now and then the refill pass wears down rims and fills hollows, faster where something shelters them from the wind.

**Powder** is a small wind simulation in a box of air that follows the ball. Clumps fly out on their own arcs, and each one drags dust and air along. The dust is a little heavier than air, so it hangs for a moment, then sinks and rolls over the ground. For every pixel, a shader then walks through the box and adds up the sunlight that the dust sends toward you.

**The sky** is worked out from how air scatters sunlight, again each time the sun moves. The same result lights the snow, which is why the shade changes color with the hour.

**The forest** is a trick. Eight photographs of the trees close by are taken when the page opens, each with and without snow. Every tree far away is a flat card showing one of them. The photographs keep which way each spot faces, so the sun lights the cards like real trees.

## Making it fast

A touch screen starts with the phone setting. Add `?quality=phone` or `?quality=full` to the address to choose for yourself.

| | Full | Phone |
| --- | --- | --- |
| Cells in the sharp snow map | 2048 × 2048 | 1024 × 1024 |
| Cells in its light map | 1024 × 1024 | 512 × 512 |
| Crystals checked for a glint | 819,000 | 135,000 |
| Ice crystals near the lens | 150,000 | 7,000 |
| Falling flakes | 60,000 | 9,000 |
| Grains blowing along the ground | 200,000 | 22,000 |
| Width of a cell in the box of air | 5.5 cm | 10 cm |
| Pixels in the whole picture | up to 2.3 million | up to 0.75 million |

Most of the work goes into leaving things out that wouldn't show:

- **Out of sight.** The ground, the mountains, the crystals near the lens and every single bough are listed anew for each picture, and only what the camera may see is drawn. The opening view takes 2.4 million triangles instead of 9.3 million.
- **Not there yet.** Grains and clumps cost nothing until something throws them, and a light snowfall or a calm wind draws only the flakes and grains it needs.
- **Already sharp.** The lens blur first finds out how far anything in each block of the picture spreads. Where the picture is nearly sharp, it then looks at a few spots around a pixel instead of 40.
- **Once is enough.** A slow screen takes several steps of snow for each picture. The light on the snow and the air around the powder are worked out once for all of them.

When frames keep coming late because the graphics chip can't keep up, the demo draws fewer pixels. If that doesn't help, it takes the pixels back.

What helps most at both settings:

- **Only touch what changed.** A stroke updates a small box of the map, and only that box gets new light.
- **Light the map, not the screen.** Shadows, glow and open sky cost the same however many pixels you have.
- **Keep detail near the eye.** The ground is a set of grids around the camera, each twice as wide as the last with cells twice as large. Glints are spread the same way.

## Run it on your computer

You need Python 3 and a browser with WebGL 2 and support for floating-point render targets. Run this from the `snow` folder:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Then open [127.0.0.1:8000](http://127.0.0.1:8000/). The demo is plain JavaScript and GLSL shaders, with nothing to build or install.

## Sources

Snow:

- [Deformable Snow Rendering in Batman: Arkham Origins](https://www.slideshare.net/colinbb/gdc2014-deformable-snow-rendering-in-batman-arkham-origins), Colin Barré-Brisebois, 2014. Whatever touches the snow is drawn into a height map that slowly fills back in.
- [Rendering Techniques in Rise of the Tomb Raider](https://www.slideshare.net/EidosMontreal/labs-siggraph15trxno-videos), Eidos-Montréal, 2015. Snow trails with raised edges.
- [Real-Time Rendering of Glinty Appearances](https://arxiv.org/abs/2306.05051), Thomas Deliot and Laurent Belcour, 2023. A way to glint a whole surface at a steady cost. This demo does something simpler and draws each glint as a point.
- [Percentage-Closer Soft Shadows](https://developer.download.nvidia.com/shaderlibrary/docs/shadow_PCSS.pdf), Randima Fernando, 2005. Shade that sharpens where the thing that casts it is close.

Powder:

- [Real-Time Simulation and Rendering of 3D Fluids](https://developer.nvidia.com/gpugems/gpugems3/part-v-physics-simulation/chapter-30-real-time-simulation-and-rendering-3d-fluids), Crane, Llamas and Tariq, GPU Gems 3. The steps of the simulation, which go back to Jos Stam's Stable Fluids, and the sharper transport by Andrew Selle and others.
- [Visual Simulation of Smoke](https://www.graphics.stanford.edu/papers/smoke/), Fedkiw, Stam and Jensen, 2001. Vorticity confinement, which keeps small swirls alive.
- [The Real-Time Volumetric Cloudscapes of Horizon: Zero Dawn](https://www.advances.realtimerendering.com/s2015/The%20Real-time%20Volumetric%20Cloudscapes%20of%20Horizon%20-%20Zero%20Dawn%20-%20ARTR.pdf), Andrew Schneider, 2015. Eroding a cloud with noise.
- [Oz: The Great and Volumetric](https://fpsunflower.github.io/ckulla/data/oz_volumes.pdf), Wrenninge, Kulla and Lundqvist, 2013. The cheap stand-in for light that bounces more than once.
- [Water Flow in Portal 2](https://www.advances.realtimerendering.com/s2010/Vlachos-Waterflow%28SIGGRAPH%202010%20Advanced%20RealTime%20Rendering%20Course%29.pdf), Alex Vlachos, 2010. Two layers of noise that take turns starting over.

Sky and mountains:

- [A Scalable and Production Ready Sky and Atmosphere Rendering Technique](https://sebh.github.io/publications/egsr2020.pdf), Sébastien Hillaire, 2020. The scattering numbers, and the shortcut for light that bounces more than once in the air.
- [A very efficient O(n), implicit and parallel method to solve the stream power equation](https://doi.org/10.1016/j.geomorph.2012.10.008), Jean Braun and Sean Willett, 2013. How rivers carve mountains.
- [Geometry clipmaps](https://hhoppe.com/proj/geomclipmap/), Frank Losasso and Hugues Hoppe, 2004. Grids around the camera that get coarser with distance.

How real snow behaves:

- [Why snow and ice look blue](https://www.gi.alaska.edu/alaska-science-forum/blue-snow-and-ice), Alaska Science Forum, and [how strongly ice absorbs each color](https://www.frontiersin.org/articles/10.3389/feart.2018.00250/full), Frontiers in Earth Science, 2018.
- [Shapes the wind makes in snow](https://tc.copernicus.org/articles/13/1267/2019/), The Cryosphere, 2019, and [how high blown grains fly](https://tc.copernicus.org/articles/18/1287/2024/), The Cryosphere, 2024.
- [The 22 degree halo](https://geo.libretexts.org/Bookshelves/Meteorology_and_Climate_Science/Practical_Meteorology_(Stull)/22%3A_Atmospheric_Optics/22.02%3A_New_Page), Practical Meteorology, Roland Stull.

## Credits

[Three.js and its orbit controls](docs/vendor/THREE-LICENSE.txt) are bundled under the MIT license. The striped ball comes from [Realistic water](https://github.com/dxu/wobble-fx/tree/main/how-graphics-work/realistic-water).

Some short formulas come from other people. Each is also named in a comment where it's used.

| Formula | From | License |
| --- | --- | --- |
| Random numbers for the dust's noise | [PCG3D](https://github.com/markjarzynski/PCG3D) by Mark Jarzynski and Marc Olano | [MIT](docs/vendor/PCG3D-LICENSE.txt) |
| Random numbers in the other shaders | [lowbias32](https://github.com/skeeto/hash-prospector) by Chris Wellons | Public domain |
| Random numbers in JavaScript | [mulberry32](https://gist.github.com/tommyettinger/46a874533244883189143505d203312c) by Tommy Ettinger | Public domain |
| The fine pattern that hides steps in blurs and gradients | [Interleaved gradient noise](https://www.iryoku.com/next-generation-post-processing-in-call-of-duty-advanced-warfare/) by Jorge Jimenez, which Three.js also uses | MIT, in Three.js |
| Twigs melting into one load of snow, and the colors of a flash | [Smooth minimum](https://iquilezles.org/articles/smin/) and [cosine palettes](https://iquilezles.org/articles/palettes/) by Inigo Quilez | MIT |

These are published methods, written from scratch here: Ken Perlin's gradient noise, Steven Worley's cell noise, Ken Musgrave's ridged noise, the Henyey-Greenstein formula for scattered light, and Christophe Schlick's formula for how much a surface mirrors at a slant.

The layers, arrow and code icons are from [Feather](https://feathericons.com/) by Cole Bemis ([MIT](docs/vendor/FEATHER-LICENSE.txt)).

## License

[MIT](LICENSE)
