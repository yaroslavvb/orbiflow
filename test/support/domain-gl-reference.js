// domain-gl-reference.js — CPU mirrors of the folding painter's two fragment shaders, for the tests alone.
//
// computeHypSampleAndJacobian mirrors DOMAIN_H_FS (src/domain-gl-shaders.js): the chart's unprojection, the Dirichlet fold and
// the exact 2x2 Jacobian of the bake's coordinates. computeEuclidSampleAndJacobian mirrors DOMAIN_E_FS: the lattice
// fold and its Jacobian. They stood in src/domain-gl.js until Sun 13 Dec 2026, where the page never called them; they
// moved here word for word, so that the shipped module holds what the page runs.
//
// What they prove, and what not: test/domain-gl.test.js compares each mirror's analytic Jacobian with its own finite
// differences, its metric across a wall's seam, and how many steps the fold takes under foldStepsForDomain's cap.
// Nothing samples the shaders themselves against them: the mirror stays untied to the GLSL until a browser check
// samples DOMAIN_H_FS and DOMAIN_E_FS at a few points and compares.

import { det } from '../../src/hyp.js';
import { DOMAIN_MAX_FOLD_STEPS } from '../../src/domain-gl-shaders.js';
import { BAND_ID } from '../../src/chart-ids.js';

/**
 * Pure reference implementation of Hyperbolic chart unprojection + Dirichlet fold + exact analytic 2x2 Jacobian
 * (d(uv)/d(gl_FragCoord.x), d(uv)/d(gl_FragCoord.y)) matching DOMAIN_H_FS.
 */
