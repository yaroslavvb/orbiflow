// film.hpp — a film of hard balls as its list of knocks.
//
// Red balls are at home at t = 0, blue ones at t = T. Every ball goes OUTWARD in its own time, red forward and blue backward, from its home from knock to knock, and after the
// last one it flies on with a velocity P of its own, its free end. Between knocks it goes straight, bouncing off the walls.
//
// For a given list (who meets whom, in which order) and given free ends there is one film at most, and it is the least of a convex function: the sum over all legs of
// (length)² / 2 (time), with each two balls that meet one diameter apart. So it is found by Newton's rule, whichever way an error would grow in time, and near a solution a
// little change of a free end changes the film a little. A list may have no film: then two knocks of a ball are pressed into one moment. And what a film may still do wrong is to
// have a knock in a wall, or to let two balls run through each other that do not meet in the list.
//
// A change is felt far away, but by less and less: from one knock to the next it falls to a third or a half. So after a change only the knocks round it are solved again, with an exact
// factor, and more are taken in where those are still pulled (solveNear). The whole film is solved, by conjugate gradients, where a change is everywhere and at the end.
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>
typedef double R;
using std::max;
using std::min;
using std::vector;

const int PARTS = 32; // parts of the film, for each of which a way knows its bounds and the piece it is on as that part begins
/** The way of a ball as it is seen: straight pieces from t[k] to t[k + 1], each with the leg it belongs to (the side of the knock at its outer end, or −1 − ball for a free end). It has room for 250; one that
 *  has more is cut short and not whole. */
struct Way { int n = 0; bool whole = true; R t[260], x[260], y[260], u[260], w[260]; int leg[260]; float x0[PARTS], x1[PARTS], y0[PARTS], y1[PARTS]; short at[PARTS]; };
struct Saved { int E = 0; vector<R> px, py, t, cx, cy, nx, ny, lam; vector<int> first, last, ball, prv, nxt, kx, ky; };

/** A number of 32 digits, as the sum of two. */
struct Two { R h = 0, l = 0; Two() {} Two(R a) : h(a) {} Two(R a, R b) : h(a + b), l(b - (h - a)) {} };
inline Two operator-(Two a) { a.h = -a.h; a.l = -a.l; return a; }
inline Two operator+(Two a, Two b) { const R s = a.h + b.h, z = s - a.h; return Two(s, (a.h - (s - z)) + (b.h - z) + a.l + b.l); }
inline Two operator-(Two a, Two b) { return a + -b; }
inline Two operator*(Two a, Two b) { const R p = a.h * b.h; return Two(p, std::fma(a.h, b.h, -p) + (a.h * b.l + a.l * b.h)); }
inline Two operator/(Two a, Two b) { const R q = a.h / b.h; a = a - b * Two(q); const R p = a.h / b.h; a = a - b * Two(p); return Two(q, p) + Two(a.h / b.h); }
inline Two root(Two a) { const Two x = std::sqrt(a.h); return x + (a - x * x) / (x + x); }

struct Film {
  int N, E = 0, cap; // balls, knocks
  R r, T, D, a, b, v0; // radius, time, diameter; how far a centre may be from the middle; a speed that turns times into lengths
  // of a ball: +1 for red and −1 for blue, its home and when it is there, its free end, its first and last knock (as sides)
  vector<R> s, th, hx, hy, px, py; vector<int> first, last;
  // of a knock e: when, the middle between the balls, the direction from its second ball to its first, and how hard it is
  vector<R> t, cx, cy, nx, ny, lam;
  // of a side q = 2e or 2e + 1: which ball, the sides before and after (outward), and in which image of the box this knock is as seen from the one before
  vector<int> ball, prv, nxt, kx, ky;
  // of the leg that ends at side q: its velocity and how long it lasts; and the velocities with which the ball comes to q and leaves it
  vector<R> vx, vy, d, ux, uy, wx, wy;
  vector<Way> way; vector<R> qx, qy; // the ways, and the free ends that they were made with

  static constexpr R WIDE = 1, HIGH = 0.575; // half the box
  void make(int N_, R r_, R T_, R v, int cap_) {
    N = N_; r = r_; T = T_; v0 = v; cap = cap_; D = 2 * r; a = WIDE - r; b = HIGH - r;
    for (auto *q : {&s, &th, &hx, &hy, &px, &py, &qx, &qy}) q->assign(N, 0);
    for (auto *q : {&first, &last}) q->assign(N, -1);
    for (auto *q : {&t, &cx, &cy, &nx, &ny, &lam}) q->assign(cap, 0);
    for (auto *q : {&vx, &vy, &d, &ux, &uy, &wx, &wy}) q->assign(2 * cap, 0);
    for (auto *q : {&ball, &prv, &nxt, &kx, &ky}) q->assign(2 * cap, 0);
    at.assign(cap, -1); way.resize(N + 1); // one more way, to try things on
  }
  R sx(int q) const { return cx[q >> 1] + (q & 1 ? -r : r) * nx[q >> 1]; } // where the ball of side q is at its knock
  R sy(int q) const { return cy[q >> 1] + (q & 1 ? -r : r) * ny[q >> 1]; }
  static int sign(int k) { return k & 1 ? -1 : 1; } // whether an image of the box is turned

