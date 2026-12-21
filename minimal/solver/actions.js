// Each generator maps (ink,tick) to (p[ink],t ± tick). Signed letters
// are one-based. [1,-2] applies the inverse of B, then A.
export const identity = (n) => Array.from({ length: n }, (_, i) => i);
export const mod = (x, n) => ((x % n) + n) % n;

export function imagesOf({ n, col, perms, time, rev }) {
  const colors = identity(n);
  return time.map((t, i) => ({
    p: perms ? perms[i] : colors.map((j) => (j + col[i]) % n),
    t,
    r: rev[i],
  }));
}

export function inverse(p) {
  const q = [];
  p.forEach((v, i) => {
    q[v] = i;
  });
  return q;
}

// The link reader checks shape and range once. In the solver each period
// is at most 12, so ordinary integer arithmetic is exact throughout.
export function action(images, m) {
  const alphabet = new Map();
  images.forEach(({ p, t, r }, i) => {
    const sign = r ? -1 : 1;
    alphabet.set(i + 1, { p, t, sign });
    alphabet.set(-i - 1, { p: inverse(p), t: -sign * t, sign });
  });
  return (word) => {
    const p = identity(images[0]?.p.length ?? 1);
    let t = 0,
      sign = 1;
    for (let j = word.length - 1; j >= 0; j--) {
      const a = alphabet.get(word[j]);
      if (!a) throw Error('No generator for this letter.');
      for (let i = 0; i < p.length; i++) p[i] = a.p[p[i]];
      t = a.t + a.sign * t;
      sign *= a.sign;
    }
    return { p, t: mod(t, m), r: Number(sign < 0) };
  };
}

export function verify(basis, evaluate) {
  for (const w of basis.relations) {
    const { p, t, r } = evaluate(w);
    if (r || t || p.some((c, i) => c !== i)) {
      const names = [...new Set(w.map((l) => basis.gens[Math.abs(l) - 1].name))];
      const what = r ? 'time directions' : t ? 'time offsets' : 'colors';
      throw Error('No solution. The ' + what + ' disagree around a loop through ' + names.join(', ') + '.');
    }
  }
}
