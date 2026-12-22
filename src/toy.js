// toy.js — what an address says of the toy, the page laid out on one screen (page-layout.js, setToy; page.css, html.toy).
// His note, Thu 3 Dec 2026: "Maybe add version "?toy" or something that simplifies the interface for no-scroll
// operation and a way to get to it from the main screen". Pure: no page is needed to ask it.

/**
 * What an address's hash, or what follows its "?", says of the toy: true (toy, toy=1, toy=anything but 0),
 * false (toy=0), or null where it says nothing, and the device's own choice holds.
 */
export function toyOf(text) {
  const q = new URLSearchParams(String(text || '').replace(/^[#?]/, ''));
  return q.has('toy') ? q.get('toy') !== '0' : null;
}

/** What follows the "?" with its word for the toy taken out ('' when nothing is left): the word after the title has the say from then on. */
export function withoutToy(search) {
  const q = new URLSearchParams(String(search || '').replace(/^\?/, ''));
  q.delete('toy');
  const s = q.toString();
  return s ? '?' + s : '';
}
