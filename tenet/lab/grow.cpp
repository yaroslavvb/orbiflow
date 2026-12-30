// grow.cpp — find a film of n red and n blue hard balls in which red begins as a triangle and blue ends as one.
//
//   c++ -std=c++17 -O3 -march=native -o /tmp/grow tenet/lab/grow.cpp
//   /tmp/grow --n 78 --r 0.0125 --speed 0.17 --home 0.45 --seed 1 --secs 60 --more 120 --out film.json
//   node tenet/lab/judge.mjs film.json            (the exact law says whether it is one)
//
// The film is GROWN FROM ITS MIDDLE. Red alone, from its triangle to the middle of the film, is an ordinary run, and so is blue alone, backward from its own. The two are never there
// at the same time, so together they are a film already. Then both go on, red forward and blue backward, through each other's halves. Two of one colour that touch bounce, as balls do.
// Where red and blue touch they bounce too, or a few balls are turned a little so that they miss. That is easy, for what a ball does beyond its front is not settled yet, and in a
// crowd of balls a hair's breadth earlier is enough to send one anywhere: the turn that stirs least what is settled is found by linear algebra (push).
//
// Where nothing helps, a knock before gets another angle. Only what came of THAT knock is undone (unwind); everybody else keeps his way. So trouble stays local. Two things decide
// how far this comes: how fast it is, for each failure costs five to nine knocks and a bounce wins one; and that a trouble which was in vain before is tried less and less often (vain). A
// run glides through or gets lost: several short ones do better than one long one.
//
// In the end (--more) red and blue are made to bounce where they had only just missed: what hangs on that is undone and grown again. The film goes on from there if they meet as often
// as before, or, now and then, a little less often.
#include "film.hpp"
#include <array>
#include <chrono>
#include <fstream>
#include <map>
#include <random>
#include <sstream>
#include <string>
using std::array;
using std::pair;
using std::string;

struct Near { int i = 0, j = 0; R t = 0, l = 0, x = 0, y = 0; int p = 0, q = 0, bend = -1; R turn = 0; }; // two balls nearest at t, l apart, (x, y) from j to i; the pieces of their ways; the knock at which they are, if it is at a bend
struct Strain { enum { BALLS, WALL, LEG } kind; Near m; int q = 0, axis = 0; R side = 0, gap = 0, flip = 1; bool meet = false; }; // what is, or nearly is, wrong: two balls run into each other, a knock lies in a wall, a leg lasts no time; or two that are to touch and do not
struct Aim { int i = -1; R u = 0, w = 0; }; // a ball and the velocity its free end is to have
struct Pass { int i = -1, j = -1; R t = 0, x = 0, y = 0; bool far = false, meet = false; }; // two balls that are to pass each other; on the other side than they do; or are to touch
struct Event { bool any = false, same = false; int i = 0, j = 0; R t = 0; };
struct Plan { R cost, u, w, U, V; int side; R hard; };
struct Guard { int q; R lasted; vector<R> y; }; // a leg that was pressed to nothing: how long it was, and what every knock does to it
struct Kept { Saved f; R front[2]; std::map<int, pair<R, R>> promised; };

struct Grow {
  int n, N; R r, T, speed, D; Film f; std::mt19937_64 rng;
  R front[2], graze = 1e-6; // red is settled up to front[0], blue from front[1] on; and by what part of a diameter two may overlap and not be said to touch
  std::map<int, pair<R, R>> promised; // pairs that have to keep clear of each other beyond their fronts too, from when to when

  R u() { return (rng() >> 11) * 0x1.0p-53; }
  R gauss() { return sqrt(-2 * log(1 - u())) * cos(2 * M_PI * u()); }
  bool red(int i) const { return i < n; }
  int key(int i, int j) const { return i > j ? i * N + j : j * N + i; }

  /** The balls at home: triangles of rows of 1, 2, 3 …, 2.3 radii apart, red's middle at −home and blue's at home. The tutorial works out the same places (particles.js), and to the last digit, for both round them. */
  void init(int n_, R r_, R T_, R v, R home, long seed) {
    n = n_; N = 2 * n; r = r_; T = T_; speed = v; D = 2 * r; rng.seed(seed); const R pitch = 2.3 * r, across = pitch * sqrt(3.0) / 2; const int rows = n > 0 ? (int)lround((sqrt(8.0 * n + 1) - 1) / 2) : 0; int k = 0; auto on = [](R z) { return std::round(z * 0x1p30) / 0x1p30; };
    if (n < 1 || rows * (rows + 1) / 2 != n || !(r > 0) || !(v > 0) || fabs(home) + (rows - 1) * across / 2 > Film::WIDE - r || (rows - 1) * pitch / 2 > Film::HIGH - r) { fprintf(stderr, "no triangle of %d balls of radius %g fits in the box about %g: n has to be 1, 3, 6, 10, 15 …, and r, speed and home such that they have room\n", n, r, home); exit(2); }
    f.make(N, r, T, v, 200 * n + 400);
    for (int c = 0; c < rows; c++) for (int j = 0; j < rows - c; j++, k++) for (int b = 0; b < 2; b++) { int i = b * n + k; f.s[i] = b ? -1 : 1; f.th[i] = b ? T : 0; f.hx[i] = (b ? -1 : 1) * on(-home - (rows - 1) * across / 2 + c * across); f.hy[i] = on((j - (rows - c - 1) / 2.0) * pitch); }
  }
  void ready() { f.all1(); f.paths(); }
  bool solve() { if (!f.polish(1e-6)) return false; for (int i = 0; i < N; i++) if (f.moved[i] || f.px[i] != f.qx[i] || f.py[i] != f.qy[i]) f.path(i); return true; }
  /** The whole film in balance, as well as these numbers can have it, and nobody so much as grazes another: while it grows that is overlooked (graze), for nothing hangs on it yet. */
  bool finish() { if (!f.solve(1e-10) && !f.solve(1e-8)) return false; f.paths(); graze = 0; const bool good = valid(); graze = 1e-6; return good; }
  void keep(Kept &o) { f.save(o.f); o.front[0] = front[0]; o.front[1] = front[1]; o.promised = promised; }
  void back(const Kept &o) { f.load(o.f); front[0] = o.front[0]; front[1] = o.front[1]; promised = o.promised; ready(); }
  int cross() const { int x = 0; for (int e = 0; e < f.E; e++) if (red(f.ball[2 * e]) != red(f.ball[2 * e + 1])) x++; return x; }
  bool done() const { return front[0] >= T && front[1] <= 0; }

