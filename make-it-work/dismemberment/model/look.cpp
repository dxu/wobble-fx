// A quick clay picture of the shape while sculpting: ./look OUT.png SIZE YAW PITCH HEIGHT TALL
#include "shape.hpp"
#include "png.hpp"
int main(int, char** a) {
  int n = atoi(a[2]); float yaw = atof(a[3]) * .0174533f, pitch = atof(a[4]) * .0174533f, tall = atof(a[6]); int w = n * 5 / 4; std::vector<uint8_t> px(w * n * 3);
  V back{std::sin(yaw) * std::cos(pitch), std::sin(pitch), std::cos(yaw) * std::cos(pitch)}, right = unit(cross({0, 1, 0}, back)), up = cross(back, right), aim{a[7] ? float(atof(a[7])) : 0.f, float(atof(a[5])), 0};
  auto f = [](V p) { float d = full(p); for (int i = 0; i < 2; i++) { d = min(d, len(p - eyes[i].at) - eyes[i].r); } return d; };
  each(n, [&](int y) { for (int x = 0; x < w; x++) {
    float u = (x + .5f - w * .5f) / n * tall, v = (n * .5f - y - .5f) / n * tall; V eye = aim + back * 4.f, go = unit(right * u + up * v - back * 4.f), p; float t = 3.0f; bool hit = false;
    for (int i = 0; i < 160 && t < 5; i++) { p = eye + go * t; float d = f(p); if (d < .0004f) { hit = true; break; } t += min(d * .75f, .1f); }
    float s = .13f; if (hit) { V N = slope(f, p, .0008f), key = unit(right * -.55f + up * .75f + back * .7f), rim = unit(right * .8f + up * .3f - back * .5f); float ao = 1; for (int i = 1; i < 6; i++) { float r = .012f * i * i * .5f; ao = min(ao, .25f + f(p + N * r) / r); } ao = clamp(ao);
      float lit = max(0.f, dot(N, key)), q = .004f; for (int i = 0; i < 40 && q < .5f; i++) { float d = f(p + N * .002f + key * q); if (d < .0006f) { lit = 0; break; } q += max(d, .004f); }
      bool ball = false; for (auto& e : eyes) if (std::fabs(len(p - e.at) - e.r) < .001f) ball = true; s = (ball ? .9f : .55f) * (lit * .95f + .22f * ao) + .25f * max(0.f, dot(N, rim)) * ao; }
    uint8_t c = uint8_t(255 * std::pow(clamp(s), 1 / 2.2f)); px[3 * (y * w + x)] = px[3 * (y * w + x) + 1] = px[3 * (y * w + x) + 2] = c; } });
  savePng(a[1], w, n, 3, px.data());
}
