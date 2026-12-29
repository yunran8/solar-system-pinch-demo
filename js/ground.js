import * as THREE from 'three';
import { getDetailMaps } from './ground-detail.js';
import { GLTFLoader } from '../vendor/three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from '../vendor/three/examples/jsm/loaders/DRACOLoader.js';
import { clone as cloneSkeleton } from '../vendor/three/examples/jsm/utils/SkeletonUtils.js';

let perseveranceModelPromise = null;
let perseveranceDracoLoader = null;
function loadPerseveranceTemplate() {
  if (!perseveranceModelPromise) {
    perseveranceModelPromise = new Promise((resolve, reject) => {
      const loader = new GLTFLoader();
      perseveranceDracoLoader ??= new DRACOLoader().setDecoderPath(
        new URL('../vendor/three/examples/jsm/libs/draco/gltf/', import.meta.url).href
      );
      perseveranceDracoLoader.setWorkerLimit(4);
      loader.setDRACOLoader(perseveranceDracoLoader);
      const url = new URL('../vendor/rover/perseverance.glb', import.meta.url).href;
      loader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
    });
  }
  return perseveranceModelPromise;
}

/* NASA groups the wheel surfaces by material, not by wheel. Separate the
   connected pieces and give each of the six wheel assemblies its own pivot. */
function buildPerseveranceWheelRig(model) {
  const wheelRoot = model.getObjectByName('Wheels_objs');
  if (!wheelRoot) return { pivots: [], radius: 0.37 };

  const componentsFor = (mesh) => {
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');
    if (!position) return [];
    const rawIndices = geometry.index?.array;
    if (!rawIndices?.length) return [];

    const parent = new Uint32Array(position.count);
    for (let i = 0; i < parent.length; i++) parent[i] = i;
    const find = (value) => {
      let root = value;
      while (parent[root] !== root) root = parent[root];
      while (parent[value] !== value) {
        const next = parent[value];
        parent[value] = root;
        value = next;
      }
      return root;
    };
    for (let i = 0; i < rawIndices.length; i += 3) {
      const a = find(rawIndices[i]);
      const b = find(rawIndices[i + 1]);
      const c = find(rawIndices[i + 2]);
      parent[b] = a;
      parent[c] = a;
    }

    const groups = new Map();
    for (let i = 0; i < position.count; i++) {
      const root = find(i);
      if (!groups.has(root)) groups.set(root, { vertices: [], indices: [] });
      groups.get(root).vertices.push(i);
    }
    for (let i = 0; i < rawIndices.length; i += 3) {
      const root = find(rawIndices[i]);
      const component = groups.get(root);
      component.indices.push(rawIndices[i], rawIndices[i + 1], rawIndices[i + 2]);
    }

    mesh.updateMatrix();
    const point = new THREE.Vector3();
    return [...groups.values()].map((component) => {
      const min = new THREE.Vector3(Infinity, Infinity, Infinity);
      const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
      for (const vertex of component.vertices) {
        point.fromBufferAttribute(position, vertex).applyMatrix4(mesh.matrix);
        min.min(point);
        max.max(point);
      }
      return {
        ...component,
        center: min.clone().add(max).multiplyScalar(0.5),
        size: max.sub(min),
      };
    });
  };

  const sourceMeshes = wheelRoot.children.filter((node) => node.isMesh);
  const splitMeshes = sourceMeshes.map((mesh) => ({ mesh, components: componentsFor(mesh) }));
  const tireMesh = splitMeshes.find(({ mesh }) => /aluminum_black/i.test(mesh.material?.name ?? ''));
  const tires = (tireMesh?.components ?? []).filter((part) => (
    part.vertices.length > 1000 && part.size.y > 0.4 && part.size.z > 0.4 && part.size.x < 0.45
  ));
  if (tires.length !== 6 || splitMeshes.some(({ components }) => !components.length)) {
    return { pivots: [], radius: 0.37 };
  }

  const anchors = tires.map((tire) => tire.center);
  const radius = tires.reduce((sum, tire) => sum + Math.max(tire.size.y, tire.size.z) * 0.5, 0) / tires.length;
  const normalMatrix = new THREE.Matrix3();
  const sourcePoint = new THREE.Vector3();
  const sourceNormal = new THREE.Vector3();
  const pivotGroups = anchors.map((center, index) => {
    const pivot = new THREE.Group();
    pivot.name = `Perseverance wheel ${index + 1}`;
    pivot.position.copy(center);
    wheelRoot.add(pivot);
    return pivot;
  });

  for (const { mesh, components } of splitMeshes) {
    normalMatrix.getNormalMatrix(mesh.matrix);
    for (const component of components) {
      let wheelIndex = 0;
      let nearest = Infinity;
      anchors.forEach((center, index) => {
        const distance = center.distanceToSquared(component.center);
        if (distance < nearest) { nearest = distance; wheelIndex = index; }
      });

      const remap = new Map();
      component.vertices.forEach((oldIndex, newIndex) => remap.set(oldIndex, newIndex));
      const geometry = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) {
        const array = new attribute.array.constructor(component.vertices.length * attribute.itemSize);
        component.vertices.forEach((oldIndex, newIndex) => {
          const to = newIndex * attribute.itemSize;
          const from = oldIndex * attribute.itemSize;
          if (name === 'position') {
            sourcePoint.fromBufferAttribute(attribute, oldIndex).applyMatrix4(mesh.matrix).sub(anchors[wheelIndex]);
            array[to] = sourcePoint.x; array[to + 1] = sourcePoint.y; array[to + 2] = sourcePoint.z;
          } else if (name === 'normal') {
            sourceNormal.fromBufferAttribute(attribute, oldIndex).applyMatrix3(normalMatrix).normalize();
            array[to] = sourceNormal.x; array[to + 1] = sourceNormal.y; array[to + 2] = sourceNormal.z;
          } else if (name === 'tangent' && attribute.itemSize >= 3) {
            sourceNormal.fromBufferAttribute(attribute, oldIndex).transformDirection(mesh.matrix);
            array[to] = sourceNormal.x; array[to + 1] = sourceNormal.y; array[to + 2] = sourceNormal.z;
            for (let i = 3; i < attribute.itemSize; i++) array[to + i] = attribute.array[from + i];
          } else {
            for (let i = 0; i < attribute.itemSize; i++) array[to + i] = attribute.array[from + i];
          }
        });
        geometry.setAttribute(name, new THREE.BufferAttribute(array, attribute.itemSize, attribute.normalized));
      }
      const IndexArray = component.vertices.length > 65535 ? Uint32Array : Uint16Array;
      geometry.setIndex(new THREE.BufferAttribute(
        new IndexArray(component.indices.map((index) => remap.get(index))), 1
      ));
      geometry.computeBoundingSphere();

      const part = new THREE.Mesh(geometry, mesh.material);
      part.name = mesh.name;
      part.castShadow = true;
      part.receiveShadow = true;
      part.renderOrder = mesh.renderOrder;
      pivotGroups[wheelIndex].add(part);
    }
  }

  for (const mesh of sourceMeshes) wheelRoot.remove(mesh);
  return { pivots: pivotGroups, radius };
}

/* ============================================================
   地表（第一人称）—— 通用版

   土星那层（js/clouds.js）是"站在云上"；这一层是"站在地上"：
     · 地形类型：craters（撞击坑）/ dunes（沙丘）/ ice（冰原）/ sulfur（硫磺）/
       coast（海岸）/ basalt（玄武岩台地）
     · 地面细节靠一张可平铺的「法线 + 颗粒反照率」贴图（js/ground-detail.js）
       在两个尺度上叠加，近处有砾石和沙纹，远处被 mipmap 与雾收掉
     · 石头是真的网格（InstancedMesh）：碎石 / 石块 / 巨石三层，落在同一套光照里
     · 远处是**台地网格**（有断崖和层次），不是画在天空里的一条剪影
     · 天空：天顶→地平线渐变、很小的太阳、地平线附近的尘霾

   ── 上一版为什么难看（记下来免得再犯） ─────────────────
   1) 法线用 160 米步长做差分 → 所有小于 160 米的起伏在法线里根本不存在，
      地面就成了一片光滑的橙色。
   2) 石头生成写好了但调用被删掉，所以一颗石头都没有。
   3) 太阳用 pow(cosA,3000)*30，盘面半径约 1.2°，是一坨大白斑。
   现在：细节走贴图（带 mipmap），石头是网格，太阳按真实视直径给。
   ============================================================ */

const NOISE_GLSL = /* glsl */ `
  float h21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x),
               mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm2(vec2 p) {
    float s = 0.0, a = 0.5;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = rot * p * 2.03; a *= 0.5; }
    return s;
  }
  float ridged(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * (1.0 - abs(vnoise(p) * 2.0 - 1.0)); p *= 2.07; a *= 0.5; }
    return s;
  }
`;

/* ---------------- 地貌特征的 JS 版 ----------------
   GLSL 里那段 craterHeight / grooveHeight 负责画；这里按同样的公式算一遍，
   因为碎石和接触阴影必须贴着"位移后的地面"，否则坑边上的石头会浮在半空。
   两边公式要同步改，改一处必须改另一处。 */
const frac = (v) => v - Math.floor(v);
const smoothstepJS = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function hash21JS(x, y) {
  let px = frac(x * 123.34);
  let py = frac(y * 456.21);
  const d = px * (px + 45.32) + py * (py + 45.32);
  px += d;
  py += d;
  return frac(px * py);
}
function vnoise2JS(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash21JS(ix, iy);
  const b = hash21JS(ix + 1, iy);
  const c = hash21JS(ix, iy + 1);
  const d = hash21JS(ix + 1, iy + 1);
  const top = a + (b - a) * ux;
  const bot = c + (d - c) * ux;
  return top + (bot - top) * uy;
}
function fbm2JS(x, y) {
  let sx = 0;
  let a = 0.5;
  let px = x;
  let py = y;
  for (let i = 0; i < 5; i++) {
    sx += a * vnoise2JS(px, py);
    const nx = 0.8 * px - 0.6 * py;
    const ny = 0.6 * px + 0.8 * py;
    px = nx * 2.03;
    py = ny * 2.03;
    a *= 0.5;
  }
  return sx;
}

/* ---------------- 天空 ---------------- */


/* ---------------- 地貌特征：撞击坑 / 构造沟脊 ----------------
   各个天体的地表差别，最直观的就是"有没有坑、坑有多密、有没有平行沟脊"。
   同一段代码既给顶点做位移、也给法线用，所以几何起伏和光照不会对不上。
   参数逐天体写在 js/layers.js 的 crater* / groove* 里，取值依据见那边的注释。 */