  // ==== two balls ===================================================================================================================================================================
  /** From when to when the balls i and j have to keep clear of each other. */
  void span(int i, int j, R &lo, R &hi) const { bool a = red(i), b = red(j); lo = a && b ? 0 : front[1]; hi = a || b ? front[0] : T; if (promised.empty()) return; auto z = promised.find(key(i, j)); if (z != promised.end()) { lo = min(lo, z->second.first); hi = max(hi, z->second.second); } }
  bool own(int i, int j, R t) const { if (i < N) for (int q = f.first[i]; q >= 0; q = f.nxt[q]) if (f.ball[q ^ 1] == j && fabs(f.t[q >> 1] - t) < 1e-6) return true; return false; } // they have a knock then
  int part(R t) const { return min(PARTS - 1, max(0, (int)(t * PARTS / T))); }
  /** Goes through the stretches between t0 and t1, forward or backward, in which two ways may come as near as lim: does(from, to, part). It ends when that gives true. */
  template <class F> void stretches(int i, int j, R t0, R t1, R lim, F does) const {
    const uint32_t near = Film::close(f.way[i], f.way[j], (float)lim); if (!near) return; const R h = T / PARTS; const int s = t1 > t0 ? 1 : -1, last = part(t1); auto in = [&](int k) { return near >> k & 1; };
    for (int k = part(t0); s * (last - k) >= 0; k += s) if (in(k)) { const int first = k; while (k != last && in(k + s)) k += s; if (s > 0 ? does(max(t0, first * h), min(t1, (k + 1) * h), first) : does(min(t0, (first + 1) * h), max(t1, k * h), first)) return; }
  }
  /** When balls i and j first touch, going from t0 to t1, forward or backward; −1 if they do not. */
  R touch(int i, int j, R t0, R t1) const { R at = -1; const int s = t1 > t0 ? 1 : -1; stretches(i, j, t0, t1, D, [&](R from, R to, int k) { return (at = touch(i, j, from, to, s, f.way[i].at[k], f.way[j].at[k])) >= 0; }); return at; }
  R touch(int i, int j, R t0, R t1, int s, int p, int q) const {
    const Way &A = f.way[i], &B = f.way[j]; R t = t0; auto past = [&](R z) { return s > 0 ? z <= t0 : z < t0; }; while (p < A.n - 1 && past(A.t[p + 1])) p++; while (q < B.n - 1 && past(B.t[q + 1])) q++;
    for (;;) {
      R ea = A.t[p + (s > 0)], eb = B.t[q + (s > 0)], end = s > 0 ? min(min(ea, eb), t1) : max(max(ea, eb), t1), dt = fabs(end - t), x = A.x[p] + A.u[p] * (t - A.t[p]) - B.x[q] - B.u[q] * (t - B.t[q]), y = A.y[p] + A.w[p] * (t - A.t[p]) - B.y[q] - B.w[q] * (t - B.t[q]);
      R a = s * (A.u[p] - B.u[q]), b = s * (A.w[p] - B.w[q]), k = x * a + y * b, c = x * x + y * y - D * D * (1 - 2 * graze); if (c < -graze * D * D - 1e-12 * D * D) return t;
      if (k < 0) { R z = k * k - (a * a + b * b) * c; if (z > 0) { R h = max(0.0, c / (sqrt(z) - k)); if (h < dt && !own(i, j, t + s * h)) return t + s * h; } }
      if (end == t1) return -1; t = end; if (s > 0) { if (ea <= end) p++; if (eb <= end) q++; if (p >= A.n || q >= B.n) return -1; } else { if (ea >= end) p--; if (eb >= end) q--; if (p < 0 || q < 0) return -1; }
    }
  }
  /** Tells of each time between lo and hi at which i and j are nearest, if nearer than lim; their own knocks do not count. */
  template <class F> void nearest(int i, int j, R lo, R hi, R lim, F tell) const { lo = max(0.0, lo); hi = min(T, hi); if (lo < hi) stretches(i, j, lo, hi, lim, [&](R from, R to, int k) { if (from < to) nearest(i, j, from, to, lim, f.way[i].at[k], f.way[j].at[k], tell); return false; }); }
  template <class F> void nearest(int i, int j, R lo, R hi, R lim, int p, int q, F tell) const {
    const Way &A = f.way[i], &B = f.way[j]; R t = lo; bool falling = false, first = true; while (p < A.n - 1 && A.t[p + 1] <= lo) p++; while (q < B.n - 1 && B.t[q + 1] <= lo) q++;
    auto bend = [&](const Way &S, int k, int z, R at) { return z < 1 || z >= S.n || S.leg[z] == S.leg[z - 1] || S.t[z] != at ? -1 : (f.s[k] > 0 ? S.leg[z - 1] : S.leg[z]) >> 1; };
    for (;;) {
      R ea = A.t[p + 1], eb = B.t[q + 1], end = min(min(ea, eb), hi), dt = end - t, x = A.x[p] + A.u[p] * (t - A.t[p]) - B.x[q] - B.u[q] * (t - B.t[q]), y = A.y[p] + A.w[p] * (t - A.t[p]) - B.y[q] - B.w[q] * (t - B.t[q]), a = A.u[p] - B.u[q], b = A.w[p] - B.w[q], k = x * a + y * b, v = a * a + b * b;
      auto say = [&](R h, bool atEnd) {
        R X = x + a * h, Y = y + b * h, c = X * X + Y * Y; if (c >= lim * lim) return; R l = sqrt(c) + 1e-300, at = t + h; if (fabs(l - D) < 1e-6 && own(i, j, at)) return;
        int e = atEnd || (h > 0 && h < dt) ? -1 : bend(A, i, p, at); if (e < 0 && !atEnd && !(h > 0 && h < dt)) e = bend(B, j, q, at); tell(Near{i, j, at, l, X / l, Y / l, p, q, e, (X * a + Y * b) / l});
      };
      if (k >= 0 && (falling || first) && v > 0) say(0, first); if (k < 0 && -k < v * dt) say(-k / v, false); falling = k + v * dt < 0; first = false; if (end >= hi) { if (falling) say(dt, true); return; } t = end; if (ea <= end) p++; if (eb <= end) q++;
    }
  }
  /** The time at which i and j are nearest that lies closest to t, or at which they are nearest of all if t is negative. */
  bool nearestTo(int i, int j, R t, R lo, R hi, R lim, Near &m) const { bool found = false; nearest(max(i, j), min(i, j), lo, hi, lim, [&](const Near &z) { if (!found || (t < 0 ? z.l < m.l : fabs(z.t - t) < fabs(m.t - t))) { m = z; found = true; } }); return found; }

