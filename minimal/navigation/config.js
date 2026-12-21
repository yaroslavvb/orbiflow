// A named path traverses one generator during a single loop of the clock.
export const TC_PERIOD = 6;
export const holdMs = 500;
export const paceStops = [0.25, 0.33, 0.5, 1, 2, 4, 8, 16];
export const clamp = (n, low, high) => Math.max(low, Math.min(n, high));
export const degrees = (n) => ((Math.round(n) % 360) + 360) % 360;

// Links use two decimal places. Keep a third exactly synchronized with
// the other paces, including when playing backwards.
export const exactRate = (n) => (Math.abs(n) === 0.33 ? Math.sign(n) / 3 : n);

export function normPath(path) {
  const value = Number(path?.rate);
  const rate =
    Number.isFinite(value) && value !== 0
      ? Math.sign(value) * clamp(Math.round(100 * Math.abs(value)) / 100, 0.25, 16)
      : 1;
  const text = String(path?.dir ?? '')
    .trim()
    .toLowerCase();
  let dir = null;
  if (text && Number.isFinite(+text)) dir = degrees(+text);
  else if (/^(?:mirror|turn|orbit|horo|slide|handle|glide|spin)(?:\.\d+)*$/.test(text)) dir = text;
  return { rate, dir };
}
