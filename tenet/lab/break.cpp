// break.cpp — find a film of a billiard break and a break run backward in one box: a cue ball scatters a rack of red balls, while blue ones gather to a rack, stop, and send their cue ball off.
//
//   g++ -std=gnu++17 -O3 -march=native -o /tmp/break tenet/lab/break.cpp -lquadmath          (GCC on an Intel chip: the last steps are in 33 digits)
//   /tmp/break --seed 1 --secs 60 --hits 6 --out film.json      then   node tenet/lab/judge.mjs film.json
//
// The film is the same when it is turned half round, played backward and has its colours changed over: blue i at t is −(red i at T − t). So only the red balls are worked out.
// They are an ordinary break: all at rest but the cue ball, and no two racks alike, for each ball stands a hair off its place (`off`). What a hair does grows with every knock, so
// that the offsets steer all that comes later: they are shaken (Metropolis) until no red ball runs through a blue one.
//
// Where a red and a blue ball are to knock together, both their pasts and futures are bound. The laws of momentum and energy then ask one thing: that the red one as it comes and the
// blue one as it goes would just graze each other. One offset is tuned until they do (Newton), and after that the knock may be as hard as one likes. That is the same as a kick
// for red i at t and for red j at T − t, along the line between the two.
#include <quadmath.h>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <map>
#include <random>
#include <string>
#include <vector>
using std::vector;
typedef __float128 Q;
inline double root(double a) { return std::sqrt(a); } inline Q root(Q a) { return sqrtq(a); }
inline double sine(double a) { return std::sin(a); } inline Q sine(Q a) { return sinq(a); }
inline double cosine(double a) { return std::cos(a); } inline Q cosine(Q a) { return cosq(a); }
inline double size(double a) { return std::fabs(a); } inline Q size(Q a) { return fabsq(a); }

const int N = 16; // the cue ball is the last
const double T = 6, A = 1, B = 0.575;
double r = 0.028, V = 1.1, home = 0.56, from = 0.25; // radius, the cue ball's speed, how far the rack's middle is from the box's, and where the cue ball starts