  // ==== what is settled, and what comes next ==============================================================================================================================================
  bool sound() const { for (int e = 0; e < f.E; e++) { if (!(f.lam[e] > 1e-7) || !(f.t[e] > 0 && f.t[e] < T)) return false; for (int q = 2 * e; q < 2 * e + 2; q++) if (fabs(f.sx(q)) > f.a || fabs(f.sy(q)) > f.b) return false; } return true; }
  bool valid() const { if (!sound()) return false; for (int i = 0; i < N; i++) if (!f.way[i].whole) return false; for (int i = 0; i < N; i++) for (int j = 0; j < i; j++) { R lo, hi; span(i, j, lo, hi); if (lo < hi && touch(i, j, lo, hi) >= 0) return false; } return true; }
  /** Who touches first beyond a front (0: red's, 1: blue's). */
  Event next(int side) const {
    const R t0 = front[side], t1 = side ? 0 : T, both = side ? min(front[0], front[1]) : max(front[0], front[1]); const int s = side ? -1 : 1; Event best;
    for (int i = side * n; i < side * n + n; i++) for (int j = 0; j < N; j++) { bool same = red(j) == !side; if (same && j >= i) continue; R from = same ? t0 : both, to = best.any ? best.t : t1; if (s * (to - from) <= 1e-12) continue; R t = touch(i, j, from, to); if (t >= 0 && (!best.any || s * (best.t - t) > 0)) best = {true, same, i, j, t}; }
    return best;
  }
  bool open(int i, R t) const { int l = f.last[i]; return l < 0 || f.s[i] * (f.t[l >> 1] - t) < 0; } // it has met nobody beyond t
  int before(int i, R t) const { int q = f.last[i]; while (q >= 0 && f.s[i] * (f.t[q >> 1] - t) >= 0) q = f.prv[q]; return q; } // its last knock before that
  /** All that comes of the balls and times in `from`: their knocks beyond, what those they met did afterwards, and so on. `lim`: from when on each ball is touched by that. */
  void outcome(const vector<pair<int, R>> &from, vector<char> &dead, vector<R> &lim) const {
    lim.resize(N); for (int i = 0; i < N; i++) lim[i] = red(i) ? 1e9 : -1e9; dead.assign(f.E, 0); auto cut = [&](int i, R t) { lim[i] = red(i) ? min(lim[i], t) : max(lim[i], t); }; auto beyond = [&](int i, R t) { return red(i) ? t >= lim[i] : t <= lim[i]; }; for (auto &z : from) cut(z.first, z.second);
    for (bool more = true; more;) { more = false; for (int e = 0; e < f.E; e++) { int i = f.ball[2 * e], j = f.ball[2 * e + 1]; if (dead[e] || (!beyond(i, f.t[e]) && !beyond(j, f.t[e]))) continue; dead[e] = 1; cut(i, f.t[e]); cut(j, f.t[e]); more = true; } }
  }
  void unwind(const vector<pair<int, R>> &from) { vector<char> dead; vector<R> lim; outcome(from, dead, lim); for (int i = 0; i < N; i++) if (fabs(lim[i]) < 1e8) { pullBack(!red(i), lim[i]); forget(i, lim[i]); } f.remove(dead); ready(); }
  /** Ball i goes another way from t on: what was promised for it beyond that holds no longer. */
  void forget(int i, R t) { for (auto z = promised.begin(); z != promised.end();) { const int a = z->first / N, b = z->first % N; const bool his = a == i || b == i, beyond = red(i) ? z->second.second > t : z->second.first < t; if (his && beyond) z = promised.erase(z); else ++z; } }
  void pullBack(int side, R t) { front[side] = side ? max(front[1], t) : min(front[0], t); }
  int cone(int i, R t) const { vector<char> dead; vector<R> lim; outcome({{i, t}}, dead, lim); int c = 0; for (int e = 0; e < f.E; e++) if (dead[e]) c += red(f.ball[2 * e]) != red(f.ball[2 * e + 1]) ? 4 : 1; return c; } // how much that would be; a knock of red and blue is dear

  // ==== turning balls with the least stir ===============================================================================================================================================
  static constexpr R WRONG = -1e-6, SPARE = 0.04; // radii: from when on two balls are said to overlap; and how much wider than needed a gap is opened
  /** By how much something may come nearer: what is wrong is to be mended, and what is only near has to keep a thousandth of a radius, or half of the room there is where that is less. */
  R room(R g) const { return g < 0 ? g : max(g - 1e-3 * r, 0.5 * g); }
  void strains(vector<Strain> &out, const vector<char> *some) const { // all that is wrong or nearly so; or for some balls only
    out.clear(); auto add = [&](int kind, R gap) -> Strain & { Strain c; c.kind = decltype(c.kind)(kind); c.gap = gap; out.push_back(c); return out.back(); };
    for (int i = 0; i < N; i++) for (int j = 0; j < i; j++) { if (some && !(*some)[i] && !(*some)[j]) continue; R lo, hi; span(i, j, lo, hi); if (lo < hi) nearest(i, j, lo, hi, D + r, [&](const Near &m) { add(Strain::BALLS, room(m.l - D)).m = m; }); }
    for (int q = 0; q < 2 * f.E; q++) {
      for (int z = 1; z < 3; z++) { const R x = z == 1 ? f.sx(q) : f.sy(q), a = z == 1 ? f.a : f.b; if (fabs(x) > a - r) { Strain &c = add(Strain::WALL, room(a - fabs(x))); c.q = q; c.axis = z; c.side = x > 0 ? 1 : -1; } }
      if (f.d[q] * speed < 0.2 * r) add(Strain::LEG, 0.5 * f.d[q] * speed).q = q;
    }
  }
  typedef vector<pair<int, R>> Sparse;
  /** What a strain's gap answers to: some numbers of the knocks (row) and of the free ends (ends). */
  void lever(const Strain &c, Sparse &row, Sparse &ends) const {
    row.clear(); ends.clear();
    auto place = [&](int i, R time, int piece, R x, R y) { // the place of ball i at a time, along (x, y); the piece may be turned at walls against its leg
      const Way &S = f.way[i]; int q = S.leg[piece] >= 0 ? S.leg[piece] : -1; R u = q >= 0 ? f.vx[q] : f.px[i], w = q >= 0 ? f.vy[q] : f.py[i]; if (u * f.s[i] * S.u[piece] < 0) x = -x; if (w * f.s[i] * S.w[piece] < 0) y = -y;
      int A = q >= 0 ? f.prv[q] : f.last[i]; R h = f.s[i] * (time - (A < 0 ? f.th[i] : f.t[A >> 1])), part = q >= 0 ? h / f.d[q] : 0;
      auto at = [&](int z, R a, R b, R u0, R w0) { int e = z >> 1; R sg = z & 1 ? -1 : 1; row.push_back({4 * e, -(f.s[i] / f.v0) * (a * u0 + b * w0)}); row.push_back({4 * e + 1, a}); row.push_back({4 * e + 2, b}); row.push_back({4 * e + 3, sg * (-f.ny[e] * a + f.nx[e] * b)}); };
      if (A >= 0) at(A, (1 - part) * x, (1 - part) * y, u, w); if (q >= 0) { R a = Film::sign(f.kx[q]), b = Film::sign(f.ky[q]); at(q, part * a * x, part * b * y, a * u, b * w); } else { ends.push_back({2 * i, h * x}); ends.push_back({2 * i + 1, h * y}); }
    };
    if (c.kind == Strain::BALLS) { const Near &m = c.m; place(m.i, m.t, m.p, c.flip * m.x, c.flip * m.y); place(m.j, m.t, m.q, -c.flip * m.x, -c.flip * m.y); if (m.bend >= 0) row.push_back({4 * m.bend, c.flip * m.turn / f.v0}); }
    else if (c.kind == Strain::LEG) { int p = f.prv[c.q]; R s = f.s[f.ball[c.q]]; row.push_back({4 * (c.q >> 1), s}); if (p >= 0) row.push_back({4 * (p >> 1), -s}); }
    else { int e = c.q >> 1; R sg = c.q & 1 ? -1 : 1; row.push_back({4 * e + c.axis, -c.side}); row.push_back({4 * e + 3, -c.side * sg * (c.axis == 1 ? -f.ny[e] : f.nx[e])}); }
  }
  /** What the velocity (k = 0: across, 1: up) of ball i's free end pulls at: its last knock, by four numbers. */
  void pull(int i, int k, R *o) const { int q = f.last[i], e = q >> 1; R sg = q & 1 ? -1 : 1; o[0] = -f.s[i] * (k ? f.py[i] : f.px[i]) / f.v0; o[1] = k == 0; o[2] = k == 1; o[3] = sg * (k ? f.nx[e] : -f.ny[e]); }
  /** Up to `most` balls: with those in `out` whom they met last, and whom those met last. Their free ends are the ones that can turn them. */
  void kin(vector<int> &out, size_t most) const { for (size_t k = 0; k < out.size() && out.size() < most; k++) { int q = f.last[out[k]]; for (int z = 0; z < 2 && q >= 0 && out.size() < most; z++, q = f.prv[q]) { int j = f.ball[q ^ 1]; if (std::find(out.begin(), out.end(), j) == out.end()) out.push_back(j); } } }

