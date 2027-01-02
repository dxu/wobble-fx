// Paints the peel: ./paint FOLDER SIZE  -> color.png, form.png and more.png
// color: what color the peel is. form: how the surface tilts away from the mesh, in the resting pose.
// more: how open the spot is to light, how rough it is, and whether it lies under the peel.
#include "shape.hpp"
#include "png.hpp"
#include <unordered_map>
struct Color { float r, g, b; }; inline Color rgb(int r, int g, int b) { auto f = [](int v) { float x = v / 255.f; return x <= .04045f ? x / 12.92f : std::pow((x + .055f) / 1.055f, 2.4f); }; return {f(r), f(g), f(b)}; }
inline Color mix(Color a, Color b, float k) { return {mix(a.r, b.r, k), mix(a.g, b.g, k), mix(a.b, b.b, k)}; }
inline Color operator*(Color a, float k) { return {a.r * k, a.g * k, a.b * k}; }

// ---- Pores. Oil glands sit under the peel; each one leaves a small pit.
struct Pore { V at; float r, deep; }; const float cell = .012f; std::vector<Pore> pores; std::unordered_map<int64_t, std::vector<int>> grid;
int64_t key(V p, int i = 0, int j = 0, int k = 0) { return (int64_t(std::floor(p.x / cell)) + i + 1000) * 4000000 + (int64_t(std::floor(p.y / cell)) + j + 1000) * 2000 + int64_t(std::floor(p.z / cell)) + k + 1000; }
void plantPores(const std::vector<float>& P, const std::vector<int>& I) {
  std::vector<double> sum; double total = 0; auto at = [&](int i) { return V{P[3 * i], P[3 * i + 1], P[3 * i + 2]}; };
  for (size_t t = 0; t < I.size(); t += 3) { total += len(cross(at(I[t + 1]) - at(I[t]), at(I[t + 2]) - at(I[t]))) / 2; sum.push_back(total); }
  uint64_t seed = 88172645463325252ull; auto dice = [&] { seed ^= seed << 13; seed ^= seed >> 7; seed ^= seed << 17; return double(seed >> 11) / 9007199254740992.0; };
  for (int round = 0; round < 2; round++) for (int n = 0; n < (round ? 700000 : 500000); n++) {
    size_t t = std::lower_bound(sum.begin(), sum.end(), dice() * total) - sum.begin(); if (t >= sum.size()) continue; float u = dice(), v = dice(); if (u + v > 1) { u = 1 - u; v = 1 - v; } V a = at(I[3 * t]), p = a + (at(I[3 * t + 1]) - a) * u + (at(I[3 * t + 2]) - a) * v;
    V m{std::fabs(p.x), p.y, p.z}; float limb = smooth(.0f, .05f, ball(p)), tip = max(smooth(.52f, .68f, m.x), smooth(.12f, .04f, m.y)), gap = mix(mix(.0088f, .0076f, limb), .0060f, tip) * (.82f + .36f * noise(p * 21.f)) * (round ? .56f : 1), own = gap * (round ? .16f : .26f) * (.70f + .75f * float(dice()));
    bool free = true; for (int i = -1; i < 2 && free; i++) for (int j = -1; j < 2 && free; j++) for (int k = -1; k < 2 && free; k++) { auto f = grid.find(key(p, i, j, k)); if (f != grid.end()) for (int q : f->second) if (len(pores[q].at - p) < gap) { free = false; break; } }
    if (free) { grid[key(p)].push_back(int(pores.size())); pores.push_back({p, own, own * (round ? .24f : .33f) * (.7f + .6f * float(dice()))}); }
  }
}
struct Pit { float height, near, dead; }; // meters, and 1 in the middle of a pit
Pit pitAt(V p) {
  Pit o{0, 0, 0}; float close = 1; for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) for (int k = -1; k < 2; k++) { auto f = grid.find(key(p, i, j, k)); if (f == grid.end()) continue; for (int q : f->second) { const Pore& s = pores[q]; float d = len(s.at - p); close = min(close, d - s.r); if (d < s.r * 3.2f) { float x = d / s.r, h = std::exp(-x * x * .80f); o.height -= s.deep * h; o.near = max(o.near, h * min(1.f, s.r / .0016f)); if (q % 23 == 0) o.dead = max(o.dead, smooth(1.75f, 1.15f, x + .5f * (noise(p * 700.f) - .5f))); } } }
  o.height += .00045f * smooth(-.0005f, .0050f, close); return o;
}

