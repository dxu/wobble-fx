# wobble FX

Interactive breakdowns of how graphics work and how games work, by [@wobsobby](https://x.com/wobsobby). Each lab takes one thing apart in a scene you can play with. The source is here for you and your agents to use.

These are all free. If one of them helped you, **please consider [sponsoring me](https://github.com/sponsors/dxu)** so I can make the next one!

<!-- labs -->

## How graphics work

Breaking down the visuals.

<table>
<tr>
<td width="340"><a href="https://dxu.github.io/wobble-fx/realistic-water/"><img src="how-graphics-work/realistic-water/cover.jpg" width="320" alt="Realistic water"></a></td>
<td><b><a href="how-graphics-work/realistic-water">Realistic water</a></b><br>A flat blue surface becomes a forest pond<br><br><a href="https://x.com/wobsobby/status/2135856472932368562">Video</a> · <a href="https://dxu.github.io/wobble-fx/realistic-water/">Demo</a> · <a href="how-graphics-work/realistic-water">Source</a></td>
</tr>
<tr>
<td width="340"><a href="https://dxu.github.io/wobble-fx/fireworks/"><img src="how-graphics-work/fireworks/cover.jpg" width="320" alt="Fireworks"></a></td>
<td><b><a href="how-graphics-work/fireworks">Fireworks</a></b><br>White dots become fireworks that light up the Golden Gate Bridge<br><br><a href="https://x.com/wobsobby/status/2138032689106313654">Video</a> · <a href="https://dxu.github.io/wobble-fx/fireworks/">Demo</a> · <a href="how-graphics-work/fireworks">Source</a></td>
</tr>
<tr>
<td width="340"><a href="https://dxu.github.io/wobble-fx/snow/"><img src="how-graphics-work/snow/cover.jpg" width="320" alt="Snow"></a></td>
<td><b><a href="how-graphics-work/snow">Snow</a></b><br>A white floor becomes powder that sparkles and holds tracks<br><br><a href="https://x.com/wobsobby/status/2137306964044697632">Video</a> · <a href="https://dxu.github.io/wobble-fx/snow/">Demo</a> · <a href="how-graphics-work/snow">Source</a></td>
</tr>
<tr>
<td width="340"><a href="https://dxu.github.io/wobble-fx/stylized-water/"><img src="how-graphics-work/stylized-water/cover.jpg" width="320" alt="Stylized water"></a></td>
<td><b><a href="how-graphics-work/stylized-water">Stylized water</a></b><br>One water shader becomes nine looks, from a woodblock print to lava<br><br><a href="https://x.com/wobsobby/status/2136602682790215971">Video</a> · <a href="https://dxu.github.io/wobble-fx/stylized-water/">Demo</a> · <a href="how-graphics-work/stylized-water">Source</a></td>
</tr>
</table>

## How games work

Breaking down the mechanics, the implementation details and other tricks.

<table>
<tr>
<td width="340"><a href="https://dxu.github.io/wobble-fx/dismemberment/"><img src="how-games-work/dismemberment/cover.jpg" width="320" alt="Zombie orange"></a></td>
<td><b><a href="how-games-work/dismemberment">Zombie orange</a></b><br>A zombie orange that comes apart where you shoot it<br><br><a href="https://x.com/wobsobby/status/2139121681646153998">Video</a> · <a href="https://dxu.github.io/wobble-fx/dismemberment/">Demo</a> · <a href="how-games-work/dismemberment">Source</a></td>
</tr>
</table>

<!-- /labs -->

This repo used to be called `water-shader-lab`. That lab is now [realistic-water](how-graphics-work/realistic-water).

## Run a lab on your computer

You need Git, Python 3 and a browser with WebGL 2. There is nothing to build or install.

```sh
git clone --depth 1 https://github.com/dxu/wobble-fx.git
cd wobble-fx
python3 -m http.server 8000 --bind 127.0.0.1 --directory how-graphics-work/realistic-water/docs
```

Then open [127.0.0.1:8000](http://127.0.0.1:8000/). For another lab, put its folder in place of `how-graphics-work/realistic-water`.

## Find your way around

The labs are grouped by series, such as `how-graphics-work`. Inside a series, each folder is one lab and works by itself, so you can copy one out and leave the rest.

- `README.md` explains the effect, says which file to read first, and credits the work it builds on.
- `docs/` is the demo, in plain JavaScript and GLSL shaders with [Three.js](https://threejs.org/).

## License

The code is [MIT](LICENSE). Some labs use models, textures or formulas by other people. Each lab's README names them and their licenses.