  static void cholesky(vector<R> &A, int k) { for (int i = 0; i < k; i++) for (int j = 0; j <= i; j++) { R q = A[i * k + j]; for (int c = 0; c < j; c++) q -= A[i * k + c] * A[j * k + c]; A[i * k + j] = i == j ? sqrt(max(q, 1e-15)) : q / A[j * k + j]; } }
  static void down(const vector<R> &L, int k, vector<R> &v) { for (int i = 0; i < k; i++) { R q = v[i]; for (int c = 0; c < i; c++) q -= L[i * k + c] * v[c]; v[i] = q / L[i * k + i]; } }
  static void up(const vector<R> &L, int k, vector<R> &v) { for (int i = k - 1; i >= 0; i--) { R q = v[i]; for (int c = i + 1; c < k; c++) q -= L[c * k + i] * v[c]; v[i] = q / L[i * k + i]; } }
  // How the film near the balls `who` answers to their free ends: Z, what each does to the knocks of the set; M, how much that stirs them, as a factor; and for each strain a row with its gap. A row, and a
  // change d of the free ends, are written so that |d| is the stir: the shifts of the knocks, all together, in radii
  vector<int> who; int W = 0; vector<R> Z, M, gap; vector<vector<R>> rows;
  void add(vector<R> &v, R g) { down(M, W, v); rows.push_back(v); gap.push_back(g); }
  /** False where something is wrong that these free ends cannot reach. */
  bool reach(const vector<Strain> &l, const vector<Guard> &guard) {
    vector<int> seeds; for (int i : who) if (f.last[i] >= 0) seeds.push_back(f.last[i] >> 1); f.set(seeds, 45, 2); R most; if (!f.refresh(most)) return false;
    W = 2 * (int)who.size(); const int m = 4 * (int)f.act.size(); Z.assign(m * W, 0); if (m) { f.matrix(); f.exact(); for (int c = 0; c < W; c++) { int q = f.last[who[c / 2]]; if (q < 0) continue; R o[4]; pull(who[c / 2], c & 1, o); for (int k = 0; k < 4; k++) Z[(4 * f.at[q >> 1] + k) * W + c] = o[k]; } f.exactly(Z.data(), W); }
    M.assign(W * W, 0); for (int k = 0; k < m; k++) { const R *z = &Z[k * W]; for (int x = 0; x < W; x++) { const R h = z[x] / (r * r); for (int y = 0; y <= x; y++) M[x * W + y] += h * z[y]; } } for (int x = 0; x < W; x++) M[x * W + x] = M[x * W + x] * (1 + 1e-9) + 0.02 / (speed * speed); cholesky(M, W);
    rows.clear(); gap.clear(); Sparse row, ends;
    for (const Strain &c : l) {
      lever(c, row, ends); vector<R> v(W, 0); for (auto &z : row) { int e = f.at[z.first >> 2]; if (e >= 0) for (int x = 0; x < W; x++) v[x] += z.second * Z[(4 * e + (z.first & 3)) * W + x]; } for (auto &z : ends) for (int x = 0; x < W; x++) if (2 * who[x / 2] + (x & 1) == z.first) v[x] += z.second;
      R size = 0; for (R z : v) size += fabs(z); const bool wrong = c.gap < WRONG * r; if (wrong && size < 0.01 * r / speed) return false; if (size > 1e-7) add(v, wrong && !c.meet ? c.gap - SPARE * r : c.gap);
    }
    for (const Guard &g : guard) { // it has to keep two fifths of what it was, and what is still out of balance will move it too
      R o[4], left = f.d[g.q] - 0.4 * g.lasted; for (int e = 0; e < f.E; e++) { f.knock1(e, o); for (int k = 0; k < 4; k++) left -= g.y[4 * e + k] * o[k] / f.v0; }
      vector<R> v(W, 0); for (int c = 0; c < W; c++) if (int q = f.last[who[c / 2]]; q >= 0) { pull(who[c / 2], c & 1, o); for (int k = 0; k < 4; k++) v[c] += o[k] * g.y[4 * (q >> 1) + k]; } add(v, left * speed);
    }
    return true;
  }
  /** The least change d with row · d ≥ −gap for all: those that it would break are taken in one after another. */
  void least(vector<R> &d) const {
    const int m = (int)gap.size(); vector<char> on(m); for (int i = 0; i < m; i++) on[i] = gap[i] < 0; d.assign(W, 0); vector<int> I; vector<R> A, b; auto dot = [&](const vector<R> &p, const vector<R> &q) { R s = 0; for (int c = 0; c < W; c++) s += p[c] * q[c]; return s; };
    for (int round = 0; round < 14; round++) {
      I.clear(); for (int i = 0; i < m; i++) if (on[i]) I.push_back(i); const int k = (int)I.size(); d.assign(W, 0); if (!k) return; A.assign(k * k, 0); b.resize(k); for (int x = 0; x < k; x++) { b[x] = -gap[I[x]]; for (int y = 0; y <= x; y++) A[x * k + y] = dot(rows[I[x]], rows[I[y]]); A[x * k + x] = A[x * k + x] * (1 + 1e-6) + 1e-10; }
      cholesky(A, k); down(A, k, b); up(A, k, b); for (int x = 0; x < k; x++) for (int c = 0; c < W; c++) d[c] += b[x] * rows[I[x]][c];
      bool more = false; for (int x = 0; x < k; x++) if (b[x] < 0 && gap[I[x]] >= 0) { on[I[x]] = 0; more = true; } for (int i = 0; i < m; i++) if (!on[i] && gap[i] + dot(rows[i], d) < -1e-7) { on[i] = 1; more = true; } if (!more) return;
    }
  }
  /** Two knocks of a ball in nearly one moment, far from here, may be pressed into one by the least stir. Such a leg is watched for the rest of a push: its answer is worked out once, over the whole film. */
  bool watch(int q, vector<Guard> &guard) {
    if (q < 0 || guard.size() >= 14) return false; for (auto &g : guard) if (g.q == q) return false; R most; f.setAll(); if (!f.refresh(most)) return false; f.matrix(); f.factor();
    vector<R> b(4 * f.E, 0), y(4 * f.E); const int p = f.prv[q]; const R s = f.s[f.ball[q]]; b[4 * f.at[q >> 1]] = s; if (p >= 0) b[4 * f.at[p >> 1]] = -s; f.linear(b.data(), y.data(), 1e-6);
    Guard g{q, f.d[q], vector<R>(4 * f.E)}; for (int e = 0; e < f.E; e++) for (int k = 0; k < 4; k++) g.y[4 * e + k] = y[4 * f.at[e] + k]; guard.push_back(g); return true;
  }
  /** The free ends of `who` go k · d, and the film after them, roughly: from where the response says that the knocks are then. `moved` is marked for the balls that went elsewhere by it. */
  bool go(R k, const vector<R> &d, vector<char> &moved) {
    for (int x = 0; x < W; x++) (x & 1 ? f.py : f.px)[who[x / 2]] += k * d[x]; vector<R> was(5 * f.E); for (int e = 0; e < f.E; e++) { R *o = &was[5 * e]; o[0] = f.t[e]; o[1] = f.cx[e]; o[2] = f.cy[e]; o[3] = f.nx[e]; o[4] = f.ny[e]; }
    const vector<int> near = f.act; for (int e : near) { R z[4] = {0, 0, 0, 0}; for (int c = 0; c < W; c++) for (int q = 0; q < 4; q++) z[q] += Z[(4 * f.at[e] + q) * W + c] * d[c]; f.shift(e, &was[5 * e], z, k); }
    bool fits = true; for (int e : near) for (int q = 2 * e; q < 2 * e + 2; q++) for (int z : {q, f.nxt[q]}) if (z >= 0 && fits) { const R before = f.d[z]; fits = f.leg1(z) && f.d[z] > 0.3 * before; } if (!fits) for (int e : near) { const R o[4] = {0, 0, 0, 0}; f.shift(e, &was[5 * e], o, 0); }
    vector<int> seeds; for (int i : who) if (f.last[i] >= 0) seeds.push_back(f.last[i] >> 1); if (!f.solveNear(seeds, 3e-5, 0.005 * speed)) return false; for (int e = 0; e < f.E; e++) if (f.lam[e] < 1e-6) return false;
    vector<char> m(N, 0); for (int q : f.legs) m[f.ball[q]] = 1; for (int i : who) m[i] = moved[i] = 1; for (int i = 0; i < N; i++) if (m[i]) f.path(i);
    for (int e : f.act) { const R *o = &was[5 * e]; if (fabs(f.t[e] - o[0]) * speed + fabs(f.cx[e] - o[1]) + fabs(f.cy[e] - o[2]) + r * (fabs(f.nx[e] - o[3]) + fabs(f.ny[e] - o[4])) > 2e-3 * r) moved[f.ball[2 * e]] = moved[f.ball[2 * e + 1]] = 1; } return true;
  }
  /** Turn a few balls so that nothing is wrong any more, or that ball `aim` flies as it is to, or that the two of `pass` do; and stir as little of the settled film as that takes. Most of those that
   *  can be done are done in three rounds, and what two rounds do not bring nearer hardly ever comes: so it gives up soon. */
  bool push(int rounds, Aim aim = Aim(), Pass pass = Pass()) {
    vector<R> amiss, off, d; vector<Guard> guard; vector<Strain> l; Saved was; R step = 1; bool flip = pass.far, all = pass.i < 0 && aim.i < 0; vector<char> some(N, 0); who.clear(); for (int i : {aim.i, pass.i, pass.j}) if (i >= 0) who.push_back(i); kin(who, 5); for (int i : who) some[i] = 1;
    for (int it = 0; it < rounds; it++) {
      strains(l, all ? nullptr : &some); all = false;
      if (pass.meet) { Near m; if (!nearestTo(pass.i, pass.j, -1, pass.t - 0.25, pass.t + 0.25, 6 * D, m)) return false; if (m.l > D * 1.006) { Strain c{Strain::BALLS, m}; c.gap = D * 1.003 - m.l; c.flip = -1; c.meet = true; l.push_back(c); } }
      vector<pair<R, int>> bad; R sum = 0; for (Strain &c : l) {
        if (flip && c.kind == Strain::BALLS && !c.meet && key(c.m.i, c.m.j) == key(pass.i, pass.j) && fabs(c.m.t - pass.t) < 0.3) { if (c.m.x * pass.x + c.m.y * pass.y > 0) { c.flip = -1; c.gap = -c.m.l - D; } else flip = false; } // through each other, to the far side
        if (c.gap < WRONG * r) { sum -= c.gap / r; for (int i : {c.kind == Strain::BALLS ? c.m.i : f.ball[c.q], c.kind == Strain::BALLS ? c.m.j : f.ball[c.q ^ 1]}) bad.push_back({c.gap, i}); }
      }
      const R miss = aim.i < 0 ? 0 : hypot(aim.u - f.px[aim.i], aim.w - f.py[aim.i]) / speed;
      if (bad.empty() && miss < 0.03) { // it looks done: is it, with the whole film in balance?
        f.save(was); if (!solve()) { const int gone = f.gone; f.load(was); ready(); if (!watch(gone, guard) || !spare(guard, some)) return false; continue; }
        if (valid()) return true; strains(l, nullptr); for (Strain &c : l) if (c.gap < WRONG * r) all = true; if (!all) return false; continue;
      }
      amiss.push_back(sum); off.push_back(miss); if (amiss.size() > 2) { auto better = [&](const vector<R> &v, R by) { const size_t k = v.size() - 2; const R was = *std::min_element(v.begin(), v.begin() + k); return min(v[k], v[k + 1]) < was - by * was; }; if (!better(amiss, 0.3) && !(off[0] > 0 && better(off, 0.15))) return false; }
      // who turns: the ball with an aim, those in trouble now, the worst first, and their kin
      who.clear(); if (aim.i >= 0) who.push_back(aim.i); std::sort(bad.begin(), bad.end()); for (auto &z : bad) if (who.size() < 10 && std::find(who.begin(), who.end(), z.second) == who.end()) who.push_back(z.second); kin(who, max((size_t)5, min((size_t)12, who.size() + 4))); if (!reach(l, guard)) return false;
      if (aim.i >= 0) { const R k = step * min(1.0, 0.3 / (miss + 1e-12)), to[2] = {k * (aim.u - f.px[aim.i]), k * (aim.w - f.py[aim.i])}; for (int c = 0; c < 2; c++) for (int g = -1; g < 2; g += 2) { vector<R> v(W, 0); v[c] = g; add(v, 0.015 * speed - g * to[c]); } }
      least(d); if (!it) { R q = 0; for (R z : d) q += z * z; if (q > 4) return false; } // more than two radii of stir: hopeless
      up(M, W, d); R big = 0; for (R z : d) big = max(big, fabs(z)); if (!(big < 6 * speed)) return false; f.save(was);
      if (go(min(1.0, 0.4 * speed * step / (big + 1e-12)), d, some)) { step = min(1.0, 2 * step); continue; }
      const int gone = f.gone; f.load(was); ready(); amiss.pop_back(); off.pop_back(); if (watch(gone, guard)) it--; else if ((step /= 3) < 0.03) return false;
    }
    return false;
  }
  /** All is well but for a guarded leg, which what is still out of balance would press to nothing: a little turn that spares it. */
  bool spare(const vector<Guard> &guard, vector<char> &some) {
    vector<R> d; Saved was; for (int k = 0; k < 3; k++) { if (who.empty() || !reach({}, guard)) return false; least(d); up(M, W, d); R big = 0; for (R z : d) big = max(big, fabs(z)); if (big > 0.4 * speed) return false; if (big < 1e-9) return true; f.save(was); if (!go(1, d, some)) { f.load(was); ready(); return false; } } return true;
  }