  // ---- legs and knocks -------------------------------------------------------------------------------------------------------------------------------------------------------
  bool leg1(int q) {
    const int i = ball[q], p = prv[q]; const R xA = p < 0 ? hx[i] : sx(p), yA = p < 0 ? hy[i] : sy(p), dt = s[i] * (t[q >> 1] - (p < 0 ? th[i] : t[p >> 1])); if (!(dt > 1e-12)) return false;
    d[q] = dt; vx[q] = (2 * a * kx[q] + sign(kx[q]) * sx(q) - xA) / dt; vy[q] = (2 * b * ky[q] + sign(ky[q]) * sy(q) - yA) / dt; return true;
  }
  /** The slope of the function at knock e, by its time (as a length), its middle and its direction (as a length); and lam. Gives the greatest entry. */
  R knock1(int e, R *g) {
    R gt = 0, gx = 0, gy = 0, gs = 0, l = 0; const R mx = nx[e], my = ny[e];
    for (int z = 0; z < 2; z++) {
      const int q = 2 * e + z, i = ball[q], o = nxt[q]; const R sg = z ? -1 : 1, u0 = ux[q] = sign(kx[q]) * vx[q], u1 = uy[q] = sign(ky[q]) * vy[q], w0 = wx[q] = o < 0 ? px[i] : vx[o], w1 = wy[q] = o < 0 ? py[i] : vy[o], x = u0 - w0, y = u1 - w1;
      gx += x; gy += y; gs += sg * (-my * x + mx * y); l -= sg * (mx * x + my * y) / 2; gt += s[i] * 0.5 * (w0 * w0 + w1 * w1 - u0 * u0 - u1 * u1);
    }
    g[0] = gt / v0; g[1] = gx; g[2] = gy; g[3] = gs; lam[e] = l; return max(max(fabs(g[0]), fabs(gx)), max(fabs(gy), fabs(gs)));
  }
  bool all1() { R g[4]; for (int q = 0; q < 2 * E; q++) if (!leg1(q)) return false; for (int e = 0; e < E; e++) knock1(e, g); return true; }

  // ---- the knocks that are worked on: all, or those round a change; in the order of time -----------------------------------------------------------------------------------------
  vector<int> act, legs, at; bool whole = true; int gone = -1; R rim = 0; // gone: the leg that was pressed to nothing when it failed; rim: how hard the knocks next to the set are pulled
  /** The knocks `seeds` and those near them, `most` of them or what is within `deep` legs. */
  void set(const vector<int> &seeds, int most, int deep = 99) {
    for (int e : act) at[e] = -1; act.clear(); auto put = [&](int e) { if (at[e] < 0) { at[e] = 0; act.push_back(e); } }; for (int e : seeds) put(e); size_t from = 0;
    for (int k = 0; k < deep && (int)act.size() < most && from < act.size(); k++) for (size_t to = act.size(); from < to && (int)act.size() < most; from++) for (int q = 2 * act[from], z = 0; z < 2; z++, q++) for (int p : {prv[q], nxt[q]}) if (p >= 0) put(p >> 1);
    arrange();
  }
  void setAll() { vector<int> e(E); for (int k = 0; k < E; k++) e[k] = k; set(e, E); }
  /** Take in those next to the set that are pulled harder than `edge`, and their neighbours. */
  void widen(R edge) {
    R o[4]; vector<int> more; auto look = [&](int e) { if (at[e] < 0 && knock1(e, o) > edge) { at[e] = 0; more.push_back(e); } }; for (int q : legs) { look(q >> 1); if (prv[q] >= 0) look(prv[q] >> 1); }
    const size_t n = more.size(); for (size_t k = 0; k < n; k++) for (int q = 2 * more[k]; q < 2 * more[k] + 2; q++) for (int p : {prv[q], nxt[q]}) if (p >= 0 && at[p >> 1] < 0) { at[p >> 1] = 0; more.push_back(p >> 1); } act.insert(act.end(), more.begin(), more.end()); arrange();
  }
  void arrange() {
    whole = (int)act.size() == E; std::sort(act.begin(), act.end(), [&](int x, int y) { return t[x] < t[y]; }); for (size_t k = 0; k < act.size(); k++) at[act[k]] = (int)k;
    legs.clear(); for (int e : act) for (int q = 2 * e; q < 2 * e + 2; q++) { legs.push_back(q); int o = nxt[q]; if (o >= 0 && at[o >> 1] < 0) legs.push_back(o); }
  }
  bool refresh(R &most) { for (int q : legs) if (!leg1(q)) return false; G.resize(4 * act.size()); most = 0; for (size_t k = 0; k < act.size(); k++) most = max(most, knock1(act[k], &G[4 * k])); return true; }
  R value() const {
    R S = 0; for (int q : legs) S += (vx[q] * vx[q] + vy[q] * vy[q]) * d[q] / 2;
    for (int e : act) for (int q = 2 * e; q < 2 * e + 2; q++) if (nxt[q] < 0) { int i = ball[q]; S += s[i] * (px[i] * px[i] + py[i] * py[i]) / 2 * t[e] - px[i] * sx(q) - py[i] * sy(q); }
    return S;
  }

