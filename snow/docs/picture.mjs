import * as T from 'three';
import {Pass, genTarget} from './pass.mjs';
import {depthReads} from './lens.mjs';
import {dither} from './noise.mjs';

// Turns light into the final picture. Bright spots spill over their edges, then the
// whole range is squeezed onto a screen.
const LEVELS = 6;

export class Picture {
  constructor(renderer, sunColor, {samples, taps}) {
    this.renderer = renderer;
    this.light = genTarget(4, 4, {samples, depthBuffer: true, depthTexture: new T.DepthTexture(4, 4, T.UnsignedIntType)});
    this.sharp = genTarget(4);
    // What particles need to hide behind things: the depth of the scene and the lens.
    this.seen = {sceneDepth: {value: this.light.depthTexture}, clip: {value: new T.Vector2()}, screen: {value: new T.Vector2()}};
    // Blur whatever is not in focus. A point out of focus spreads its light evenly over a
    // disc, so each pixel collects its share of every disc that reaches it. Things in front
    // go over what lies behind them, as far as their discs fill the pixel.
    this.focusing = new Pass(renderer, `
      in vec2 at; out vec4 result;
      uniform sampler2D light; uniform vec2 screen;
      uniform float focus, blur, pixels, widest;
      ${dither}
      ${depthReads}
      // From the middle of a disc to its rim, in pixels.
      float discOf(float far) { return min(widest, abs(1. / focus - 1. / far) * blur * pixels * .5); }
      // The part of a disc's light that lands on one pixel, this far from its middle.
      float shareOf(float disc, float away) { return clamp(disc + .5 - away, 0., 1.) / (3.1416 * max(.32, disc * disc)); }
      void main() {
        vec3 color = texture(light, at).rgb;
        float far = farAt(at), disc = discOf(far), turn = 6.2832 * dither(gl_FragCoord.xy);
        vec4 behind = vec4(color, 1.) * shareOf(disc, 0.), ahead = vec4(0.);
        if (blur > 0.) for (int i = 0; i < ${taps}; i++) {
          // Look at spots all around, closer together near the middle. Each one speaks for the
          // pixels between it and the next.
          float t = (float(i) + .5) / ${taps}., away = widest * pow(t, .75), pixelsHere = 4.7124 * widest * widest * sqrt(t) / ${taps}.;
          float angle = turn + float(i) * 2.39996;
          vec2 p = at + vec2(cos(angle), sin(angle)) * away / screen;
          float there = farAt(p), theirs = discOf(there);
          // What lies further back can't spread over this pixel more than the pixel is blurred itself.
          // Only a few spots fall inside a small disc, so none of them may count for much.
          float share = min(.3, pixelsHere * shareOf(there < far ? theirs : min(theirs, disc), away));
          if (share <= 0.) continue;
          vec4 part = vec4(min(textureLod(light, p, 0.).rgb, vec3(24.)), 1.) * share;
          if (there < far) ahead += part; else behind += part;
        }
        result = vec4(mix(behind.rgb / behind.a, ahead.rgb / max(ahead.a, 1e-4), min(1., ahead.a)), 1.);
      }`, {light: {value: this.light.texture}, ...this.seen, focus: {value: 4}, blur: {value: 0}, pixels: {value: 1}, widest: {value: 12}});
    this.blurs = Array.from({length: LEVELS}, () => genTarget(4));
    this.shrink = new Pass(renderer, `
      in vec2 at; out vec4 result;
      uniform sampler2D source; uniform vec2 texel;
      void main() {
        // Four spots, each already the average of four cells.
        vec3 sum = vec3(0.);
        for (int i = 0; i < 4; i++) sum += min(vec3(40.), texture(source, at + texel * (2. * vec2(i & 1, i >> 1) - 1.)).rgb);
        result = vec4(sum / 4., 1.);
      }`, {source: {value: null}, texel: {value: new T.Vector2()}});
    this.grow = new Pass(renderer, `
      in vec2 at; out vec4 result;
      uniform sampler2D source; uniform vec2 texel;
      void main() {
        vec3 sum = texture(source, at).rgb * 4.;
        for (int i = 0; i < 8; i++) { float a = float(i) * .7854; sum += texture(source, at + texel * vec2(cos(a), sin(a)) * ((i & 1) == 0 ? 1. : 1.4)).rgb * ((i & 1) == 0 ? 2. : 1.); }
        result = vec4(sum / 16. * .80, 1.);
      }`, {source: {value: null}, texel: {value: new T.Vector2()}}, {blending: T.AdditiveBlending});
    // How much of the sun is in sight, measured in one spot so a branch can put it out.
    this.peek = genTarget(1);
    this.peeking = new Pass(renderer, `
      in vec2 at; out vec4 result;
      uniform sampler2D sceneDepth; uniform vec4 sunAt;
      void main() {
        float open = 0.;
        for (int i = 0; i < 24; i++) {
          float a = float(i) * 2.39996, r = sqrt((float(i) + .5) / 24.) * .0065;
          vec2 p = sunAt.xy + vec2(cos(a) * sunAt.z, sin(a)) * r;
          // Mountains far off let the glare through. At sunset the sun stands behind them, and the
          // glow over the ridge is what makes that light warm.
          open += step(.9999, texture(sceneDepth, clamp(p, 0., 1.)).r);
        }
        vec2 edge = smoothstep(vec2(.62), vec2(.5), abs(sunAt.xy - .5));
        result = vec4(open / 24. * edge.x * edge.y * sunAt.w);
      }`, {sceneDepth: this.seen.sceneDepth, sunAt: {value: new T.Vector4()}});
    this.finish = new Pass(renderer, `
      in vec2 at; out vec4 result;
      uniform sampler2D light, bloom, peek; uniform float exposure; uniform vec4 sunAt; uniform vec3 sunColor;
      ${dither}
      // Squeeze every brightness onto a screen, one color channel at a time. Dark tones get
      // darker, bright ones level off, and very bright colors fade to white.
      vec3 squeeze(vec3 x) {
        x = pow(max(x, 0.), vec3(1.38));
        return min(vec3(1.), 1.05 * x / (x + .42));
      }
      void main() {
        vec3 color = texture(light, at).rgb + texture(bloom, at).rgb * .045;
        // The sun is far too bright for a lens. It glares over whatever is near it and
        // spreads into a star along the edges of the aperture.
        float open = texture(peek, vec2(.5)).r;
        vec2 q = (at - sunAt.xy) * vec2(1. / sunAt.z, 1.);
        float r = length(q), angle = atan(q.y, q.x);
        float points = pow(abs(cos(angle * 7. + .35)), 90.) * (.6 + .4 * sin(angle * 3. + 1.));
        color += open * sunColor * (.62 * exp(-r * 24.) + .05 * exp(-r * 6.) + .22 * points * exp(-r * 13.) * smoothstep(0., .02, r));
        vec2 corner = (at - .5) * vec2(.9, 1.);
        color = squeeze(color * exposure * (1. - .5 * dot(corner, corner)));
        color = mix(12.92 * color, 1.055 * pow(color, vec3(1. / 2.4)) - .055, step(.0031308, color));
        // A little noise hides steps in smooth gradients.
        float speck = dither(gl_FragCoord.xy) - .5;
        result = vec4(color + speck / 220., 1.);
      }`, {light: {value: this.sharp.texture}, bloom: {value: this.blurs[0].texture}, exposure: {value: 1}, sunColor, peek: {value: this.peek.texture}, sunAt: this.peeking.uniforms.sunAt});
  }
  resize(width, height) {
    this.light.setSize(width, height);
    this.sharp.setSize(width, height);
    this.seen.screen.value.set(width, height);
    // The blur is a share of the picture, so it looks the same at every size.
    this.focusing.uniforms.widest.value = height * .012;
    this.blurs.forEach((blur, i) => blur.setSize(Math.max(2, width >> (i + 1)), Math.max(2, height >> (i + 1))));
  }
  draw(scene, cloud, air, camera, sun, {focus, blur, exposure}) {
    const {renderer, blurs, shrink, grow, sharp} = this;
    renderer.setRenderTarget(this.light);
    renderer.render(scene, camera);
    this.seen.clip.value.set(camera.near, camera.far);
    const {uniforms} = this.focusing;
    uniforms.focus.value = focus; uniforms.blur.value = blur;
    uniforms.pixels.value = this.light.height / 2 / Math.tan(camera.fov * Math.PI / 360);
    this.focusing.draw(sharp);
    cloud.draw(camera, sharp);
    renderer.setRenderTarget(sharp);
    renderer.autoClear = false;
    renderer.render(air, camera);
    renderer.autoClear = true;
    // Where the sun is in the picture, how wide the picture is, and whether it's ahead at all.
    const spot = sun.clone().multiplyScalar(4000).add(camera.position).project(camera), ahead = camera.getWorldDirection(new T.Vector3()).dot(sun) > 0;
    this.peeking.uniforms.sunAt.value.set(spot.x * .5 + .5, spot.y * .5 + .5, this.light.height / this.light.width, ahead ? 1 : 0);
    this.peeking.draw(this.peek);
    let source = sharp;
    const feed = pass => { pass.uniforms.source.value = source.texture; pass.uniforms.texel.value.set(1 / source.width, 1 / source.height); };
    for (const blur of blurs) { feed(shrink); shrink.draw(blur); source = blur; }
    renderer.autoClear = false;
    for (let i = LEVELS - 1; i > 0; i--) { source = blurs[i]; feed(grow); grow.draw(blurs[i - 1]); }
    renderer.autoClear = true;
    this.finish.uniforms.exposure.value = exposure;
    this.finish.draw();
  }
}
