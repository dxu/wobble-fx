# Making the zombie orange

This code makes everything in [docs/data](../docs/data). [shape.hpp](shape.hpp) says how far any point is from his skin, and everything else follows from it.

| File | Role |
| --- | --- |
| [shape.hpp](shape.hpp) | His shape and his bones, as one formula |
| [look.cpp](look.cpp) | A quick clay picture of that shape, for sculpting |
| [mesh.cpp](mesh.cpp) | Turns the shape into triangles |
| [unwrap.py](unwrap.py), [pattern.cpp](pattern.cpp) | Thins the mesh in Blender and lays it out flat, cut like a sewing pattern |
| [skin.cpp](skin.cpp) | Ties the mesh to the bones |
| [paint.cpp](paint.cpp), [png.hpp](png.hpp) | Paints his peel, and works out how it tilts and how open each spot is |
| [volume.cpp](volume.cpp) | How deep every point lies under the peel, as a small 3D picture |
| [pack.mjs](pack.mjs) | Makes the files that the page loads |
| [forest.mjs](forest.mjs) | Makes the forest in [docs/assets](../docs/assets) from the packed scans in [Realistic water](https://github.com/dxu/wobble-fx/tree/main/how-graphics-work/realistic-water) |
| [small.mjs](small.mjs) | Makes the smaller pictures for phones from the ones in [docs](../docs) |
| [walk/](walk) | His walk: gets the recording, and joins its straightest stretches into a loop |

You need a Mac with a C++ compiler, Blender in the Applications folder, Google Chrome, Node.js, and a `playwright-core` package. From this folder, with `WORK` as a folder for everything in between:

```sh
./all.sh WORK
cp ../docs/data/walk-motion.* WORK
PLAYWRIGHT=/path/to/playwright-core node pack.mjs WORK ../docs/data
PLAYWRIGHT=/path/to/playwright-core node small.mjs
```

The second line keeps the walk as it is. To make that again as well, you need Python with `numpy`. Copy the link to the archive with the recordings from [100STYLE](https://www.ianxmason.com/100style/), and run this inside `WORK` instead:

```sh
python path/to/walk/grab-motion.py LINK_TO_THE_ZIP
python path/to/walk/loop.py
```

The recording is by Ian Mason, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [lab's README](../README.md#credits) lists all other credits.