template <class R> struct Hit { int i, j; R t, a, k; int tune; }; // red i meets blue j at t; a: the way from blue to red; k: how hard; tune: the offset that is its own
template <class R> struct Piece { R t, x, y, u, w; };
template <class R> struct Film {
  vector<R> off; vector<Hit<R>> hits; // 2 N offsets
  vector<Piece<R>> way[N]; int knocks = 0; R ex[N], ey[N], eu[N], ew[N]; bool fine = true;
  void start(R *x, R *y, R *u, R *w) const {
    const double pitch = 2.05 * r, across = pitch * std::sqrt(3.0) / 2; int k = 0;
    for (int c = 0; c < 5; c++) for (int j = 0; j < 5 - c; j++, k++) { x[k] = R(-home - 2 * across + c * across); y[k] = R((j - (4 - c) / 2.0) * pitch); u[k] = w[k] = 0; }
    x[15] = R(from); y[15] = 0; u[15] = R(-V); w[15] = 0; for (int i = 0; i < N; i++) { x[i] += off[2 * i]; y[i] += off[2 * i + 1]; }
  }
  void run() {
    R x[N], y[N], u[N], w[N], at[N], when[N], now = 0; int whom[N]; const R a = R(A) - R(r), b = R(B) - R(r), D2 = R(4) * R(r) * R(r), far = 1e9; start(x, y, u, w); knocks = 0; fine = true;
    struct Kick { R t; int i; R u, w; }; vector<Kick> kicks; for (auto &h : hits) { const R c = cosine(h.a) * h.k, s = sine(h.a) * h.k; kicks.push_back({h.t, h.i, c, s}); kicks.push_back({R(T) - h.t, h.j, c, s}); } std::sort(kicks.begin(), kicks.end(), [](const Kick &p, const Kick &q) { return p.t < q.t; }); size_t next = 0;
    for (int i = 0; i < N; i++) { at[i] = 0; way[i].clear(); way[i].push_back({0, x[i], y[i], u[i], w[i]}); }
    auto pair = [&](int i, int j) { R p = now - at[i], q = now - at[j], X = x[i] + u[i] * p - x[j] - u[j] * q, Y = y[i] + w[i] * p - y[j] - w[j] * q, U = u[i] - u[j], W = w[i] - w[j], k = X * U + Y * W; if (!(k < 0)) return far; R c = X * X + Y * Y - D2, z = k * k - (U * U + W * W) * c; if (!(z > 0)) return far; R h = c / (root(z) - k); return h > 0 ? now + h : now; };
    auto look = [&](int i) {
      when[i] = far; whom[i] = i; R t = u[i] > 0 ? at[i] + (a - x[i]) / u[i] : u[i] < 0 ? at[i] + (-a - x[i]) / u[i] : far; if (t < when[i]) { when[i] = t; whom[i] = -1; } t = w[i] > 0 ? at[i] + (b - y[i]) / w[i] : w[i] < 0 ? at[i] + (-b - y[i]) / w[i] : far; if (t < when[i]) { when[i] = t; whom[i] = -2; }
      for (int j = 0; j < N; j++) if (j != i) { t = pair(i, j); if (t < when[i]) { when[i] = t; whom[i] = j; } if (t < when[j]) { when[j] = t; whom[j] = i; } }
    };
    auto bring = [&](int i) { x[i] += u[i] * (now - at[i]); y[i] += w[i] * (now - at[i]); at[i] = now; }; auto turn = [&](int i) { way[i].push_back({now, x[i], y[i], u[i], w[i]}); };
    for (int i = 0; i < N; i++) look(i);
    for (;;) {
      int i = 0; for (int k = 1; k < N; k++) if (when[k] < when[i]) i = k; int j = whom[i];
      if (next < kicks.size() && kicks[next].t < when[i] && kicks[next].t < R(T)) { auto &k = kicks[next++]; i = k.i; j = -3; now = k.t; bring(i); u[i] += k.u; w[i] += k.w; turn(i); }
      else {
        if (!(when[i] < R(T))) break; now = when[i]; bring(i);
        if (j == -1) { u[i] = -u[i]; turn(i); } else if (j == -2) { w[i] = -w[i]; turn(i); }
        else { bring(j); R X = x[i] - x[j], Y = y[i] - y[j], p = ((u[i] - u[j]) * X + (w[i] - w[j]) * Y) / (X * X + Y * Y); u[i] -= p * X; w[i] -= p * Y; u[j] += p * X; w[j] += p * Y; turn(i); turn(j); if (++knocks > 400) { fine = false; return; } }
      }
      int list[N], m = 0; for (int k = 0; k < N; k++) if (k == i || k == j || whom[k] == i || (j >= 0 && whom[k] == j)) list[m++] = k; for (int k = 0; k < m; k++) when[list[k]] = far; for (int k = 0; k < m; k++) look(list[k]);
    }
    now = T; for (int i = 0; i < N; i++) { bring(i); ex[i] = x[i]; ey[i] = y[i]; eu[i] = u[i]; ew[i] = w[i]; }
  }
  /** Where ball i is at t, and how it came there, a kick at that very moment left out. */
  void came(int i, R t, R *o) const { const auto &w = way[i]; int p = 0; while (p + 1 < (int)w.size() && w[p + 1].t < t) p++; R h = t - w[p].t; o[0] = w[p].x + w[p].u * h; o[1] = w[p].y + w[p].w * h; o[2] = w[p].u; o[3] = w[p].w; }
  void misfit(vector<R> &m) const { m.clear(); for (auto &h : hits) { R p[4], q[4]; came(h.i, h.t, p); came(h.j, R(T) - h.t, q); R c = cosine(h.a), s = sine(h.a); m.push_back((p[0] + q[0] - R(2 * r) * c) / R(r)); m.push_back((p[1] + q[1] - R(2 * r) * s) / R(r)); m.push_back((p[2] - q[2]) * c + (p[3] - q[3]) * s); } }
  R &number(int k) { auto &h = hits[k / 3]; return k % 3 == 0 ? h.t : k % 3 == 1 ? h.a : off[h.tune]; }
  /** The moments and ways of the knocks, and an offset for each, until all of them are grazes as they should be. */
  bool tune(R goal, int rounds) {
    const int n = 3 * (int)hits.size(); run(); if (!fine) return false; vector<R> m, z, J(n * n); misfit(m);
    for (int round = 0; round < rounds; round++) {
      R most = 0; for (R v : m) most = std::max(most, size(v)); if (most < goal) return true; if (!(most < R(1e3))) return false;
      for (int k = 0; k < n; k++) { // how each number moves the misfits: by a step that moves them by a thousandth or less
        R &v = number(k), was = v, s = sizeof(R) > 8 ? R(1e-14) : R(1e-7); if (k % 3 == 2) s *= sizeof(R) > 8 ? R(1e-6) : R(1e-4); for (int tries = 0;; tries++) { v = was + s; run(); if (!fine) return false; misfit(z); R d = 0; for (int q = 0; q < n; q++) d = std::max(d, size(z[q] - m[q])); if (d < R(1e-3) || tries > 5) break; s *= R(1e-2); } for (int q = 0; q < n; q++) J[q * n + k] = (z[q] - m[q]) / s; v = was; }
      vector<R> b(n); for (int q = 0; q < n; q++) b[q] = -m[q]; vector<int> col(n); // elimination
      for (int k = 0; k < n; k++) { int p = k; for (int q = k + 1; q < n; q++) if (size(J[q * n + k]) > size(J[p * n + k])) p = q; if (!(size(J[p * n + k]) > 0)) return false; if (p != k) { for (int c = 0; c < n; c++) std::swap(J[p * n + c], J[k * n + c]); std::swap(b[p], b[k]); } for (int q = k + 1; q < n; q++) { R f = J[q * n + k] / J[k * n + k]; if (f != 0) { for (int c = k; c < n; c++) J[q * n + c] -= f * J[k * n + c]; b[q] -= f * b[k]; } } }
      for (int k = n - 1; k >= 0; k--) { for (int c = k + 1; c < n; c++) b[k] -= J[k * n + c] * b[c]; b[k] /= J[k * n + k]; }
      vector<R> old(n); for (int k = 0; k < n; k++) old[k] = number(k); R f = 1; for (int k = 0; k < n; k++) { R lim = k % 3 == 0 ? R(0.05) : k % 3 == 1 ? R(0.5) : R(0.004 * r); if (size(b[k]) * f > lim) f = lim / size(b[k]); }
      bool better = false; for (int tries = 0; tries < 6 && !better; tries++, f /= 3) { for (int k = 0; k < n; k++) number(k) = old[k] + f * b[k]; run(); if (!fine) continue; misfit(z); R d = 0; for (R v : z) d = std::max(d, size(v)); if (d < most) { better = true; m = z; } } if (!better) { return false; }
    }
    return false;
  }
};

