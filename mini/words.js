// A word is a list of letters counted from one. A negative letter is an
// inverse, so [1, -2] is a·b⁻¹. Once each letter stands for an element of
// some group, a word stands for the product of its letters there.
export const evaluator =
  ({ one, times, inverse }, letters) =>
  (word) =>
    word.reduce((product, l) => times(product, l > 0 ? letters[l - 1] : inverse(letters[-l - 1])), one);

export const reverse = (word) => word.map((l) => -l).reverse();

// The free group. Neighboring inverses cancel as two words are joined.
const free = {
  one: [],
  times: (a, b) => b.reduce((w, l) => (w.at(-1) === -l ? w.slice(0, -1) : [...w, l]), a),
  inverse: reverse,
};
export const substitute = (word, spellings) => evaluator(free, spellings)(word);

export const letterName = (i) => String.fromCharCode(97 + i);
