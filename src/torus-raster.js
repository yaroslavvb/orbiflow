import { mul } from './hyp.js';

// Draw one complete colour/time period straight into the UV rectangle.
// The long way around the donut needs more samples. Bound both sides
// here, then leave the effective pixel budget to the normal GPU governor.
// Only the display pass sees this camera. Advection and the saved view
// keep the plane camera, including its phase (translation).
export function torusRaster(frame, cell) {
  if (!cell || frame.picToDom?.kind !== 'E' || !frame.scaleE) return frame;
  const { dpr, scaleE, picToDom } = frame, { W, H } = rasterBox(frame);
  const [ax, ay, bx, by] = cell.basis;
  // Shader picture coordinates point up. CSS tile vectors point down.
  const Vi = mul(picToDom.Vi, [
    ax * scaleE / W, -bx * scaleE / H, 0,
    -ay * scaleE / W, by * scaleE / H, 0,
    0, 0, 1,
  ]);
  return { ...frame, W, H, cx: W / 2, cy: H / 2, picToDom: { ...picToDom, Vi } };
}
/** How large that rectangle is, CSS px, for a pane so wide. */
export function rasterBox({ W, dpr }) {
  const width = Math.min(1120, Math.max(640, Math.round(W * dpr)));
  return { W: width / dpr, H: Math.round(width * 2.25) / dpr };
}
