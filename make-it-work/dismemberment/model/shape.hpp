// The fruit monster's shape: how far is this point from his skin? Meters, negative inside.
// He stands on y = 0 in his resting pose and faces +z, so his own left is +x.
//
// outer() is the unbroken peel. full() also has the mouth and the eye sockets. The difference between them says how deep a point lies under
// the peel, and that decides whether it is zest, white pith or pulp.
#pragma once
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <string>
#include <thread>
#include <vector>
using std::max; using std::min;

struct V { float x = 0, y = 0, z = 0; };
inline V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
inline V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline V operator*(V a, float k) { return {a.x * k, a.y * k, a.z * k}; }
inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline float len(V a) { return std::sqrt(dot(a, a)); }
inline V unit(V a) { return a * (1 / max(len(a), 1e-9f)); }
inline V mirror(V a) { return {-a.x, a.y, a.z}; }
inline float clamp(float x, float a = 0, float b = 1) { return max(a, min(b, x)); }
inline float mix(float a, float b, float k) { return a + (b - a) * k; }
inline float smooth(float a, float b, float x) { float t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }
inline float bell(float x, float width) { return std::exp(-(x / width) * (x / width)); }
// Joins two shapes with a soft fillet. By Inigo Quilez: https://iquilezles.org/articles/smin/
inline float join(float a, float b, float k) { float h = max(k - std::fabs(a - b), 0.f) / k; return min(a, b) - h * h * k * .25f; }
inline float carve(float a, float b, float k) { return -join(-a, b, k); }

inline float hash(int x, int y, int z) {
  uint32_t h = uint32_t(x) * 374761393u + uint32_t(y) * 668265263u + uint32_t(z) * 2147483647u;
  h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16; h *= 2246822519u; h ^= h >> 13;
  return float(h & 0xffffff) / 16777215.f;
}
// Smooth noise from 0 to 1
inline float noise(V p) {
  float fx = std::floor(p.x), fy = std::floor(p.y), fz = std::floor(p.z);
  int i = int(fx), j = int(fy), k = int(fz);
  auto fade = [](float t) { return t * t * t * (t * (t * 6 - 15) + 10); };
  float u = fade(p.x - fx), v = fade(p.y - fy), w = fade(p.z - fz);
  auto row = [&](int b, int c) { return mix(hash(i, b, c), hash(i + 1, b, c), u); };
  return mix(mix(row(j, k), row(j + 1, k), v), mix(row(j, k + 1), row(j + 1, k + 1), v), w);
}
inline float clouds(V p, int octaves = 4) {
  float sum = 0, size = .5f, total = 0;
  for (int i = 0; i < octaves; i++) { sum += size * noise(p); total += size; size *= .5f; p = {p.y * 2.03f + 7.1f, p.z * 2.03f + 3.7f, p.x * 2.03f + 1.9f}; }
  return sum / total;
}
// Thin winding lines: 1 on a line, 0 away from it
inline float lines(V p) { return 1 - std::fabs(2 * noise(p) - 1); }

// ---- Bones ------------------------------------------------------------------
struct Bone { std::string name; int parent; V from, to; float r0, r1; };

const V middle{0, .600f, 0}, sizes{.300f, .284f, .293f};
struct Eye { V at; float r; };
const Eye eyes[2] = {{{.092f, .733f, .218f}, .074f}, {{-.087f, .719f, .233f}, .059f}};

