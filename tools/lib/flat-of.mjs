// flat-of.mjs — the flat surfaces' names as a recorder asks for them, from whichever tree it plays: they stood in
// src/euclidean.js alone until Mon 21 Dec 2026, and in its parts since.

/** `src(file)`: a module of the tree that is played. */
export async function flatOf(src) {
  const parts = await Promise.all(['euclid-rosette.js', 'euclid-model.js'].map((f) => src(f).catch(() => null)));
  return Object.assign({}, await src('euclidean.js'), ...parts.filter(Boolean));
}
