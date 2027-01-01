# Zombie orange

[![A zombie orange with big green eyes comes apart in a sunny forest clearing](cover.jpg)](https://dxu.github.io/wobble-fx/dismemberment/)

**[Open the demo](https://dxu.github.io/wobble-fx/dismemberment/)**

**How games work: destructible enemies.** This lab shows how games make an enemy come apart wherever you hit it, and how to build that yourself. Our volunteer is a zombie orange. Shoot him, slice him, and put him back together. He's built from fourteen layers, and you can switch each one off to see what it does.

He is made in code, from the pores in his peel to the juice sacs in his pulp. The clearing around him is made of scans. The page downloads about 30 MB, most of it those scans.

## Try it

- **Press Play breakdown.** It takes all his layers away and adds them back one at a time. Every layer first shows him without it. Pause whenever you like and shoot him yourself. When you go on, that step starts over.
- **Tap** to shoot him, or **hold** to keep firing. The first hit in a spot tears a hole, and the next ones break pieces off. Three hits in the same spot take off an arm or a leg. When there's little left of him, the next hit blows that up.
- **Swipe quickly** across him to swing the knife. A level swipe through his belly cuts him in half.
- **Drag** to look around him, and scroll or pinch to zoom. **Front**, **Orbit** and **Overhead** bring the camera back.
- **Put him back** pulls every piece home.
- **Slow motion** slows him and every ball down.
- **X-ray** draws what players never see: where his walk would put him without the shoves, the balls that hide his skin, the arm that is hidden, the points physics moves, which pieces hold on to each other, and the plane a blade cuts along.
- **Peel** takes his peel off in one long ribbon.

On a keyboard, select the picture first. The arrow keys then look around him, plus and minus zoom, Space shoots, S slices and R puts him back. Escape leaves the breakdown. If your device asks for reduced motion, the camera cuts from view to view instead of gliding.

## The fourteen layers

| Layer | What it does | Without it |
| --- | --- | --- |
| Hitboxes | Shows a simple shape around each body part, with health of its own. Bullets test shapes like these to see what they hit. It starts switched off, because the shapes cover him | You can't see them, but shots still land |
| Hit reaction | Shoves him off his walk with each hit, and springs pull him back. He winces, too | He takes every shot like a statue |
| Wound mask | Leaves out his skin inside a ball around each hit. Nothing is dug out of the mesh | Shots leave no mark |
| Body layers | Draws what lies at each depth: peel, white pith, then pulp with segments and juice sacs | You look into an empty shell |
| Pre-fracturing | Cuts him into pieces before you start. A hit only lets some of them go | Shots only ever leave holes |
| Support | Drops every piece that isn't connected to his legs any more | Half of his head floats in the air |
| Dismemberment | Hides his arm, and puts a loose copy in the same place | He never loses a limb to a shot |
| Ragdoll | Hands the loose arm to physics, with the speed it had | It hangs in the air next to him |
| Stump caps | Closes both ends of a cut with a slice of orange around a twig | You look into a hollow arm |
| Goo strands | Stretches strings between the two ends until they snap | It comes off as clean as a toy's |
| Splatter | Throws drops, and each one paints a spot where it lands. Neighbors melt into one puddle | The ground stays clean |
| Rope physics | Hangs a loose eye from a cord: a row of dots that can't drift apart | The eye just falls |
| Locomotion | Lets him hop on one leg, crawl on his hands, and roll when nothing is left | He walks on a leg that isn't there |
| Mesh slicing | Cuts him along a flat plane, and closes both sides | The knife goes through him like air |

Some layers show nothing without another one. Pieces only come off where holes do, for example, so Pre-fracturing needs Wound mask. The switches of such layers are grayed out until then, and keep their setting.

## Where to start in the code

Read [inside.mjs](docs/inside.mjs) first. It holds the rules for what lies at any point under the peel, and every hole, cut and chip reads them. Then read [monster.mjs](docs/monster.mjs), which says what a hit, a cut and a repair do to him.

| File | Role |
| --- | --- |
| [monster.mjs](docs/monster.mjs) | One orange, and everything that can happen to him |
| [inside.mjs](docs/inside.mjs) | What is under the peel, wounds, juice on the peel, and how all of that looks |
| [solid.mjs](docs/solid.mjs) | A 3D picture of what is solid in him, and following a ray with it |
| [body.mjs](docs/body.mjs), [piece.mjs](docs/piece.mjs) | Drawing the peel, its holes and the ends of cuts, and which part of the body belongs to which piece |
| [parts.mjs](docs/parts.mjs), [face.mjs](docs/face.mjs) | Eyes, lids, teeth, stem and leaves, and how he feels about it |
| [walk.mjs](docs/walk.mjs), [actor.mjs](docs/actor.mjs), [springs.mjs](docs/springs.mjs), [rig.mjs](docs/rig.mjs) | Walking, hopping, crawling and rolling, on 50 bones |
| [zones.mjs](docs/zones.mjs), [marks.mjs](docs/marks.mjs) | The hitboxes with their health, and what X-ray draws |
| [cracks.mjs](docs/cracks.mjs), [shatter.mjs](docs/shatter.mjs), [apart.mjs](docs/apart.mjs) | Where he can break, which pieces are gone and what falls with them, and letting him float apart |
| [loose.mjs](docs/loose.mjs), [eyeball.mjs](docs/eyeball.mjs), [tumble.mjs](docs/tumble.mjs), [chunk.mjs](docs/chunk.mjs), [ribbon.mjs](docs/ribbon.mjs) | Physics for limbs and chips, a hanging eye, big solid parts and the peel |
| [halves.mjs](docs/halves.mjs), [slices.mjs](docs/slices.mjs) | The cut through his belly, and several cuts at once |
| [mess.mjs](docs/mess.mjs), [juice.mjs](docs/juice.mjs), [strands.mjs](docs/strands.mjs), [liquid.mjs](docs/liquid.mjs), [bits.mjs](docs/bits.mjs), [under.mjs](docs/under.mjs) | The juice he loses, the sacs and seeds that come along, and the shade under whatever lies on the ground |
| [weapons.mjs](docs/weapons.mjs), [balls.mjs](docs/balls.mjs), [knife.mjs](docs/knife.mjs) | Aiming, and what he's shot and cut with |
| [stage.mjs](docs/stage.mjs), [light.mjs](docs/light.mjs), [skylight.mjs](docs/skylight.mjs), [forest.mjs](docs/forest.mjs), [trees.mjs](docs/trees.mjs), [backdrop.mjs](docs/backdrop.mjs), [dice.mjs](docs/dice.mjs), [pass.mjs](docs/pass.mjs) | The picture, the light and the clearing |
| [speed.mjs](docs/speed.mjs), [shaders.mjs](docs/shaders.mjs), [pace.mjs](docs/pace.mjs), [trial.mjs](docs/trial.mjs) | Which level fits this device, building every shader before play, keeping up while you play, and what to do when a phone gave up on the page |
| [layers.mjs](docs/layers.mjs), [breakdown.mjs](docs/breakdown.mjs), [tour.mjs](docs/tour.mjs), [spots.mjs](docs/spots.mjs) | The layers' names, the switches, what happens in the breakdown, and places on him to aim at |
| [lab.mjs](docs/lab.mjs), [main.mjs](docs/main.mjs), [pointer.mjs](docs/pointer.mjs), [views.mjs](docs/views.mjs) | How the parts connect, the page and its clock, your pointer and keys, and the camera |

## How to build each one

Everything below works in his **resting pose**: how he stood when he was made, before any animation bends him. The skin's shader passes on where each pixel was in that pose. So you store a wound or a cut there once, and it moves along when he does.

**Hitboxes.** Give every body part a simple shape that rides on its bone: a ball for the body, and a capsule for each part of an arm or leg. Keep health for each one. A shot is a ray. Undo the bone's movement on the ray instead of bending the shape, and test it against the resting shape. The closest hit tells you the bone, and the point in the resting pose. All the other layers start from those two.

**Hit reaction.** Don't play an animation for it. Keep a few springs for where he leans, how he's turned and where his arms are, and add them on top of the walk. A hit adds speed to them: a push along the shot, and a turn that depends on how far from his middle it landed. The springs overshoot and settle by themselves. Slow his steps for a moment, too, so that he staggers.

**Wound mask.** Keep a short list of balls: a middle in the resting pose and a radius. The skin's shader throws away every pixel inside one of them. Another hit nearby makes the ball larger instead of adding one. Bend the edge with noise, or it looks like a cookie cutter.

**Body layers.** Behind the holes you need something to see. Store how deep every point in him lies under the skin, as a small 3D picture. For each pixel in a hole, follow the ray on into him until it meets something that is still there. Then color it by its depth: right under the skin it is peel and white pith, and below that it's pulp. A game with less time per pixel puts a model of the insides behind the hole.

**Pre-fracturing.** While the page loads, scatter points through him. Each piece is everything that lies closest to one of them, which is called a Voronoi cell. Write down which pieces touch. A hit then marks the closest pieces as gone. His own shader looks up which piece a pixel belongs to and skips the ones that are gone, and each loose piece draws the same body and skips all the others. So it fits the gap it left, and keeps the holes it already had.

**Support.** After every hit, start at the piece his legs hang on and walk from neighbor to neighbor. Whatever you can't reach falls. Let a big group fall as one solid part, because it still holds together. Arms, eyes and teeth belong to the piece they sit on and go with it.

**Dismemberment.** Never cut the mesh. Draw it twice: he hides everything past the cut, and the loose copy hides everything before it. Both follow the same bones at that moment, so nobody sees the swap. Skip the limb in his hit tests from then on.

**Ragdoll.** Turn the loose arm into a chain of points: shoulder, elbow, wrist and fingers. Each point starts where the animation left it, with a push from the shot. Every step, let the points fall, then pull neighbors back to their distance a few times, and push them out of the ground. Limit how close every second point can come, or the elbow folds like paper. Then turn each bone to lie along its two points.

**Stump caps.** A mesh is only a skin, so a cut shows the empty inside. The simple way is a flat lid on both ends with a picture of the inside. Here a box around the cut starts more rays, which use the same rules as the holes. So the slice fits what a hole next to it shows. Around the cut, juice sacs bulge or are torn out, so it never looks like a flat sticker.

**Goo strands.** Spread points over the cut. Tie each one to the same spot on the loose end with a string of points, like a rope. Make it thinner as it gets longer, because goo doesn't grow. Past its limit, let go of the middle link. Both halves then spring back and hang there.

**Splatter.** Throw drops along the wound and the shot, with different sizes and speeds. When one lands, don't leave an object there. Paint a soft spot into a picture of the floor seen from above, stretched the way the drop flew. Spots that overlap add up, and the floor's shader draws juice wherever the sum is high enough. That's how they melt into puddles. The drops in the air are drawn by the same trick, on the screen.

**Rope physics.** The eye's cord is a row of points. Every step, move each one on by how far it moved last time, and add gravity. Then go along the row and pull neighbors closer that are too far apart. Never push them, because a cord can only pull. The first point is stuck to the socket, and the eye is a heavy ball on the last one.

**Locomotion.** Ask before every step what is left of him, and pick the way of moving from that. Two legs walk, with a recorded walk. One leg hops, no legs crawl on the hands, and without any limbs he rolls. When it changes, blend from the pose he's in, or he jumps. Work out hops and crawls from where the foot or the hand is on the ground, so that they don't slide.

**Mesh slicing.** A swipe on the screen and the camera make a flat plane. Everything on one side of it becomes one piece, and the rest the other. As with the arm, both draw the same body and skip the pixels on the wrong side. Several planes at once make slices. For a moment, only show a thin wet line where the blade went, and let the pieces slide apart after that. Treat each one as solid: about a hundred points on it push back when they touch the ground or another piece.

**What ties it together.** Most of these skip pixels instead of changing the mesh, so they work at the same time and in any order. They also cost little until someone gets hit. And repairing him is easy: empty the lists, and he's whole.

The code can draw more than one of him, too. Every orange has its own bones, wounds and missing pieces, and shares everything else. The demo only shows one, but `kin` and `crowd` in [monster.mjs](docs/monster.mjs) make a horde.

## How it stays fast

- **Levels of detail.** Before anything loads, a [short test](docs/speed.mjs) measures how fast the graphics chip is, and that picks one of the four levels in [stage.mjs](docs/stage.mjs). Add `?level=lowest`, `low`, `middle` or `high` to the address to choose for yourself.
- **An even beat.** [pace.mjs](docs/pace.mjs) draws a picture after the same number of the screen's own beats every time. When pictures come late, it draws less often, then more simply.
- **No stops while you play.** Shaders are the small programs that color each pixel, and building one takes long enough to notice. [shaders.mjs](docs/shaders.mjs) builds all of them at once before you see him. The first use of each takes a moment too, so `showAll` in [lab.mjs](docs/lab.mjs) then draws one thing of every kind, a few at a time, in a tiny picture.
- **A picture of what is left.** Working out what is solid at every step of every ray is far too slow. So a small 3D picture says for every spot in him how far the closest solid thing is, and the rays read that. A hit only updates the part around it.
- **A simple way for phones.** His arms and legs have no such picture. On the two lowest levels, rays there walk along a plain shape instead, and only the spot they hit gets a close look. Before, the torn ends of his limbs cost more than everything else together.
- **One loop, one copy.** A shader holds a copy of a function for every line that calls it. The function that says what is solid is very long, so one loop in [solid.mjs](docs/solid.mjs) asks it for everything.
- **Small portions.** A phone can take WebGL away from a page that keeps its graphics chip busy for too long. So while the page loads, `drawn` in [pass.mjs](docs/pass.mjs) waits for the chip after every bit of work.
- **Shadows that stay.** The forest's shadows never move. They're drawn once, and only his are added to them.
- **Less to draw.** All levels but the highest draw the juice in the air at half size, with crisp edges worked out afterward. They paint the trees once on the inside of a big ball, because those stand further away than you can walk. Ferns and grass that share a picture are one mesh.
- **A smaller model.** Touch screens and the two lowest levels get one with 26,000 triangles instead of 72,000, smaller pictures, and fewer and larger pieces. Add `?phone` or `?full` to try either.
- **Less to keep.** A phone closes a page that takes too much memory. So on those, the forest's pictures are half as large in each direction, which is a quarter of the memory. The level can only go up by one while you play, and whatever just the finer ones need is never loaded, or thrown away once it's used. The trees go as soon as they are painted on the ball.
- **A note for the next try.** When a phone closes the page and opens it again, the page can't tell why. So [trial.mjs](docs/trial.mjs) leaves a note when it starts and takes it away when he stands there. If the note is still there, the next try is the simplest one.

## Run it on your computer

You need Python 3 and a browser with WebGL 2 and support for floating-point render targets. Run this from the `dismemberment` folder:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Then open [127.0.0.1:8000](http://127.0.0.1:8000/). The demo is plain JavaScript and GLSL shaders, with nothing to build or install. [model/](model/README.md) has the code that makes him.

## Sources

How games do it:

- [Rendering Wounds in Left 4 Dead 2](https://www.slideshare.net/slideshow/gdc-2010-left4dead2-wounds/3431259), Alex Vlachos, 2010. Holes cut with simple shapes in the resting pose, with models of the insides behind them.
- [Rendering Wounds on Characters](https://tomlooman.com/unreal-engine-render-character-wounds/), Tom Looman. The same idea with a ball, in Unreal Engine.
- [The New Necromorph Nightmare](https://store.epicgames.com/news/inside-dead-space-2-the-new-necromorph-nightmare), Epic Games. Enemies in the Dead Space remake are built from the skeleton outward, and the damage replaces a health bar.
- [Dead Island 2's gore system](https://www.pcgamer.com/dead-island-2-devs-detail-its-gruesome-procedural-violence-modelling-tech), PC Gamer. Cuts through skin, fat, muscle and bone.

The methods behind this one:

- [Meshless Deformations Based on Shape Matching](https://matthias-research.github.io/pages/publications/MeshlessDeformations_SIG05.pdf), Matthias Müller and others, 2005. How chips tumble.
- [Position Based Dynamics](https://matthias-research.github.io/pages/publications/posBasedDyn.pdf), Matthias Müller and others, 2006. Points held together by distances, as in the loose limbs, the cord and the ribbon of peel.
- [An Efficient Representation for Irradiance Environment Maps](https://cseweb.ucsd.edu/~ravir/papers/envmap/), Ravi Ramamoorthi and Pat Hanrahan, 2001. Soft light from all around, in nine colors.
- [Bump Mapping Unparametrized Surfaces on the GPU](https://mmikk.github.io/papers3d/mm_sfgrad_bump.pdf), Morten S. Mikkelsen, 2010. Tilting a surface by its height.
- [Next Generation Post Processing in Call of Duty: Advanced Warfare](https://www.iryoku.com/next-generation-post-processing-in-call-of-duty-advanced-warfare/), Jorge Jimenez, 2014. The glow around bright spots.

## Credits

He, his insides, the knife and all of the juice are made in code. The striped ball comes from [Realistic water](https://github.com/dxu/wobble-fx/tree/main/how-graphics-work/realistic-water).

| Borrowed | From | License |
| --- | --- | --- |
| [Three.js](https://threejs.org/) and four of its addons, bundled | The Three.js authors | [MIT](docs/vendor/THREE-LICENSE.txt) |
| His walk, an actor's zombie walk. It was cut, joined into a loop and fitted to his body | [100STYLE](https://www.ianxmason.com/100style/) by Ian Mason | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| The sky and the light | [Mossy Forest](https://polyhaven.com/a/mossy_forest) by Greg Zaal, Poly Haven | CC0 |
| The ground | [Forest Ground 04](https://polyhaven.com/a/forest_ground_04) and [Mossy Rock](https://polyhaven.com/a/mossy_rock), Poly Haven | CC0 |
| Trees | Parts of [Fir Tree 01](https://polyhaven.com/a/fir_tree_01), [Bark Brown 02](https://polyhaven.com/a/bark_brown_02) and the leaves of [Island Tree 01](https://polyhaven.com/a/island_tree_01), Poly Haven | CC0 |
| Dead wood | [Dead Tree Trunk 02](https://polyhaven.com/a/dead_tree_trunk_02), [Tree Stump 02](https://polyhaven.com/a/tree_stump_02) and [Dry Branches Medium 01](https://polyhaven.com/a/dry_branches_medium_01), Poly Haven | CC0 |
| Rocks | [Rock Moss Set 01](https://polyhaven.com/a/rock_moss_set_01) and [Rock Moss Set 02](https://polyhaven.com/a/rock_moss_set_02), Poly Haven | CC0 |
| Plants | [Fern 02](https://polyhaven.com/a/fern_02), [Grass Medium 01](https://polyhaven.com/a/grass_medium_01), [Moss 01](https://polyhaven.com/a/moss_01), [Shrub 02](https://polyhaven.com/a/shrub_02) and [Shrub Sorrel 01](https://polyhaven.com/a/shrub_sorrel_01), Poly Haven | CC0 |
| Soft joins between shapes, and the squashed ball | [Smooth minimum](https://iquilezles.org/articles/smin/) and [distance functions](https://iquilezles.org/articles/distfunctions/) by Inigo Quilez | MIT |
| Springs that overshoot a little and settle | [Numeric springing](https://allenchou.net/2015/04/game-math-precise-control-over-numeric-springing/) by Allen Chou | [MIT](docs/vendor/SPRING-LICENSE.txt) |
| The fine pattern that hides steps in shadows and sunbeams | [Interleaved gradient noise](https://www.iryoku.com/next-generation-post-processing-in-call-of-duty-advanced-warfare/) by Jorge Jimenez, which Three.js also uses | MIT, in Three.js |
| Random numbers in the shaders | [Hash without Sine](https://www.shadertoy.com/view/4djSRW) by David Hoskins | [MIT](docs/vendor/HASH-LICENSE.txt) |
| Random numbers in the scripts | [Mulberry32](https://gist.github.com/tommyettinger/46a874533244883189143505d203312c) by Tommy Ettinger | Public domain |
| The layers, arrow and code icons | [Feather](https://feathericons.com/) by Cole Bemis | [MIT](docs/vendor/FEATHER-LICENSE.txt) |

The scans were simplified and packed with [meshoptimizer](https://github.com/zeux/meshoptimizer) by Arseny Kapoulkine for [Realistic water](https://github.com/dxu/wobble-fx/tree/main/how-graphics-work/realistic-water), and the page unpacks them with its decoder ([MIT](docs/vendor/MESHOPT-LICENSE.txt)). The code that grows the trees comes from that lab, too.

## License

[MIT](LICENSE)