struct Near { int i, j; double t, d, a; };
/** Every time a red and a blue ball are nearest: overlaps (gives their number), and the misses nearer than lim. */
int meetings(const Film<double> &f, double lim, vector<Near> *out) {
  int bad = 0;
  for (int i = 0; i < N; i++) for (int j = i; j < N; j++) { // blue j at t is −red j(T − t); i with j at t is j with i at T − t
    const auto &P = f.way[i], &O = f.way[j]; int p = 0, q = (int)O.size() - 1; double t = 0; bool falling = true; // whoever is there at the start is looked at, too
    while (t < T) {
      double ea = p + 1 < (int)P.size() ? P[p + 1].t : T, eb = T - O[q].t, end = std::min(ea, eb), dt = end - t; if (dt > 0) {
        double s = T - t, x = P[p].x + P[p].u * (t - P[p].t) + O[q].x + O[q].u * (s - O[q].t), y = P[p].y + P[p].w * (t - P[p].t) + O[q].y + O[q].w * (s - O[q].t), u = P[p].u - O[q].u, w = P[p].w - O[q].w, k = x * u + y * w, v = u * u + w * w;
        auto tell = [&](double h) { double X = x + u * h, Y = y + w * h, d = std::sqrt(X * X + Y * Y), at = t + h; if (i == j && at > T / 2 + 1e-9) return; if (d >= lim) return; for (auto &z : f.hits) if (((z.i == i && z.j == j && std::fabs(z.t - at) < 1e-6) || (z.i == j && z.j == i && std::fabs(T - z.t - at) < 1e-6)) && d > 2 * r * (1 - 1e-6)) return; if (d < 2 * r) bad++; if (out) out->push_back({i, j, at, d, std::atan2(Y, X)}); };
        if (k >= 0 && falling) tell(0); if (k < 0 && -k < v * dt) tell(-k / v); falling = k + v * dt < 0; if (falling && end >= T) tell(dt);
      }
      t = end; if (ea <= end) p++; if (eb <= end) q--; if (q < 0) break;
    }
  }
  return bad;
}