  // ==== looking ahead =====================================================================================================================================================================
  /** What a straight way outward costs ball i, from (x, y) at t with the velocity (u, w): running into what is settled, and meeting the other colour later, the sooner the more, and less where a
   *  knock could come of it. `but`: whom it has just met. */
  R price(int i, R x, R y, R t, R u_, R w_, int but) {
    const R s = f.s[i], end = s > 0 ? T : 0; const bool mine = red(i); const R edge = front[mine ? 0 : 1]; Way &W = f.way[N]; int c = Film::fly(W, 0, t, end, x, y, u_, w_, f.a, f.b, s, -1); if (s < 0) Film::forward(W, c, 0); W.n = c; W.t[c] = s > 0 ? T : t; f.bounds(W); R sum = 0, stop = end;
    for (int j = 0; j < N; j++) if (j != i && red(j) == mine) { R h = touch(N, j, j == but ? t + s * 0.02 : t, end); if (h < 0) continue; if (s * (h - edge) < 0) { sum += 2; if (sum > 6) return sum; } else if (s * (h - stop) < 0) stop = h; } // beyond that everything is open
    for (int j = 0; j < N; j++) if (red(j) != mine) { R from = j == but ? t + s * 0.02 : t; if (s * (stop - from) <= 0) continue; R h = touch(N, j, from, stop); if (h < 0) continue; sum += s * (h - edge) < 1e-9 ? 2 : exp(-s * (h - edge) / 0.8) * (open(j, h) ? 0.35 : 1); if (sum > 6) return sum; }
    return sum;
  }
  R later(int i) { const int q = f.last[i]; return q < 0 ? price(i, f.hx[i], f.hy[i], f.th[i], f.px[i], f.py[i], -1) : price(i, f.sx(q), f.sy(q), f.t[q >> 1], f.px[i], f.py[i], f.ball[q ^ 1]); } // what its way costs as it is
  static void cheapest(vector<Plan> &p) { std::sort(p.begin(), p.end(), [](const Plan &a, const Plan &b) { return a.cost < b.cost; }); }
  bool wild(R a, R b, const R *o = nullptr) const { return hypot(a, b) > max(2.2 * speed, o ? 1.15 * hypot(o[2], o[3]) : 0); } // much faster than balls are, or than it came (o)

