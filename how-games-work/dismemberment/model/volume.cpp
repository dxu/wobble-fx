// How deep every point lies under the peel, as a small 3D picture: ./volume OUT STEP
// One byte for each point: 0 is 10 mm outside, 255 is 54 mm inside.
#include "shape.hpp"
int main(int, char** a) {
  float h = atof(a[2]); V lo{-.85f, -.02f, -.34f}, hi{.85f, .93f, .36f}; int nx = int((hi.x - lo.x) / h) + 1, ny = int((hi.y - lo.y) / h) + 1, nz = int((hi.z - lo.z) / h) + 1; std::vector<uint8_t> v(size_t(nx) * ny * nz);
  each(nz, [&](int k) { for (int j = 0; j < ny; j++) for (int i = 0; i < nx; i++) v[(size_t(k) * ny + j) * nx + i] = uint8_t(std::lround(clamp((.010f - outer({lo.x + i * h, lo.y + j * h, lo.z + k * h})) / .064f) * 255)); });
  save(a[1], v); printf("{\"size\":[%d,%d,%d],\"low\":[%g,%g,%g],\"step\":%g}\n", nx, ny, nz, lo.x, lo.y, lo.z, h);
}
