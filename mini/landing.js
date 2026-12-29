// The view that a bare address opens. Time turns round there, and such a view begins with a solve of
// some seconds. But the flow of this one was solved beforehand. The page brings it along as a picture,
// landing.webp, and so the landing plays at once. Without it the flow is solved, like that of any other view.
//
// After a change of the fluid or of the landing run node tools/mini-landing.mjs for a new picture.
const picture = globalThis.document?.querySelector('#flow');
if (picture && !picture.complete) await new Promise((done) => (picture.onload = picture.onerror = done));
const flow = picture?.naturalWidth ? picture : null;
export const landing = { sig: '*642', tc: 'c2.0.0.1_t2.0.0.r1', flow };

export const flowOf = ({ sig }, { token }) =>
  sig === landing.sig && token === landing.tc ? landing.flow : null;