struct Look { Color c; float height, rough; };
Look peel(V p, float open) {
  Pit pit = pitAt(p); float big = clouds(p * 4.2f + V{4, 9, 1}, 3), mid = clouds(p * 15.f + V{8, 2, 5}, 3), fine = noise(p * 420.f), grain = noise(p * 1100.f);
  Look o; o.c = mix(rgb(241, 95, 6), rgb(252, 119, 12), smooth(.30f, .62f, big)); o.c = mix(o.c, rgb(252, 136, 24), .45f * smooth(.52f, .74f, mid)); o.c = mix(o.c, rgb(226, 74, 4), .40f * smooth(.48f, .30f, mid));
  float stem = std::hypot(p.x, p.z); if (p.y > .7f) o.c = mix(o.c, rgb(176, 150, 34), .42f * smooth(.075f, .025f, stem + .05f * (mid - .5f))); // still green around the stem
  o.c = o.c * (1 - .38f * pit.near) * (.94f + .12f * fine); o.height = pit.height * 1.10f + .00010f * (fine - .5f) + .00004f * (grain - .5f) + .0009f * (noise(p * 48.f) - .5f) + .0004f * (noise(p * 95.f) - .5f); o.rough = .33f + .14f * pit.near + .10f * (mid - .5f);
  // A few thin scars from branches in the wind, and small dark pits
  float scar = smooth(.84f, .97f, lines(p * 9.f + V{noise(p * 34.f), noise(p * 34.f + V{4, 4, 4}), noise(p * 34.f + V{8, 1, 4})} * .9f)) * smooth(.60f, .70f, clouds(p * 3.6f + V{31, 7, 3}, 2)) * smooth(.36f, .62f, noise(p * 150.f) * .5f + noise(p * 60.f) * .5f);
  o.c = mix(o.c, mix(rgb(196, 128, 60), rgb(168, 96, 40), fine), .42f * scar); o.rough = mix(o.rough, .65f, scar); o.height += .00020f * scar * (.4f + fine);
  float speck = pit.dead * smooth(.50f, .64f, clouds(p * 6.f + V{9, 9, 3}, 2)); o.c = mix(o.c, rgb(150, 66, 16), .6f * speck);
  float fold = smooth(.55f, .15f, open); o.c = mix(o.c, rgb(196, 62, 6), .55f * fold); return o;
}
int main(int, char** a) {
  std::string D = a[1]; int n = atoi(a[2]); auto P = load<float>((D + "/full-p.bin").c_str()), UV = load<float>((D + "/full-uv.bin").c_str()); auto I = load<int>((D + "/full-i.bin").c_str()); struct Corner { float p[3], n[3], uv[2]; uint8_t b[16]; }; auto C = load<Corner>((D + "/full.bin").c_str()); plantPores(P, I); printf("%zu pores\n", pores.size());
  std::vector<int> owner(size_t(n) * n, -1); std::vector<float> bary(size_t(n) * n * 2);
  for (int t = 0; t < int(I.size() / 3); t++) { float x[3], y[3]; for (int k = 0; k < 3; k++) { x[k] = UV[2 * I[3 * t + k]] * n; y[k] = UV[2 * I[3 * t + k] + 1] * n; } float area = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]); if (std::fabs(area) < 1e-9f) continue; const float edge = 1.0f; int x0 = max(0, int(min(x[0], min(x[1], x[2])) - 1)), x1 = min(n - 1, int(max(x[0], max(x[1], x[2])) + 1)), y0 = max(0, int(min(y[0], min(y[1], y[2])) - 1)), y1 = min(n - 1, int(max(y[0], max(y[1], y[2])) + 1));
    for (int j = y0; j <= y1; j++) for (int i = x0; i <= x1; i++) { float px = i + .5f, py = j + .5f, u = ((px - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (py - y[0])) / area, v = ((x[1] - x[0]) * (py - y[0]) - (px - x[0]) * (y[1] - y[0])) / area, w = 1 - u - v; bool in = u >= 0 && v >= 0 && w >= 0; size_t q = size_t(j) * n + i; if (!in) { float s = edge / std::sqrt(std::fabs(area)); if (owner[q] >= 0 || u < -s || v < -s || w < -s) continue; } owner[q] = t; bary[2 * q] = clamp(u); bary[2 * q + 1] = clamp(v); } }
  std::vector<uint8_t> color(size_t(n) * n * 3), form(color.size(), 128), more(color.size()); auto to8 = [](float x) { return uint8_t(std::lround(clamp(x) * 255)); }; auto srgb = [&](float x) { x = clamp(x); return to8(x <= .0031308f ? 12.92f * x : 1.055f * std::pow(x, 1 / 2.4f) - .055f); };
  std::vector<uint8_t> done(size_t(n) * n);
  each(n, [&](int j) { for (int i = 0; i < n; i++) { size_t q = size_t(j) * n + i; int t = owner[q]; if (t < 0) continue; const Corner &A = C[I[3 * t]], &B = C[I[3 * t + 1]], &E = C[I[3 * t + 2]]; float u = bary[2 * q], v = bary[2 * q + 1], w = 1 - u - v; V p{A.p[0] * w + B.p[0] * u + E.p[0] * v, A.p[1] * w + B.p[1] * u + E.p[1] * v, A.p[2] * w + B.p[2] * u + E.p[2] * v}, N = unit(V{A.n[0] * w + B.n[0] * u + E.n[0] * v, A.n[1] * w + B.n[1] * u + E.n[1] * v, A.n[2] * w + B.n[2] * u + E.n[2] * v});
    auto f = [&](V x) { return full(x); }; for (int r = 0; r < 2; r++) p = p - N * clamp(f(p), -.002f, .002f); V G = slope(f, p, .0007f); if (dot(G, N) < .25f) G = unit(G + N * 1.2f);
    float open = 1; for (int s = 1; s < 6; s++) { float r = .0045f * s * s; float d = full(p + G * r); open = min(open, .15f + d / r); } open = clamp(open);
    float under = smooth(.0050f, .0080f, -outer(p)); Look o = peel(p, open);
    V T = unit(cross(G, std::fabs(G.y) < .9f ? V{0, 1, 0} : V{1, 0, 0})), S = cross(G, T); float e = .00045f; auto h = [&](V x) { return peel(x, open).height; }; float du = (h(p + T * e) - h(p - T * e)) / (2 * e), dv = (h(p + S * e) - h(p - S * e)) / (2 * e), keep = 1 - under; V M = unit(G - T * du * keep - S * dv * keep); if (dot(M, N) < .3f) M = unit(M + N * .5f);
    V tilt = M * (1 / dot(M, N)) - N; color[3 * q] = srgb(o.c.r); color[3 * q + 1] = srgb(o.c.g); color[3 * q + 2] = srgb(o.c.b); form[3 * q] = to8(.5f + tilt.x * .5f / 1.4f); form[3 * q + 1] = to8(.5f + tilt.y * .5f / 1.4f); form[3 * q + 2] = to8(.5f + tilt.z * .5f / 1.4f); more[3 * q] = to8(open); more[3 * q + 1] = to8(o.rough); more[3 * q + 2] = to8(under); done[q] = 1; } });
  for (int r = 0; r < 10; r++) { auto was = done; auto c0 = color, f0 = form, m0 = more; each(n, [&](int j) { for (int i = 0; i < n; i++) { size_t q = size_t(j) * n + i; if (was[q]) continue; for (auto [dx, dy] : {std::pair{1, 0}, {-1, 0}, {0, 1}, {0, -1}, {1, 1}, {-1, -1}, {1, -1}, {-1, 1}}) { int x = i + dx, y = j + dy; if (x < 0 || y < 0 || x >= n || y >= n) continue; size_t s = size_t(y) * n + x; if (!was[s]) continue; for (int k = 0; k < 3; k++) { color[3 * q + k] = c0[3 * s + k]; form[3 * q + k] = f0[3 * s + k]; more[3 * q + k] = m0[3 * s + k]; } done[q] = 1; break; } } }); }
  { // the ball's peel once more, rolled out flat, for the ribbon it comes off in: turn from left to right, stem to navel from top to bottom
    int w = 2048, h = 1024; std::vector<uint8_t> flat(size_t(w) * h * 4); each(h, [&](int j) { for (int i = 0; i < w; i++) { float turn = (i + .5f) / w * 6.2831853f, down = (j + .5f) / h * 3.14159265f; V u{std::sin(down) * std::sin(turn), std::cos(down), std::sin(down) * std::cos(turn)}, p = middle; float r = .20f; for (int k = 0; k < 40; k++) { p = middle + u * r; float d = ball(p); r -= d * .9f; if (std::fabs(d) < .0003f) break; } Look o = peel(p, 1); size_t q = 4 * (size_t(j) * w + i); flat[q] = srgb(o.c.r); flat[q + 1] = srgb(o.c.g); flat[q + 2] = srgb(o.c.b); flat[q + 3] = to8(.6f + o.height / .008f); } }); savePng((D + "/wrap.png").c_str(), w, h, 4, flat.data());
  }
  savePng((D + "/color.png").c_str(), n, n, 3, color.data()); savePng((D + "/form.png").c_str(), n, n, 3, form.data()); savePng((D + "/more.png").c_str(), n, n, 3, more.data());
}
