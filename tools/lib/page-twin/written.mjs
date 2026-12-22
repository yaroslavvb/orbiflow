// written.mjs — what of a page is written and never run: its HTML and its style sheet, of which the walks see little (a word
// of the HTML only where a script comes to it; of the sheet what hides an element, and the variables). So the two pages'
// texts are held against each other as they stand, a tag to a line and a declaration to a line, each with all it stands in:
//
//   @media (max-width: 560px) .card .card-row { gap: 6px
//
// Their order counts too: of two rules of one weight the later one holds.
import { blocksOf } from './layout.mjs';

const SHEET = /<style[^>]*>([^]*?)<\/style>/gi, SCRIPT = /<script[^>]*>[^]*?<\/script>/gi;
const shut = (words) => words.replace(/\s+/g, ' ').trim();
const ONE = /(?:"[^"]*"|'[^']*'|\([^()]*(?:\([^()]*\)[^()]*)*\)|[^;])+/g;           // (a semicolon in quotes or brackets ends none)
/** A style sheet's declarations and statements, each with the heads of all it stands in. */
function linesOfSheet(css, within = '') {
  const each = (text, before) => (text.match(ONE) ?? []).map(shut).filter(Boolean).map((one) => `${before}${one}`);
  return blocksOf(css).flatMap(({ statements, head, body }) => {
    const at = `${within}${shut(head)} `;
    return [...each(statements, within ? `${within}{ ` : ''), ...(body.includes('{') ? linesOfSheet(body, at) : each(body, `${at}{ `))];
  });
}
/** A page's HTML without its script and its sheet, a line to a tag; then its sheet. */
export function linesOfPage(html) {
  const sheets = [...html.matchAll(SHEET)].map((m) => m[1].replace(/\/\*[^]*?\*\//g, ''));
  const tags = html.replace(SHEET, '<style>').replace(SCRIPT, '<script>').replace(/></g, '>\n<');
  return [...tags.split('\n').map((l) => l.trim()).filter(Boolean), ...linesOfSheet(sheets.join('\n'))];
}

/**
 * Two pages' written lines → { same, lines, gone, come, turned, passed }: the lines that one has and the other does not, and, where
 * both have the same ones, the first that stands elsewhere. A rule with a `drop` (compare.mjs, checkRules) leaves lines out of
 * both: how many, by its name, is `passed`.
 */
export function compareWritten(htmlA, htmlB, rules = []) {
  const passed = new Map(), isKept = (l) => {
    const rule = rules.find((r) => r.drop?.(l));
    if (rule) passed.set(rule.name, (passed.get(rule.name) || 0) + 1);
    return !rule;
  };
  const [a, b] = [htmlA, htmlB].map((html) => linesOfPage(html).filter(isKept));
  const less = (x, y) => {
    const left = new Map();
    for (const l of y) left.set(l, (left.get(l) || 0) + 1);
    return x.filter((l) => { const n = left.get(l) || 0; left.set(l, n - 1); return n <= 0; });
  };
  const gone = less(a, b), come = less(b, a), at = gone.length || come.length ? -1 : a.findIndex((l, i) => l !== b[i]);
  return { same: !gone.length && !come.length && at < 0, lines: a.length, gone, come, turned: at < 0 ? '' : a[at], passed };
}
