// What everything drawn after the ground needs to know about the lens and about the picture so
// far: how far away each pixel is, and how large a point out of focus gets.
export const depthReads = `
uniform sampler2D sceneDepth; uniform vec2 clip; // clip is the nearest and the farthest the camera sees
float farAt(vec2 at) { float d = textureLod(sceneDepth, at, 0.).r * 2. - 1.; return 2. * clip.x * clip.y / (clip.y + clip.x - d * (clip.y - clip.x)); }`;

export const lens = `
${depthReads}
uniform float pixels, focus, blur;
uniform vec2 screen;
// Whether something stands in front of a point.
bool hidden(vec4 seen, float slack) {
  vec2 at = seen.xy / seen.w * .5 + .5;
  return seen.w <= 0. || any(greaterThan(abs(at - .5), vec2(.56))) || seen.w > farAt(clamp(at, 0., 1.)) + slack;
}
// How wide a point gets, in pixels.
float discOf(float far) { return min(90., abs(1. / focus - 1. / far) * blur * pixels); }`;