export function computeHypSampleAndJacobian(
  pos,
  chartParams,
  picToDomMat,
  domain,
  bakeSize = 1024,
  bakeZoom = 1.0,
  invPxScale = [1, 1],
  maxSteps = DOMAIN_MAX_FOLD_STEPS,
) {
  const chartId = chartParams.chartId !== undefined
    ? chartParams.chartId
    : (chartParams.chart === 'uhp' ? 1 : chartParams.chart === 'klein' ? 2 : chartParams.chart === 'band' ? BAND_ID : 0);
  const cx = chartParams.cx;
  const cy = chartParams.cy;
  const Rpx = chartParams.Rpx;

  let qPic, dqDx, dqDy;
  let insideRim = true;
  if (chartId === 1) {
    const y0 = chartParams.y0;
    const S = Math.max(1e-4, chartParams.S);
    const invS = 1 / S;
    const cosA = chartParams.cosA !== undefined ? chartParams.cosA : Math.cos(chartParams.uhpAngle || 0);
    const sinA = chartParams.sinA !== undefined ? chartParams.sinA : Math.sin(chartParams.uhpAngle || 0);
    if (pos[1] >= y0) insideRim = false;
    const u = (pos[0] - cx) * invS;
    const v = Math.max(1e-4, (y0 - pos[1]) * invS);
    const invV = 1 / v;
    const invV2 = invV * invV;
    const u2 = u * u;
    const v2 = v * v;
    const r2 = u2 + v2;
    const rx = u * invV;
    const ry = 0.5 * (r2 - 1) * invV;
    const pz = 0.5 * (r2 + 1) * invV;
    const drxDu = invV, dryDu = u * invV, dpzDu = dryDu;
    const drxDv = -u * invV2, dryDv = 0.5 * (v2 - u2 + 1) * invV2, dpzDv = 0.5 * (v2 - u2 - 1) * invV2;
    qPic = [cosA * rx + sinA * ry, -sinA * rx + cosA * ry, pz];
    const dqDu = [cosA * drxDu + sinA * dryDu, -sinA * drxDu + cosA * dryDu, dpzDu];
    const dqDv = [cosA * drxDv + sinA * dryDv, -sinA * drxDv + cosA * dryDv, dpzDv];
    dqDx = [dqDu[0] * invS, dqDu[1] * invS, dqDu[2] * invS];
    dqDy = [-dqDv[0] * invS, -dqDv[1] * invS, -dqDv[2] * invS];
  } else if (chartId === BAND_ID) {
    const invS = 1 / Math.max(1e-4, chartParams.S);
    const upright = !!(chartParams.upright ?? (chartParams.H > chartParams.W));
    const x = (upright ? (cy - pos[1]) : (pos[0] - cx)) * invS;
    const y0 = (upright ? (cx - pos[0]) : (cy - pos[1])) * invS;
    if (!(Math.abs(y0) < Math.PI / 2)) insideRim = false;
    const y = Math.max(-1.5698, Math.min(1.5698, y0)), ic = 1 / Math.cos(y), t = Math.tan(y), sx = Math.sinh(x), chx = Math.cosh(x);
    qPic = [sx * ic, t, chx * ic];
    const dqDal = [chx * ic * invS, 0, sx * ic * invS];
    const dqDac = [sx * t * ic * invS, ic * ic * invS, chx * t * ic * invS];
    dqDx = upright ? [-dqDac[0], -dqDac[1], -dqDac[2]] : dqDal;
    dqDy = upright ? [-dqDal[0], -dqDal[1], -dqDal[2]] : [-dqDac[0], -dqDac[1], -dqDac[2]];
  } else if (chartId === 2) {
    const invR = 1 / Math.max(1e-4, Rpx);
    let kx = (pos[0] - cx) * invR;
    let ky = -(pos[1] - cy) * invR;
    let r2 = kx * kx + ky * ky;
    if (r2 >= 1) insideRim = false;
    if (r2 >= 0.9992) {
      const sc = Math.sqrt(0.9992 / r2);
      kx *= sc; ky *= sc; r2 = 0.9992;
    }
    const pz = 1 / Math.sqrt(Math.max(1e-5, 1 - r2));
    const pz3 = pz * pz * pz;
    qPic = [kx * pz, ky * pz, pz];
    dqDx = [pz3 * invR * (1 - ky * ky), pz3 * invR * (kx * ky), pz3 * invR * kx];
    dqDy = [-pz3 * invR * (kx * ky), -pz3 * invR * (1 - kx * kx), -pz3 * invR * ky];
  } else {
    const invR = 1 / Math.max(1e-4, Rpx);
    let zx = (pos[0] - cx) * invR;
    let zy = -(pos[1] - cy) * invR;
    let r2 = zx * zx + zy * zy;
    if (r2 >= 1) insideRim = false;
    if (r2 >= 0.9992) {
      const sc = Math.sqrt(0.9992 / r2);
      zx *= sc; zy *= sc; r2 = 0.9992;
    }
    const s = 1 / Math.max(1e-5, 1 - r2);
    qPic = [2 * zx * s, 2 * zy * s, (1 + r2) * s];
    const f = 2 * s * s * invR;
    dqDx = [f * (1 + zx * zx - zy * zy), f * (2 * zx * zy), f * (2 * zx)];
    dqDy = [-f * (2 * zx * zy), -f * (1 - zx * zx + zy * zy), -f * (2 * zy)];
  }

  const M = picToDomMat;
  let qx = M[0] * qPic[0] + M[1] * qPic[1] + M[2] * qPic[2];
  let qy = M[3] * qPic[0] + M[4] * qPic[1] + M[5] * qPic[2];
  let qz = Math.hypot(1, qx, qy);

  let vx0 = M[0] * dqDx[0] + M[1] * dqDx[1] + M[2] * dqDx[2];
  let vx1 = M[3] * dqDx[0] + M[4] * dqDx[1] + M[5] * dqDx[2];
  let vx2 = M[6] * dqDx[0] + M[7] * dqDx[1] + M[8] * dqDx[2];

  let vy0 = M[0] * dqDy[0] + M[1] * dqDy[1] + M[2] * dqDy[2];
  let vy1 = M[3] * dqDy[0] + M[4] * dqDy[1] + M[5] * dqDy[2];
  let vy2 = M[6] * dqDy[0] + M[7] * dqDy[1] + M[8] * dqDy[2];

  let parity = det(M) < 0 ? -1 : 1;
  const walls = (domain && domain.walls) || [];
  let minWz = Infinity;
  for (let i = 0; i < walls.length; i++) {
    if (walls[i].w[2] < minWz) minWz = walls[i].w[2];
  }
  const inradiusCosh = walls.length === 0
    ? 1e9
    : Math.max(1.0, Math.sqrt(0.5 * (1.0 + Math.max(1.0, minWz))) - 1e-3);

  let steps = 0;
  for (let s = 0; s < maxSteps; s++) {
    if (qz <= inradiusCosh) break;
    let bestZn = qz * (1 - 1e-5);
    let best = -1;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i].w;
      const zn = qz * w[2] - qx * w[0] - qy * w[1];
      if (zn < bestZn) {
        bestZn = zn;
        best = i;
      }
    }
    if (best < 0) break;
    const gi = walls[best].gInv;
    const nqx = gi[0] * qx + gi[1] * qy + gi[2] * qz;
    const nqy = gi[3] * qx + gi[4] * qy + gi[5] * qz;
    qx = nqx;
    qy = nqy;
    qz = Math.hypot(1, qx, qy);

    const nvx0 = gi[0] * vx0 + gi[1] * vx1 + gi[2] * vx2;
    const nvx1 = gi[3] * vx0 + gi[4] * vx1 + gi[5] * vx2;
    const nvx2 = gi[6] * vx0 + gi[7] * vx1 + gi[8] * vx2;
    vx0 = nvx0; vx1 = nvx1; vx2 = nvx2;

    const nvy0 = gi[0] * vy0 + gi[1] * vy1 + gi[2] * vy2;
    const nvy1 = gi[3] * vy0 + gi[4] * vy1 + gi[5] * vy2;
    const nvy2 = gi[6] * vy0 + gi[7] * vy1 + gi[8] * vy2;
    vy0 = nvy0; vy1 = nvy1; vy2 = nvy2;

    if (walls[best].flip) parity = -parity;
    steps++;
  }

  const pxDot = vx0 * qx + vx1 * qy - vx2 * qz;
  vx0 += pxDot * qx; vx1 += pxDot * qy; vx2 += pxDot * qz;
  const pyDot = vy0 * qx + vy1 * qy - vy2 * qz;
  vy0 += pyDot * qx; vy1 += pyDot * qy; vy2 += pyDot * qz;

  const inv1pz = 1 / (1 + qz);
  const zxIn = qx * inv1pz;
  const zyIn = qy * inv1pz;
  const dzDx = [(vx0 - zxIn * vx2) * inv1pz, (vx1 - zyIn * vx2) * inv1pz];
  const dzDy = [(vy0 - zxIn * vy2) * inv1pz, (vy1 - zyIn * vy2) * inv1pz];

  const halfScale = 0.5 * bakeZoom;
  const eps = 0.5 / Math.max(2, bakeSize);
  const u = Math.max(eps, Math.min(1 - eps, 0.5 + halfScale * zxIn));
  const v = Math.max(eps, Math.min(1 - eps, 0.5 + halfScale * zyIn));
  const ddx = [halfScale * dzDx[0] * invPxScale[0], halfScale * dzDx[1] * invPxScale[0]];
  const ddy = [halfScale * dzDy[0] * (-invPxScale[1]), halfScale * dzDy[1] * (-invPxScale[1])];

  return {
    uv: [u, v],
    ddx,
    ddy,
    duvDposX: [halfScale * dzDx[0], halfScale * dzDx[1]],
    duvDposY: [halfScale * dzDy[0], halfScale * dzDy[1]],
    zIn: [zxIn, zyIn],
    qIn: [qx, qy, qz],
    steps,
    parity,
    insideRim,
  };
}

