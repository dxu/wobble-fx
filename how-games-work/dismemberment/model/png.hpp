// Writes a PNG without compressing it
#pragma once
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <vector>
inline void savePng(const char* path, int w, int h, int channels, const uint8_t* px, int bits = 8) {
  static uint32_t table[256]; if (!table[1]) for (uint32_t i = 0; i < 256; i++) { uint32_t c = i; for (int k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320u ^ (c >> 1) : c >> 1; table[i] = c; }
  FILE* f = fopen(path, "wb"); auto be = [](uint8_t* o, uint32_t v) { o[0] = v >> 24; o[1] = v >> 16; o[2] = v >> 8; o[3] = v; };
  auto chunk = [&](const char* type, const std::vector<uint8_t>& d) { uint8_t b[8]; be(b, uint32_t(d.size())); memcpy(b + 4, type, 4); fwrite(b, 1, 8, f); fwrite(d.data(), 1, d.size(), f); uint32_t c = ~0u; for (int i = 4; i < 8; i++) c = table[(c ^ b[i]) & 255] ^ (c >> 8); for (uint8_t v : d) c = table[(c ^ v) & 255] ^ (c >> 8); be(b, ~c); fwrite(b, 1, 4, f); };
  const uint8_t magic[8] = {137, 80, 78, 71, 13, 10, 26, 10}; fwrite(magic, 1, 8, f); std::vector<uint8_t> head(13); be(&head[0], w); be(&head[4], h); head[8] = bits; head[9] = channels == 1 ? 0 : channels == 3 ? 2 : 6; chunk("IHDR", head);
  size_t row = size_t(w) * channels * bits / 8 + 1; std::vector<uint8_t> raw(row * h), z{0x78, 1}; for (int y = 0; y < h; y++) { raw[row * y] = 0; memcpy(&raw[row * y + 1], px + (row - 1) * y, row - 1); }
  uint32_t s1 = 1, s2 = 0; for (size_t i = 0; i < raw.size();) { size_t e = i + 5552 < raw.size() ? i + 5552 : raw.size(); for (; i < e; i++) { s1 += raw[i]; s2 += s1; } s1 %= 65521; s2 %= 65521; }
  for (size_t i = 0; i < raw.size(); i += 65535) { size_t n = raw.size() - i < 65535 ? raw.size() - i : 65535; z.push_back(i + n == raw.size()); z.push_back(n & 255); z.push_back(n >> 8); z.push_back(~n & 255); z.push_back((~n >> 8) & 255); z.insert(z.end(), raw.begin() + i, raw.begin() + i + n); }
  uint8_t tail[4]; be(tail, (s2 << 16) | s1); z.insert(z.end(), tail, tail + 4); chunk("IDAT", z); chunk("IEND", {}); fclose(f);
}
