// Binds the mesh to the bones: ./skin FOLDER full|phone  -> NAME.bin and bones.json
// One record per corner: position, normal, sheet position (floats), 4 bones, 4 weights (bytes), how far along
// its limb it sits (float: 1 at the elbow or knee, 2 at the wrist or ankle), which limb, which digit (bytes).
#include "shape.hpp"
int main(int, char** a) {
  std::string D = a[1], n = a[2]; auto P = load<float>((D + "/" + n + "-p.bin").c_str()), UV = load<float>((D + "/" + n + "-uv.bin").c_str()); auto I = load<int>((D + "/" + n + "-i.bin").c_str()); auto bones = genBones(); int count = int(P.size() / 3);
  struct Corner { float p[3], n[3], uv[2]; uint8_t bone[4], weight[4]; float along; uint8_t limb, digit, none[2]; }; std::vector<Corner> out(count);
  each(count, [&](int i) {
    V p{P[3 * i], P[3 * i + 1], P[3 * i + 2]};
    V N = slope(full, p, .0024f); std::vector<std::pair<float, int>> w;
    {
      float trunk = ball(p), best = trunk; std::vector<float> d(bones.size(), 1e9f);
      for (size_t b = 8; b < bones.size(); b++) { d[b] = capsule(p, bones[b].from, bones[b].to, bones[b].r0, bones[b].r1).d; best = min(best, d[b]); }
      auto share = [&](float x) { return std::exp(-max(0.f, x - best) / .011f); };
      for (size_t b = 8; b < bones.size(); b++) if (d[b] < best + .06f) w.push_back({share(d[b]), int(b)});
      float t = share(trunk), low = smooth(.58f, .46f, p.y), top = smooth(.55f, .69f, p.y), jaw = 0;
      if (p.z > .02f) { float line = mouthLine(p.x), under = smooth(.004f, -.016f, p.y - line); jaw = under * smooth(.44f, .54f, p.y) * smooth(.175f, .095f, std::fabs(p.x)) * smooth(.05f, .18f, p.z); }
      w.push_back({t * jaw, 3}); t *= 1 - jaw; w.push_back({t * low, 0}); w.push_back({t * (1 - low) * (1 - top), 1}); w.push_back({t * (1 - low) * top, 2});
    }
    std::sort(w.begin(), w.end(), [](auto& x, auto& y) { return x.first > y.first; }); w.resize(4, {0.f, 0}); float sum = w[0].first + w[1].first + w[2].first + w[3].first;
    Corner c{{p.x, p.y, p.z}, {N.x, N.y, N.z}, {UV[2 * i], UV[2 * i + 1]}, {}, {}, 0, 0, 0, {}}; int left = 255; for (int k = 3; k > 0; k--) { c.weight[k] = uint8_t(std::lround(w[k].first / sum * 255)); left -= c.weight[k]; } c.weight[0] = uint8_t(max(0, left)); for (int k = 0; k < 4; k++) c.bone[k] = uint8_t(w[k].second);
    int b = c.bone[0]; if (b >= 8) { // 21 bones a side: 3 for the arm, 12 for fingers, 3 for the leg, 3 for toes
      int side = (b - 8) / 21, k = (b - 8) % 21; const Bone& q = bones[b]; float t = clamp(dot(p - q.from, q.to - q.from) / dot(q.to - q.from, q.to - q.from), -.3f, 1.3f); c.limb = uint8_t(1 + side + (k >= 15 ? 2 : 0));
      if (k < 3) c.along = k + t; else if (k < 15) { c.along = 3 + (k - 3) % 3 + t; c.digit = uint8_t(1 + side * 4 + (k - 3) / 3); } else if (k < 18) c.along = k - 15 + t; else c.along = 3 + t;
    }
    out[i] = c;
  });
  save((D + "/" + n + ".bin").c_str(), out); std::vector<uint16_t> S(I.begin(), I.end()); save((D + "/" + n + "-index.bin").c_str(), S);
  FILE* f = fopen((D + "/bones.json").c_str(), "w"); fprintf(f, "[\n"); for (size_t b = 0; b < bones.size(); b++) { auto& q = bones[b]; fprintf(f, "{\"name\":\"%s\",\"parent\":%d,\"from\":[%.4f,%.4f,%.4f],\"to\":[%.4f,%.4f,%.4f],\"r\":[%.4f,%.4f]}%s\n", q.name.c_str(), q.parent, q.from.x, q.from.y, q.from.z, q.to.x, q.to.y, q.to.z, q.r0, q.r1, b + 1 < bones.size() ? "," : ""); } fprintf(f, "]\n"); fclose(f);
  printf("%s: %d corners, %zu triangles, %zu bones\n", n.c_str(), count, I.size() / 3, bones.size());
}