  // ==== knocks ============================================================================================================================================================================
  /** The velocities (v: of its first ball, then of its second) with which the balls of a knock leave it, outward, if it is turned by the angle c; they come with a and b. False where they would not meet. */
  bool leave(const R *a, const R *b, R x, R y, R c, R *v) const { R X = cos(c) * x - sin(c) * y, Y = sin(c) * x + cos(c) * y, k = (a[0] - b[0]) * X + (a[1] - b[1]) * Y; v[0] = a[0] - k * X; v[1] = a[1] - k * Y; v[2] = b[0] + k * X; v[3] = b[1] + k * Y; v[4] = X; v[5] = Y; return k < -0.03 * speed; }
  void put(int e, const R *v) { int i = f.ball[2 * e], j = f.ball[2 * e + 1]; f.px[i] = v[0]; f.py[i] = v[1]; f.px[j] = v[2]; f.py[j] = v[3]; f.nx[e] = v[4]; f.ny[e] = v[5]; }
  /** Two of one colour have met, in knock e, and are free from there on; they came with a and b. `tries` other angles for it are
   *  rated, and the best of them tried, `most` at the most, if they look better than `now`. */
  bool turned(int e, const R *a, const R *b, int tries, R least_, R widest, int power, R dear, R luck, int most, R now) {
    const int i = f.ball[2 * e], j = f.ball[2 * e + 1]; const R x = f.sx(2 * e), y = f.sy(2 * e), X = f.sx(2 * e + 1), Y = f.sy(2 * e + 1), t = f.t[e], nx = f.nx[e], ny = f.ny[e]; R v[6]; vector<Plan> plans;
    for (int z = 0; z < tries; z++) { const R c = (u() < 0.5 ? -1 : 1) * (least_ + widest * pow(u(), power)); if (leave(a, b, nx, ny, c, v)) plans.push_back({price(i, x, y, t, v[0], v[1], j) + price(j, X, Y, t, v[2], v[3], i) + dear * fabs(c) + luck * u(), c, 0, 0, 0, 0, 0}); } cheapest(plans);
    Kept was; keep(was); for (int k = 0; k < min(most, (int)plans.size()) && plans[k].cost < now; k++) { leave(a, b, nx, ny, plans[k].u, v); put(e, v); if (solve() && (valid() || push(5))) return true; back(was); } return false;
  }
  /** Two of one colour meet at a front: they bounce. If what comes of that looks like trouble, the knock is turned a little, by what happened before, to an angle that looks better. */
  void bounce(int side, const Event &ev, bool aimed) {
    const int i = ev.i, j = ev.j; const R t = ev.t; if (!open(i, t) || !open(j, t)) { unwind({{i, t}, {j, t}}); return; } // look again who meets next: what hung on them may reach back, by way of the other colour, to before this moment
    R a[4], b[4], v[6]; f.where(i, t - f.s[i] * 1e-9, a); f.where(j, t - f.s[j] * 1e-9, b);
    const int e = f.insert(i, j, t); leave(a + 2, b + 2, f.nx[e], f.ny[e], 0, v); put(e, v); front[side] = t; forget(i, t); forget(j, t); ready(); if (!aimed) return; const R now = later(i) + later(j); if (now >= 0.25) turned(e, a + 2, b + 2, 60, 0.02, 1.2, 3, 0.25, 0, 4, now - 0.1);
  }
  /** Plans for a knock of i and j at t, whose centres then lie along (x, y): how hard, and on which side. `free`: j's way beyond is open too. */
  void knocks(int i, int j, R t, R x, R y, bool free, R softest, int tries, vector<Plan> &plans) {
    R a[4], b[4]; f.where(i, t, a); f.where(j, t, b); plans.clear();
    for (int z = 0; z < tries; z++) {
      int h = u() < 0.4 ? -1 : 1; R X = h * x, Y = h * y, hard = free ? fabs(speed * 0.8 * gauss() - (X * (a[2] - b[2]) + Y * (a[3] - b[3])) / 2) : speed * 0.9 * u(); if (hard < softest * speed || hard > 2.2 * speed) continue; // as hard as nature has them, or softer where j is bound
      Plan p{0, a[2] + hard * X, a[3] + hard * Y, b[2] - hard * X, b[3] - hard * Y, h, hard}; if (wild(p.u, p.w, a) || wild(p.U, p.V, b)) continue; p.cost = price(i, a[0], a[1], t, p.u, p.w, j) + 0.3 * u(); if (p.cost > 5) continue; p.cost += free ? price(j, b[0], b[1], t, p.U, p.V, i) : 1.2 * hard / speed; if (p.cost < 5) plans.push_back(p);
    }
    cheapest(plans);
  }
  /** The knock of such a plan, with the film brought into balance; it has to be at least so hard. */
  bool hit(int i, int j, R t, const Plan &p, bool free, R softest, int rounds) {
    const int e = f.insert(i, j, t); if (p.side < 0) { f.nx[e] *= -1; f.ny[e] *= -1; } f.px[i] = p.u; f.py[i] = p.w; forget(i, t); if (free) { f.px[j] = p.U; f.py[j] = p.V; forget(j, t); } if (!solve() || f.lam[e] < softest * speed) return false;
    if (free) for (int side = 0; side < 2; side++) pullBack(side, f.t[e]); return valid() || (push(rounds) && f.lam[e] > softest * speed);
  }
  /** Red and blue meet at a front. They bounce, or the one that comes is turned so that they miss, on this side or on the other. False if nothing helps. */
  bool meet(int side, const Event &ev) {
    const int i = ev.i, j = ev.j; const R s = side ? -1 : 1; if (!open(i, ev.t)) { unwind({{i, ev.t}}); return true; } Near m; if (!nearestTo(i, j, ev.t, side ? 0 : ev.t, side ? ev.t : T, D, m)) { front[side] = ev.t; return true; }
    const R t = m.t, sg = m.i == i ? 1 : -1; Kept was, got; keep(was); R score = 1e9; auto take = [&](R c) { c += 0.1 * u(); if (c < score) { score = c; keep(got); } }; const bool free = open(j, t), loose = free || cone(j, t) <= 4;
    if (u() < 0.95 && (loose || u() < 0.3)) { vector<Plan> plans; knocks(i, j, t, sg * m.x, sg * m.y, loose, 0.12, 120, plans); for (int k = 0; k < min(2, (int)plans.size()) && score > 1e8; k++) { if (loose && !free) unwind({{j, t}}); Near z; if (nearestTo(i, j, t, t - 0.01, t + 0.01, 1.01 * D, z) && hit(i, j, t, plans[k], loose, 0.05, 5)) take(later(i) + (loose ? later(j) : 0.3) - 0.4); back(was); } } // unless what came of j had moved i as well
    if (score > 1e8 || (score > 0.8 && u() < 0.2)) for (int far = 0; far < 2 && (score > 1.2 || u() < 0.2); far++) {
      const R past = min(T, max(0.0, t + s * 0.05)); promised[key(i, j)] = s > 0 ? pair<R, R>(min(t, front[1]), past) : pair<R, R>(past, max(t, front[0])); Pass p; p.i = i; p.j = j; p.t = t; p.x = m.x; p.y = m.y; p.far = far; if (push(14, Aim(), p)) take(later(i) + 0.1 * far); back(was);
    }
    if (score > 1e8) return false; back(got); return true;
  }
  /** Give the knock of ball i that lies `deep` knocks before t another angle, and let everything that came of it come anew. False if it keeps the one it had. */
  bool again(int i, R t, int deep) {
    int q = before(i, t); for (int k = 0; k < deep && q >= 0; k++) q = f.prv[q];
    if (q < 0) { unwind({{i, f.th[i]}}); R best = 1e9, A = 0, B = 0; for (int z = 0; z < 40;) { R a = speed / sqrt(2.0) * gauss(), b = speed / sqrt(2.0) * gauss(); if (wild(a, b)) continue; z++; const R c = price(i, f.hx[i], f.hy[i], f.th[i], a, b, -1) + u(); if (c < best) { best = c; A = a; B = b; } } f.px[i] = A; f.py[i] = B; ready(); return true; } // it leaves home another way
    const int j = f.ball[q ^ 1]; const R te = f.t[q >> 1], s = f.s[i]; if (red(i) != red(j)) { unwind({{i, te}}); return true; } // they meet anew, and it may go otherwise
    unwind({{i, te + s * 1e-9}, {j, te + s * 1e-9}}); q = f.last[i]; while (q >= 0 && !(f.ball[q ^ 1] == j && fabs(f.t[q >> 1] - te) < 1e-9)) q = f.prv[q]; if (q < 0) return false; pullBack(!red(i), te);
    const int e = q >> 1; const R a[2] = {f.ux[2 * e], f.uy[2 * e]}, b[2] = {f.ux[2 * e + 1], f.uy[2 * e + 1]}; return turned(e, a, b, 90, 0.05, 2.2, 2, 0.15, 0.6, 8, 1e9);
  }
  /** Red and blue could not get past each other. Give a knock that led there another angle: rather one of which little came since; `warm`: how much may have come of it. */
  bool upstream(const Event &ev, R warm) {
    struct Choice { int i, deep; R w; }; vector<Choice> all; R sum = 0;
    for (int k : {ev.i, ev.j}) { int q = before(k, ev.t); for (int d = 0; d < 4; d++) { R at = q < 0 ? f.th[k] : f.t[q >> 1]; int c = cone(k, at + f.s[k] * 1e-9); if (q < 0) c += 3; else { int o = f.ball[q ^ 1]; c = max(c, cone(o, at + f.s[o] * 1e-9)); } R w = exp(-c / warm) * (k == ev.i ? 1 : 0.5) * (d ? 0.7 : 1); all.push_back({k, d, w}); sum += w; if (q < 0) break; q = f.prv[q]; } }
    R z = sum * u(); for (auto &c : all) if ((z -= c.w) <= 0) return again(c.i, ev.t, c.deep); return again(ev.i, ev.t, 0);
  }

