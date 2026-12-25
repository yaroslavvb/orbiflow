// User controls are per page, independent of the developer's mutable jetsTune.
// Trail is the nominal dye half-life in seconds. Zero means no fading.
export const JET_TRAILS = Object.freeze([0.35, 0.7, 1.3, 2.56, 5, 10, 0]);
export const JET_KICK = Object.freeze({ curl: 12, speed: 28, kick: 2.5, trail: 0.7, fresh: true });
// Where time runs backwards (`turned`, tc-turn.js) two numbers open as others, unless a visitor asks for them. No swirl is added: on a
// ball it keeps the flow from ever coming round, and what the jets that catch do is a film of the last period. And the ink that
// stays fades slowly, for of two inks that never fade nobody can say which is the younger, and that one has the place.
export const defaultJetStyle = (look, turned = false) => ({ curl: turned ? 0 : 6, speed: 28, kick: 1, trail: look !== 'fill' ? 2.56 : turned ? 5 : 0, fresh: false });
export const jetDyeFade = seconds => seconds === 0 ? 1 : seconds === 2.56 ? 0.9955 : Math.pow(0.5, 1 / (60 * seconds));

function valid({ curl, speed, kick, trail, fresh }) {
  return Number.isInteger(curl) && curl >= 0 && curl <= 24 &&
    Number.isInteger(speed) && speed >= 12 && speed <= 56 && speed % 2 === 0 &&
    Number.isFinite(kick) && kick >= 0.25 && kick <= 4 && Number.isInteger(kick * 4) &&
    JET_TRAILS.includes(trail) && typeof fresh === 'boolean';
}

export function jetStyleToken(style) {
  if (!style || !valid(style)) return '';
  const { curl, speed, kick, trail, fresh } = style;
  return [curl, speed, kick, trail, +fresh].join('_');
}

export function parseJetStyle(text) {
  if (typeof text !== 'string' || !text || text.length > 24) return null;
  const [curl, speed, kick, trail, fresh] = text.split('_').map(Number);
  const style = { curl, speed, kick, trail, fresh: fresh === 1 };
  return jetStyleToken(style) === text ? style : null;
}

// Keep only explicit departures from the current look, so an untouched
// parameter follows Glow/Fill switches and the developer tuning still works.
export function jetOverrides(look, previous, patch, turned = false) {
  if (patch === 'reset') return {};
  if (patch === 'kick') patch = JET_KICK;
  if (!patch || typeof patch !== 'object') return previous;
  const defaults = defaultJetStyle(look, turned);
  const next = { ...defaults, ...previous, ...patch };
  if (!valid(next)) return previous;
  // (what this press has put back to the look's own number is no departure. One that was set before, and that the look's own happens to be
  //  now, as the swirl's nought is where time runs backwards, stays the visitor's)
  const own = { ...previous, ...patch };
  return Object.fromEntries(Object.keys(defaults).filter(k => k in own && !(k in patch && own[k] === defaults[k])).map(k => [k, own[k]]));
}
