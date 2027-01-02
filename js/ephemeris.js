/* ============================================================
   真实星历（JPL 近似轨道根数 + 开普勒方程）

   依据：E. M. Standish, "Keplerian Elements for Approximate Positions
   of the Major Planets"（JPL Solar System Dynamics），根数与世纪变化率
   在 1800–2050 年区间有效，黄经误差在角分到 1° 量级。
   参考历元 J2000.0（JD 2451545.0），坐标系为 J2000 黄道。

   计算日心黄道三维坐标（AU）及同一组根数上的椭圆轨迹。
   展示层仅按各行星半长轴压缩尺度；偏心率、轨道面方向和相位保留。
   ============================================================ */

const J2000 = 2451545.0;
const DEG = Math.PI / 180;

/* [a, e, I, L, 近日点黄经, 升交点黄经] 与每世纪变化率 */
const ELEMENTS = {
  mercury: [
    [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593],
    [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  ],
  venus: [
    [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255],
    [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
  ],
  earth: [
    [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0.0],
    [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0.0],
  ],
  mars: [
    [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
    [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  ],
  jupiter: [
    [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
    [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  ],
  saturn: [
    [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
    [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
  ],
  uranus: [
    [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503],
    [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
  ],
  neptune: [
    [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574],
    [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664],
  ],
};

/** 公历日期 → 儒略日（含小数） */
export function jdFromDate(date) {
  let y = date.getUTCFullYear();
  let m = date.getUTCMonth() + 1;
  const d =
    date.getUTCDate() +
    (date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600) / 24;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}

/** 儒略日 → 公历日期（UTC） */
export function dateFromJd(jd) {
  const z = Math.floor(jd + 0.5);
  const f = jd + 0.5 - z;
  let a = z;
  if (z >= 2299161) {
    const alpha = Math.floor((z - 1867216.25) / 36524.25);
    a = z + 1 + alpha - Math.floor(alpha / 4);
  }
  const b = a + 1524;
  const c = Math.floor((b - 122.1) / 365.25);
  const d = Math.floor(365.25 * c);
  const e = Math.floor((b - d) / 30.6001);
  const day = b - d - Math.floor(30.6001 * e) + f;
  const month = e < 14 ? e - 1 : e - 13;
  const year = month > 2 ? c - 4716 : c - 4715;
  const dayInt = Math.floor(day);
  const frac = day - dayInt;
  const hours = frac * 24;
  return new Date(Date.UTC(year, month - 1, dayInt, Math.floor(hours), Math.floor((hours % 1) * 60)));
}

/** 解 M = E - e·sinE（牛顿迭代，弧度） */
function solveKepler(M, e) {
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 8; i++) {
    const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < 1e-12) break;
  }
  return E;
}

/** 某一历元的开普勒轨道根数（a: AU，角度: 弧度）。 */
export function orbitalElements(key, jd) {
  const el = ELEMENTS[key];
  if (!el || !Number.isFinite(jd)) return null;
  const T = (jd - J2000) / 36525;
  const [base, rate] = el;
  const a = base[0] + rate[0] * T;
  const e = base[1] + rate[1] * T;
  const I = (base[2] + rate[2] * T) * DEG;
  const L = (base[3] + rate[3] * T) * DEG;
  const peri = (base[4] + rate[4] * T) * DEG;
  const node = (base[5] + rate[5] * T) * DEG;
  return { a, e, I, L, peri, node };
}

/** E 为偏近点角；原点始终是太阳（椭圆的一个焦点）。 */
export function positionAtE(el, E, a = el.a) {
  const xp = a * (Math.cos(E) - el.e);
  const yp = a * Math.sqrt(1 - el.e * el.e) * Math.sin(E);
  const w = el.peri - el.node;
  const cw = Math.cos(w), sw = Math.sin(w);
  const cO = Math.cos(el.node), sO = Math.sin(el.node);
  const cI = Math.cos(el.I), sI = Math.sin(el.I);
  const x = (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp;
  const y = (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp;
  const z = sw * sI * xp + cw * sI * yp;
  return { x, y, z, r: Math.hypot(x, y, z), lon: Math.atan2(y, x) };
}

/** 某颗行星在给定儒略日的日心黄道坐标（AU，J2000 黄道面）。 */
export function heliocentric(key, jd) {
  const el = orbitalElements(key, jd);
  if (!el) return null;
  return positionAtE(el, solveKepler(el.L - el.peri, el.e));
}

/** 展示层统一缩放半长轴，不归一化瞬时半径，因此保留椭圆形状。 */
export function displayPosition(key, jd, displayA) {
  const el = orbitalElements(key, jd);
  return el ? positionAtE(el, solveKepler(el.L - el.peri, el.e), displayA) : null;
}

/** 同一历元、同一展示半长轴采样出的封闭轨迹。 */
export function displayOrbit(key, jd, displayA, segments = 256) {
  const el = orbitalElements(key, jd);
  if (!el) return [];
  return Array.from({ length: segments + 1 }, (_, i) =>
    positionAtE(el, (i / segments) * Math.PI * 2, displayA));
}

/** 地球在给定儒略日的日心位置（用于季节与昼夜） */
export function earthAt(jd) {
  return heliocentric('earth', jd);
}

/**
 * 行星的视黄经（从地球看出去的方向，弧度）。
 * 用于验证"冲日"：外行星冲日时视黄经与太阳相差 180°。
 */
export function elongation(key, jd) {
  const p = heliocentric(key, jd);
  const e = heliocentric('earth', jd);
  if (!p || !e) return null;
  const dx = p.x - e.x;
  const dy = p.y - e.y;
  const dz = p.z - e.z;
  const dxs = -e.x;
  const dys = -e.y;
  const dzs = -e.z;
  const dot = dx * dxs + dy * dys + dz * dzs;
  const n1 = Math.hypot(dx, dy, dz);
  const n2 = Math.hypot(dxs, dys, dzs);
  return Math.acos(Math.max(-1, Math.min(1, dot / (n1 * n2)))) / DEG;
}