// His left limbs. The right ones are the mirror image.
const V shoulder{.262f, .640f, .010f}, elbow{.452f, .556f, -.004f}, wrist{.628f, .446f, .040f};
const V hip{.118f, .368f, .000f}, knee{.136f, .214f, .024f}, ankle{.142f, .080f, -.012f}, toeBase{.150f, .030f, .078f};
struct Digit { V p[4]; float r0, r1; };
const Digit fingers[4] = {
  {{{.676f, .424f, .092f}, {.710f, .402f, .114f}, {.740f, .374f, .128f}, {.760f, .346f, .134f}}, .0285f, .0245f},
  {{{.694f, .398f, .054f}, {.734f, .370f, .064f}, {.766f, .338f, .070f}, {.786f, .306f, .072f}}, .0290f, .0250f},
  {{{.682f, .390f, .014f}, {.716f, .360f, .002f}, {.742f, .328f, -.006f}, {.756f, .298f, -.010f}}, .0280f, .0240f},
  {{{.634f, .430f, .084f}, {.642f, .408f, .120f}, {.654f, .384f, .148f}, {.668f, .358f, .164f}}, .0275f, .0245f},
};
const Digit toes[3] = {
  {{{.108f, .040f, .074f}, {.104f, .040f, .106f}, {.101f, .034f, .134f}, {.100f, .032f, .142f}}, .0335f, .0300f},
  {{{.150f, .042f, .084f}, {.151f, .042f, .118f}, {.152f, .035f, .150f}, {.152f, .033f, .158f}}, .0350f, .0310f},
  {{{.189f, .038f, .074f}, {.194f, .038f, .102f}, {.199f, .032f, .128f}, {.200f, .030f, .136f}}, .0325f, .0285f},
};

inline std::vector<Bone> genBones() {
  std::vector<Bone> b = {
    {"hips", -1, {0, .470f, 0}, {0, .560f, 0}, .25f, .29f}, {"belly", 0, {0, .560f, 0}, {0, .650f, 0}, .29f, .29f},
    {"top", 1, {0, .650f, 0}, {0, .870f, 0}, .29f, .12f}, {"jaw", 2, {0, .610f, .060f}, {0, .500f, .270f}, .05f, .05f},
    {"stem", 2, {0, .850f, 0}, {0, .905f, 0}, .012f, .012f}, {"leaf", 4, {0, .890f, 0}, {.10f, .960f, 0}, .012f, .012f},
    {"leftLid", 2, eyes[0].at, eyes[0].at + V{0, 0, .05f}, eyes[0].r, eyes[0].r}, {"rightLid", 2, eyes[1].at, eyes[1].at + V{0, 0, .05f}, eyes[1].r, eyes[1].r}};
  for (int side = 0; side < 2; side++) {
    std::string s = side ? "right" : "left"; auto at = [&](V p) { return side ? mirror(p) : p; };
    auto add = [&](std::string n, int parent, V a, V c, float r0, float r1) { b.push_back({s + n, parent, at(a), at(c), r0, r1}); return int(b.size()) - 1; };
    int upper = add("Upper", 2, shoulder, elbow, .055f, .052f), fore = add("Fore", upper, elbow, wrist, .053f, .054f), hand = add("Hand", fore, wrist, fingers[1].p[0], .054f, .052f);
    const char* names[4] = {"Point", "Middle", "Small", "Thumb"};
    for (int f = 0; f < 4; f++) { int up = hand; for (int i = 0; i < 3; i++) up = add(names[f] + std::to_string(i + 1), up, fingers[f].p[i], fingers[f].p[i + 1], mix(fingers[f].r0, fingers[f].r1, i / 3.f), mix(fingers[f].r0, fingers[f].r1, (i + 1) / 3.f)); }
    int thigh = add("Thigh", 0, hip, knee, .067f, .062f), shin = add("Shin", thigh, knee, ankle, .062f, .062f), foot = add("Foot", shin, ankle, toeBase, .058f, .046f);
    const char* t[3] = {"BigToe", "LongToe", "SmallToe"};
    for (int f = 0; f < 3; f++) add(t[f], foot, toes[f].p[0], toes[f].p[2], toes[f].r0, toes[f].r1);
  }
  return b;
}

// ---- Parts ------------------------------------------------------------------
struct Along { float d, t; };
inline Along capsule(V p, V a, V b, float ra, float rb) { V u = b - a, w = p - a; float t = clamp(dot(w, u) / dot(u, u)); return {len(w - u * t) - mix(ra, rb, t), t}; }