  // ---- its matrix: a 4 × 4 block for each knock (Dg) and one for each leg between two of them (Bk) ---------------------------------------------------------------------------------
  vector<R> G, coef, Dg, Bk; vector<int> la, lb, tied; // la, lb: where the outer and the inner end of a leg are in the set; tied: the two earlier knocks that a knock has a leg to
  void jac(int q, bool out, R *M) const { // how the place of side q's ball, as it comes (or leaves), answers to its knock
    const int e = q >> 1; const R sg = q & 1 ? -1 : 1, si = s[ball[q]] / v0; M[0] = -si * (out ? wx[q] : ux[q]); M[1] = 1; M[2] = 0; M[3] = -sg * ny[e]; M[4] = -si * (out ? wy[q] : uy[q]); M[5] = 0; M[6] = 1; M[7] = sg * nx[e];
  }
  void matrix() {
    const int m = (int)act.size(), L = (int)legs.size(); la.resize(L); lb.resize(L); coef.resize(11 * L); Dg.assign(16 * m, 0); Bk.assign(32 * m, 0); tied.assign(2 * m, -1); R J[8], K[8];
    for (int k = 0; k < m; k++) Dg[16 * k + 15] = 2 * max(lam[act[k]], 0.0) / r; // the balls are round
    for (int n = 0; n < L; n++) {
      const int q = legs[n], p = prv[q], x = at[q >> 1], y = p < 0 ? -1 : at[p >> 1]; la[n] = x; lb[n] = y; R w = 1 / d[q], *c = &coef[11 * n], fx = sign(kx[q]), fy = sign(ky[q]); c[8] = fx; c[9] = fy; c[10] = w;
      auto own = [&](int k, const R *M) { R *o = &Dg[16 * k]; for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) o[4 * i + j] += w * (M[i] * M[j] + M[4 + i] * M[4 + j]); };
      if (x >= 0) { jac(q, false, J); c[0] = J[0]; c[1] = J[4]; c[2] = J[3]; c[3] = J[7]; own(x, J); }
      if (y >= 0) { jac(p, true, K); c[4] = K[0]; c[5] = K[4]; c[6] = K[3]; c[7] = K[7]; own(y, K); }
      if (x < 0 || y < 0) continue;
      const int hi = max(x, y), lo = min(x, y), z = tied[2 * hi] == lo || tied[2 * hi] < 0 ? 0 : 1; tied[2 * hi + z] = lo; R *o = &Bk[16 * (2 * hi + z)]; const R *A = x > y ? J : K, *B = x > y ? K : J; for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) o[4 * i + j] -= w * (fx * A[i] * B[j] + fy * A[4 + i] * B[4 + j]);
    }
  }
  /** The lower factor of a 4 × 4 block, kept away from nothing. */
  static void lower(const R *M, const R *was, R *l) { for (int i = 0; i < 4; i++) for (int j = 0; j <= i; j++) { R v = M[4 * i + j]; for (int n = 0; n < j; n++) v -= l[4 * i + n] * l[4 * j + n]; const R o = fabs(was[5 * i]); if (i > j) l[4 * i + j] = v / l[5 * j]; else l[5 * i] = sqrt(v > 1e-9 * o + 1e-13 ? v : 1e-2 * o + 1e-9); } }

  // The exact factor, for a set that is not large. The knocks stand in the order of time, so that a knock is tied, in the factor, to those later ones only that share a ball that is under way
  static const int EXACT = 150; vector<int> from, row; vector<R> Lb, Ld, Li; vector<uint64_t> bits;
  void exact() {
    const int m = (int)act.size(), w = (m + 63) / 64; bits.assign(m * w, 0); for (int k = 0; k < m; k++) for (int z = 0; z < 2; z++) if (tied[2 * k + z] >= 0) bits[tied[2 * k + z] * w + k / 64] |= 1ull << (k % 64);
    from.resize(m + 1); row.clear();
    for (int k = 0; k < m; k++) { // which blocks there are, column by column: what a column has, the next one it touches gets too
      from[k] = (int)row.size(); const uint64_t *S = &bits[k * w]; int up = -1; for (int j = k / 64; j < w; j++) for (uint64_t v = S[j]; v; v &= v - 1) { int i = 64 * j + __builtin_ctzll(v); if (up < 0) up = i; row.push_back(i); }
      if (up >= 0) { uint64_t *P = &bits[up * w]; for (int j = up / 64; j < w; j++) P[j] |= S[j]; P[up / 64] &= ~(1ull << (up % 64)); }
    }
    from[m] = (int)row.size(); Lb.assign(16 * row.size(), 0); Ld = Dg; Li.assign(16 * m, 0);
    for (int k = 0; k < m; k++) for (int z = 0; z < 2; z++) { int p = tied[2 * k + z]; if (p < 0) continue; int c = from[p]; while (row[c] != k) c++; memcpy(&Lb[16 * c], &Bk[16 * (2 * k + z)], 16 * sizeof(R)); }
    for (int k = 0; k < m; k++) {
      R l[16], *I = &Li[16 * k]; lower(&Ld[16 * k], &Dg[16 * k], l); for (int c = 0; c < 4; c++) for (int i = c; i < 4; i++) { R v = i == c; for (int n = c; n < i; n++) v -= l[4 * i + n] * I[4 * n + c]; I[4 * i + c] = v / l[5 * i]; }
      for (int c = from[k]; c < from[k + 1]; c++) { R *B = &Lb[16 * c], C[16]; for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) { R v = 0; for (int n = 0; n <= j; n++) v += B[4 * i + n] * I[4 * j + n]; C[4 * i + j] = v; } memcpy(B, C, sizeof C); }
      for (int c = from[k]; c < from[k + 1]; c++) {
        const int j = row[c]; const R *A = &Lb[16 * c]; auto less = [&](R *o, const R *B) { for (int x = 0; x < 4; x++) for (int y = 0; y < 4; y++) o[4 * x + y] -= B[4 * x] * A[4 * y] + B[4 * x + 1] * A[4 * y + 1] + B[4 * x + 2] * A[4 * y + 2] + B[4 * x + 3] * A[4 * y + 3]; };
        less(&Ld[16 * j], A); for (int n = c + 1, o = from[j]; n < from[k + 1]; n++) { while (row[o] != row[n]) o++; less(&Lb[16 * o], &Lb[16 * n]); }
      }
    }
  }
  /** Matrix · X = X for W columns side by side: X holds number n of knock k, for all of them, at (4 k + n) W. exact() has to be fresh. */
  void exactly(R *X, int W) const {
    const int m = (int)act.size(); vector<R> y(4 * W);
    auto own = [&](const R *I, R *x, bool up) { for (int i = 0; i < 4; i++) { R *o = &y[i * W]; std::fill(o, o + W, 0.0); for (int j = up ? i : 0; j <= (up ? 3 : i); j++) { const R h = up ? I[4 * j + i] : I[4 * i + j], *p = x + j * W; for (int c = 0; c < W; c++) o[c] += h * p[c]; } } std::copy(y.begin(), y.end(), x); };
    for (int k = 0; k < m; k++) { R *x = X + 4 * W * k; own(&Li[16 * k], x, false); for (int n = from[k]; n < from[k + 1]; n++) { const R *B = &Lb[16 * n]; R *o = X + 4 * W * row[n]; for (int i = 0; i < 4; i++, o += W) for (int j = 0; j < 4; j++) { const R h = B[4 * i + j], *p = x + j * W; for (int c = 0; c < W; c++) o[c] -= h * p[c]; } } }
    for (int k = m - 1; k >= 0; k--) { R *x = X + 4 * W * k; for (int n = from[k]; n < from[k + 1]; n++) { const R *B = &Lb[16 * n], *o = X + 4 * W * row[n]; for (int i = 0; i < 4; i++, o += W) for (int j = 0; j < 4; j++) { const R h = B[4 * i + j]; R *p = x + j * W; for (int c = 0; c < W; c++) p[c] -= h * o[c]; } } own(&Li[16 * k], x, true); }
  }

  // For a large set: conjugate gradients, helped by a factor that leaves out what would fill in
  vector<R> Di, resid, zed, dir, Adir, back;
  void factor() {
    const int m = (int)act.size(); Di.resize(16 * m); R M[16], C[16], l[16];
    for (int k = 0; k < m; k++) {
      memcpy(M, &Dg[16 * k], sizeof M);
      for (int z = 0; z < 2; z++) {
        const int p = tied[2 * k + z]; if (p < 0) continue; const R *B = &Bk[16 * (2 * k + z)], *I = &Di[16 * p];
        for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) { R v = 0; for (int n = 0; n < 4; n++) v += B[4 * i + n] * I[4 * n + j]; C[4 * i + j] = v; }
        for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) { R v = 0; for (int n = 0; n < 4; n++) v += C[4 * i + n] * B[4 * j + n]; M[4 * i + j] -= v; }
      }
      lower(M, M, l); R *I = &Di[16 * k];
      for (int c = 0; c < 4; c++) { R y[4] = {0, 0, 0, 0}; for (int i = c; i < 4; i++) { R v = i == c; for (int n = c; n < i; n++) v -= l[4 * i + n] * y[n]; y[i] = v / l[5 * i]; } for (int i = 3; i >= 0; i--) { R v = y[i]; for (int n = i + 1; n < 4; n++) v -= l[4 * n + i] * y[n]; y[i] = v / l[5 * i]; } for (int i = 0; i < 4; i++) I[4 * i + c] = y[i]; }
    }
  }
  void times(const R *p, R *o) const {
    const int m = (int)act.size(); for (int k = 0; k < m; k++) { o[4 * k] = o[4 * k + 1] = o[4 * k + 2] = 0; o[4 * k + 3] = 2 * max(lam[act[k]], 0.0) / r * p[4 * k + 3]; }
    for (size_t n = 0; n < legs.size(); n++) {
      const R *c = &coef[11 * n]; const int x = la[n], y = lb[n]; R A = 0, B = 0; if (x >= 0) { const R *q = p + 4 * x; A = c[0] * q[0] + q[1] + c[2] * q[3]; B = c[1] * q[0] + q[2] + c[3] * q[3]; }
      if (y >= 0) { const R *q = p + 4 * y; A -= c[8] * (c[4] * q[0] + q[1] + c[6] * q[3]); B -= c[9] * (c[5] * q[0] + q[2] + c[7] * q[3]); } A *= c[10]; B *= c[10];
      if (y >= 0) { R *u = o + 4 * y, a3 = c[8] * A, b3 = c[9] * B; u[0] -= c[4] * a3 + c[5] * b3; u[1] -= a3; u[2] -= b3; u[3] -= c[6] * a3 + c[7] * b3; }
      if (x >= 0) { R *u = o + 4 * x; u[0] += c[0] * A + c[1] * B; u[1] += A; u[2] += B; u[3] += c[2] * A + c[3] * B; }
    }
  }
  void precondition(const R *b_, R *x) {
    const int m = (int)act.size(); back.assign(4 * m, 0); auto mul = [](const R *M, const R *q, int i) { return M[4 * i] * q[0] + M[4 * i + 1] * q[1] + M[4 * i + 2] * q[2] + M[4 * i + 3] * q[3]; };
    for (int k = 0; k < m; k++) { R v[4] = {b_[4 * k], b_[4 * k + 1], b_[4 * k + 2], b_[4 * k + 3]}; for (int z = 0; z < 2; z++) { int p = tied[2 * k + z]; if (p >= 0) for (int i = 0; i < 4; i++) v[i] -= mul(&Bk[16 * (2 * k + z)], x + 4 * p, i); } for (int i = 0; i < 4; i++) x[4 * k + i] = mul(&Di[16 * k], v, i); }
    for (int k = m - 1; k >= 0; k--) { R *q = x + 4 * k; const R *v = &back[4 * k]; for (int i = 0; i < 4; i++) q[i] -= mul(&Di[16 * k], v, i); for (int z = 0; z < 2; z++) { int p = tied[2 * k + z]; if (p < 0) continue; const R *M = &Bk[16 * (2 * k + z)]; R *u = &back[4 * p]; for (int j = 0; j < 4; j++) u[j] += M[j] * q[0] + M[4 + j] * q[1] + M[8 + j] * q[2] + M[12 + j] * q[3]; } }
  }
  /** Matrix · x = b, until the misfit (squared) is `part` of what it was. factor() has to be fresh. */
  void linear(const R *b_, R *x, R part) {
    const int n = 4 * (int)act.size(); resid.assign(b_, b_ + n); zed.resize(n); Adir.resize(n); std::fill(x, x + n, 0.0); precondition(resid.data(), zed.data()); dir = zed; R rz = 0; for (int i = 0; i < n; i++) rz += resid[i] * zed[i]; const R goal = rz * part;
    for (int k = 0; k < 4 * n + 40 && rz > goal && rz > 0; k++) {
      times(dir.data(), Adir.data()); R pa = 0, nw = 0; for (int i = 0; i < n; i++) pa += dir[i] * Adir[i]; if (!(pa > 0)) break; const R al = rz / pa; for (int i = 0; i < n; i++) { x[i] += al * dir[i]; resid[i] -= al * Adir[i]; }
      precondition(resid.data(), zed.data()); for (int i = 0; i < n; i++) nw += resid[i] * zed[i]; const R be = nw / rz; rz = nw; for (int i = 0; i < n; i++) dir[i] = zed[i] + be * dir[i];
    }
  }

  // ---- solving -----------------------------------------------------------------------------------------------------------------------------------------------------------------
  /** Newton's rule on the set, downhill all the way, until the slope is under `tol` (in speeds). False where it does not come there, as when two knocks of a ball are pressed into one moment. */
  bool descend(R tol, int rounds) {
    gone = -1; rim = 0; R most; if (!refresh(most)) return false; R S = value(); const int m = (int)act.size(); vector<R> was(5 * m), rhs(4 * m), X(4 * m), lasted(legs.size()); for (size_t n = 0; n < legs.size(); n++) lasted[n] = d[legs[n]];
    for (int round = 0; most >= tol; round++) {
      if (round == rounds) return false; matrix(); for (int i = 0; i < 4 * m; i++) rhs[i] = -G[i];
      if (m <= EXACT) { exact(); X = rhs; exactly(X.data(), 1); } else { factor(); const R z = most / v0; linear(rhs.data(), X.data(), min(1e-2, max(1e-12, z * z))); } // the nearer, the more exactly
      R f = 1, down = 0; for (int k = 0; k < m; k++) { f = min(f, 0.6 * r / (fabs(X[4 * k + 3]) + 1e-30)); for (int i = 0; i < 4; i++) down += G[4 * k + i] * X[4 * k + i]; }
      for (size_t n = 0; n < legs.size(); n++) { const R h = s[ball[legs[n]]] * ((la[n] < 0 ? 0 : X[4 * la[n]]) - (lb[n] < 0 ? 0 : X[4 * lb[n]])) / v0; if (h < 0) f = min(f, 0.8 * d[legs[n]] / -h); } // no leg may last less than no time
      for (int k = 0; k < m; k++) { const int e = act[k]; R *o = &was[5 * k]; o[0] = t[e]; o[1] = cx[e]; o[2] = cy[e]; o[3] = nx[e]; o[4] = ny[e]; }
      bool ok = false; for (int tries = 0; tries < 10 && !ok; tries++, f /= 2.5) {
        for (int k = 0; k < m; k++) shift(act[k], &was[5 * k], &X[4 * k], f);
        R n; if (!refresh(n)) continue; const R Z = value(); if (Z <= S + 1e-4 * f * down || (most < 1e-3 * v0 && n < 0.7 * most)) { ok = true; S = Z; most = n; }
      }
      if (round >= 2) for (size_t n = 0; n < legs.size(); n++) if (d[legs[n]] < 0.04 * lasted[n]) { gone = legs[n]; return false; }
      if (!ok && most >= 30 * tol) return false; if (!ok) break; if (round > 12 && most > 1e-2 * v0) return false;
    }
    if (!whole) { R o[4]; for (int q : legs) { const int e = q >> 1, p = prv[q]; if (at[e] < 0) rim = max(rim, knock1(e, o)); if (p >= 0 && at[p >> 1] < 0) rim = max(rim, knock1(p >> 1, o)); } }
    return true;
  }
  /** Knock e goes the part f of the step z from where it was (o). */
  void shift(int e, const R *o, const R *z, R f) { t[e] = o[0] + f * z[0] / v0; cx[e] = o[1] + f * z[1]; cy[e] = o[2] + f * z[2]; const R h = f * z[3] / r, x = o[3] - h * o[4], y = o[4] + h * o[3], l = sqrt(x * x + y * y); nx[e] = x / l; ny[e] = y / l; }
  bool solve(R tol = 1e-8, int rounds = 40) { setAll(); return !E || descend(tol, rounds); }
  /** The same after a change at `seeds`: first with the knocks round them alone, and with more where those beyond are pulled harder than `edge`. */
  bool solveNear(const vector<int> &seeds, R tol, R edge) { set(seeds, seeds.empty() ? 0 : 45); if (seeds.empty()) return true; for (;;) { if (!descend(tol, 14)) return false; if (rim <= edge) return true; if ((int)act.size() > 0.6 * E) return solve(tol, 14); widen(edge); } }
  vector<char> moved; // the balls that a polish may have moved
  /** Wherever the slope is over `tol`, solve again, with as much round it as that takes. */
  bool polish(R tol) {
    moved.assign(N, 0); R g[4]; vector<int> off; for (int q = 0; q < 2 * E; q++) if (!leg1(q)) return false;
    for (int k = 0; k < 6; k++) { off.clear(); for (int e = 0; e < E; e++) if (knock1(e, g) >= tol) off.push_back(e); if (off.empty()) return true; if ((int)off.size() > E / 3 || k > 3 ? !solve(tol / 2) : !solveNear(off, tol / 2, tol / 2)) return false; for (int q : legs) moved[ball[q]] = 1; }
    return false;
  }
  /** Where everybody is at t = 0 and how fast (x and y of each ball in turn), to 32 digits: what is still wrong at the knocks is worked out with so many, and mended until nothing is. Gives what is left. */
  R start(vector<Two> &X, vector<Two> &V) {
    const Two A = Two(WIDE) - Two(r), B = Two(HIGH) - Two(r); vector<Two> t_(E), x(E), y(E), n(E), m(E), u(2 * E), w(2 * E); for (int e = 0; e < E; e++) { t_[e] = t[e]; x[e] = cx[e]; y[e] = cy[e]; const Two l = root(Two(nx[e]) * Two(nx[e]) + Two(ny[e]) * Two(ny[e])); n[e] = Two(nx[e]) / l; m[e] = Two(ny[e]) / l; }
    auto PX = [&](int q) { const Two z = Two(r) * n[q >> 1]; return q & 1 ? x[q >> 1] - z : x[q >> 1] + z; }; auto PY = [&](int q) { const Two z = Two(r) * m[q >> 1]; return q & 1 ? y[q >> 1] - z : y[q >> 1] + z; }; auto turned = [](int k, Two z) { return k & 1 ? -z : z; };
    vector<R> rhs(4 * E), z(4 * E); R left = 1e9; setAll(); if (E) { R most; if (!refresh(most)) return 1e9; matrix(); factor(); }
    for (int round = 0; round < 9; round++) {
      for (int q = 0; q < 2 * E; q++) { const int i = ball[q], p = prv[q]; const Two dt = Two(s[i]) * (t_[q >> 1] - (p < 0 ? Two(th[i]) : t_[p >> 1])); u[q] = (Two(2.0 * kx[q]) * A + turned(kx[q], PX(q)) - (p < 0 ? Two(hx[i]) : PX(p))) / dt; w[q] = (Two(2.0 * ky[q]) * B + turned(ky[q], PY(q)) - (p < 0 ? Two(hy[i]) : PY(p))) / dt; }
      R most = 0; for (int e = 0; e < E; e++) { Two g[4]; for (int q = 2 * e; q < 2 * e + 2; q++) { const int i = ball[q], o = nxt[q]; const Two a_ = turned(kx[q], u[q]), b_ = turned(ky[q], w[q]), c = o < 0 ? Two(px[i]) : u[o], d_ = o < 0 ? Two(py[i]) : w[o], h = n[e] * (b_ - d_) - m[e] * (a_ - c); g[0] = g[0] + Two(s[i] / 2) * (c * c + d_ * d_ - a_ * a_ - b_ * b_); g[1] = g[1] + a_ - c; g[2] = g[2] + b_ - d_; g[3] = q & 1 ? g[3] - h : g[3] + h; }
        for (int k = 0; k < 4; k++) { rhs[4 * e + k] = -(k ? g[k].h : g[k].h / v0); most = max(most, fabs(rhs[4 * e + k])); } }
      const bool enough = round > 2 && most > 0.1 * left; left = most; if (enough) break; vector<R> in(4 * E); for (int e = 0; e < E; e++) for (int k = 0; k < 4; k++) in[4 * at[e] + k] = rhs[4 * e + k]; if (E) linear(in.data(), z.data(), 1e-24);
      for (int e = 0; e < E; e++) { const R *o = &z[4 * at[e]]; t_[e] = t_[e] + Two(o[0]) / Two(v0); x[e] = x[e] + Two(o[1]); y[e] = y[e] + Two(o[2]); const Two h = Two(o[3]) / Two(r), p = n[e] - h * m[e], q = m[e] + h * n[e], l = root(p * p + q * q); n[e] = p / l; m[e] = q / l; }
    }
    X.assign(2 * N, Two()); V = X; auto fold = [](Two z, Two h, Two &way) { for (;;) { if ((z - h).h > 0) { z = h + h - z; way = -way; } else if ((z + h).h < 0) { z = -(h + h) - z; way = -way; } else return z; } };
    for (int i = 0; i < N; i++) { // red as it leaves home; blue where its last flight ends, seen forward
      if (s[i] > 0) { const int q = first[i]; X[2 * i] = hx[i]; X[2 * i + 1] = hy[i]; V[2 * i] = q < 0 ? Two(px[i]) : u[q]; V[2 * i + 1] = q < 0 ? Two(py[i]) : w[q]; continue; }
      const int q = last[i]; const Two h = q < 0 ? Two(T) : t_[q >> 1]; V[2 * i] = -px[i]; V[2 * i + 1] = -py[i]; X[2 * i] = fold((q < 0 ? Two(hx[i]) : PX(q)) + Two(px[i]) * h, A, V[2 * i]); X[2 * i + 1] = fold((q < 0 ? Two(hy[i]) : PY(q)) + Two(py[i]) * h, B, V[2 * i + 1]);
    }
    return left;
  }

  // ---- ways ------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  static int fly(Way &W, int n, R t0, R t1, R x, R y, R u, R w, R a, R b, R s, int leg) { // straight on from t0 outward to t1, turned at the walls; gives how many pieces there are now
    const R dt = fabs(t1 - t0); R done = 0;
    for (;;) {
      const R tx = u > 0 ? (a - x) / u : u < 0 ? (-a - x) / u : 1e9, ty = w > 0 ? (b - y) / w : w < 0 ? (-b - y) / w : 1e9, h = min(min(tx, ty), dt - done); W.t[n] = t0 + s * done; W.x[n] = x; W.y[n] = y; W.u[n] = u; W.w[n] = w; W.leg[n] = leg; if (++n > 250) return n;
      if (h >= dt - done) return n; done += max(h, 0.0); x += u * h; y += w * h; if (tx <= ty) { u = -u; x = x > 0 ? a : -a; } if (ty <= tx) { w = -w; y = y > 0 ? b : -b; }
    }
  }
  static void forward(Way &W, int n, R from) { // pieces that were made backward in time, put to run forward from `from`
    R e[260]; for (int k = 0; k < n; k++) { e[k] = k + 1 < n ? W.t[k + 1] : from; const R h = W.t[k] - e[k]; W.x[k] += W.u[k] * h; W.y[k] += W.w[k] * h; W.u[k] = -W.u[k]; W.w[k] = -W.w[k]; }
    std::copy(e, e + n, W.t); for (R *A : {W.t, W.x, W.y, W.u, W.w}) std::reverse(A, A + n); std::reverse(W.leg, W.leg + n);
  }
  void path(int i) { // the whole way of ball i; beyond its last knock it flies on to the end of time
    qx[i] = px[i]; qy[i] = py[i]; Way &W = way[i]; int n = 0, q = first[i]; R t0 = th[i], x = hx[i], y = hy[i]; while (q >= 0 && n < 240) { n = fly(W, n, t0, t[q >> 1], x, y, vx[q], vy[q], a, b, s[i], q); t0 = t[q >> 1]; x = sx(q); y = sy(q); q = nxt[q]; }
    n = fly(W, n, t0, s[i] > 0 ? T : 0, x, y, px[i], py[i], a, b, s[i], -1 - i); W.whole = q < 0 && n <= 250; if (s[i] < 0) forward(W, n, 0); W.n = n; W.t[n] = T; bounds(W);
  }
  void paths() { for (int i = 0; i < N; i++) path(i); }
  void bounds(Way &W) const { // of a way that goes from W.t[0] to W.t[W.n]: in each part of the film
    const R h = T / PARTS, begin = W.t[0], end = W.t[W.n]; int p = 0;
    for (int k = 0; k < PARTS; k++) {
      R lo = k * h, hi = lo + h; while (p < W.n - 1 && W.t[p + 1] <= lo) p++; W.at[k] = (short)p; lo = max(lo, begin); hi = min(hi, end); if (lo > hi) { W.x0[k] = W.y0[k] = 1e9f; W.x1[k] = W.y1[k] = -1e9f; continue; }
      R q = lo - W.t[p], x = W.x[p] + W.u[p] * q, y = W.y[p] + W.w[p] * q, X0 = x, X1 = x, Y0 = y, Y1 = y; auto take = [&](R x, R y) { X0 = min(X0, x); X1 = max(X1, x); Y0 = min(Y0, y); Y1 = max(Y1, y); };
      int c = p; for (; c < W.n - 1 && W.t[c + 1] < hi; c++) take(W.x[c + 1], W.y[c + 1]); q = hi - W.t[c]; take(W.x[c] + W.u[c] * q, W.y[c] + W.w[c] * q); W.x0[k] = (float)(X0 - 1e-6); W.x1[k] = (float)(X1 + 1e-6); W.y0[k] = (float)(Y0 - 1e-6); W.y1[k] = (float)(Y1 + 1e-6);
    }
  }
  /** The parts of the film in which two ways may come as near as `lim`, as bits. */
  static uint32_t close(const Way &A, const Way &B, float lim) {
    int o[PARTS], any = 0; for (int k = 0; k < PARTS; k++) { o[k] = (A.x0[k] < B.x1[k] + lim) & (B.x0[k] < A.x1[k] + lim) & (A.y0[k] < B.y1[k] + lim) & (B.y0[k] < A.y1[k] + lim); any |= o[k]; }
    uint32_t m = 0; if (any) for (int k = 0; k < PARTS; k++) m |= (uint32_t)o[k] << k; return m;
  }
  /** Where ball i is at a time and with which velocity, outward: o = x, y, u, w. */
  void where(int i, R time, R *o) const { const Way &S = way[i]; int p = 0; while (p < S.n - 1 && S.t[p + 1] <= time) p++; const R h = time - S.t[p]; o[0] = S.x[p] + S.u[p] * h; o[1] = S.y[p] + S.w[p] * h; o[2] = s[i] * S.u[p]; o[3] = s[i] * S.w[p]; }

  // ---- the list ----------------------------------------------------------------------------------------------------------------------------------------------------------------------
  /** A knock of balls i and j at a time, where they are then. */
  int insert(int i, int j, R time) {
    if (E + 1 >= cap) { fprintf(stderr, "too many knocks\n"); exit(1); }
    struct { int p, kx, ky; R x, y; } o[2]; const int e = E, who[2] = {i, j};
    for (int z = 0; z < 2; z++) {
      const int k = who[z]; int p = -1, n = first[k]; while (n >= 0 && s[k] * (time - t[n >> 1]) > 0) { p = n; n = nxt[n]; }
      const R dt = s[k] * (time - (p < 0 ? th[k] : t[p >> 1])), x = (p < 0 ? hx[k] : sx(p)) + dt * (n < 0 ? px[k] : vx[n]), y = (p < 0 ? hy[k] : sy(p)) + dt * (n < 0 ? py[k] : vy[n]); const int K = (int)lround(x / (2 * a)), L = (int)lround(y / (2 * b)); o[z] = {p, K, L, sign(K) * (x - 2 * a * K), sign(L) * (y - 2 * b * L)};
    }
    const R x = o[0].x - o[1].x, y = o[0].y - o[1].y, l = sqrt(x * x + y * y) + 1e-300; E++; t[e] = time; cx[e] = (o[0].x + o[1].x) / 2; cy[e] = (o[0].y + o[1].y) / 2; nx[e] = x / l; ny[e] = y / l;
    for (int z = 0; z < 2; z++) {
      const int k = who[z], q = 2 * e + z, p = o[z].p, n = p < 0 ? first[k] : nxt[p], K = o[z].kx, L = o[z].ky; ball[q] = k; prv[q] = p; nxt[q] = n; kx[q] = K; ky[q] = L; if (p < 0) first[k] = q; else nxt[p] = q;
      if (n < 0) { last[k] = q; px[k] *= sign(K); py[k] *= sign(L); } else { prv[n] = q; kx[n] = sign(K) * (kx[n] - K); ky[n] = sign(L) * (ky[n] - L); }
    }
    return e;
  }
  /** Take the marked knocks out: with each of them has to go all that comes after it for its two balls. A ball flies on from the last one it keeps as it left it. */
  void remove(const vector<char> &dead) {
    for (int i = 0; i < N; i++) { int q = first[i], l = -1; while (q >= 0 && !dead[q >> 1]) { l = q; q = nxt[q]; } if (q < 0) continue; px[i] = vx[q]; py[i] = vy[q]; if (l >= 0) nxt[l] = -1; else first[i] = -1; last[i] = l; }
    vector<int> to(E, -1); int n = 0; for (int e = 0; e < E; e++) if (!dead[e]) to[e] = n++; auto now = [&](int q) { return q < 0 ? -1 : 2 * to[q >> 1] + (q & 1); };
    for (int e = 0; e < E; e++) if (to[e] >= 0) { const int k = to[e]; for (auto *v : {&t, &cx, &cy, &nx, &ny, &lam}) (*v)[k] = (*v)[e]; for (int z = 0; z < 2; z++) { const int p = 2 * e + z, q = 2 * k + z; ball[q] = ball[p]; prv[q] = now(prv[p]); nxt[q] = now(nxt[p]); kx[q] = kx[p]; ky[q] = ky[p]; } }
    E = n; for (int i = 0; i < N; i++) { first[i] = now(first[i]); last[i] = now(last[i]); }
  }
  void save(Saved &o) const {
    o.E = E; o.px = px; o.py = py; o.first = first; o.last = last; auto cut = [](auto &to, const auto &from, int k) { to.assign(from.begin(), from.begin() + k); };
    cut(o.t, t, E); cut(o.cx, cx, E); cut(o.cy, cy, E); cut(o.nx, nx, E); cut(o.ny, ny, E); cut(o.lam, lam, E); cut(o.ball, ball, 2 * E); cut(o.prv, prv, 2 * E); cut(o.nxt, nxt, 2 * E); cut(o.kx, kx, 2 * E); cut(o.ky, ky, 2 * E);
  }
  void load(const Saved &o) {
    E = o.E; px = o.px; py = o.py; first = o.first; last = o.last; auto put = [](const auto &from, auto &to) { std::copy(from.begin(), from.end(), to.begin()); };
    put(o.t, t); put(o.cx, cx); put(o.cy, cy); put(o.nx, nx); put(o.ny, ny); put(o.lam, lam); put(o.ball, ball); put(o.prv, prv); put(o.nxt, nxt); put(o.kx, kx); put(o.ky, ky);
  }
};