  // ==== the film ==========================================================================================================================================================================
  void halves() { // from nothing: each colour alone, to the middle
    f.E = 0; std::fill(f.first.begin(), f.first.end(), -1); f.last = f.first; promised.clear(); vain.clear(); front[0] = 0; front[1] = T;
    for (int side = 0; side < 2; side++) {
      R q = 0; for (int i = side * n; i < side * n + n; i++) { f.px[i] = gauss(); f.py[i] = gauss(); q += f.px[i] * f.px[i] + f.py[i] * f.py[i]; } q = speed * sqrt(n / q); for (int i = side * n; i < side * n + n; i++) { f.px[i] *= q; f.py[i] *= q; } ready();
      for (;;) { Event b; for (int i = side * n; i < side * n + n; i++) for (int j = side * n; j < i; j++) { R t = touch(i, j, front[side], b.any ? b.t : T / 2); if (t >= 0 && (!b.any || (side ? t > b.t : t < b.t))) b = {true, true, i, j, t}; } if (!b.any) break; bounce(side, b, false); } front[side] = T / 2;
    }
  }
  std::map<array<int, 5>, int> vain; // encounters that nothing solved, who, when and where, and how often they came back
  /** On from where the fronts stand, until both are at their ends or the time is up. */
  template <class Clock> bool grow(Clock over) {
    vector<int> trouble(N, 0); for (long k = 0; !done() && !over(); k++) {
      const int side = front[0] >= T || (front[1] > 0 && T / 2 - front[1] < front[0] - T / 2) ? 1 : 0; Event e = next(side); if (!e.any) { front[side] = side ? 0 : T; continue; } if (k % 64 == 63) for (int &z : trouble) z -= z / 4;
      if (e.same) { bounce(side, e, true); if (!sound()) again(e.i, e.t, 1); continue; }
      R o[4]; f.where(e.i, e.t, o); int &known = vain[{e.i, e.j, (int)lround(e.t * 500), (int)lround(o[0] * 1000), (int)lround(o[1] * 1000)}]; const int c = known; if (u() * (c + 1) <= 1 && meet(side, e)) { trouble[e.i]++; continue; } // what was in vain before is tried less and less often
      known++; trouble[e.i] += 2; for (int z = 0; z < 3 && !upstream(e, 3 + 0.4 * trouble[e.i] + c + z); z++) ;
    }
    return done();
  }
  /** Make red i and blue j, who have met nobody beyond t, bounce off each other at about that time. */
  bool strike(int i, int j, R t) {
    Pass z; z.i = i; z.j = j; z.t = t; z.meet = true; promised[key(i, j)] = {t - 0.2, t + 0.2}; const bool ok = push(14, Aim(), z); promised.erase(key(i, j)); Near m; if (!ok || !nearestTo(i, j, t, t - 0.25, t + 0.25, 1.1 * D, m)) return false;
    Kept was; keep(was); const R sg = m.i == i ? 1 : -1; vector<Plan> plans; knocks(i, j, m.t, sg * m.x, sg * m.y, true, 0.2, 160, plans); for (int k = 0; k < min(6, (int)plans.size()); k++) { if (hit(i, j, m.t, plans[k], true, 0.15, 8)) return true; back(was); } return false;
  }
  /** One more try at a film in which red and blue meet more often: from `now`, in which they do so `have` times, to one that takes its place. */
  template <class Clock> bool enrich(Kept &now, int &have, Clock over) {
    back(now); struct Spot { int i, j; R t, w; }; vector<Spot> spots; R sum = 0; auto since = [&](int k, R t) { const int q = before(k, t); return fabs(t - (q < 0 ? f.th[k] : f.t[q >> 1])); };
    for (int i = 0; i < n; i++) for (int j = n; j < N; j++) nearest(j, i, T / 2 - 2, T / 2 + 2, 3 * D, [&](const Near &m) { if (min(since(i, m.t), since(j, m.t)) < 0.08) return; R w = exp(-(cone(i, m.t) + cone(j, m.t)) / 25.0 - (m.l - D) / (1.5 * D)); spots.push_back({i, j, m.t, w}); sum += w; });
    if (spots.empty()) return false; R z = sum * u(); size_t k = 0; while (k + 1 < spots.size() && (z -= spots[k].w) > 0) k++; const Spot s = spots[k]; unwind({{s.i, s.t}, {s.j, s.t}}); for (int side = 0; side < 2; side++) pullBack(side, s.t); vain.clear(); if (!strike(s.i, s.j, s.t) || !grow(over)) return false;
    const int c = cross(); if ((c < have && u() >= exp((c - have) / 0.7)) || !finish()) return false; have = c; keep(now); return true;
  }
};