// The ball. No real orange is a perfect one: it sags a little, and the stem sits in a dimple with folds.
inline float ball(V p) {
  V q = p - middle; float sag = 1 + .022f * smooth(.10f, -.20f, q.y); q.x /= sag; q.z /= sag;
  V a{q.x / sizes.x, q.y / sizes.y, q.z / sizes.z}, b{a.x / sizes.x, a.y / sizes.y, a.z / sizes.z};
  float k = len(a) + 1e-6f, d = k * (k - 1) / (len(b) + 1e-6f);
  if (d > .12f) return d;
  d -= .0070f * (noise(p * 5.2f + V{3, 1, 7}) - .5f) + .0024f * (noise(p * 11.f) - .5f);
  float r = std::hypot(q.x, q.z), turn = std::atan2(q.x, q.z);
  if (q.y > 0) d += .025f * bell(r, .040f) - .0034f * std::cos(9 * turn + 1.6f * std::sin(2 * turn + .7f)) * bell(r - .052f, .030f);
  else d += .013f * bell(r, .036f) - .0025f * std::cos(8 * turn) * bell(r - .05f, .03f);
  return d;
}

// The mouth is a wide slot, bent into a wobbly frown. Behind the lips it opens into a hollow.
inline float mouthLine(float x) { return .624f - 1.25f * x * x + .13f * x; }
inline float mouth(V p) {
  float inside = smooth(.266f, .215f, p.z + .75f * p.x * p.x), W = mix(.112f, .128f, inside), H = mix(.0315f, .052f, inside), dy = p.y - mouthLine(p.x);
  return max((std::hypot(p.x / W, dy / H) - 1) * H, .120f - p.z);
}

inline float faceForms(float d, V p) {
  if (p.z < 0) return d;
  float on = smooth(0, .13f, p.z), flat = d;
  // One heavy brow and one lifted, and a cheek on each side
  d = join(d, capsule(p, {.030f, .805f, .222f}, {.142f, .812f, .168f}, .025f, .014f).d, .058f);
  d = join(d, capsule(p, {-.030f, .777f, .248f}, {-.134f, .791f, .194f}, .023f, .013f).d, .058f);
  d = join(d, capsule(p, {.160f, .626f, .212f}, {.168f, .634f, .202f}, .050f, .050f).d, .06f);
  d = join(d, capsule(p, {-.156f, .634f, .214f}, {-.164f, .642f, .204f}, .046f, .046f).d, .06f);
  d = join(d, capsule(p, {-.040f, .505f, .250f}, {.046f, .507f, .250f}, .030f, .030f).d, .06f); // a small chin
  d += .0042f * bell(p.x - .004f - .16f * (p.y - .79f), .0060f) * bell(p.y - .788f, .020f) * on; // the crease between his brows
  for (const Eye& e : eyes) d -= .0085f * bell(len(p - e.at) - e.r * .98f, .017f); // soft rims around the eyes
  float gap = mouth(p); d -= .0105f * bell(gap - .006f, .015f) * smooth(.10f, .20f, p.z);
  return flat + (d - flat) * on;
}

inline float digit(V p, const Digit& f) {
  float d = 1e9f;
  for (int i = 0; i < 3; i++) d = join(d, capsule(p, f.p[i], f.p[i + 1], mix(f.r0, f.r1, i / 3.f), mix(f.r0, f.r1, (i + 1) / 3.f)).d, .010f);
  for (int i = 1; i < 3; i++) { V u = unit(f.p[i + 1] - f.p[i - 1]); d += .0007f * bell(dot(p - f.p[i], u), .0045f) * bell(len(p - f.p[i]), f.r0 * 1.6f); } // a crease at each joint
  return d;
}

