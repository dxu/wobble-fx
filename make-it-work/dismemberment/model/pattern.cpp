// Which piece of the sewing pattern each triangle belongs to: ./pattern POINTS TRIANGLES BODY_POINTS OUT
// The ball is cut like a cube, arms and legs into a front and a back, hands like a glove.
#include "shape.hpp"
int main(int, char** a) {
  auto P = load<float>(a[1]); auto I = load<int>(a[2]); int n = int(I.size() / 3); std::vector<int> label(n);
  V palmUp = unit(cross(unit(fingers[1].p[0] - wrist), unit(V{.10f, .10f, 1})));
  each(n, [&](int t) {
    V q[3]; for (int k = 0; k < 3; k++) { int i = I[3 * t + k]; q[k] = {P[3 * i], P[3 * i + 1], P[3 * i + 2]}; } V p = (q[0] + q[1] + q[2]) * (1 / 3.f), N = unit(cross(q[1] - q[0], q[2] - q[0]));
    auto way = [](V v) { float x = std::fabs(v.x), y = std::fabs(v.y), z = std::fabs(v.z); return x > y && x > z ? (v.x > 0 ? 0 : 1) : y > z ? (v.y > 0 ? 2 : 3) : (v.z > 0 ? 4 : 5); };
    if (p.z > 0 && outer(p) < -.006f) { bool eye = false; for (auto& e : eyes) eye |= len(p - e.at) < e.r + .013f; if (eye || mouth(p) < .008f) { label[t] = 40 + 6 * eye + way(N); return; } }
    int side = p.x < 0; V m{std::fabs(p.x), p.y, p.z}, k{side ? -N.x : N.x, N.y, N.z}; float A = min(arm(m).d, hand(m)), L = min(leg(m).d, foot(m)), B = ball(p);
    if (A < B - .004f && A < L) label[t] = dot(m - wrist, unit(wrist - elbow)) > -.004f ? 20 + 2 * side + (dot(k, palmUp) > 0) : 10 + 2 * side + (k.z > 0);
    else if (L < B - .004f) label[t] = p.y < .060f ? 34 + 2 * side + (N.y > -.3f) : 30 + 2 * side + (k.z > 0);
    else { V d = p - middle; label[t] = way({d.x / sizes.x * 1.02f, d.y / sizes.y, d.z / sizes.z}); }
  });
  save(a[4], label);
}