// ---- a film in a file: numbers by name ------------------------------------------------------------------------------------------------------------------------------------------------------
template <class V> void put(std::ostream &o, const char *name, const V &v, int m) { o << ",\"" << name << "\":["; for (int i = 0; i < m; i++) o << (i ? "," : "") << v[i]; o << "]"; }
template <class V> void take(const string &text, const char *name, V &v) { size_t p = text.find("\"" + string(name) + "\":["); if (p == string::npos) { fprintf(stderr, "no %s in the file\n", name); exit(1); } const char *c = text.c_str() + p + strlen(name) + 4; for (size_t i = 0; *c != ']' && i < v.size(); i++) { char *e; v[i] = strtod(c, &e); c = *e == ',' ? e + 1 : e; } }
#define LIST(DO) DO(px, f.N) DO(py, f.N) DO(first, f.N) DO(last, f.N) DO(t, f.E) DO(cx, f.E) DO(cy, f.E) DO(nx, f.E) DO(ny, f.E) DO(ball, 2 * f.E) DO(prv, 2 * f.E) DO(nxt, 2 * f.E) DO(kx, 2 * f.E) DO(ky, 2 * f.E)

int main(int argc, char **argv) {
  std::map<string, string> a; for (int i = 1; i < argc; i += 2) { const string k = argv[i]; bool known = false; for (const char *z : {"--n", "--r", "--speed", "--home", "--seed", "--secs", "--more", "--each", "--in", "--out"}) known = known || k == z; if (!known || i + 1 == argc) { fprintf(stderr, "%s: %s\n", k.c_str(), known ? "its value is missing" : "not known here"); return 2; } a[k.substr(2)] = argv[i + 1]; }
  auto num = [&](const char *k, double d) { return a.count(k) ? atof(a[k].c_str()) : d; };
  string given; if (a.count("in")) { std::stringstream s; s << std::ifstream(a["in"]).rdbuf(); given = s.str(); if (given.empty()) { fprintf(stderr, "%s: nothing to read there\n", a["in"].c_str()); return 1; } } auto head = [&](const char *k, double d) { size_t p = given.find("\"" + string(k) + "\":"); return p == string::npos ? num(k, d) : atof(given.c_str() + p + strlen(k) + 3); };
  Grow G; Film &f = G.f; const int n = (int)head("n", 10); const long seed = (long)(a.count("seed") ? num("seed", 1) : head("seed", 1)); const double home = head("home", 0.62); G.init(n, head("r", 0.045), 6, head("speed", 0.33), home, seed);
  const auto t0 = std::chrono::steady_clock::now(); auto sec = [&] { return std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(); }; const double secs = num("secs", 20), more = num("more", 0), each = num("each", 4); bool done;
  if (given.empty()) do { G.halves(); done = G.grow([&] { return sec() > secs; }) && G.finish(); } while (!done && sec() < secs); // it grew, and two balls graze each other: from the beginning
  else { f.E = (int)head("E", 0);
#define TAKE(name, m) take(given, #name, f.name);
    LIST(TAKE) G.front[0] = G.T; G.front[1] = 0; G.ready(); done = G.finish(); }
  auto say = [&] { printf("%s after %.1f s: n %d, r %.4g, speed %.3g, home %.3g, seed %ld: from %.2f to %.2f, knocks %d, red with blue %d\n", done ? "FILM" : "none", sec(), n, G.r, G.speed, home, seed, G.front[1], G.front[0], f.E, G.cross()); fflush(stdout); }; say(); if (!done) return 1;
  auto write = [&] {
    if (!a.count("out")) return; f.solve(1e-12); vector<Two> x, v; const R left = f.start(x, v); if (!(left < 1e-26)) fprintf(stderr, "its start is known to %.1e only\n", left); std::ofstream o(a["out"]); o.precision(17);
    o << "{\"n\":" << n << ",\"r\":" << f.r << ",\"T\":" << f.T << ",\"home\":" << home << ",\"speed\":" << G.speed << ",\"seed\":" << seed << ",\"secs\":" << sec() << ",\"E\":" << f.E; vector<R> z(4 * f.N); // the start: x and y of every ball and then the speeds, each number as the sum of two
    for (int l = 0; l < 2; l++) { for (int i = 0; i < 2 * f.N; i++) { z[i] = l ? x[i].l : x[i].h; z[2 * f.N + i] = l ? v[i].l : v[i].h; } put(o, l ? "rest" : "start", z, 4 * f.N); }
#define PUT(name, m) put(o, #name, f.name, m);
    LIST(PUT) o << "}\n"; o.close(); if (!o) { fprintf(stderr, "%s cannot be written\n", a["out"].c_str()); exit(1); } };
  write(); if (more <= 0) return 0;
  Kept best, now; G.keep(best); now = best; int most = G.cross(), have = most; const double end = sec() + more;
  while (sec() < end) { const double stop = min(end, sec() + each); if (!G.enrich(now, have, [&] { return sec() > stop; })) continue; if (have > most) { most = have; best = now; } else if (have < most - 5) { now = best; have = most; } }
  G.back(best); say(); write(); return 0;
}