/**
 * Pure reference implementation of Euclidean lattice fold + exact analytic 2x2 Jacobian
 * matching DOMAIN_E_FS.
 */
export function computeEuclidSampleAndJacobian(
  pos,
  chartParams,
  viMat,
  domain,
  bakeSize = 1024,
  bakeScaleE = 256,
  invPxScale = [1, 1],
) {
  const cx = chartParams.cx;
  const cy = chartParams.cy;
  const invS = 1 / Math.max(1e-5, chartParams.scaleE);
  const wpx = (pos[0] - cx) * invS;
  const wpy = -(pos[1] - cy) * invS;
  const wx = viMat[0] * wpx + viMat[1] * wpy + viMat[2];
  const wy = viMat[3] * wpx + viMat[4] * wpy + viMat[5];

  const inv = domain.inv;
  const e1 = domain.e1;
  const e2 = domain.e2;
  const lu = inv[0] * wx + inv[1] * wy;
  const lv = inv[2] * wx + inv[3] * wy;
  const lfu = lu - Math.floor(lu + 0.5);
  const lfv = lv - Math.floor(lv + 0.5);
  const wfx = lfu * e1[0] + lfv * e2[0];
  const wfy = lfu * e1[1] + lfv * e2[1];

  const ratio = bakeScaleE / bakeSize;
  const eps = 0.5 / Math.max(2, bakeSize);
  const u = Math.max(eps, Math.min(1 - eps, 0.5 + ratio * wfx));
  const v = Math.max(eps, Math.min(1 - eps, 0.5 + ratio * wfy));
  const k = ratio * invS;
  const ddx = [k * viMat[0] * invPxScale[0], k * viMat[3] * invPxScale[0]];
  const ddy = [k * viMat[1] * invPxScale[1], k * viMat[4] * invPxScale[1]];
  return {
    uv: [u, v],
    ddx,
    ddy,
    wFolded: [wfx, wfy],
    latFolded: [lfu, lfv],
  };
}
