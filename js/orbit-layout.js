/* 主场景的距离是示意半长轴，而不是恒定公转半径。 */
export const ORBITS = [
  { key: 'mercury', a: 2.45, color: 0xb2a596, opacity: .58 },
  { key: 'venus',   a: 3.55, color: 0xd7bd8e, opacity: .40 },
  { key: 'earth',   a: 4.70, color: 0x80b6e4, opacity: .46 },
  { key: 'mars',    a: 6.05, color: 0xe39270, opacity: .52 },
  { key: 'jupiter', a: 8.25, color: 0xc7b08a, opacity: .42 },
  { key: 'saturn',  a: 11.0, color: 0xf0d099, opacity: .48 },
  { key: 'uranus',  a: 13.7, color: 0x95d1d6, opacity: .42 },
  { key: 'neptune', a: 16.4, color: 0x91a8ef, opacity: .46 },
];
export const orbitA = key => ORBITS.find(orbit => orbit.key === key)?.a;

/* 黄道坐标系 → Three.js：Y 为黄道北，XZ 为黄道面。
   此映射延续旧项目的 +X/+Z 方位，让公转方向、时间轴和选中逻辑兼容。 */
export const scenePoint = p => [p.x, p.z, p.y];

/* 取整个轨道边界（含行星/光环余量），然后求满足竖直和水平视场的相机距离。
   不是在窄屏硬写两个距离，故横屏、平板和手机都能完整展示外轨道。 */
export function overviewFraming(aspect, fov = 45) {
  const safeAspect = Math.max(.28, aspect);
  const elevation = (safeAspect < .82 ? 43 : 38) * Math.PI / 180;
  const sin = Math.sin(elevation), cos = Math.cos(elevation);
  const halfV = Math.tan(fov * Math.PI / 360);
  const halfH = halfV * safeAspect;
  const radius = 17.5; // 海王星远日点 + 行星半径 + 边距
  const pad = safeAspect < .82 ? .82 : .91; // 保留 UI 与屏幕边缘空间
  let distance = 0;
  for (let i = 0; i < 128; i++) {
    const t = i * Math.PI / 64;
    const x = radius * Math.cos(t), z = radius * Math.sin(t);
    for (const y of [-1.5, 1.5]) {
      const near = z * cos + y * sin;
      const up = y * cos - z * sin;
      distance = Math.max(distance, near + Math.abs(x) / (halfH * pad),
                                   near + Math.abs(up) / (halfV * pad));
    }
  }
  return { radius: distance * cos, height: distance * sin };
}

/* 拖拽和缩放维持仰角，移除旧的绝对高度上限（手机缩放曾突然跳到低机位）。 */
export const clampElevation = (height, radius) =>
  Math.max(radius * Math.tan(10 * Math.PI / 180),
           Math.min(radius * Math.tan(72 * Math.PI / 180), height));
