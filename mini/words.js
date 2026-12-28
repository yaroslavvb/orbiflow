// A word is a list of letters counted from one. A negative letter is an
// inverse, so [1, -2] is a·b⁻¹.
export const reverse = (word) => word.map((l) => -l).reverse();

// Spell every letter of a word in others. Neighboring inverses cancel.
export const substitute = (word, spellings) =>
  word
    .flatMap((l) => (l > 0 ? spellings[l - 1] : reverse(spellings[-l - 1])))
    .reduce((spelled, l) => (spelled.at(-1) === -l ? spelled.slice(0, -1) : [...spelled, l]), []);

export const letterName = (i) => String.fromCharCode(97 + i);