const TERRAIN_GLSL = /* glsl */ `
  uniform float uCraterAmp;      // 坑深幅度（米）
  uniform float uCraterScale;    // 1 / 坑间距（米）
  uniform float uCraterDensity;  // 0~1：多大比例的格子里有坑
  uniform float uGrooveAmp;      // 沟脊起伏（米）
  uniform float uGrooveFreq;     // 1 / 沟脊波长（米）
  uniform float uGrooveAngle;    // 沟脊方向

  /* 陨石坑：按格子随机撒坑，坑 = 碗 + 坑缘。
     用两层不同尺度叠：大坑稀、小坑密，才像真实的"幂律分布"坑场；
     只做一层的话整个地面会变成均匀的方块阵。 */
  float craterLayer(vec2 p, float scale, float density) {
    vec2 g = p * scale;
    vec2 cell = floor(g);
    vec2 f = fract(g);
    float h = 0.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 o = vec2(float(x), float(y));
        vec2 id = cell + o;
        float pick = h21(id * 1.37 + 11.0);
        if (pick > density) continue;
        float rad = mix(0.14, 0.55, h21(id + 13.3));
        vec2 c = o + vec2(0.16, 0.16) + vec2(h21(id + 3.1), h21(id + 7.7)) * 0.68;
        float d = length(f - c) / rad;
        if (d > 1.45) continue;
        float bowl = smoothstep(1.0, 0.0, min(d, 1.0));
        float rim = exp(-pow((d - 1.0) * 2.6, 2.0));
        h += -0.95 * bowl * bowl + 0.45 * rim;
      }
    }
    return h;
  }

  float craterHeight(vec2 p) {
    if (uCraterDensity <= 0.001 || uCraterAmp <= 0.001) return 0.0;
    float near = smoothstep(5.0, 30.0, length(p));
    float h = craterLayer(p, uCraterScale, uCraterDensity) * 0.75;
    // 大坑：稀但深，负责远景的"坑坑洼洼"
    h += craterLayer(p + 31.7, uCraterScale * 0.38, uCraterDensity * 0.35) * 1.35;
    return h * uCraterAmp * near;
  }

  /* 法线用的简化版：只算小坑那一层，省一半采样 */
  float craterHeightFast(vec2 p) {
    if (uCraterDensity <= 0.001 || uCraterAmp <= 0.001) return 0.0;
    return craterLayer(p, uCraterScale, uCraterDensity) * 0.75 * uCraterAmp * smoothstep(5.0, 30.0, length(p));
  }

  /* 构造沟脊：一个方向的平行脊，用低频噪声打散成"分块的沟区" */
  float grooveHeight(vec2 p) {
    if (uGrooveAmp <= 0.001) return 0.0;
    vec2 dir = vec2(cos(uGrooveAngle), sin(uGrooveAngle));
    float warp = (fbm2(p * 0.0016) - 0.5) * 7.0;
    float band = sin((dot(p, dir) * uGrooveFreq + warp) * 6.2831);
    float mask = mix(0.3, 1.0, smoothstep(0.36, 0.74, fbm2(p * 0.0008 + 5.0)));
    return band * uGrooveAmp * mask * smoothstep(4.0, 26.0, length(p));
  }

  float terrainFeature(vec2 p) {
    return craterHeight(p) + grooveHeight(p);
  }
`;

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vDir;
  uniform vec3 uZenith, uHorizon, uSunCol, uSunDir, uRidgeCol;
  uniform float uSunGlow, uRidge, uRidgeH, uStars, uHazeBand, uSunSize;

  ${NOISE_GLSL}

  void main() {
    vec3 d = normalize(vDir);
    float up = clamp(d.y, -1.0, 1.0);

    /* 天空：地平线附近被尘霾抬亮，往上是天顶色。
       火星的天不是蓝的——是黄褐到灰白的渐变。 */
    // 火星的尘霾把天空梯度抹得很平：指数比地球大得多
    float t = pow(clamp(up, 0.0, 1.0), 0.85);
    vec3 col = mix(uHorizon, uZenith, t);

    // 地平线一带的亮带（阳伞散射，真实照片里最亮的就是这一圈）
    col += uHorizon * exp(-pow(up * 11.0, 2.0)) * 0.06;

    /* 太阳：按真实视直径给一个小而硬的盘。
       pow(cosA, K) 的半高全宽 ≈ 2*sqrt(ln2/K) 弧度；
       uSunSize ≈ 0.0035 rad（0.2°）时 K ≈ 1.1e5。 */
    vec3 L = normalize(uSunDir);
    float cosA = max(dot(d, L), 0.0);
    float K = 2.2 / max(uSunSize * uSunSize, 1e-8);
    col += uSunCol * pow(cosA, K) * 6.0;               // 盘面本体
    col += uSunCol * pow(cosA, 2200.0) * 0.55 * uSunGlow; // 紧贴盘面的辉光
    col += uSunCol * pow(cosA, 120.0) * 0.10 * uSunGlow;  // 一圈很淡的散射
    col += uSunCol * pow(cosA, 12.0) * 0.03 * uSunGlow;

    /* 远处的山脊：多八度 + 硬边，看起来像台地断面而不是一条波浪线 */
    if (uRidge > 0.001 && up < 0.16) {
      float az = atan(d.z, d.x);
      float h = uRidgeH * (0.30 + 0.70 * fbm2(vec2(az * 3.4, 7.7)));
      h += uRidgeH * 0.16 * ridged(vec2(az * 11.0, 2.3)) * uRidge;
      h *= uRidge;
      if (d.y < h) {
        // 断面上的层理：竖向明暗交替
        float strata = 0.82 + 0.18 * sin(d.y * 900.0 + az * 4.0);
        float k = smoothstep(h - 0.0035, h + 0.010, d.y);
        col = mix(uRidgeCol * strata, col, k);
      }
    }

    if (uStars > 0.001 && up > 0.02) {
      // 按星点中心做圆形衰减；floor 直接取格子会得到一块块方点
      vec3 q = d * 240.0;
      vec3 cell = floor(q);
      vec2 f = fract(q.xy) - 0.5;
      float r = h21(cell.xy + cell.z);
      float star = step(0.996, r) * smoothstep(0.48, 0.06, length(f));
      col += vec3(0.9, 0.94, 1.0) * star * uStars;
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* ---------------- 地面 ---------------- */

const GROUND_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormalW;

  ${NOISE_GLSL}
  ${TERRAIN_GLSL}

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    // 顶点已经把坑/沟脊烘进几何（见 _makeTerrainGeometry），这里把几何法线传下去，
    // 片元才能"看到"真实的坑壁明暗；细节贴图只负责厘米级颗粒。
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const GROUND_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  varying vec3 vNormalW;

  uniform vec3 uSunDir, uSunCol, uFogCol;
  uniform vec3 uCa, uCb, uCc, uCd;
  uniform float uType;        // 0 craters 1 dunes 2 ice 3 sulfur 4 coast 5 basalt
  uniform float uRough;
  uniform float uTime;
  uniform float uFogDensity;
  uniform sampler2D uDetailNrm;
  uniform sampler2D uDetailAlb;
  uniform float uDetailBump;
  uniform float uDetailTile;  // 一层细节贴图覆盖多少米
  uniform float uMacroAmp;    // 近处缓坡幅度（米）
  uniform float uAmbient;     // 天空补光强度
  uniform float uSunPow;      // 直射强度

  ${NOISE_GLSL}
  ${TERRAIN_GLSL}

  /* 近处的缓坡（米级到十米级）：只负责让地面不是一块玻璃板，
     几十米以上的山丘交给真实网格（见 _buildGround），这里不再算。 */
  float undulation(vec2 p) {
    vec2 q = p * 0.03;
    float s = (fbm2(q) - 0.5) * 1.35;
    if (uType < 0.5) {
      // 撞击坑：叠两级小坑缘
      s += (ridged(q * 1.8 + 3.1) - 0.5) * 0.5;
    } else if (uType < 1.5) {
      // 沙丘：一个方向的缓脊
      s += sin((q.y + (fbm2(q * 0.5) - 0.5) * 2.0) * 4.0) * 0.28;
    } else if (uType < 2.5) {
      s += (ridged(q * 1.2 + 5.0) - 0.5) * 0.35;
    } else if (uType < 3.5) {
      s += (fbm2(q * 2.2 + 21.0) - 0.5) * 0.5;
    }
    return s * uMacroAmp * 0.18;
  }

  /** 两个尺度采样细节法线，叠加成世界空间扰动 */
  /* 三个尺度叠：厘米级砂砾 / 十厘米级碎石 / 米级起伏。
     只用一层会因为贴图重复，看起来像"壁纸"。 */
  vec3 detailNormal(vec2 p) {
    vec3 n1 = texture2D(uDetailNrm, p / uDetailTile).xyz * 2.0 - 1.0;
    vec3 n2 = texture2D(uDetailNrm, p / (uDetailTile * 3.7) + vec2(0.37, 0.71)).xyz * 2.0 - 1.0;
    // 第三层转 38°：平铺纹理在掠射角下会拖成一条条平行条纹，转一下打散
    mat2 rot = mat2(0.788, 0.616, -0.616, 0.788);
    vec3 n3 = texture2D(uDetailNrm, (rot * p) / (uDetailTile * 13.0) + vec2(0.63, 0.21)).xyz * 2.0 - 1.0;
    return n1 * 0.55 + n2 * 0.5 + n3 * 0.42;
  }

  void main() {
    vec2 p = vWorld.xz;
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 L = normalize(uSunDir);
    float dist = length(vWorld - cameraPosition);

    /* 法线分三层：
       1) 几何法线（远处已由网格顶点给出，近处是平的）
       2) 近处地形（缓坡 + 坑 + 沟脊）
       3) 细节贴图（厘米级，近处最强）
       坑和沟脊的坡度要单独限幅：它们比缓坡陡得多，直接按米数算会把法线压到水平，
       整块地面立刻变成黑的。 */
    /* 法线：几何法线（坑/沟脊已经烘进网格）+ 厘米级细节贴图。
       以前这里是纯解析法线，坑只能"画"出明暗、没有视差；现在网格真的凹下去，
       走到坑边能看到坑壁挡住背后的地面。 */
    float und0 = undulation(p);
    float e = 3.0;
    float hx = undulation(p + vec2(e, 0.0)) - und0;
    float hz = undulation(p + vec2(0.0, e)) - und0;
    vec3 nBase = normalize(vNormalW + vec3(-hx * 0.6, 0.0, -hz * 0.6));

    float detailFade = 1.0 / (1.0 + dist * 0.055);
    vec3 dN = detailNormal(p) * uDetailBump * detailFade;
    vec3 n = normalize(nBase + vec3(dN.x, 0.0, dN.y));

    /* 海岸：先用低频噪声划出陆海分界（几百米尺度），水面压平 + 单算反射。
       没有这一步的话，海岸层会变成一大片"水彩糊"。 */
    float water = 0.0;
    if (uType > 3.5 && uType < 4.5) {
      // 特征尺度 ~150 m：站在岸边能看见沙滩和海的分界
      float land = fbm2(p * 0.0065 + 4.0) * 0.60 + fbm2(p * 0.019 + 9.0) * 0.40;
      water = 1.0 - smoothstep(0.500, 0.522, land);
      n = normalize(mix(n, vec3(0.0, 1.0, 0.0), water));
    }

    /* 配色分四层：
       1) 百元米级的条带（风蚀留下的深浅交替）
       2) 十米级的斑块
       3) 米级的碎石明暗
       4) 贴图颗粒 */
    float band = fbm2(p * 0.0035 + 2.3);
    float blotch = fbm2(p * 0.013);
    float fine = fbm2(p * 0.06 + 13.0);
    // 海岸层：uCa 是"水色"，陆地要从 uCb/uCc/uCd 里混，不能把蓝色拌进沙滩
    vec3 landA = uCa;
    if (uType > 3.5 && uType < 4.5) landA = uCb;
    vec3 base = mix(landA, uCb, smoothstep(0.18, 0.82, blotch));
    base = mix(base, uCc, smoothstep(0.45, 0.78, band) * 0.72);
    base = mix(base, uCd, smoothstep(0.55, 0.90, fine) * 0.45);
    base = mix(base, uCd, smoothstep(0.70, 0.95, blotch) * 0.35);

    /* 坑底的尘土比坑缘暗一点：纯靠法线的话，正对光的坑会看起来是鼓包 */
    if (uCraterAmp > 0.001) {
      float cave = clamp(-craterHeight(p) / max(uCraterAmp, 0.001), 0.0, 1.0);
      base *= 1.0 - cave * 0.22;
      // 坑缘的亮环：新鲜撞击抛出的物质
      float rimGlow = clamp(craterHeight(p) / max(uCraterAmp, 0.001), 0.0, 1.0);
      base += uCd * rimGlow * 0.16;
    }

    /* 颗粒明暗：两层贴图叠加（近处砾石 + 中距离碎石斑），
       只乘一层的话近处像砂纸、远处一片死板。 */
    float g1 = texture2D(uDetailAlb, p / uDetailTile).r;
    mat2 grot = mat2(0.707, 0.707, -0.707, 0.707);
    float g2 = texture2D(uDetailAlb, (grot * p) / (uDetailTile * 4.3) + vec2(0.29, 0.58)).r;
    float grain = mix(g1, g2, 0.45);
    /* 冰原 / 硫磺平原的"大特征"：
       木卫二靠褐色冰裂纹识别，木卫一靠暗色火山斑识别。
       这两个掩膜必须进位色，只做法线是看不出来的。 */
    float feature = 0.0;
    if (uType > 1.5 && uType < 2.5) {
      // 冰：细长的线状裂纹
      float vein = fbm2(p * 0.055 + 13.0);
      feature = 1.0 - smoothstep(0.0, 0.030, abs(vein - 0.5));
      feature *= smoothstep(0.42, 0.52, fbm2(p * 0.012 + 4.0));
    } else if (uType > 2.5 && uType < 3.5) {
      // 硫磺：成片的暗色火山口 / 喷发沉积（两级尺度，几十米为主）
      float sp = fbm2(p * 0.018 + 21.0) * 0.62 + fbm2(p * 0.055 + 5.0) * 0.38;
      feature = smoothstep(0.540, 0.605, sp);
    }
    if (feature > 0.001) {
      base = mix(base, uCc, feature * 0.92);
    }

    vec3 col = base * (0.30 + 1.45 * grain);

    // 水面：深蓝、压掉颗粒、加一层细波高光
    if (water > 0.001) {
      vec3 wob = vec3(fbm2(p * 0.6) - 0.5, 0.0, fbm2(p * 0.6 + 17.0) - 0.5) * 0.22;
      vec3 wn = normalize(vec3(0.0, 1.0, 0.0) + wob);
      /* 海面：近处深蓝、远处反射天空变亮（菲涅耳），这是"看得像海"的关键。
         只乘一个深蓝会变成一块黑补丁。 */
      float fres = pow(1.0 - clamp(dot(V, wn), 0.0, 1.0), 3.0);
      vec3 deep = uCa * (0.55 + 0.18 * fbm2(p * 0.05));
      vec3 waterCol = mix(deep, uFogCol * 0.92, clamp(fres * 1.5, 0.0, 0.8));
      col = mix(col, waterCol, water);
      n = normalize(mix(n, wn, water));
    }

    // ---- 光照 ----
    float ndl = max(dot(n, L), 0.0);
    /* 火星的天很亮，地表的补光不能省：只有直射的话低太阳角会把地面压成黑红 */
    float sky = uAmbient * (0.55 + 0.45 * max(n.y, 0.0));
    vec3 lightCol = uSunCol * ndl * uSunPow + uFogCol * sky;
    // 大气把直射光整体抬高一点（尘霾散射）；真空里也给一点极弱的底，免得背光面死黑
    lightCol += uFogCol * 0.10 + uSunCol * 0.05;
    col *= lightCol;

    // 掠射角微高光（砂砾）
    vec3 H = normalize(L + V);
    col += uSunCol * pow(max(dot(n, H), 0.0), 28.0) * 0.04 * ndl;
    // 水面高光：更锐、更亮
    col += uSunCol * pow(max(dot(n, H), 0.0), 220.0) * 0.55 * water;

    // ---- 距离雾 ----
    float fog = 1.0 - exp(-pow(dist * uFogDensity, 1.45));
    col = mix(col, uFogCol * 1.02, fog);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* ---------------- 石头 ---------------- */

const ROCK_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNrm;
  varying vec3 vLocal;
  varying float vTint;
  attribute float aTint;

  void main() {
    vTint = aTint;
    vec3 p = position;
    vLocal = normalize(p);
    vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
    vWorld = wp.xyz;
    vNrm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ROCK_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  varying vec3 vNrm;
  varying vec3 vLocal;
  varying float vTint;

  uniform vec3 uSunDir, uSunCol, uFogCol, uRockA, uRockB;
  uniform float uFogDensity, uAmbient, uSunPow;

  ${NOISE_GLSL}

  void main() {
    vec3 N = normalize(vNrm);
    vec3 L = normalize(uSunDir);

    // 石头表面：粗糙的斑驳 + 棱角
    float n = fbm2(vLocal.xy * 6.0 + vLocal.z * 3.0) * 0.6
            + fbm2(vLocal.zy * 17.0 + 3.0) * 0.4;
    vec3 alb = mix(uRockA, uRockB, smoothstep(0.22, 0.78, n));
    alb *= 0.72 + 0.55 * vTint;

    float ndl = max(dot(N, L), 0.0);
    float sky = uAmbient * (0.55 + 0.45 * max(N.y, 0.0));
    vec3 col = alb * (uSunCol * ndl * uSunPow + uFogCol * sky + uFogCol * 0.10 + uSunCol * 0.022);

    float dist = length(vWorld - cameraPosition);
    float fog = 1.0 - exp(-pow(dist * uFogDensity, 1.45));
    col = mix(col, uFogCol * 1.02, fog);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* ---------------- 远处台地 ---------------- */

const MESA_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNrm;
  varying float vH;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vNrm = normalize(mat3(modelMatrix) * normal);
    vH = uv.y;   // 0 = 山脚，1 = 崖顶
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const MESA_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  varying vec3 vNrm;
  varying float vH;
  uniform vec3 uSunDir, uSunCol, uFogCol, uRockA, uRockB;
  uniform float uFogDensity, uStrata, uAmbient, uSunPow;

  ${NOISE_GLSL}

  void main() {
    vec3 N = normalize(vNrm);
    vec3 L = normalize(uSunDir);
    float ndl = max(dot(N, L), 0.0);

    /* 层理：水平方向一条条深浅交替 —— 火星台地最典型的特征 */
    float band = sin(vH * uStrata + fbm2(vec2(vH * 4.0, 0.0)) * 2.4) * 0.5 + 0.5;
    // 层理对比拉强：远处的台地要能看出"一层一层"的沉积
    band = pow(band, 0.75);
    vec3 alb = mix(uRockA, uRockB, band * 0.95 + vH * 0.10);
    // 崖壁上的沟槽
    float gully = fbm2(vec2(vWorld.x * 0.02 + vWorld.z * 0.02, vH * 26.0));
    alb *= 0.78 + 0.42 * gully;

    float sky = uAmbient * (0.55 + 0.45 * max(N.y, 0.0));
    vec3 col = alb * (uSunCol * ndl * uSunPow + uFogCol * sky + uFogCol * 0.10 + uSunCol * 0.030);

    // 大气透视：越远越淡，但别糊成一张白纸
    float dist = length(vWorld - cameraPosition);
    float fog = 1.0 - exp(-pow(dist * uFogDensity, 1.30));
    col = mix(col, uFogCol * 1.02, fog * 0.92);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* ---------------- 天空里的天体 ---------------- */

const BODY_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vNormalW;
  varying vec2 vUv2;
  void main() {
    vUv2 = uv;
    vLocal = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BODY_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vNormalW;
  varying vec2 vUv2;
  uniform vec3 uSunDir, uSunCol, uColorA, uColorB;
  uniform float uBands, uGain;
  uniform sampler2D uMap;
  uniform float uHasMap;

  ${NOISE_GLSL}

  void main() {
    vec3 nL = normalize(vLocal);
    vec3 L = normalize(uSunDir);
    vec3 alb = uColorA;
    if (uHasMap > 0.5) {
      // 贴图是 SRGB 纹理：WebGL2 采样时已经是线性，不要再 pow(2.2)
      vec3 t = texture2D(uMap, vUv2).rgb;
      // 等距圆柱图本身偏艳；略微去饱和，避免火星变成一块红布
      float l = dot(t, vec3(0.299, 0.587, 0.114));
      alb = mix(vec3(l), t, 0.74);
    } else if (uBands > 0.001) {
      float lat = asin(clamp(nL.y, -1.0, 1.0));
      float w = fbm2(vec2(lat * uBands, 1.0)) - 0.5;
      float band = sin(lat * uBands + w * 2.0) * 0.5 + 0.5;
      alb = mix(uColorA, uColorB, band);
    }
    float ndl = dot(nL, L);
    float day = smoothstep(-0.15, 0.25, ndl);
    vec3 col = alb * (uSunCol * max(ndl, 0.0) * uGain + vec3(0.055, 0.05, 0.048));
    col = mix(col * 0.05, col, day);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* ---------------- 真实地形（火卫一：USGS/ESA 数据） ---------------- */

const HF_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const HF_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying vec2 vUv;
  uniform sampler2D uAlbedo;
  uniform sampler2D uNormal;
  uniform sampler2D uAO;
  uniform sampler2D uDetailNrm;
  uniform sampler2D uDetailAlb;
  uniform float uHasAlbedo, uHasNormal, uHasAO;
  uniform vec3 uSunDir, uSunCol;
  uniform vec3 uAlbedoTint;
  uniform float uGain, uAmbient, uDetailScale, uMicroBump, uNormalStrength, uFineDetail;
  uniform float uDetailTile, uDetailBump, uNearDetail;

  ${NOISE_GLSL}

  /* 三个尺度的可平铺细节法线：厘米级砾石 / 分米级碎石 / 米级起伏。
     真实正射影像只有 60–900 m/像素，近景全靠这一层撑住颗粒感，
     所以来源牌里必须写明"近景细节为程序化补足"。 */
  vec3 detailNormal(vec2 p) {
    vec3 n1 = texture2D(uDetailNrm, p / uDetailTile).xyz * 2.0 - 1.0;
    vec3 n2 = texture2D(uDetailNrm, p / (uDetailTile * 3.7) + vec2(0.37, 0.71)).xyz * 2.0 - 1.0;
    // 第三层转 41°，打散平铺纹理在掠射角下拖出来的条纹
    mat2 rot = mat2(0.755, 0.656, -0.656, 0.755);
    vec3 n3 = texture2D(uDetailNrm, (rot * p) / (uDetailTile * 7.0) + vec2(0.63, 0.21)).xyz * 2.0 - 1.0;
    return n1 * 0.55 + n2 * 0.5 + n3 * 0.42;
  }

  void main() {
    vec2 p = vWorld.xz;
    float dist = length(cameraPosition - vWorld);
    // 近景权重：几米内最强，几十米外收掉，否则米级噪声在远处会闪
    float nearF = 1.0 / (1.0 + dist * 0.05);
    float midF = 1.0 / (1.0 + dist * 0.010);
    /* 真实影像（USGS/NASA 正射）是反照率；Phobos 是灰度 SRC，
       其他卫星按各自的 uAlbedoTint 做冷白/硫磺/橙色显示映射。 */
    vec3 alb = vec3(0.155, 0.148, 0.140);
    if (uHasAlbedo > 0.5) {
      vec3 t = texture2D(uAlbedo, vUv).rgb;
      // SRGB 纹理采样已是线性，别再 pow(2.2)（会把地表压暗一整档）
      alb = t * uAlbedoTint;
    }
    float g1 = fbm2(p * uDetailScale) - 0.5;
    float g2 = fbm2(p * (uDetailScale * 5.2) + 11.0) - 0.5;
    alb *= 1.0 + g1 * 0.20 + g2 * 0.08;

    /* 反照率颗粒：正射影像放大成一张糊图，就靠这层把"马赛克"打散。
       用可平铺贴图（带 mipmap）而不是噪声，远处不会闪。 */
    float gl1 = texture2D(uDetailAlb, p / uDetailTile).r;
    mat2 grot = mat2(0.643, 0.766, -0.766, 0.643);
    float gl2 = texture2D(uDetailAlb, (grot * p) / (uDetailTile * 4.3) + vec2(0.29, 0.58)).r;
    float grain = mix(gl1, gl2, 0.45) - 0.5;
    alb *= 1.0 + grain * uNearDetail * mix(0.10, 0.85, nearF);
    // 米级斑块 + 十米级色差：近景的"土"要有深浅，不能一整块同色
    float m1 = fbm2(p * 0.28 + 61.0) - 0.5;
    float m2 = fbm2(p * 0.055 + 7.0) - 0.5;
    alb *= 1.0 + m1 * 0.30 * nearF + m2 * 0.40 * midF;

    vec3 n = normalize(vNormalW);
    /* DEM 烘出的世界坐标法线先打底（粗尺度山脊/坑缘，比 512 网格顶点法线细），
       近景的米级/厘米级细节必须叠在它之上 —— 顺序反了细节会被 mix 掉。 */
    if (uHasNormal > 0.5) {
      vec3 nt = texture2D(uNormal, vUv).rgb * 2.0 - 1.0;
      n = normalize(mix(n, normalize(nt), uNormalStrength));
    }

    // DEM 只有约 100 m/px，近处补一层十米级风化层微起伏（别做太密，会像水波）
    float e = 6.0;
    float h0 = fbm2(p * 0.10);
    float hx = fbm2((p + vec2(e, 0.0)) * 0.10);
    float hz = fbm2((p + vec2(0.0, e)) * 0.10);
    n = normalize(n + vec3(-(hx - h0) * uMicroBump, 0.0, -(hz - h0) * uMicroBump));

    // 米级细节：DEM 看不到的颗粒/碎屑，近景靠它撑住，不然地面是一张糊图
    float fine = fbm2(p * 3.7 + 19.0);
    float fine2 = fbm2(p * 4.9 + 3.0);
    float fineAmp = uFineDetail * mix(0.10, 1.1, nearF);
    n = normalize(n + vec3((fine - 0.5) * fineAmp, 0.0, (fine2 - 0.5) * fineAmp));
    alb *= 1.0 + (fine - 0.5) * 0.30 * nearF;

    // 可平铺细节法线（厘米/分米级砾石）：近景真正的颗粒感来源
    vec3 dN = detailNormal(p) * uDetailBump * mix(0.35, 1.0, nearF);
    n = normalize(n + vec3(dN.x, 0.0, dN.y));

    // 反照率最低值：纯黑会让近景变成一块死黑；给一点底噪，但不改变真实结构
    alb = max(alb, vec3(0.035));

    vec3 L = normalize(uSunDir);
    float ndl = dot(n, L);
    // 没有大气：晨昏线是硬的；夜面只留极弱补光
    float day = smoothstep(-0.02, 0.08, ndl);
    vec3 col = alb * (uSunCol * max(ndl, 0.0) * uGain + vec3(uAmbient));
    // 环境补光不跟 day 一起归零，否则坑底/背光坡会黑成一块
    col = col * mix(0.02, 1.0, day) + alb * uAmbient * 0.55;
    // DEM 烘出的天空可见度：坑底/峡谷压暗，山脊保持亮
    if (uHasAO > 0.5) {
      float ao = texture2D(uAO, vUv).r;
      col *= mix(0.42, 1.0, ao);
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* ---------------- 工具 ---------------- */

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** 石头底下的软阴影（径向渐变） */
function makeShadowTexture(size = 64) {
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.85)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.4)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function hash2(x, y) {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

/** 一块被"啃"过的石头：二十面体顶点加噪声 */
function makeRockGeometry(seed, lumps = 0.28) {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n =
      Math.sin(v.x * 3.1 + seed) * Math.cos(v.y * 2.7 - seed) * 0.5 +
      Math.sin(v.z * 5.3 + seed * 2.1) * 0.3 +
      hash2(Math.round(v.x * 7), Math.round(v.z * 7)) * 0.2;
    const r = 1 + n * lumps;
    v.multiplyScalar(r);
    pos.setXYZ(i, v.x, v.y * 0.62, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** 远处的台地：一圈圈收窄的轮廓 + 平顶 + 侧壁噪声 */
function makeButte(seed, height, radius, sides = 26) {
  // 侧壁要"陡"：从山脚很快收到崖顶，看起来才是被风蚀切出来的台地
  const rings = [
    { t: 0.0, k: 1.30 },
    { t: 0.10, k: 1.06 },
    { t: 0.26, k: 0.97 },
    { t: 0.60, k: 0.945 },
    { t: 0.90, k: 0.935 },
    { t: 1.0, k: 0.90 },
  ];
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r < rings.length; r++) {
    const { t, k } = rings[r];
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      // 侧壁的随机起伏：让断面不平整
      const wob = 1 + (hash2(Math.round(a * 40), seed + r * 13) - 0.5) * 0.16;
      const rad = radius * k * wob;
      positions.push(Math.cos(a) * rad, height * t, Math.sin(a) * rad);
      uvs.push(s / sides, t);
    }
  }
  const perRing = sides + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < sides; s++) {
      const a = r * perRing + s;
      const b = a + 1;
      const c = a + perRing;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  // 平顶
  const topStart = positions.length / 3;
  for (let s = 0; s <= sides; s++) {
    const a = (s / sides) * Math.PI * 2;
    const rad = radius * rings[rings.length - 1].k;
    positions.push(Math.cos(a) * rad, height, Math.sin(a) * rad);
    uvs.push(s / sides, 1);
  }
  // 圆心
  positions.push(0, height * 1.01, 0);
  uvs.push(0.5, 1);
  const center = positions.length / 3 - 1;
  for (let s = 0; s < sides; s++) {
    indices.push(topStart + s, center, topStart + s + 1);
  }

  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  /* 转成非索引 + 平直面法线：崖壁上的折角才硬朗。
     平滑法线会让台地看着像一团融化的泥。 */
  geo = geo.toNonIndexed();
  geo.computeVertexNormals();
  return geo;
}

/* ---------------- 场景 ---------------- */

export class GroundScene {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {HTMLCanvasElement} canvas
   * @param {object} cfg js/layers.js 里的 GROUND_CFG 条目
   * @param {object} [film] 可选：提供 renderExternal() 的后期宿主（走同一条 HDR→泛光→ACES 链）
   */
  constructor(renderer, canvas, cfg, film = null) {
    this.renderer = renderer;
    this.canvas = canvas;
    this.cfg = cfg;
    this.film = film;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(cfg.fov ?? 66, 1, 0.1, 400000);
    this.camera.rotation.order = 'YXZ';

    this.t = 0;
    this.yaw = cfg.yaw0 ?? 0;
    this.pitch = cfg.pitch0 ?? 0;
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;

    this.sunDir = new THREE.Vector3(
      Math.sin(cfg.sunAz) * Math.cos(cfg.sunEl),
      Math.sin(cfg.sunEl),
      Math.cos(cfg.sunAz) * Math.cos(cfg.sunEl)
    ).normalize();

    if (cfg.panorama) {
      // 真实 360° 全景：不再造假地形/假天空
      this._buildPanorama();
    } else {
      this._buildDetails();
      this._buildSky();
      if (cfg.heightfield) {
        // 真实 DEM 地形：不用程序化地面/台地/散石
        this._buildHeightfield();
      } else {
        this._buildGround();
        this._buildMesas();
        this._buildRocks();
      }
      for (const b of cfg.skyBodies ?? []) this._buildSkyBody(b);
    }

    // 站到"真正的地面"上：坑和沟脊现在是几何，不是贴图
    this.cameraBaseHeight = this._terrainHeight(0, 0);
    this.camera.position.set(0, this.cameraBaseHeight + (cfg.eye ?? 1.7), 0);
    this.roverDriving = false;
    this.roverCruise = false;
    this.roverInput = { forward: 0, turn: 0 };
    this.roverX = window.innerWidth <= 640 ? -1.0 : -4.2;
    this.roverZ = 12;
    this.roverHeading = 0;
    this.roverDistance = 0;
    this.roverSpeed = 0;
    this.roverAcceleration = 0;
    this.roverSteering = 0;
    this.roverPitch = 0;
    this.roverRoll = 0;
    this.roverSlope = 0;
    this.roverReady = false;
    this.roverCameraMix = 0;
    this.roverCameraMode = 'chase';
    this.roverWheelAngle = 0;
    this.roverWheelRadius = 0.37;
    this.roverWheelStates = [];
    this.roverTrackDistance = 0;
    this.roverScanning = false;
    this.roverScanProgress = 0;
    this.roverScanCount = 0;
    this.roverScanMarkerAge = 99;
    this._buildRover();
    this._updateCamera();

    /* 知识标注的锚点：相机朝 +Z，所以往 +Z 前方摆。
       四个位置固定：天、左地平线、近地、远处地标；文案在 planets.js 的 ground.marks 里。 */
    this.anchorPoints = cfg.heightfield
      ? (() => {
          // 真实地形按各自的地平线距离摆锚点：火卫一约 200 m，木卫一约 4.7 km，
          // 木卫二约 1.5 km，土卫二约 0.9 km。不要再用同一套 200 m 尺度。
          const H = cfg.heightfield.horizonM ?? 200;
          return {
            sky: new THREE.Vector3(0, H * 1.5, H * 6.0),
            haze: new THREE.Vector3(-H * 1.3, H * 0.22, H * 3.2),
            ground: new THREE.Vector3(H * 0.14, 1.6, H * 0.55),
            far: new THREE.Vector3(H * 0.85, H * 0.45, H * 4.5),
          };
        })()
      : {
          sky: new THREE.Vector3(0, 420, 1500),
          haze: new THREE.Vector3(-680, 130, 1600),
          ground: new THREE.Vector3(80, 1.2, 170),
          far: new THREE.Vector3(260, 180, 2600),
        };

    this.resize();
  }

  /* ---------- 真实 360° 全景（地球地表） ---------- */

  /* 探测车：先准备本地轻量占位模型，再换成 NASA/JPL 毅力号精细模型。
     位置、转向、车速、里程和扬尘由同一套地表驾驶逻辑更新。 */
  _buildRover() {
    const rover = new THREE.Group();
    rover.name = 'ORBIT exploration rover';
    rover.rotation.order = 'YXZ';

    // 地表本身使用自定义着色器，额外给机械车体一套同方向的物理光照。
    const roverAmbient = new THREE.HemisphereLight(0xcbd8e5, 0x3c2d22, 0.78);
    this.scene.add(roverAmbient);
    const roverSun = new THREE.DirectionalLight(this.cfg.sunColor ?? 0xffead0, 2.45);
    roverSun.position.copy(this.sunDir).multiplyScalar(100);
    this.scene.add(roverSun);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#e1dacb', roughness: 0.72, metalness: 0.22,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#75818b', roughness: 0.46, metalness: 0.72,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: '#20252a', roughness: 0.94, metalness: 0.04,
    });
    const panelMat = new THREE.MeshStandardMaterial({
      color: '#142b43', roughness: 0.38, metalness: 0.42,
      emissive: '#081726', emissiveIntensity: 0.72,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#d9a65e', roughness: 0.42, metalness: 0.64,
    });
    const lensMat = new THREE.MeshStandardMaterial({
      color: '#7ec6eb', roughness: 0.2, metalness: 0.2,
      emissive: '#19445c', emissiveIntensity: 0.85,
    });

    const box = (parent, size, position, material, bevel = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      mesh.position.set(...position);
      if (bevel) {
        // 轻微圆角以外的包络仍然保持清晰的机械棱线。
        mesh.scale.set(1, 1, 1);
      }
      parent.add(mesh);
      return mesh;
    };
    const cylinder = (parent, radiusTop, radiusBottom, height, segments, position, material, rotation = null) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), material);
      mesh.position.set(...position);
      if (rotation) mesh.rotation.set(...rotation);
      parent.add(mesh);
      return mesh;
    };
    const beam = (parent, a, b, radius, material) => {
      const start = new THREE.Vector3(...a);
      const end = new THREE.Vector3(...b);
      const delta = end.clone().sub(start);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, delta.length(), 8), material);
      mesh.position.copy(start).add(end).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
      parent.add(mesh);
      return mesh;
    };

    // 悬挂骨架与仪器舱
    box(rover, [1.48, 0.24, 1.55], [0, 0.95, 0], trimMat);
    box(rover, [1.34, 0.42, 1.18], [0, 1.25, -0.08], bodyMat);
    box(rover, [0.92, 0.1, 0.66], [0, 1.51, -0.15], trimMat);
    box(rover, [0.66, 0.06, 0.72], [0, 1.50, -0.09], goldMat);
    box(rover, [0.38, 0.04, 0.28], [0, 1.55, 0.42], darkMat);
    box(rover, [0.22, 0.12, 0.16], [-0.48, 1.49, 0.32], lensMat);
    box(rover, [0.22, 0.12, 0.16], [0.48, 1.49, 0.32], lensMat);

    // 备用模型车顶板。
    for (const side of [-1, 1]) {
      const panel = box(rover, [0.68, 0.055, 1.05], [side * 1.08, 1.36, -0.04], panelMat);
      panel.rotation.z = side * -0.025;
      for (let i = -2; i <= 2; i++) {
        box(rover, [0.69, 0.012, 0.012], [side * 1.08, 1.395, -0.04 + i * 0.19], trimMat);
      }
      for (let i = -1; i <= 1; i++) {
        box(rover, [0.012, 0.012, 1.04], [side * (1.08 + i * 0.2), 1.395, -0.04], trimMat);
      }
    }

    // 备用模型的六个带轮毂车轮。
    this.roverWheels = [];
    for (const side of [-1, 1]) {
      for (const z of [-0.73, 0, 0.73]) {
        beam(rover, [side * 0.58, 0.82, z * 0.76], [side * 0.82, 0.48, z], 0.055, trimMat);
        beam(rover, [side * 0.62, 0.72, z * 0.82], [side * 0.82, 0.40, z], 0.035, goldMat);
        const wheel = new THREE.Group();
        wheel.position.set(side * 0.83, 0.43, z);
        wheel.rotation.z = Math.PI / 2;
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.23, 24), darkMat);
        wheel.add(tire);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.245, 16), trimMat);
        wheel.add(hub);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.255, 12), goldMat);
        wheel.add(cap);
        rover.add(wheel);
        this.roverWheels.push(wheel);
      }
    }

    // 备用模型的相机桅杆、双目导航头和天线。
    cylinder(rover, 0.055, 0.07, 0.64, 10, [0, 1.82, -0.55], trimMat);
    box(rover, [0.46, 0.22, 0.26], [0, 2.20, -0.55], bodyMat);
    box(rover, [0.12, 0.11, 0.05], [-0.13, 2.20, -0.40], lensMat);
    box(rover, [0.12, 0.11, 0.05], [0.13, 2.20, -0.40], lensMat);
    cylinder(rover, 0.04, 0.11, 0.06, 20, [0.82, 1.67, -0.56], bodyMat, [Math.PI / 2, 0, 0]);
    cylinder(rover, 0.01, 0.025, 0.66, 8, [-0.68, 1.80, -0.62], trimMat);
    for (const side of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), lensMat);
      lamp.position.set(side * 0.49, 1.04, 0.69);
      rover.add(lamp);
      box(rover, [0.15, 0.07, 0.06], [side * 0.49, 0.92, 0.77], goldMat);
    }

    this.rover = rover;
    this.scene.add(rover);
    rover.visible = false;
    this.rover.position.set(this.roverX, this._terrainHeight(this.roverX, this.roverZ), this.roverZ);

    // 柔和的“扬尘”粒子：在真空天体上保留更短、更淡的颗粒轨迹。
    const dustCount = 120;
    this.dustParticles = Array.from({ length: dustCount }, () => ({
      position: new THREE.Vector3(0, -100, 0), velocity: new THREE.Vector3(), age: 9, life: 1.4,
      size: 0.65 + Math.random() * 1.35,
    }));
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(dustCount * 3), 3));
    dustGeometry.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(dustCount), 1));
    dustGeometry.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(this.dustParticles.map((p) => p.size)), 1));
    const dustColor = new THREE.Color(this.cfg.palette?.[1] ?? '#b8a58d');
    this.dustMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uColor: { value: dustColor }, uVacuum: { value: (this.cfg.stars ?? 0) > 0.4 ? 0.35 : 1 } },
      vertexShader: `
        attribute float aAlpha;
        attribute float aSize;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * 145.0 / max(1.0, -mv.z), 2.0, 34.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uVacuum;
        varying float vAlpha;
        void main() {
          float r = length(gl_PointCoord - 0.5);
          float soft = 1.0 - smoothstep(0.18, 0.5, r);
          gl_FragColor = vec4(uColor, soft * vAlpha * uVacuum * 0.7);
        }
      `,
    });
    this.dust = new THREE.Points(dustGeometry, this.dustMaterial);
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 6;
    this.scene.add(this.dust);
    this.dustSpawnClock = 0;
    this.dustCursor = 0;
    this.dustGeometry = dustGeometry;
    this._buildRoverEffects();
    this._registerRoverWheels();
    this._loadDetailedRover();
  }

  /* Contact shadows, persistent paired tire tracks and the terrain scanner are
     deliberately cheap geometry. They share the exact CPU terrain sampler used
     by the wheels, so the vehicle no longer looks like a sprite floating over it. */
  _buildRoverEffects() {
    const shadowGeometry = new THREE.PlaneGeometry(4.6, 5.0, 8, 8);
    shadowGeometry.rotateX(-Math.PI / 2);
    this.roverShadow = new THREE.Mesh(shadowGeometry, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * vec2(1.0, 1.14);
          float d = length(p);
          float core = 1.0 - smoothstep(0.10, 0.49, d);
          float contact = 1.0 - smoothstep(0.02, 0.25, d);
          gl_FragColor = vec4(0.055, 0.035, 0.022, core * 0.28 + contact * 0.22);
        }
      `,
    }));
    this.roverShadow.renderOrder = 2;
    this.roverShadow.frustumCulled = false;
    this.scene.add(this.roverShadow);

    const trackCanvas = document.createElement('canvas');
    trackCanvas.width = 64;
    trackCanvas.height = 128;
    const ctx = trackCanvas.getContext('2d');
    ctx.clearRect(0, 0, 64, 128);
    ctx.strokeStyle = 'rgba(255,255,255,.72)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (let y = 10; y < 128; y += 22) {
      ctx.beginPath();
      ctx.moveTo(10, y - 6);
      ctx.lineTo(30, y + 4);
      ctx.lineTo(54, y - 6);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,.38)';
    ctx.lineWidth = 2;
    ctx.strokeRect(7, 0, 50, 128);
    const trackTexture = new THREE.CanvasTexture(trackCanvas);
    trackTexture.colorSpace = THREE.SRGBColorSpace;
    const trackGeometry = new THREE.PlaneGeometry(0.42, 0.74);
    trackGeometry.rotateX(-Math.PI / 2);
    this.roverTracks = new THREE.InstancedMesh(trackGeometry, new THREE.MeshBasicMaterial({
      color: new THREE.Color(this.cfg.palette?.[2] ?? '#33291f').multiplyScalar(0.58),
      map: trackTexture,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }), 240);
    this.roverTracks.count = 0;
    this.roverTracks.frustumCulled = false;
    this.roverTracks.renderOrder = 3;
    this.scene.add(this.roverTracks);
    this.roverTrackCursor = 0;
    this.trackMatrix = new THREE.Matrix4();
    this.trackQuat = new THREE.Quaternion();
    this.trackAlign = new THREE.Quaternion();
    this.trackYaw = new THREE.Quaternion();
    this.trackScale = new THREE.Vector3(1, 1, 1);
    this.trackUp = new THREE.Vector3(0, 1, 0);

    this.scanRings = [0, 1].map(() => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(97 * 3), 3));
      const ring = new THREE.LineLoop(geometry, new THREE.LineBasicMaterial({
        color: 0x2aa891, transparent: true, opacity: 0, depthWrite: false,
      }));
      ring.visible = false;
      ring.frustumCulled = false;
      ring.renderOrder = 7;
      this.scene.add(ring);
      return ring;
    });
    const markerCanvas = document.createElement('canvas');
    markerCanvas.width = markerCanvas.height = 64;
    const markerCtx = markerCanvas.getContext('2d');
    markerCtx.strokeStyle = '#ffffff';
    markerCtx.lineWidth = 5;
    markerCtx.beginPath();
    markerCtx.arc(32, 32, 20, 0, Math.PI * 2);
    markerCtx.stroke();
    markerCtx.fillStyle = '#ffffff';
    markerCtx.beginPath();
    markerCtx.arc(32, 32, 5, 0, Math.PI * 2);
    markerCtx.fill();
    const markerTexture = new THREE.CanvasTexture(markerCanvas);
    markerTexture.colorSpace = THREE.SRGBColorSpace;
    const scanGeometry = new THREE.BufferGeometry();
    scanGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
    this.scanMarkers = new THREE.Points(scanGeometry, new THREE.PointsMaterial({
      color: 0x53cbb2, map: markerTexture, size: 0.34, transparent: true, opacity: 0,
      depthWrite: false, sizeAttenuation: true, alphaTest: 0.025,
    }));
    this.scanMarkers.frustumCulled = false;
    this.scanMarkers.renderOrder = 7;
    this.scene.add(this.scanMarkers);
  }

  _registerRoverWheels() {
    this.rover.updateMatrixWorld(true);
    this.roverWheelStates = this.roverWheels.map((wheel) => {
      const world = wheel.getWorldPosition(new THREE.Vector3());
      const contactLocal = this.rover.worldToLocal(world.clone());
      contactLocal.y -= this.roverWheelRadius;
      return {
        wheel,
        basePosition: wheel.position.clone(),
        baseRotation: wheel.rotation.clone(),
        contactLocal,
        work: new THREE.Vector3(),
        suspension: 0,
      };
    });
  }

  async _loadDetailedRover() {
    try {
      const template = await loadPerseveranceTemplate();
      // SkinnedMesh.clone() keeps the old skeleton bone references; the NASA
      // armature then stretches across the scene. Remap bones to this instance.
      const model = cloneSkeleton(template);
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const span = Math.max(size.x, size.z);
      if (!Number.isFinite(span) || span < 0.001) throw new Error('NASA rover model has no measurable geometry');

      // NASA GLB is authored at model scale. Fit its real proportions into the meter-based local terrain.
      model.scale.setScalar(3.05 / span);
      const scaledBounds = new THREE.Box3().setFromObject(model);
      const center = scaledBounds.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -scaledBounds.min.y, -center.z);
      const wheelRig = buildPerseveranceWheelRig(model);

      model.traverse((node) => {
        if (node.isMesh) {
          node.castShadow = true;
          node.receiveShadow = true;
          // cloneSkeleton shares materials. Clone before tuning or one ground
          // instance would darken every subsequently visited world.
          node.material = Array.isArray(node.material)
            ? node.material.map((material) => material.clone())
            : node.material.clone();
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          for (const material of materials) {
            if (material.color) material.color.multiplyScalar(0.84);
            if ('roughness' in material) material.roughness = Math.max(material.roughness, 0.52);
            if ('envMapIntensity' in material) material.envMapIntensity = 0.65;
          }
        }
      });

      // Remove the startup fallback once the textured, detailed NASA model is ready.
      const fallbackParts = [...this.rover.children];
      this.rover.clear();
      for (const part of fallbackParts) {
        part.traverse((node) => {
          if (node.isMesh) {
            node.geometry?.dispose();
            if (Array.isArray(node.material)) node.material.forEach((material) => material.dispose());
            else node.material?.dispose();
          }
        });
      }
      this.rover.add(model);
      this.roverModel = model;
      this.roverWheels = wheelRig.pivots;
      this.roverWheelRadius = Math.max(0.12, wheelRig.radius * model.scale.y);
      this._registerRoverWheels();
      this.roverReady = true;
      this.rover.visible = true;
    } catch (error) {
      this.roverReady = true;
      this.rover.visible = true;
      console.warn('[rover] NASA Perseverance model failed to load; keeping the local fallback model.', error);
    }
  }

  startRoverScan() {
    if (!this.roverReady || this.roverScanning) return false;
    this.roverScanning = true;
    this.roverScanProgress = 0;
    this.roverScanX = this.roverX;
    this.roverScanZ = this.roverZ;
    this.roverScanMarkerAge = 0;
    const positions = this.scanMarkers.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const angle = i * 2.399963 + this.roverHeading * 0.35;
      const radius = 3.2 + (i % 4) * 2.25;
      const x = this.roverScanX + Math.sin(angle) * radius;
      const z = this.roverScanZ + Math.cos(angle) * radius;
      positions.setXYZ(i, x, this._terrainHeight(x, z) + 0.13, z);
    }
    positions.needsUpdate = true;
    return true;
  }

  cycleRoverCamera() {
    this.roverCameraMode = this.roverCameraMode === 'chase' ? 'mast' : 'chase';
    this.yaw = this.targetYaw = 0;
    this.pitch = this.targetPitch = 0;
    return this.roverCameraMode;
  }

  _emitRoverTracks() {
    const forwardX = Math.sin(this.roverHeading);
    const forwardZ = Math.cos(this.roverHeading);
    const sideX = Math.cos(this.roverHeading);
    const sideZ = -Math.sin(this.roverHeading);
    for (const side of [-1, 1]) {
      const x = this.roverX + sideX * side * 0.84 - forwardX * 0.25;
      const z = this.roverZ + sideZ * side * 0.84 - forwardZ * 0.25;
      const step = 0.18;
      const dx = (this._terrainHeight(x + step, z) - this._terrainHeight(x - step, z)) / (step * 2);
      const dz = (this._terrainHeight(x, z + step) - this._terrainHeight(x, z - step)) / (step * 2);
      const normal = new THREE.Vector3(-dx, 1, -dz).normalize();
      this.trackAlign.setFromUnitVectors(this.trackUp, normal);
      this.trackYaw.setFromAxisAngle(this.trackUp, this.roverHeading);
      this.trackQuat.copy(this.trackAlign).multiply(this.trackYaw);
      this.trackMatrix.compose(
        new THREE.Vector3(x, this._terrainHeight(x, z) + 0.028, z),
        this.trackQuat,
        this.trackScale
      );
      this.roverTracks.setMatrixAt(this.roverTrackCursor++ % 240, this.trackMatrix);
    }
    this.roverTracks.count = Math.min(240, this.roverTrackCursor);
    this.roverTracks.instanceMatrix.needsUpdate = true;
  }

  _updateRoverPose(dt) {
    const fx = Math.sin(this.roverHeading);
    const fz = Math.cos(this.roverHeading);
    const sx = Math.cos(this.roverHeading);
    const sz = -Math.sin(this.roverHeading);
    const front = this._terrainHeight(this.roverX + fx * 1.1, this.roverZ + fz * 1.1);
    const rear = this._terrainHeight(this.roverX - fx * 1.1, this.roverZ - fz * 1.1);
    const right = this._terrainHeight(this.roverX + sx * 0.84, this.roverZ + sz * 0.84);
    const left = this._terrainHeight(this.roverX - sx * 0.84, this.roverZ - sz * 0.84);
    const targetPitch = -Math.atan2(front - rear, 2.2) - this.roverAcceleration * 0.014;
    const targetRoll = Math.atan2(right - left, 1.68);
    const response = 1 - Math.exp(-dt * 5.5);
    this.roverPitch += (targetPitch - this.roverPitch) * response;
    this.roverRoll += (targetRoll - this.roverRoll) * response;
    this.roverSlope = Math.hypot((front - rear) / 2.2, (right - left) / 1.68);
    const groundY = (front + rear + right + left) * 0.25 + 0.015;
    this.rover.position.y += (groundY - this.rover.position.y) * (1 - Math.exp(-dt * 9));
    this.rover.rotation.set(this.roverPitch, this.roverHeading, this.roverRoll, 'YXZ');

    for (const state of this.roverWheelStates) {
      state.wheel.position.copy(state.basePosition);
      state.wheel.rotation.copy(state.baseRotation);
    }
    this.rover.updateMatrixWorld(true);
    const suspensionResponse = 1 - Math.exp(-dt * 15);
    const modelScale = this.roverModel?.scale.y ?? 1;
    for (const state of this.roverWheelStates) {
      state.work.copy(state.contactLocal).applyMatrix4(this.rover.matrixWorld);
      const targetY = this._terrainHeight(state.work.x, state.work.z);
      const delta = THREE.MathUtils.clamp(targetY - state.work.y, -0.28, 0.28);
      state.suspension += (delta - state.suspension) * suspensionResponse;
      state.wheel.position.y = state.basePosition.y + state.suspension / modelScale;
      state.wheel.rotation.x = state.baseRotation.x + this.roverWheelAngle;
      const axle = state.contactLocal.z;
      const steerFactor = Math.abs(axle) < 0.35 ? 0 : Math.sign(axle) * (Math.abs(axle) > 0.7 ? 1 : 0.5);
      state.wheel.rotation.y = state.baseRotation.y + this.roverSteering * steerFactor;
    }

    this.roverShadow.position.set(this.roverX, this.rover.position.y, this.roverZ);
    this.roverShadow.rotation.y = this.roverHeading;
    const attr = this.roverShadow.geometry.getAttribute('position');
    for (let i = 0; i < attr.count; i++) {
      const x = attr.getX(i);
      const z = attr.getZ(i);
      const wx = this.roverX + Math.cos(this.roverHeading) * x + Math.sin(this.roverHeading) * z;
      const wz = this.roverZ - Math.sin(this.roverHeading) * x + Math.cos(this.roverHeading) * z;
      attr.setY(i, this._terrainHeight(wx, wz) - this.rover.position.y + 0.035);
    }
    attr.needsUpdate = true;
  }

  _updateRoverScanner(dt) {
    this.roverScanMarkerAge += dt;
    if (this.roverScanning) {
      this.roverScanProgress = Math.min(1, this.roverScanProgress + dt / 2.6);
      if (this.roverScanProgress >= 1) {
        this.roverScanning = false;
        this.roverScanCount++;
      }
    }
    for (let i = 0; i < this.scanRings.length; i++) {
      const ring = this.scanRings[i];
      const phase = this.roverScanProgress - i * 0.16;
      const visible = this.roverScanning && phase > 0 && phase < 0.92;
      ring.visible = visible;
      if (!visible) continue;
      const radius = 0.9 + phase * 15;
      const attr = ring.geometry.getAttribute('position');
      for (let j = 0; j < attr.count; j++) {
        const a = j / (attr.count - 1) * Math.PI * 2;
        const x = this.roverScanX + Math.sin(a) * radius;
        const z = this.roverScanZ + Math.cos(a) * radius;
        attr.setXYZ(j, x, this._terrainHeight(x, z) + 0.075, z);
      }
      attr.needsUpdate = true;
      ring.material.opacity = Math.sin(Math.min(1, phase / 0.92) * Math.PI) * 0.72;
    }
    const markerIn = THREE.MathUtils.smoothstep(this.roverScanProgress, 0.28, 0.68);
    const markerOut = 1 - THREE.MathUtils.smoothstep(this.roverScanMarkerAge, 5.0, 7.0);
    this.scanMarkers.material.opacity = markerIn * markerOut * 0.9;
  }

  setRoverMode(enabled) {
    if (enabled && !this.roverReady) return false;
    this.roverDriving = !!enabled;
    this.roverInput.forward = 0;
    this.roverInput.turn = 0;
    this.roverCruise = false;
    if (this.roverDriving) {
      // 当前观察方向成为车头方向；后续看镜头和转车方向可以独立控制。
      this.roverHeading += this.yaw;
      this.yaw = this.targetYaw = 0;
      this.pitch = this.targetPitch = 0;
    }
    return this.roverDriving;
  }

  setRoverInput(forward = 0, turn = 0) {
    this.roverInput.forward = Math.max(-1, Math.min(1, forward));
    this.roverInput.turn = Math.max(-1, Math.min(1, turn));
  }

  getRoverTelemetry() {
    return {
      driving: this.roverDriving,
      cruising: this.roverCruise,
      ready: this.roverReady,
      model: !!this.roverModel,
      speed: this.roverSpeed,
      acceleration: this.roverAcceleration,
      distance: this.roverDistance,
      heading: this.roverHeading,
      slope: this.roverSlope,
      cameraMode: this.roverCameraMode,
      scanning: this.roverScanning,
      scanProgress: this.roverScanProgress,
      scanCount: this.roverScanCount,
      trackCount: this.roverTracks?.count ?? 0,
    };
  }

  /**
   * 用一张真实拍摄的等距圆柱 360° 全景代替程序化地形。
   * 相机在球心，环视就是转球；没有视差，但比"造一个假海岸"真实得多。
   * 数据：Blender BlendedSkies "Beach 1"（CC0，Sam Schad / Juris Graphix），
   * 4096×2048 由 4K HDR 转 SDR，见 tools/prepare-earth-panorama.py。
   */
  _buildPanorama() {
    const pano = this.cfg.panorama;
    // 96×64：全景纹理在水平方向被拉得很开，段数不够时地平线附近会有折线
    const geo = new THREE.SphereGeometry(300000, 96, 64);
    const mat = new THREE.MeshBasicMaterial({
      side: THREE.BackSide,
      toneMapped: false,
      depthWrite: false,
      depthTest: false,
      color: new THREE.Color(1.14, 1.14, 1.14),
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    this.scene.add(mesh);
    this.sky = mesh;
    this.ground = null;

    const url = new URL(`../vendor/earth/${pano.image}`, import.meta.url).href;
    new THREE.TextureLoader().load(url, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = THREE.ClampToEdgeWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = 16;
      mat.map = t;
      mat.needsUpdate = true;
    });
  }

  /* ---------- 细节贴图 ---------- */

  _buildDetails() {
    const kind = this.cfg.detail ?? 'rock';
    const maps = getDetailMaps(kind);

    const mkNormal = (data) => {
      const tex = new THREE.DataTexture(data, maps.size, maps.size, THREE.RGBAFormat);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
      return tex;
    };
    // 法线贴图是"数据"，不是颜色：不转色彩空间
    this.detailNrm = mkNormal(maps.normal);
    const alb = mkNormal(maps.albedo);
    alb.colorSpace = THREE.NoColorSpace;
    this.detailAlb = alb;
  }

  /* ---------- 天空 ---------- */

  _buildSky() {
    const cfg = this.cfg;
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uZenith: { value: new THREE.Color(cfg.skyZenith) },
        uHorizon: { value: new THREE.Color(cfg.skyHorizon) },
        uSunCol: { value: new THREE.Color(cfg.sunColor) },
        uSunDir: { value: this.sunDir },
        uSunGlow: { value: cfg.sunGlow ?? 1 },
        uSunSize: { value: cfg.sunSize ?? 0.0035 },
        uRidge: { value: cfg.ridge ? 1 : 0 },
        uRidgeH: { value: cfg.ridgeHeight ?? 0.05 },
        uRidgeCol: { value: new THREE.Color(cfg.ridgeColor ?? '#2a1a12') },
        uStars: { value: cfg.stars ?? 0 },
        uHazeBand: { value: cfg.hazeBand ?? 0.25 },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(300000, 40, 28), mat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  /* ---------- 地面 ---------- */

  /**
   * 远处的地形高度（米）。近处（<140 m）保持 0，这样石头能精确贴地；
   * 140 m 之外抬起来，形成地平线上的丘陵和台地轮廓 —— 平板地面会露馅。
   */
  _hillHeight(x, z) {
    const r = Math.hypot(x, z);
    if (r < 140) return 0;
    const fin = smoothstep(260, 1500, r);
    const fout = 1 - smoothstep(6200, 8600, r);

    let h = 0;
    h += Math.sin(x * 0.00052 + 1.7) * Math.cos(z * 0.00061 - 0.4) * 0.55;
    h += Math.sin(x * 0.00131 - 2.1) * Math.cos(z * 0.00110 + 1.1) * 0.30;
    h += Math.sin(x * 0.00310 + 0.3) * Math.cos(z * 0.00270 - 0.9) * 0.15;
    h = h * 0.5 + 0.5;
    // 抬高一点、压平谷底：像被风蚀出来的台地而不是正弦波
    h = Math.pow(h, 1.7);
    return h * (this.cfg.hillHeight ?? 90) * fin * fout;
  }

  /** 放射状网格：近处密（石头贴地要准）、远处疏（有雾看不出） */
  _makeTerrainGeometry() {
    const RINGS = 300;
    const SEG = 240;
    const R_MAX = 7000;

    const positions = [0, 0, 0];
    const uvs = [0.5, 0.5];
    for (let i = 1; i <= RINGS; i++) {
      const t = i / RINGS;
      const r = R_MAX * Math.pow(t, 2.2);
      for (let s = 0; s < SEG; s++) {
        const a = (s / SEG) * Math.PI * 2;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        positions.push(x, this._terrainHeight(x, z), z);
        uvs.push(x * 0.002, z * 0.002);
      }
    }

    const indices = [];
    // 圆心 → 第一圈
    for (let s = 0; s < SEG; s++) {
      const a = 1 + s;
      const b = 1 + ((s + 1) % SEG);
      indices.push(0, b, a);
    }
    // 圈与圈之间
    for (let i = 1; i < RINGS; i++) {
      const base0 = 1 + (i - 1) * SEG;
      const base1 = 1 + i * SEG;
      for (let s = 0; s < SEG; s++) {
        const s1 = (s + 1) % SEG;
        const a = base0 + s;
        const b = base0 + s1;
        const c = base1 + s;
        const d = base1 + s1;
        // 绕序要保证法线朝上（(a,c,b) 会朝下，从上方看被背面剔除 → 地面"消失"）
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  _buildGround() {
    const cfg = this.cfg;
    const pal = cfg.palette;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: this.sunDir },
        uSunCol: { value: new THREE.Color(cfg.sunColor) },
        uFogCol: { value: new THREE.Color(cfg.haze) },
        uCa: { value: new THREE.Color(pal[0]) },
        uCb: { value: new THREE.Color(pal[1]) },
        uCc: { value: new THREE.Color(pal[2]) },
        uCd: { value: new THREE.Color(pal[3] ?? pal[2]) },
        uType: { value: cfg.typeIndex ?? 0 },
        uRough: { value: cfg.rough ?? 1.0 },
        uTime: { value: 0 },
        uFogDensity: { value: cfg.fogDensity ?? 0.00055 },
        uDetailNrm: { value: this.detailNrm },
        uDetailAlb: { value: this.detailAlb },
        uDetailBump: { value: cfg.detailBump ?? 0.55 },
        uDetailTile: { value: cfg.detailTile ?? 3.2 },
        uMacroAmp: { value: cfg.macroAmp ?? 9.0 },
        uAmbient: { value: cfg.ambient ?? 0.55 },
        uSunPow: { value: cfg.sunPow ?? 1.9 },
        // 地貌特征：撞击坑 / 构造沟脊（数值逐天体写在 layers.js）
        uCraterAmp: { value: cfg.craterAmp ?? 0 },
        uCraterScale: { value: cfg.craterScale ?? 1 / 60 },
        uCraterDensity: { value: cfg.craterDensity ?? 0 },
        uGrooveAmp: { value: cfg.grooveAmp ?? 0 },
        uGrooveFreq: { value: cfg.grooveFreq ?? 1 / 140 },
        uGrooveAngle: { value: cfg.grooveAngle ?? 0 },
      },
      vertexShader: GROUND_VERT,
      fragmentShader: GROUND_FRAG,
    });
    this.ground = new THREE.Mesh(this._makeTerrainGeometry(), mat);
    // 顶点高低起伏后，坑壁内侧的三角形绕序会反过来；单面渲染会整片"消失"，
    // 看起来就是地面上一道道条纹（这就是上一版"梯田"的真正原因）
    mat.side = THREE.DoubleSide;
    this.ground.frustumCulled = false;
    this.scene.add(this.ground);
  }

  /* ---------- 真实 DEM 地形（火卫一 Stickney） ---------- */

  /**
   * 用 USGS/ESA 的 Phobos 真实 DEM + SRC 影像搭一块局部地形。
   * 1 单位 = 1 米；相机站在 Stickney 坑底（DEM 裁片中心），
   * 地形按 R=11.1 km 的小天体曲率往下弯——地平线只有约 200 m，这是"小行星表面"和
   * "地球沙漠"最直观的区别；远山/台地/散石都不再程序化生成。
   */
  _buildHeightfield() {
    const hf = this.cfg.heightfield;
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uAlbedo: { value: null },
        uNormal: { value: null },
        uAO: { value: null },
        uDetailNrm: { value: this.detailNrm },
        uDetailAlb: { value: this.detailAlb },
        uHasAlbedo: { value: 0 },
        uHasNormal: { value: 0 },
        uHasAO: { value: 0 },
        uSunDir: { value: this.sunDir },
        uSunCol: { value: new THREE.Color(this.cfg.sunColor) },
        uAlbedoTint: { value: new THREE.Color(...(hf.albedoTint ?? [0.42, 0.40, 0.37])) },
        uGain: { value: hf.gain ?? 1.7 },
        uAmbient: { value: hf.ambient ?? 0.02 },
        uDetailScale: { value: hf.detailScale ?? 0.10 },
        uMicroBump: { value: hf.microBump ?? 0.65 },
        uNormalStrength: { value: hf.normalStrength ?? 0.65 },
        uFineDetail: { value: hf.fineDetail ?? 0.55 },
        uDetailTile: { value: hf.detailTile ?? 3.2 },
        uDetailBump: { value: hf.detailBump ?? 0.9 },
        uNearDetail: { value: hf.nearDetail ?? 1.0 },
        uTime: { value: 0 },
      },
      vertexShader: HF_VERT,
      fragmentShader: HF_FRAG,
    });

    // 贴图加载前先放一块暗平面，避免首帧被天空占满
    const placeholder = new THREE.Mesh(
      new THREE.PlaneGeometry(hf.widthM, hf.heightM, 1, 1),
      mat
    );
    placeholder.rotation.x = -Math.PI / 2;
    placeholder.position.y = -0.05;
    placeholder.frustumCulled = false;
    this.ground = placeholder;
    this.scene.add(placeholder);

    const base = new URL(`../vendor/${hf.dir ?? 'phobos'}/`, import.meta.url);
    const loadImg = (file) =>
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('加载失败：' + file));
        img.src = new URL(file, base).href;
      });
    const loadImgSafe = (file) =>
      new Promise((resolve) => {
        if (!file) {
          resolve(null);
          return;
        }
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = new URL(file, base).href;
      });

    Promise.all([
      loadImg(hf.albedo),
      loadImg(hf.dem),
      loadImgSafe(hf.normal),
      loadImgSafe(hf.ao),
    ])
      .then(([albedoImg, demImg, normalImg, aoImg]) => {
        const tex = new THREE.Texture(albedoImg);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        mat.uniforms.uAlbedo.value = tex;
        mat.uniforms.uHasAlbedo.value = 1;

        if (normalImg) {
          const ntex = new THREE.Texture(normalImg);
          ntex.colorSpace = THREE.NoColorSpace;
          ntex.wrapS = THREE.ClampToEdgeWrapping;
          ntex.wrapT = THREE.ClampToEdgeWrapping;
          ntex.anisotropy = 8;
          ntex.needsUpdate = true;
          mat.uniforms.uNormal.value = ntex;
          mat.uniforms.uHasNormal.value = 1;
        }
        if (aoImg) {
          const atex = new THREE.Texture(aoImg);
          atex.colorSpace = THREE.NoColorSpace;
          atex.wrapS = THREE.ClampToEdgeWrapping;
          atex.wrapT = THREE.ClampToEdgeWrapping;
          atex.anisotropy = 8;
          atex.needsUpdate = true;
          mat.uniforms.uAO.value = atex;
          mat.uniforms.uHasAO.value = 1;
        }

        // DEM 8-bit → 真实米数（meta 由 tools/prepare-phobos-terrain.py 算出）
        const cv = document.createElement('canvas');
        cv.width = demImg.width;
        cv.height = demImg.height;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(demImg, 0, 0);
        const dem = ctx.getImageData(0, 0, demImg.width, demImg.height).data;

        const segX = hf.segX ?? 512;
        const segY = hf.segY ?? 340;
        const nx = segX + 1;
        const ny = segY + 1;
        const W = hf.widthM;
        const H = hf.heightM;
        const R = hf.radiusM;
        const curv = hf.curvature ?? 1;
        const minM = hf.minM;
        const maxM = hf.maxM;
        const centerM = hf.centerM ?? 0;
        const dw = demImg.width;
        const dh = demImg.height;

        const pos = new Float32Array(nx * ny * 3);
        const uv = new Float32Array(nx * ny * 2);
        const idx = [];
        for (let iy = 0; iy < ny; iy++) {
          const v = iy / segY;
          for (let ix = 0; ix < nx; ix++) {
            const u = ix / segX;
            const x = (u - 0.5) * W;
            const z = (0.5 - v) * H;
            const px = Math.min(dw - 1, Math.round(u * (dw - 1)));
            const py = Math.min(dh - 1, Math.round(v * (dh - 1)));
            const val = dem[(py * dw + px) * 4] / 255;
            let y = minM + val * (maxM - minM) - centerM;
            // 小天体曲率：远处地面向下弯，形成约 200 m 的真实地平线
            y -= ((x * x + z * z) / (2 * R)) * curv;
            const k = iy * nx + ix;
            pos[k * 3] = x;
            pos[k * 3 + 1] = y;
            pos[k * 3 + 2] = z;
            uv[k * 2] = u;
            uv[k * 2 + 1] = 1 - v;
          }
        }
        for (let iy = 0; iy < segY; iy++) {
          for (let ix = 0; ix < segX; ix++) {
            const a = iy * nx + ix;
            const b = a + 1;
            const c = a + nx;
            const d = c + 1;
            idx.push(a, b, c, b, d, c);
          }
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        // 保证法线朝上（相机在上方；绕序反了会整块黑）
        let sy = 0;
        const nrm = geo.attributes.normal;
        for (let i = 0; i < nrm.count; i++) sy += nrm.getY(i);
        if (sy < 0) {
          const arr = geo.index.array;
          for (let i = 0; i < arr.length; i += 3) {
            const t = arr[i + 1];
            arr[i + 1] = arr[i + 2];
            arr[i + 2] = t;
          }
          geo.index.needsUpdate = true;
          geo.computeVertexNormals();
        }

        this.ground.geometry.dispose();
        this.ground.geometry = geo;
        this.ground.rotation.x = 0;
        this.ground.position.y = 0;
        // 相机站在裁片内的指定位置（默认中心）；把机位放在坑缘/坡上，
        // 1.7 m 眼高才看得见近处地形，不然 100 km 的 DEM 在地平线内几乎是平的。
        const camX = hf.cameraX ?? 0;
        const camZ = hf.cameraZ ?? 0;
        const ix = Math.max(0, Math.min(segX, Math.round((camX / W + 0.5) * segX)));
        const iy = Math.max(0, Math.min(segY, Math.round((0.5 - camZ / H) * segY)));
        const camIdx = iy * nx + ix;
        this.cameraBaseHeight = geo.attributes.position.getY(camIdx);
        this.camera.position.set(camX, this.cameraBaseHeight + (this.cfg.eye ?? 1.7), camZ);
        this._buildDetailRocks(hf, segX, segY, W, H);
      })
      .catch((e) => console.warn(`[ground] ${hf.label ?? '真实地形'}加载失败，保留暗平面`, e));
  }

  /* 近景程序化碎石：DEM 分辨率看不到米级颗粒，电影近景靠它把“一张糊图”撑起来。
     来源牌会写明这是程序化补足，别冒充实拍。 */
  _buildDetailRocks(hf, segX, segY, W, H) {
    if (hf.rocks === false || !this.ground?.geometry) return;
    const count = hf.rockCount ?? 360;
    if (count <= 0) return;
    const geo = this.ground.geometry;
    const nx = segX + 1;
    const camX = hf.cameraX ?? 0;
    const camZ = hf.cameraZ ?? 0;
    const radius = hf.rockRadius ?? 70;
    const [minS, maxS] = hf.rockSize ?? [0.18, 1.4];

    const heightAt = (x, z) => {
      // 双线性采样：直接取格点会把石头浮在坡上（坡面是网格插值出来的）
      const u = Math.max(0, Math.min(1, x / W + 0.5)) * segX;
      const v = Math.max(0, Math.min(1, 0.5 - z / H)) * segY;
      const ix = Math.min(segX - 1, Math.floor(u));
      const iy = Math.min(segY - 1, Math.floor(v));
      const fx = u - ix;
      const fy = v - iy;
      const y00 = geo.attributes.position.getY(iy * nx + ix);
      const y10 = geo.attributes.position.getY(iy * nx + ix + 1);
      const y01 = geo.attributes.position.getY((iy + 1) * nx + ix);
      const y11 = geo.attributes.position.getY((iy + 1) * nx + ix + 1);
      return y00 * (1 - fx) * (1 - fy) + y10 * fx * (1 - fy) + y01 * (1 - fx) * fy + y11 * fx * fy;
    };

    if (!this._rockLight) {
      const dir = new THREE.DirectionalLight(new THREE.Color(hf.sunColor ?? this.cfg.sunColor ?? '#ffffff'), 2.4);
      dir.position.copy(this.sunDir).multiplyScalar(1000);
      this.scene.add(dir);
      this.scene.add(new THREE.AmbientLight(new THREE.Color('#8e8676'), 0.30));
      this._rockLight = dir;
    }

    const colors = (hf.rockColors ?? [
      this.cfg.palette?.[2] ?? '#8a8078',
      this.cfg.palette?.[0] ?? '#cfc9c0',
      this.cfg.palette?.[3] ?? '#f0ece4',
    ]).map((c) => new THREE.Color(c));

    /* 三档粒径：碎石铺面、卵石、少量大块。只做一档会变成"一把金豆子"。
       rMax 由 rockSize 的上下限给出，中间档按几何插值。 */
    const classes = [
      { n: Math.round(count * 0.68), rMin: minS, rMax: minS + (maxS - minS) * 0.12, inner: 0.5, seed: 3.1, shadow: false },
      { n: Math.round(count * 0.26), rMin: minS + (maxS - minS) * 0.12, rMax: minS + (maxS - minS) * 0.45, inner: 2.0, seed: 7.7, shadow: true },
      { n: Math.max(6, Math.round(count * 0.06)), rMin: minS + (maxS - minS) * 0.45, rMax: maxS, inner: 5.0, seed: 11.3, shadow: true },
    ];

    // 接触阴影：没有它石头就是"贴纸"，浮在地面上
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: makeShadowTexture(),
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      color: new THREE.Color(0x000000),
    });

    const dummy = new THREE.Object3D();
    this.detailRocks = new THREE.Group();
    for (const cls of classes) {
      if (cls.n <= 0) continue;
      const rockGeo = makeRockGeometry(cls.seed, cls.rMin > 0.4 ? 0.34 : 0.26);
      const mat = new THREE.MeshLambertMaterial({ flatShading: true, color: 0xffffff });
      const mesh = new THREE.InstancedMesh(rockGeo, mat, cls.n);
      mesh.frustumCulled = false;
      const col = new THREE.Color();
      for (let i = 0; i < cls.n; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = cls.inner + Math.sqrt(Math.random()) * Math.max(0.1, radius - cls.inner);
        const x = camX + Math.cos(a) * r;
        const z = camZ + Math.sin(a) * r;
        const s = cls.rMin + Math.pow(Math.random(), 1.6) * (cls.rMax - cls.rMin);
        // 埋掉一部分，看起来是从风化层里长出来的；别埋太深，否则像贴片
        dummy.position.set(x, heightAt(x, z) + s * 0.06, z);
        dummy.rotation.set(Math.random() * 0.7, Math.random() * Math.PI * 2, Math.random() * 0.5);
        dummy.scale.set(s * (0.85 + Math.random() * 0.4), s * (0.62 + Math.random() * 0.35), s * (0.8 + Math.random() * 0.45));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        // 逐实例配色：同一档石头也要有深浅，否则一片塑料感
        const c0 = colors[(Math.random() * colors.length) | 0];
        const k = 0.72 + Math.random() * 0.5;
        col.copy(c0).multiplyScalar(k);
        mesh.setColorAt(i, col);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.detailRocks.add(mesh);

      if (cls.shadow) {
        const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, cls.n);
        shadows.frustumCulled = false;
        const dm = new THREE.Matrix4();
        const pos = new THREE.Vector3();
        const q = new THREE.Quaternion();
        const sc = new THREE.Vector3();
        for (let i = 0; i < cls.n; i++) {
          mesh.getMatrixAt(i, dm);
          pos.setFromMatrixPosition(dm);
          const sx = Math.hypot(dm.elements[0], dm.elements[1], dm.elements[2]);
          const sz = Math.hypot(dm.elements[8], dm.elements[9], dm.elements[10]);
          sc.set(sx * 2.6, 1, sz * 2.6);
          // 贴地：抬 2 cm 防止 z-fighting，但别抬到能看出阴影"飘"起来
          dm.compose(new THREE.Vector3(pos.x, heightAt(pos.x, pos.z) + 0.02, pos.z), q.identity(), sc);
          shadows.setMatrixAt(i, dm);
        }
        shadows.instanceMatrix.needsUpdate = true;
        this.detailRocks.add(shadows);
      }
    }
    this.scene.add(this.detailRocks);
  }

  /* ---------- 远处的台地 ---------- */

  _buildMesas() {
    const cfg = this.cfg;
    const n = cfg.mesas ?? 0;
    if (!n) return;

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: this.sunDir },
        uSunCol: { value: new THREE.Color(cfg.sunColor) },
        uFogCol: { value: new THREE.Color(cfg.haze) },
        uRockA: { value: new THREE.Color(cfg.palette[2]) },
        uRockB: { value: new THREE.Color(cfg.palette[0]) },
        uFogDensity: { value: (cfg.fogDensity ?? 0.0003) * 0.85 },
        uStrata: { value: cfg.strata ?? 26 },
        uAmbient: { value: cfg.ambient ?? 0.55 },
        uSunPow: { value: cfg.sunPow ?? 1.9 },
      },
      vertexShader: MESA_VERT,
      fragmentShader: MESA_FRAG,
    });

    this.mesas = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const seed = 7.3 + i * 11.7;
      const ang = (i / n) * Math.PI * 2 + hash2(i, 3.1) * 0.7;
      const dist = (cfg.mesaNear ?? 1200) + hash2(i, 1.7) * (cfg.mesaFar ?? 3600);
      const h = (cfg.mesaHeight ?? 90) + hash2(i, 5.3) * (cfg.mesaHeightVar ?? 230);
      const r = 220 + hash2(i, 9.1) * 620;
      const geo = makeButte(seed, h, r, 34 + Math.floor(hash2(i, 2.2) * 14));
      const m = new THREE.Mesh(geo, mat);
      const mx = Math.sin(ang) * dist;
      const mz = Math.cos(ang) * dist;
      // 坐在真实地形上，免得悬空或被埋
      m.position.set(mx, this._hillHeight(mx, mz) - 12, mz);
      m.rotation.y = hash2(i, 4.4) * Math.PI * 2;
      m.frustumCulled = false;
      this.mesas.add(m);
    }
    this.scene.add(this.mesas);
  }

  /* ---------- 石头 ---------- */

  /** 地表特征高度（米）：GLSL 的 craterHeight + grooveHeight 的 JS 镜像。
      碎石和接触阴影要贴着"位移后的地面"，否则坑边的石头会浮在半空。 */
  _featureAt(x, z) {
    const cfg = this.cfg;
    const r = Math.hypot(x, z);
    let h = 0;
    const amp = cfg.craterAmp ?? 0;
    const dens = cfg.craterDensity ?? 0;
    if (amp > 0.001 && dens > 0.001) {
      const scale = cfg.craterScale ?? 1 / 60;
      const gx = x * scale;
      const gz = z * scale;
      const bx = Math.floor(gx);
      const bz = Math.floor(gz);
      const fx = gx - bx;
      const fz = gz - bz;
      let sum = 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const id0 = bx + ox;
          const id1 = bz + oy;
          if (hash21JS(id0 * 1.37 + 11, id1 * 1.37 + 11) > dens) continue;
          const rad = 0.2 + 0.32 * hash21JS(id0 + 13.3, id1 + 13.3);
          const cx = ox + 0.16 + hash21JS(id0 + 3.1, id1 + 3.1) * 0.68;
          const cz = oy + 0.16 + hash21JS(id0 + 7.7, id1 + 7.7) * 0.68;
          const d = Math.hypot(fx - cx, fz - cz) / rad;
          if (d > 1.4) continue;
          const bowl = smoothstepJS(1, 0, Math.min(d, 1));
          const rim = Math.exp(-Math.pow((d - 1) * 2.6, 2));
          sum += -0.9 * bowl * bowl + 0.42 * rim;
        }
      }
      h += sum * amp * smoothstepJS(5, 30, r);
    }
    const gAmp = cfg.grooveAmp ?? 0;
    if (gAmp > 0.001) {
      const ang = cfg.grooveAngle ?? 0;
      const freq = cfg.grooveFreq ?? 1 / 140;
      const warp = (fbm2JS(x * 0.0016, z * 0.0016) - 0.5) * 7;
      const t = (x * Math.cos(ang) + z * Math.sin(ang)) * freq + warp;
      const band = Math.sin(t * 6.2831);
      const mask = 0.3 + 0.7 * smoothstepJS(0.36, 0.74, fbm2JS(x * 0.0008 + 5, z * 0.0008 + 5));
      h += band * gAmp * mask * smoothstepJS(4, 26, r);
    }
    return h;
  }

  /** 真实地面高度（米）：地形缓坡 + 撞击坑 + 构造沟脊 + 该天体的"招牌地标"。
      几何、法线、碎石、机位全用这一个函数，保证"看到的就是踩到的"。 */
  _terrainHeight(x, z) {
    return this._hillHeight(x, z) + this._featureAt(x, z) + this._landmarkHeight(x, z);
  }

  /* ---------------- 招牌地标 ----------------
     每颗天体挑一个"一看就知道是哪颗星"的地貌，做成真的几何：
       canyon  长峡谷（土卫三 · 伊萨卡峡谷 / 天卫三 · 梅萨峡谷）
       ridge   长条山脊（土卫八 · 赤道脊）
       scarp   单侧断崖（天卫五 · Verona Rupes / 水星 · Discovery Rupes）
       shield  盾状火山（火星 · 奥林帕斯山）
       bowl    巨型坑缘（土卫一 · 赫歇尔坑）
       rings   同心环脊（木卫四 · Valhalla 多环盆地）
       steps   正断层台阶（天卫一 · 断块台地）
       peak    孤峰（天卫四 · 约 11 km 高的那座孤峰）
       massif  挤压高地（金星 · 马克斯韦尔山：主峰 + 沿走向的脊）
     数值是"近景可读"的缩放版：真实尺度（几十到几千公里）在一台 1.7 m 眼高的相机里
     只会变成一面墙或一片平地，所以高度/距离按天体本地地形尺度重写，方向与成因不变。
     长条类地标可以给 angle，整条按方位转，不用处处正对镜头。 */
  _landmarkHeight(x, z) {
    const lm = this.cfg.landmark;
    if (!lm) return 0;
    const r = Math.hypot(x, z);
    // 长条地标都要先转到自己的方位上再算
    const ang = lm.angle ?? 0;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const lx = x * ca - z * sa;
    const lz = x * sa + z * ca;
    switch (lm.type) {
      case 'canyon': {
        // 沿 z 轴延伸的深槽，两侧有抬起的谷肩
        const half = lm.half ?? 90;
        const depth = lm.depth ?? 40;
        const dx = Math.abs(lx - (lm.x ?? 0));
        const along = Math.min(1, Math.abs(lz) / (lm.fade ?? 2600));
        const f = 1 - along * along;
        const wall = Math.max(0, 1 - dx / half);
        const shoulder = Math.exp(-Math.pow((dx - half * 1.25) / (half * 0.45), 2)) * 0.35;
        return (shoulder - Math.pow(wall, 0.75)) * depth * f;
      }
      case 'ridge': {
        // 沿 z 轴的一条长脊
        const half = lm.half ?? 110;
        const height = lm.height ?? 70;
        const dx = Math.abs(lx - (lm.x ?? 0));
        const along = Math.min(1, Math.abs(lz) / (lm.fade ?? 3000));
        return height * Math.max(0, 1 - dx / half) * (1 - along * along);
      }
      case 'scarp': {
        // 单侧断崖：一边高、一边低，x 处是崖面
        const w = lm.width ?? 60;
        const height = lm.height ?? 120;
        const along = Math.min(1, Math.abs(z) / (lm.fade ?? 2600));
        return height * smoothstepJS(lm.x - w, lm.x + w, -x) * (1 - along * along);
      }
      case 'shield': {
        // 远处一座盾状火山：锥面 + 很缓的坡度
        const d = Math.hypot(x - (lm.x ?? 0), z - (lm.z ?? 2600));
        const R = lm.radius ?? 2200;
        const H = lm.height ?? 900;
        if (d > R) return 0;
        return H * Math.pow(1 - d / R, 1.6);
      }
      case 'bowl': {
        // 巨型坑：只看得见远处那一圈坑缘
        const d = Math.hypot(x - (lm.x ?? 0), z - (lm.z ?? 0));
        const R = lm.radius ?? 1500;
        const w = lm.width ?? 420;
        const H = lm.height ?? 220;
        return H * Math.exp(-Math.pow((d - R) / w, 2));
      }
      case 'rings': {
        // 同心环脊：向外衰减
        const d = Math.hypot(x - (lm.x ?? -600), z - (lm.z ?? 2800));
        const k = lm.freq ?? 1 / 900;
        const A = lm.amp ?? 110;
        const decay = Math.exp(-Math.max(0, d - (lm.inner ?? 900)) / (lm.falloff ?? 2200));
        return Math.sin(d * k) * A * decay;
      }
      case 'steps': {
        // 一组平行的正断层把地表切成一级一级的台地（天卫一 · 断块台地）：
        // 每一级之间是一面直立的断层面，远看就是一排退到天边的台阶。
        // stepLen/rise 要给得大——1.7 m 眼高下，几十米高的台阶在几百米外
        // 只有一两度，参数小了整片会缩成一条缓坡，等于没有。
        const stepLen = lm.step ?? 210;
        const rise = lm.rise ?? 78;
        const levels = lm.levels ?? 4;
        // 断层面不是尺子画出来的：给断层线加一点低频弯曲
        const wob = lm.wobble ?? 0.5;
        const g =
          (lx - (lm.x ?? 0)) / stepLen +
          (vnoise2JS(lx * 0.0016 - 7.3, lz * 0.0009 + 2.1) - 0.5) * wob;
        const n = Math.floor(g);
        if (n < 0 || n >= levels) return 0;
        const along = Math.min(1, Math.abs(lz) / (lm.fade ?? 3200));
        const up = rise * (n + smoothstepJS(0.8, 1.0, g - n));
        return up * (1 - along * along);
      }
      case 'peak': {
        // 一座孤峰：锥面收得比盾状火山快，剪影是个尖角（天卫四 · 约 11 km 高的孤峰）。
        // 乘一点低频噪声，免得出来是个正圆锥——真实的孤峰侧面是碎的。
        const d = Math.hypot(x - (lm.x ?? 0), z - (lm.z ?? 2600));
        const R = lm.radius ?? 900;
        const H = lm.height ?? 480;
        if (d > R) return 0;
        const rough = 0.86 + 0.28 * vnoise2JS(x * 0.0042 + 3.1, z * 0.0042 - 1.7);
        return H * Math.pow(1 - d / R, 1.55) * rough;
      }
      case 'massif': {
        // 挤压高地（金星 · 马克斯韦尔山）：金星没有板块运动，高地是被推覆堆起来的，
        // 所以不是盾状火山那种圆包，而是"一个尖主峰 + 沿走向的锯齿状山脊"。
        // 幂次给到 2.4（盾状火山是 1.6）：峰顶收得快，远处看是一道山墙而不是土包。
        const dx = lx - (lm.x ?? 0);
        const dz = lz - (lm.z ?? 0);
        const R = lm.radius ?? 1500;
        const H = lm.height ?? 560;
        const d = Math.hypot(dx, dz);
        if (d > R) return 0;
        const t = 1 - d / R; // 0 边缘 → 1 峰顶
        const crest = 1 + (lm.crest ?? 0.42) * Math.sin(dx * (lm.freq ?? 1 / 210)) * t * t;
        // 山体侧面是碎的：乘一点低频噪声，别出来是个光滑圆锥
        const rough = 0.9 + 0.2 * vnoise2JS(dx * 0.0035 + 8.4, dz * 0.0035 - 2.6);
        return H * Math.pow(t, lm.pow ?? 2.4) * crest * rough;
      }
      default:
        return 0;
    }
  }

  _buildRocks() {
    const cfg = this.cfg;
    const rockCfg = cfg.rocks;
    if (!rockCfg) return;

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: this.sunDir },
        uSunCol: { value: new THREE.Color(cfg.sunColor) },
        uFogCol: { value: new THREE.Color(cfg.haze) },
        uRockA: { value: new THREE.Color(rockCfg.colorA ?? cfg.palette[2]) },
        uRockB: { value: new THREE.Color(rockCfg.colorB ?? cfg.palette[1]) },
        uFogDensity: { value: cfg.fogDensity ?? 0.00055 },
        uAmbient: { value: cfg.ambient ?? 0.55 },
        uSunPow: { value: cfg.sunPow ?? 1.9 },
      },
      vertexShader: ROCK_VERT,
      fragmentShader: ROCK_FRAG,
    });

    /* 三种石头：碎石 / 石块 / 巨石。
       半径按"近处密、远处疏"给 —— 相机在 1.7 m 高，10 m 外的石头基本只剩一两像素，
       把预算全堆在脚下才像照片。 */
    const classes = [
      { n: rockCfg.small ?? 4200, rMin: 0.035, rMax: 0.14, seed: 1.3, radius: rockCfg.radiusSmall ?? 38 },
      { n: rockCfg.medium ?? 900, rMin: 0.13, rMax: 0.4, seed: 4.7, radius: rockCfg.radius ?? 90 },
      { n: rockCfg.large ?? 170, rMin: 0.5, rMax: 1.5, seed: 9.2, radius: rockCfg.radiusLarge ?? 150 },
    ];
    // 配了 rocks.count 就按它当总数（68% / 26% / 6%）：
    // 以前只写 count 会被忽略，月球照样撒几千颗石头，把坑全盖住了
    if (Number.isFinite(rockCfg.count)) {
      const total = rockCfg.count;
      classes[0].n = Math.round(total * 0.68);
      classes[1].n = Math.round(total * 0.26);
      classes[2].n = Math.max(0, Math.round(total * 0.06));
    }
    const dummy = new THREE.Object3D();
    this.rocks = new THREE.Group();

    // 接触阴影：没有阴影贴图的话，石头会像贴纸。给每颗配一张软阴影贴片
    const shadowTex = makeShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      color: new THREE.Color(cfg.palette[2]),
      blending: THREE.NormalBlending,
    });

    classes.forEach((cls, ci) => {
      const geo = makeRockGeometry(cls.seed, ci === 0 ? 0.34 : 0.28);
      const inst = new THREE.InstancedMesh(geo, mat, cls.n);
      const tints = new Float32Array(cls.n);
      for (let i = 0; i < cls.n; i++) {
        /* 均匀铺满圆盘（sqrt 保证密度一致），但留一圈"不要贴脸"的空区：
           巨石直接生成在相机脚下会占掉半个屏幕。 */
        const inner = cls.rMin > 0.4 ? 7.0 : cls.rMin > 0.1 ? 1.6 : 0.4;
        const rr = inner + Math.sqrt(Math.random()) * (cls.radius - inner);
        const a = Math.random() * Math.PI * 2;
        const s = cls.rMin + Math.random() * (cls.rMax - cls.rMin);
        // 埋掉下半截，看起来是从土里长出来的（不是浮在地上）
        const sink = -s * (0.18 + Math.random() * 0.30);
        const rx = Math.cos(a) * rr;
        const rz = Math.sin(a) * rr;
        dummy.position.set(rx, this._terrainHeight(rx, rz) + sink, rz);
        dummy.rotation.set(Math.random() * 0.6, Math.random() * Math.PI * 2, Math.random() * 0.6);
        // 竖直方向别再压扁：压太狠石头会变成"薯片"，近看立刻穿帮
        dummy.scale.set(s * (0.8 + Math.random() * 0.5), s * (0.78 + Math.random() * 0.5), s);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        tints[i] = Math.random();
      }
      inst.geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 1));
      inst.instanceMatrix.needsUpdate = true;
      inst.frustumCulled = false;
      this.rocks.add(inst);

      // 阴影贴片：每颗石头脚下放一张，跟着石头半径缩放
      const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, cls.n);
      // 只有中/大石头铺接触阴影：4200 颗碎石的贴片会糊成一片脏
      shadows.visible = ci >= 1;
      shadows.renderOrder = 1;
      const dm = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const sc = new THREE.Vector3();
      const pos = new THREE.Vector3();
      for (let i = 0; i < cls.n; i++) {
        inst.getMatrixAt(i, dm);
        pos.setFromMatrixPosition(dm);
        // 从矩阵里取缩放（近似取 x 分量）
        const sx = Math.hypot(dm.elements[0], dm.elements[1], dm.elements[2]);
        const sz = Math.hypot(dm.elements[8], dm.elements[9], dm.elements[10]);
        sc.set(sx * 3.1, 1, sz * 3.1);
        pos.y = this._terrainHeight(pos.x, pos.z) + 0.012;
        q.identity();
        dm.compose(pos, q, sc);
        shadows.setMatrixAt(i, dm);
      }
      shadows.instanceMatrix.needsUpdate = true;
      shadows.frustumCulled = false;
      this.rocks.add(shadows);
    });
    this.scene.add(this.rocks);
  }

  /* ---------- 天空里的天体 ---------- */

  _buildSkyBody(b) {
    const dist = b.dist ?? 220000;
    const r = dist * Math.tan(((b.angularDeg ?? 2) * Math.PI) / 360);
    const geo = new THREE.SphereGeometry(r, 48, 32);

    /* 卫星地表里没有逐颗写 tex：按 cfg.name 的前缀找母星的真实贴图。
       这样"木卫一抬头看木星""土卫二抬头看土星"不再是程序化色带。 */
    const PARENT_TEX = [
      ['木卫', 'jupiter.jpg'],
      ['土卫', 'saturn.jpg'],
      ['天卫', 'uranus.jpg'],
      ['海卫', 'neptune.jpg'],
      ['火卫', 'mars.jpg'],
      ['月球', 'earth_atmos_2048.jpg'],
    ];
    const inferred = b.tex ? null : PARENT_TEX.find(([p]) => (this.cfg.name ?? '').startsWith(p))?.[1] ?? null;
    const texFile = b.tex ?? inferred;

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: this.sunDir },
        uSunCol: { value: new THREE.Color(this.cfg.sunColor) },
        uColorA: { value: new THREE.Color(b.colorA ?? '#c9c0b0') },
        uColorB: { value: new THREE.Color(b.colorB ?? '#8a7f72') },
        uBands: { value: b.bands ?? 0 },
        // 真实贴图比程序化色带亮，推断出来的母星贴图压一档，避免过曝
        uGain: { value: (b.gain ?? 1.4) * (inferred ? 0.62 : 1) },
        uMap: { value: null },
        uHasMap: { value: 0 },
      },
      vertexShader: BODY_VERT,
      fragmentShader: BODY_FRAG,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;

    if (texFile) {
      const url = new URL(`../vendor/planets/${texFile}`, import.meta.url).href;
      new THREE.TextureLoader().load(url, (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = THREE.RepeatWrapping;
        mat.uniforms.uMap.value = t;
        mat.uniforms.uHasMap.value = 1;
      });
    }
    const az = b.az ?? 0;
    const el = b.el ?? 0.4;
    mesh.position.set(
      Math.sin(az) * Math.cos(el) * dist,
      Math.sin(el) * dist,
      Math.cos(az) * Math.cos(el) * dist
    );
    this.scene.add(mesh);

    if (b.rings) {
      const bands = [
        { i: 1.34, o: 1.62, a: 0.55 },
        { i: 1.66, o: 1.98, a: 0.4 },
        { i: 2.02, o: 2.34, a: 0.22 },
      ];
      for (const band of bands) {
        const rg = new THREE.RingGeometry(r * band.i, r * band.o, 160, 1);
        const rm = new THREE.MeshBasicMaterial({
          color: new THREE.Color(b.rings),
          transparent: true,
          opacity: band.a,
          side: THREE.DoubleSide,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
          fog: false,
        });
        const ring = new THREE.Mesh(rg, rm);
        ring.position.copy(mesh.position);
        ring.rotation.set(-1.35, b.az ?? 0, 0.3);
        ring.renderOrder = 2;
        ring.frustumCulled = false;
        this.scene.add(ring);
      }
    }
  }

  /* ---------- 交互 ---------- */

  activate() {
    this.targetYaw = 0;
    this.targetPitch = 0;
  }

  look(nx, ny) {
    const yawRange = this.cfg.panorama?.yawRange ?? 0.5;
    const pitchRange = this.cfg.panorama?.pitchRange ?? 0.14;
    this.targetYaw = (0.5 - nx) * yawRange;
    this.targetPitch = (0.5 - ny) * pitchRange;
  }

  holdLook() {
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
  }

  _updateCamera() {
    const walkX = 0;
    const walkZ = 0;
    const walkY = (this.cfg.eye ?? 1.7) + (this.cameraBaseHeight ?? 0);
    const forwardX = Math.sin(this.roverHeading);
    const forwardZ = Math.cos(this.roverHeading);
    // A mild left offset exposes the six-wheel profile and keeps the rover
    // clear of the fixed telemetry panel on the right.
    const sideX = Math.cos(this.roverHeading);
    const sideZ = -Math.sin(this.roverHeading);
    const mobileChase = window.innerWidth <= 640;
    const mastView = this.roverCameraMode === 'mast';
    const chaseDistance = mastView ? -0.12 : mobileChase ? 7.0 : 5.9;
    const chaseSide = mastView ? 0 : mobileChase ? 0.9 : 1.28;
    const chaseX = this.roverX - forwardX * chaseDistance - sideX * chaseSide;
    const chaseZ = this.roverZ - forwardZ * chaseDistance - sideZ * chaseSide;
    const mix = this.roverCameraMix;
    const chaseY = mix > 0.001
      ? mastView
        ? this.rover.position.y + 2.42
        : this._terrainHeight(chaseX, chaseZ) + 2.75
      : walkY;

    this.camera.position.set(
      THREE.MathUtils.lerp(walkX, chaseX, mix),
      THREE.MathUtils.lerp(walkY, chaseY, mix),
      THREE.MathUtils.lerp(walkZ, chaseZ, mix)
    );
    const walkYaw = Math.PI + this.yaw;
    const chaseYaw = Math.PI + this.roverHeading + this.yaw + (mastView ? 0 : mobileChase ? 0.13 : 0.12);
    const cameraYaw = walkYaw + Math.atan2(Math.sin(chaseYaw - walkYaw), Math.cos(chaseYaw - walkYaw)) * mix;
    const walkPitch = this.pitch - 0.035;
    const chasePitch = this.pitch + (mastView ? -0.045 : -0.24);
    const speedRatio = Math.min(1, Math.abs(this.roverSpeed) / 1.65);
    const vibration = mix * speedRatio * (mastView ? 0.013 : 0.008);
    this.camera.position.y += Math.sin(this.t * 17.3) * vibration;
    this.camera.rotation.set(
      THREE.MathUtils.lerp(walkPitch, chasePitch, mix),
      cameraYaw,
      Math.sin(this.t * 12.7) * vibration * 0.12
    );
    const targetFov = (this.cfg.fov ?? 66) + mix * speedRatio * (mastView ? 2.2 : 1.1);
    if (Math.abs(this.camera.fov - targetFov) > 0.015) {
      this.camera.fov += (targetFov - this.camera.fov) * 0.08;
      this.camera.updateProjectionMatrix();
    }
  }

  update(dt) {
    if (!this.canvas.clientWidth || !this.canvas.clientHeight) return;
    this.t += dt;
    const k = 1 - Math.exp(-dt * 3);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;

    const cameraTarget = this.roverDriving ? 1 : 0;
    this.roverCameraMix += (cameraTarget - this.roverCameraMix) * (1 - Math.exp(-dt * 2.4));
    const forward = this.roverInput.forward || (this.roverDriving && this.roverCruise ? 0.46 : 0);
    const turn = this.roverInput.turn;
    const targetSpeed = this.roverDriving ? forward * 1.65 : 0;
    const previousSpeed = this.roverSpeed;
    const accelerating = Math.abs(targetSpeed) > Math.abs(previousSpeed);
    const rate = accelerating ? 1.35 : 2.35;
    this.roverSpeed += THREE.MathUtils.clamp(targetSpeed - previousSpeed, -rate * dt, rate * dt);
    if (Math.abs(this.roverSpeed) < 0.002 && targetSpeed === 0) this.roverSpeed = 0;
    this.roverAcceleration = dt > 0 ? (this.roverSpeed - previousSpeed) / dt : 0;
    this.roverSteering += (turn * 0.38 - this.roverSteering) * (1 - Math.exp(-dt * 7));
    if (this.roverDriving || Math.abs(this.roverSpeed) > 0.001) {
      const steeringAuthority = 0.38 + Math.min(1, Math.abs(this.roverSpeed) / 1.1) * 0.62;
      this.roverHeading += turn * steeringAuthority * dt * 0.88 * (this.roverSpeed < -0.02 ? -1 : 1);
      const travel = this.roverSpeed * dt;
      this.roverX += Math.sin(this.roverHeading) * travel;
      this.roverZ += Math.cos(this.roverHeading) * travel;
      this.roverDistance += Math.abs(travel);
      this.rover.position.x = this.roverX;
      this.rover.position.z = this.roverZ;
      this.roverWheelAngle -= travel / this.roverWheelRadius;
      this.roverTrackDistance += Math.abs(travel);
      while (this.roverTrackDistance >= 0.34) {
        this.roverTrackDistance -= 0.34;
        this._emitRoverTracks();
      }
    }
    this._updateRoverPose(dt);

    // 车轮卷起的细尘在大气星体上散开，在无大气天体上迅速坠回地面。
    this.dustSpawnClock += dt;
    if (Math.abs(this.roverSpeed) > 0.16) {
      let spawned = 0;
      while (this.dustSpawnClock > 0.04 && spawned++ < 5) {
        this.dustSpawnClock -= 0.04;
        const p = this.dustParticles[this.dustCursor++ % this.dustParticles.length];
        const rearX = -Math.sin(this.roverHeading);
        const rearZ = -Math.cos(this.roverHeading);
        const side = Math.random() < 0.5 ? -1 : 1;
        p.position.set(
          this.roverX + rearX * 0.86 + Math.cos(this.roverHeading) * side * 0.84 + (Math.random() - 0.5) * 0.24,
          this._terrainHeight(this.roverX, this.roverZ) + 0.22 + Math.random() * 0.12,
          this.roverZ + rearZ * 0.86 - Math.sin(this.roverHeading) * side * 0.84 + (Math.random() - 0.5) * 0.24
        );
        p.velocity.set(
          rearX * (0.45 + Math.random() * 0.75) + (Math.random() - 0.5) * 0.3,
          0.16 + Math.random() * 0.34,
          rearZ * (0.45 + Math.random() * 0.75) + (Math.random() - 0.5) * 0.3
        );
        p.age = 0;
        p.life = 0.65 + Math.random() * 1.05;
        p.size = 0.65 + Math.random() * 1.35;
      }
    } else {
      this.dustSpawnClock = 0;
    }
    const positionAttribute = this.dustGeometry.getAttribute('position');
    const alphaAttribute = this.dustGeometry.getAttribute('aAlpha');
    const sizeAttribute = this.dustGeometry.getAttribute('aSize');
    this.dustParticles.forEach((p, i) => {
      p.age += dt;
      if (p.age < p.life) {
        p.position.addScaledVector(p.velocity, dt);
        p.velocity.multiplyScalar(Math.exp(-dt * 0.7));
        p.velocity.y -= dt * ((this.cfg.stars ?? 0) > 0.4 ? 1.5 : 0.52);
      }
      positionAttribute.setXYZ(i, p.position.x, p.position.y, p.position.z);
      alphaAttribute.setX(i, p.age < p.life ? Math.pow(1 - p.age / p.life, 1.7) : 0);
      sizeAttribute.setX(i, p.size * (1 + Math.min(1.5, p.age * 0.8)));
    });
    positionAttribute.needsUpdate = true;
    alphaAttribute.needsUpdate = true;
    sizeAttribute.needsUpdate = true;

    this._updateRoverScanner(dt);

    this._updateCamera();
    if (this.sky) this.sky.position.copy(this.camera.position);
    if (this.ground?.material?.uniforms?.uTime) this.ground.material.uniforms.uTime.value = this.t;

    if (this.film) {
      if (this.film.noPost) this.renderer.render(this.scene, this.camera);
      else this.film.renderExternal(this.scene, this.camera, this.sunDir);
    } else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    }
  }

  /** 地表的知识标注锚点（文案在 planets.js 的 ground.marks 里） */
  project(key) {
    // 相机矩阵在渲染时才更新，这里先算一次，否则首帧会全部判成不可见
    this.camera.updateMatrixWorld();
    const v = this.anchorPoints?.[key];
    if (!v) return { visible: false, x: 0, y: 0 };

    const view = v.clone().applyMatrix4(this.camera.matrixWorldInverse);
    if (view.z > -20) return { visible: false, x: 0, y: 0 };

    const p = v.clone().project(this.camera);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const x = (p.x * 0.5 + 0.5) * w;
    const y = (-p.y * 0.5 + 0.5) * h;
    const visible = x > -40 && x < w + 40 && y > -40 && y < h + 40;
    return { visible, x, y };
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
