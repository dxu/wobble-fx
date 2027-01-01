// Turns the shape into triangles: ./mesh STEP OUT_POINTS OUT_TRIANGLES
// Surface nets: one point per grid cell that the skin passes through, pulled onto the skin.
#include "shape.hpp"
template <class F> void net(F f, V lo, V hi, float h, std::vector<float>& P, std::vector<int>& I) {
  int nx = int((hi.x - lo.x) / h) + 2, ny = int((hi.y - lo.y) / h) + 2, nz = int((hi.z - lo.z) / h) + 2; std::vector<float> g(size_t(nx) * ny * nz);
  auto at = [&](int i, int j, int k) { return size_t(k) * ny * nx + size_t(j) * nx + i; }; auto spot = [&](int i, int j, int k) { return V{lo.x + i * h, lo.y + j * h, lo.z + k * h}; };
  each(nz, [&](int k) { for (int j = 0; j < ny; j++) for (int i = 0; i < nx; i++) g[at(i, j, k)] = f(spot(i, j, k)); });
  std::vector<int> id(g.size(), -1); std::vector<V> pts;
  for (int k = 0; k + 1 < nz; k++) for (int j = 0; j + 1 < ny; j++) for (int i = 0; i + 1 < nx; i++) {
    V sum; int n = 0; auto edge = [&](int a, int b, int c, int d, int e, int l) { float u = g[at(a, b, c)], v = g[at(d, e, l)]; if ((u < 0) == (v < 0)) return; float t = u / (u - v); sum = sum + spot(a, b, c) + (spot(d, e, l) - spot(a, b, c)) * t; n++; };
    for (int a = 0; a < 2; a++) for (int b = 0; b < 2; b++) { edge(i, j + a, k + b, i + 1, j + a, k + b); edge(i + a, j, k + b, i + a, j + 1, k + b); edge(i + a, j + b, k, i + a, j + b, k + 1); }
    if (n) { id[at(i, j, k)] = int(pts.size()); pts.push_back(sum * (1.f / n)); }
  }
  each(int(pts.size()), [&](int i) { V p = pts[i], o = p; for (int r = 0; r < 3; r++) p = p - slope(f, p, h * .25f) * clamp(f(p), -h * .4f, h * .4f); if (len(p - o) < h) pts[i] = p; });
  int base = int(P.size() / 3); for (V p : pts) P.insert(P.end(), {p.x, p.y, p.z});
  auto quad = [&](int a, int b, int c, int d, bool flip) { if (min(min(a, b), min(c, d)) < 0) return; if (flip) std::swap(b, d); for (int v : {a, b, c, a, c, d}) I.push_back(base + v); };
  for (int k = 1; k + 1 < nz; k++) for (int j = 1; j + 1 < ny; j++) for (int i = 1; i + 1 < nx; i++) {
    bool in = g[at(i, j, k)] < 0;
    if (in != (g[at(i + 1, j, k)] < 0)) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !in);
    if (in != (g[at(i, j + 1, k)] < 0)) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !in);
    if (in != (g[at(i, j, k + 1)] < 0)) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !in);
  }
}
int main(int, char** a) {
  float h = atof(a[1]); std::vector<float> P; std::vector<int> I; net(full, {-.86f, -.02f, -.36f}, {.86f, .93f, .40f}, h, P, I); size_t body = P.size() / 3;
  // Throw away crumbs: pieces that hang in the air with only a few triangles
  std::vector<int> root(P.size() / 3); for (size_t i = 0; i < root.size(); i++) root[i] = int(i); auto find = [&](int i) { while (root[i] != i) i = root[i] = root[root[i]]; return i; };
  for (size_t t = 0; t < I.size(); t += 3) { root[find(I[t])] = find(I[t + 1]); root[find(I[t])] = find(I[t + 2]); }
  std::vector<int> size(root.size()), keep, id(root.size(), -1); std::vector<float> Q; for (size_t t = 0; t < I.size(); t += 3) size[find(I[t])]++;
  for (size_t t = 0; t < I.size(); t += 3) if (size[find(I[t])] > 2500) for (int k = 0; k < 3; k++) { int& n = id[I[t + k]]; if (n < 0) { n = int(Q.size() / 3); for (int c = 0; c < 3; c++) Q.push_back(P[3 * I[t + k] + c]); } keep.push_back(n); }
  P = Q; I = keep;
  printf("%zu points, %zu of them his body, %zu triangles\n", P.size() / 3, body, I.size() / 3); save(a[2], P); save(a[3], I);
}