int main(int c, char **v) {
  std::map<std::string, std::string> a; for (int i = 1; i + 1 < c; i += 2) a[v[i] + 2] = v[i + 1]; auto num = [&](const char *k, double d) { return a.count(k) ? atof(a[k].c_str()) : d; };
  r = num("r", r); V = num("speed", V); home = num("home", home); from = num("from", from); const int want = (int)num("hits", 6); const double secs = num("secs", 60); std::mt19937_64 g((long)num("seed", 1)); auto u = [&] { return (g() >> 11) * 0x1p-53; };
  const auto t0 = std::chrono::steady_clock::now(); auto sec = [&] { return std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(); };
  const double most = 0.012 * r; Film<double> f; f.off.resize(2 * N); for (double &z : f.off) z = most * (2 * u() - 1); f.run(); int bad = meetings(f, 2 * r, nullptr); long tries = 0; double first = -1; Film<double> best; int got = -1;
  while (sec() < secs && !(bad == 0 && (int)f.hits.size() >= want)) {
    tries++; Film<double> z = f; double bonus = 0;
    if (!f.hits.empty() && u() < 0.03) { z.hits.erase(z.hits.begin() + (long)(u() * z.hits.size())); bonus = -2; if (!z.hits.empty() ? !z.tune(1e-9, 8) : (z.run(), false)) continue; }
    else if ((int)f.hits.size() < want && u() < 0.15) {
      vector<Near> l; meetings(f, 5 * r, &l); if (l.empty()) continue; const Near &w = l[(size_t)(u() * l.size())]; double when = w.t; if (when < 0.3 || when > T - 0.3) continue;
      int tuned; bool used; do { tuned = (int)(u() * 2 * N); used = false; for (auto &h : z.hits) used = used || h.tune == tuned; } while (used); z.hits.push_back({w.i, w.j, when, w.a, V * (0.08 + 0.4 * u()), tuned}); bonus = 2; if (!z.tune(1e-9, 12)) continue;
    }
    else if (!f.hits.empty() && u() < 0.15) { z.hits[(size_t)(u() * z.hits.size())].k = V * (0.08 + 0.4 * u()); if (!z.tune(1e-9, 10)) continue; }
    else { int k = (int)(u() * 2 * N); z.off[k] += most * (u() < 0.5 ? 1 : -1) * std::pow(10, -11 * u()); if (std::fabs(z.off[k]) > most) continue; if (!z.hits.empty()) { if (!z.tune(1e-9, 8)) continue; } else z.run(); }
    if (!z.fine) continue; bool in = true; for (double o : z.off) in = in && std::fabs(o) < 2 * most; for (auto &h : z.hits) in = in && h.t > 0.1 && h.t < T - 0.1; if (!in) continue;
    const int b = meetings(z, 2 * r, nullptr); if (b <= bad - bonus / 1.5 || u() < std::exp(1.5 * (bad - b) + bonus)) { f = z; bad = b; if (!b && (int)f.hits.size() > got) { got = (int)f.hits.size(); best = f; if (first < 0) first = sec(); } }
  }
  printf("seed %s: %.1f s, %ld tries, first film after %.1f s, best has %d hits twice, %d knocks of a colour (now %d overlaps, %zu hits)\n", a["seed"].c_str(), sec(), tries, first, got, best.knocks, bad, f.hits.size()); if (got < 0) return 1;
  Film<Q> e; for (double o : best.off) e.off.push_back(o); for (auto &h : best.hits) e.hits.push_back({h.i, h.j, h.t, h.a, h.k, h.tune}); if (!e.tune(1e-26Q, 30)) { vector<Q> m; e.misfit(m); Q w = 0; for (Q z : m) w = std::max(w, size(z)); printf("not tuned to the last digits: %.1e\n", (double)w); if (w > 1e-22Q) return 1; }
  if (!a.count("out")) return 0; FILE *o = fopen(a["out"].c_str(), "w"); Q x[N], y[N], p[N], q[N]; e.start(x, y, p, q); auto put = [&](const char *name, auto X, auto Y, bool last) { fprintf(o, "\"%s\":[", name); for (int i = 0; i < N; i++) for (int k = 0; k < 2; k++) { char s[64]; quadmath_snprintf(s, 64, "%.32Qf", k ? Y(i) : X(i)); fprintf(o, "%s\"%s\"", i || k ? "," : "", s); } fprintf(o, last ? "]" : "],"); };
  fprintf(o, "{\"n\":%d,\"r\":%.17g,\"T\":%g,\"home\":%.17g,\"hits\":%zu,", N, r, T, home, e.hits.size()); put("red", [&](int i) { return x[i]; }, [&](int i) { return y[i]; }, false); put("redv", [&](int i) { return p[i]; }, [&](int i) { return q[i]; }, false); put("blue", [&](int i) { return -e.ex[i]; }, [&](int i) { return -e.ey[i]; }, false); put("bluev", [&](int i) { return e.eu[i]; }, [&](int i) { return e.ew[i]; }, true); fprintf(o, "}\n"); fclose(o); return 0;
}
