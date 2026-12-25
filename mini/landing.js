// The view that a bare address opens. Time turns round there, and such a view begins with a solve of
// some seconds. But the flow of this one was solved beforehand. The page brings it along as a picture,
// landing.webp, which main.js puts here, and so the landing plays at once.
//
// After a change of the fluid or of the landing run node tools/mini-landing.mjs for a new picture.
export const landing = { sig: '*642', tc: 'c2.0.0.1_t2.0.0.r1', flow: null };

export const flowOf = ({ sig }, { token }) =>
  sig === landing.sig && token === landing.tc ? landing.flow : null;