struct Limb { float d, s, r; V o, u; }; // distance, meters from its start, thickness, axis
// Follows a limb smoothly around its middle joint
inline Limb axis(V p, float d, V a, V b, V c, float r0, float r1) {
  V u = unit(b - a), w = unit(c - b), m = unit(u + w); float k = smooth(-.05f, .05f, dot(p - b, m)); V t = unit(u * (1 - k) + w * k), o = b + t * dot(p - b, t);
  return {d, len(b - a) + mix(dot(p - b, u), dot(p - b, w), k), mix(r0, r1, k), o, t};
}
inline Limb arm(V p) {
  float d = join(capsule(p, shoulder, elbow, .055f, .0515f).d, capsule(p, elbow, wrist, .0525f, .0545f).d, .020f); V u = unit(wrist - shoulder);
  d += .0016f * bell(dot(p - elbow, u), .0075f) * bell(len(p - elbow), .08f) * smooth(-.02f, .03f, p.z + .01f) + .0011f * bell(dot(p - wrist, unit(wrist - elbow)) - .004f, .0055f) * bell(len(p - wrist), .08f);
  return axis(p, d, shoulder, elbow, wrist, .053f, .053f);
}
inline float hand(V p) {
  V o = (wrist + fingers[1].p[0]) * .5f + V{.010f, .000f, .012f}, u = unit(fingers[1].p[0] - wrist), side = unit(V{.10f, .10f, 1}), n = cross(u, side), q = p - o;
  float x = dot(q, u), y = dot(q, side), z = dot(q, n), d = (len({x / .062f, y / .066f, z / .046f}) - 1) * .046f;
  if (d > .16f) return d;
  for (const Digit& f : fingers) d = join(d, digit(p, f), .014f);
  return d;
}
inline Limb leg(V p) {
  float d = join(capsule(p, hip, knee, .068f, .061f).d, capsule(p, knee, ankle, .062f, .061f).d, .024f); V u = unit(ankle - hip);
  d += .0014f * bell(dot(p - knee, u), .0080f) * bell(len(p - knee), .09f) + .0014f * bell(dot(p - ankle, u) + .006f, .0080f) * bell(len(p - ankle), .08f);
  return axis(p, d, hip, knee, ankle, .064f, .060f);
}
inline float foot(V p) {
  V q = p - V{.148f, .042f, .036f}; float d = (len({q.x / .067f, q.y / .049f, q.z / .094f}) - 1) * .047f;
  if (d > .16f) return d;
  for (const Digit& t : toes) d = join(d, digit(p, t), .016f);
  return -join(-d, p.y - .003f, .012f); // a flat sole
}

inline float outer(V p) {
  V m{std::fabs(p.x), p.y, p.z}; float d = faceForms(ball(p), p), lone = d;
  float a = join(arm(m).d, hand(m), .030f), l = join(leg(m).d, foot(m), .034f);
  d = join(d, a, .030f); d = join(d, l, .030f);
  d += .0032f * (bell(lone - a, .0075f) + bell(lone - l, .0085f)) * smooth(.05f, .01f, std::fabs(d)); // the peel folds where a limb comes out of the ball
  return d;
}
inline float full(V p) {
  float d = outer(p); if (d > .03f || p.z <= 0) return d;
  for (const Eye& e : eyes) d = carve(d, len(p - e.at) - e.r - .0015f, .012f);
  return p.z > .05f ? carve(d, mouth(p), .013f) : d;
}

template <class F> V slope(F f, V p, float e) {
  return unit(V{f(p + V{e, 0, 0}) - f(p - V{e, 0, 0}), f(p + V{0, e, 0}) - f(p - V{0, e, 0}), f(p + V{0, 0, e}) - f(p - V{0, 0, e})});
}
template <class F> void each(int n, F f) { // on every core
  int cores = max(1u, std::thread::hardware_concurrency()); std::vector<std::thread> pool; std::atomic<int> next{0};
  for (int c = 0; c < cores; c++) pool.emplace_back([&] { for (int i; (i = next++) < n;) f(i); });
  for (auto& t : pool) t.join();
}
template <class T> void save(const char* path, const std::vector<T>& v) { FILE* f = fopen(path, "wb"); fwrite(v.data(), sizeof(T), v.size(), f); fclose(f); }
template <class T> std::vector<T> load(const char* path) { FILE* f = fopen(path, "rb"); if (!f) { perror(path); exit(1); } fseek(f, 0, SEEK_END); std::vector<T> v(ftell(f) / sizeof(T)); rewind(f); fread(v.data(), sizeof(T), v.size(), f); fclose(f); return v; }
