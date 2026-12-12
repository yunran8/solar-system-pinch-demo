/* ============================================================
   各行星的"深入层"配置

   土星那套（近景 → 云顶 → 云下）现在被抽象成通用层，行星之间只差这张表：
     PLANET_LAYERS  这颗粒能往下钻几层、分别是哪一层
     CLOUD_CFG      云顶（第一人称）的参数
     UNDER_CFG      云下（云层底部）的参数
     GROUND_CFG     地表的参数（也用于卫星地表：月球 / 木卫一 / 木卫二 / 海卫一）
     MOON_SKY       近景层里挂在天上的卫星（和土星那层的做法一致）

   数据（半径、周期、气压温度）：NASA NSSDCA 行星 / 卫星事实表
   ============================================================ */

/* 地表的六种地形，对应 js/ground.js 里的 uType */
export const GROUND_TYPES = {
  craters: 0,
  dunes: 1,
  ice: 2,
  sulfur: 3,
  coast: 4,
  basalt: 5,
};

/* 每颗行星往下走的层（第 1 层都是近景，这里只列它之后） */
export const PLANET_LAYERS = {
  mercury: ['ground'],
  venus: ['top', 'under', 'ground'], // 金星是真有地表的：云下再往下就是玄武岩平原
  earth: ['top', 'ground'],
  mars: ['ground'],
  saturn: ['top', 'below', 'deep'], // 土星走自己的 clouds.js / below.js
  jupiter: ['top', 'under', 'deep'],
  uranus: ['top', 'under', 'deep'],
  neptune: ['top', 'under', 'deep'],
};

/* ---------------- 云顶 ---------------- */

export const CLOUD_CFG = {
  venus: {
    name: '金星 · 云顶',
    skyZenith: '#8a6a3e',
    skyHorizon: '#f0d8a2',
    haze: '#e8cd96',
    hazeStrength: 0.95,
    sunColor: '#fff0cc',
    sunEl: 0.55,
    sunAz: 0.4,
    sunGlow: 1.3,
    bands: ['#b08f52', '#e8d3a4', '#f8eed6'],
    bandFreq: 26000,
    turb: 2.0,
    speed: 0.012,
    eyeHeight: 9000,
    fov: 64,
    fogK: 0.00003,
    hazeBand: 0.5,
    lightning: false,
  },
  earth: {
    name: '地球 · 云顶',
    skyZenith: '#1c4f9e',
    skyHorizon: '#bcd8f5',
    haze: '#a8c6e8',
    hazeStrength: 0.6,
    sunColor: '#fff6e2',
    sunEl: 0.42,
    sunAz: -0.5,
    sunGlow: 1.6,
    bands: ['#b9c8d8', '#eef4fb', '#ffffff'],
    bandFreq: 9000,
    turb: 3.2,
    speed: 0.02,
    eyeHeight: 7000,
    fov: 62,
    fogK: 0.000008,
    hazeBand: 0.35,
    /* 真实云图：NASA Blue Marble 云量合成（Solar System Scope 8K 版，CC BY 4.0）
       4096×2048，三层平面视差。不再用程序化 fbm 云带。 */
    cloudMap: {
      image: 'earth_clouds_4096.jpg',
      credit: 'NASA Blue Marble Clouds / Solar System Scope, CC BY 4.0',
      layers: [
        { y: 0, scale: 1 / 52000, opacity: 0.50, speed: 0.008, offset: [0.12, 0.44] },
        { y: -420, scale: 1 / 76000, opacity: 0.40, speed: 0.014, offset: [0.45, 0.48] },
        { y: -880, scale: 1 / 98000, opacity: 0.32, speed: 0.021, offset: [0.72, 0.52] },
      ],
      fogK: 0.000012,
    },
  },
  jupiter: {
    name: '木星 · 云顶',
    skyZenith: '#2a231a',
    skyHorizon: '#b5a186',
    haze: '#a89070',
    hazeStrength: 0.8,
    sunColor: '#fff0d0',
    sunEl: 0.30,
    sunAz: 0.35,
    sunGlow: 0.55,
    // 按 NASA PIA22946（Jupiter Marble）主色：暗带 #695d4f / 中带 #968672 / 亮区 #c9beaf
    bands: ['#6b5f52', '#c9beaf', '#e6dfd2'],
    bandFreq: 16000,
    turb: 2.6,
    speed: 0.03,
    eyeHeight: 5000,
    fov: 62,
    fogK: 0.0000012,
    spots: 1.0,
    hazeBand: 0.4,
    lightning: true,
    lightningColor: '#cfe0ff',
  },
  uranus: {
    name: '天王星 · 云顶',
    skyZenith: '#1d4a54',
    skyHorizon: '#a8dfe4',
    haze: '#9fd6dc',
    hazeStrength: 0.75,
    sunColor: '#e6fbff',
    sunEl: 0.34,
    sunAz: 0.5,
    sunGlow: 0.3,
    bands: ['#7fb0b6', '#95ccd1', '#b4e2e6'],
    bandFreq: 40000,
    turb: 1.0,
    speed: 0.008,
    eyeHeight: 7000,
    fov: 64,
    fogK: 0.00002,
    hazeBand: 0.55,
  },
  neptune: {
    name: '海王星 · 云顶',
    skyZenith: '#081a3c',
    skyHorizon: '#4a6ea8',
    haze: '#3f5f96',
    hazeStrength: 0.7,
    sunColor: '#dfe8ff',
    sunEl: 0.32,
    sunAz: 0.45,
    sunGlow: 0.25,
    bands: ['#1f3a72', '#2c4f92', '#4a74b4'],
    bandFreq: 22000,
    turb: 1.6,
    speed: 0.014,
    eyeHeight: 7000,
    fov: 64,
    fogK: 0.000012,
    hazeBand: 0.5,
    stars: 0.35,
    lightning: true,
    lightningColor: '#bcd4ff',
  },
};

/* ---------------- 云下（云层底部） ---------------- */

export const UNDER_CFG = {
  venus: {
    name: '金星 · 云下',
    ceiling: '#e0c78e',
    glow: '#fff0c0',
    abyss: '#6b4a1e',
    haze: '#c9a86e',
    sunEl: 0.5,
    sunAz: 0.4,
    lightningRate: 0,
    particles: 0.6,
  },
  jupiter: {
    name: '木星 · 云下',
    ceiling: '#8a6a44',
    glow: '#d8b070',
    abyss: '#160f0a',
    haze: '#6b5232',
    sunEl: 0.4,
    sunAz: 0.35,
    lightningRate: 0.55,
    particles: 0.8,
  },
  uranus: {
    name: '天王星 · 云下',
    ceiling: '#5f8f96',
    glow: '#a8dce4',
    abyss: '#0b1a1e',
    haze: '#3f6a70',
    sunEl: 0.45,
    sunAz: 0.5,
    lightningRate: 0,
    particles: 0.3,
  },
  neptune: {
    name: '海王星 · 云下',
    ceiling: '#25376b',
    glow: '#7f9fe0',
    abyss: '#04081a',
    haze: '#1e3057',
    sunEl: 0.45,
    sunAz: 0.45,
    lightningRate: 0.4,
    particles: 0.5,
  },
};

/* ---------------- 地表 ---------------- */

export const GROUND_CFG = {
  mercury: {
    name: '水星 · 地表',
    detail: 'rock',
    detailTile: 1.5,
    detailBump: 1.30,
    typeIndex: GROUND_TYPES.craters,
    sunEl: 0.75,
    sunAz: 0.3,
    sunColor: '#fff8ee',
    sunGlow: 1.1,
    skyZenith: '#000205',
    skyHorizon: '#1a1a1c',
    haze: '#141416',
    hazeBand: 0.1,
    stars: 0.5,
    palette: ['#6e6e6e', '#8f8f8f', '#4a4a4a', '#a8a8a8'],
    detail: 'rock',
    detailTile: 1.5,
    detailBump: 1.30,
    macroAmp: 8.0,
    rough: 1.2,
    fogDensity: 0.00012,
    ridge: true,
    ridgeHeight: 0.035,
    ridgeColor: '#2a2723',
    mesas: 7,
    strata: 18,
    mesaNear: 2600,
    mesaFar: 5200,
    mesaHeight: 60,
    mesaHeightVar: 150,
    rocks: {
      colorA: '#8e877c', colorB: '#3a3630',
      small: 1200, medium: 420, large: 90, radius: 90,
    },
    eye: 1.7,
  },
  venus: {
    /* 金星有地表：它和木星那种"没有地面"的气态巨行星不一样。
       苏联金星 13/14 号拍到过实景——橙黄色天空、灰褐色玄武岩。
       这里没有实测 DEM（雷达测绘的分辨率不够做第一人称），所以走程序化地表，
       颜色和光照按 Venera 影像与地基光谱校准，并在文案里写明"没有可用的实测地形"。 */
    name: '金星 · 地表',
    typeIndex: GROUND_TYPES.basalt,
    sunEl: 1.15,
    sunAz: 0.4,
    sunColor: '#ffd9a0',
    // 云层厚到看不见太阳圆面：直射很弱，几乎全是漫射光
    sunGlow: 0,
    sunSize: 0,
    sunPow: 0.5,
    ambient: 0.55,
    // 天空是"橙色的雾"：没有明显昼夜，也看不见星星
    skyZenith: '#b3803f',
    skyHorizon: '#e2b063',
    haze: '#d9a45c',
    hazeBand: 0.78,
    hazeStrength: 0.9,
    stars: 0,
    // 地面偏灰褐（玄武岩），别调成火星那种红：Venera 实景里岩石是灰褐的，
    // 橙色主要来自大气散射，不是地表本身的颜色
    palette: ['#6d655a', '#8b8272', '#484238', '#a49a88'],
    detail: 'rock',
    detailTile: 1.1,
    detailBump: 1.25,
    macroAmp: 6.0,
    hillHeight: 120,
    rough: 1.45,
    /* 视距：真实金星近地面能见度是几公里，但 0.00075 会把 1.4 km 处的马克斯韦尔山
       完全糊进天空（等于白做），所以放到 0.00045（约 1.5 km 衰减一半），
       既能看见山，又保住"橙色的雾"。 */
    fogDensity: 0.00045,
    ridge: true,
    ridgeHeight: 0.05,
    ridgeColor: '#8a6234',
    mesas: 4,
    mesaNear: 3000,
    mesaFar: 5200,
    /* 远山的方台子压低一点：原来 260/320 m 的方盒子在雾里会变成一块灰白的"墙"，
       正好抢掉马克斯韦尔山的剪影。金星的高地已经由地标负责了。 */
    mesaHeight: 170,
    mesaHeightVar: 240,
    strata: 12,
    rocks: {
      colorA: '#7f7668', colorB: '#3a332b',
      small: 1300, medium: 460, large: 110, radius: 90,
    },
    // 程序化地表要如实标注：没有实测 DEM，颜色按实拍影像校准
    badgeTitle: '程序化地表 · 无实测地形',
    badgeNote: '颜色与光照按金星 13/14 号实景影像校准；Magellan 雷达 100–300 m 做不出第一人称地形，米级细节为程序化补足',
    eye: 1.7,
    fov: 66,
  },
  mars: {
    name: '火星 · 地表',
    typeIndex: GROUND_TYPES.dunes,
    sunEl: 0.62,
    sunAz: -0.62,
    sunColor: '#fff0dc',
    sunGlow: 0.85,
    // 火星的太阳比地球小 1.5 倍，视直径约 0.35°
    sunSize: 0.0031,
    /* 以下数值按 NASA/JPL PIA24264（Perseverance Mastcam-Z 全景）实测校准：
       天空 #8e7051~#a57952、地面 #3a2618~#6b4a30，再按"眼睛适应"抬约 1.4 倍 */
    skyZenith: '#96744f',
    skyHorizon: '#a8855e',
    haze: '#a98a66',
    hazeBand: 0.5,
    stars: 0.06,
    /* 四段色：暗沙 / 主沙 / 深色岩 / 亮浮尘
       照片里火星地表是"暖赭石 + 灰褐浮尘 + 深色玄武岩" */
    palette: ['#63503f', '#8d7458', '#3a2f26', '#a48c6e'],
    detail: 'rock',
    detailTile: 1.5,
    detailBump: 1.30,
    macroAmp: 7.0,
    ambient: 0.33,
    sunPow: 1.06,
    hillHeight: 95,
    rough: 1.5,
    fogDensity: 0.00055,
    ridge: false,
    mesas: 11,
    strata: 30,
    mesaNear: 2400,
    mesaFar: 5200,
    mesaHeight: 48,
    mesaHeightVar: 120,
    rocks: {
      colorA: '#8d7458', colorB: '#33291f',
      small: 6000, medium: 1300, large: 200,
      radiusSmall: 30, radius: 85, radiusLarge: 150,
    },
    eye: 1.7,
    fov: 62,
  },
  earth: {
    name: '地球 · 地表',
    /* 真实 360° 全景：Blender BlendedSkies "Beach 1"（CC0，Sam Schad / Juris Graphix）
       4K HDR → 4096×2048 SDR，见 tools/prepare-earth-panorama.py。
       不再用程序化海岸：之前那版沙地/海面/天空全是假色块。 */
    panorama: {
      image: 'earth_surface_360.jpg',
      credit: 'Blender BlendedSkies Beach 1 / Sam Schad / Juris Graphix, CC0',
      yawRange: 2.2,
      pitchRange: 0.5,
    },
    typeIndex: GROUND_TYPES.coast,
    sunEl: 0.45,
    sunAz: 0.6,
    sunColor: '#fff4e0',
    sunGlow: 1.5,
    skyZenith: '#1f5fbe',
    skyHorizon: '#c2dcf2',
    haze: '#a8c8e4',
    hazeBand: 0.4,
    stars: 0,
    palette: ['#17558f', '#b79a63', '#2f6236', '#8d9455'],
    detail: 'sand',
    detailTile: 1.6,
    detailBump: 0.55,
    sunPow: 1.45,
    ambient: 0.42,
    macroAmp: 4.0,
    rough: 1.2,
    fogDensity: 0.00012,
    sunSize: 0.0093,
    ridge: true,
    ridgeHeight: 0.03,
    ridgeColor: '#5a7a58',
    eye: 1.7,
    fov: 68,
  },
  /* ---- 卫星地表 ---- */
  moon: {
    name: '月球 · 地表',
    detail: 'rock',
    detailTile: 1.5,
    detailBump: 1.30,
    typeIndex: GROUND_TYPES.craters,
    sunEl: 0.52,
    sunAz: 1.25,
    sunColor: '#fffaf0',
    sunGlow: 1.2,
    skyZenith: '#000205',
    skyHorizon: '#141418',
    haze: '#101014',
    hazeBand: 0.08,
    stars: 0.6,
    palette: ['#6e6e6e', '#8f8f8f', '#4a4a4a', '#a8a8a8'],
    rough: 1.2,
    fogDensity: 0.00022,
    ridge: true,
    ridgeHeight: 0.04,
    ridgeColor: '#26241f',
    rocks: { count: 900 },
    skyBodies: [
      // 地球挂在月球的天空里（真实的角直径约 1.9°，这里放大到 6° 才看得清）
      { angularDeg: 8, az: -0.32, el: 0.33, colorA: '#4a8fd8', colorB: '#e8f4ff', bands: 0, gain: 2.4, tex: 'earth_atmos_2048.jpg' },
    ],
    eye: 1.7,
  },
  io: {
    name: '木卫一 · 地表',
    detail: 'rock',
    detailTile: 1.8,
    detailBump: 1.15,
    typeIndex: GROUND_TYPES.sulfur,
    /* 真实地形：Galileo SSI Tvashtar Paterae DEM 900 m + 5713r 正射 185 m。
       裁 50×50 DEM 像素（45 km），相机在 patera 东缘低空 120 m。 */
    heightfield: {
      dir: 'io',
      label: '木卫一',
      albedo: 'io_albedo.jpg',
      dem: 'io_dem.png',
      normal: 'io_normal.png',
      ao: 'io_ao.jpg',
      normalStrength: 0.8,
      widthM: 45000,
      heightM: 45000,
      minM: -49.87,
      maxM: 4055.04,
      centerM: 20.84,
      radiusM: 1821460,
      curvature: 1,
      horizonM: 7600,
      yaw0: -Math.PI / 2,
      segX: 512,
      segY: 512,
      gain: 3.2,
      ambient: 0.14,
      albedoTint: [1.0, 0.90, 0.52],
      detailScale: 0.075,
      microBump: 0.42,
      // 电影近景：DEM 900 m/px 只能给宏观形状，米级颗粒靠细节贴图 + 散石补
      fineDetail: 1.1,
      detailTile: 1.5,
      detailBump: 1.0,
      nearDetail: 1.0,
      rockCount: 1100,
      rockRadius: 85,
      rockSize: [0.07, 2.6],
      rockColors: ['#8a7448', '#c9b07a', '#e8d8ac', '#6a5636'],
      sourceTitle: '实测地形 · Galileo SSI / USGS',
      sourceNote: 'Tvashtar Paterae · DEM 900 m + 正射 185 m；低空 16 m 视角，灰度影像硫磺色调；近景颗粒为程序化补足',
    },
    sunEl: 0.65,
    sunAz: 1.95,
    sunColor: '#fff0d8',
    sunGlow: 0.7,
    // 木卫一只有极稀薄的 SO2，抬头就是黑天
    skyZenith: '#020208',
    skyHorizon: '#0a0a12',
    haze: '#0a0a10',
    hazeBand: 0.03,
    stars: 0.55,
    stars: 0.4,
    palette: ['#b8a866', '#d9d4a0', '#4a4128', '#f0ecca'],
    rough: 1.4,
    fogDensity: 0.00025,
    ridge: true,
    ridgeHeight: 0.05,
    ridgeColor: '#3a2c10',
    skyBodies: [
      // 木星：视直径约 19°，真实就是这个量级（这里是太阳系里最震撼的"天空"）
      { angularDeg: 19, az: 0.2, el: 0.42, colorA: '#e8dcc0', colorB: '#8a5a30', bands: 46, gain: 1.5 },
    ],
    eye: 16,
  },
  europa: {
    name: '木卫二 · 地表',
    detail: 'crack',
    detailTile: 3.2,
    detailBump: 0.85,
    typeIndex: GROUND_TYPES.ice,
    /* 真实地形：USGS Galileo Yelland 双脊 DTM（62 m/post）+ 12 m 正射。 */
    heightfield: {
      dir: 'europa',
      label: '木卫二',
      albedo: 'europa_albedo.jpg',
      dem: 'europa_dem.png',
      normal: 'europa_normal.png',
      ao: 'europa_ao.jpg',
      normalStrength: 0.9,
      widthM: 5917.6,
      heightM: 5563.3,
      minM: 1228.2,
      maxM: 1432.24,
      centerM: 1315.22,
      radiusM: 1560800,
      curvature: 1,
      horizonM: 6600,
      eye: 14,
      segX: 512,
      segY: 512,
      gain: 1.4,
      ambient: 0.06,
      albedoTint: [0.94, 0.97, 1.0],
      detailScale: 0.055,
      microBump: 0.30,
      // 木卫二冰面本来就干净：颗粒弱、石块少，靠裂纹贴图撑近景
      fineDetail: 0.8,
      detailTile: 2.2,
      detailBump: 0.75,
      nearDetail: 0.85,
      rockCount: 90,
      rockRadius: 55,
      rockSize: [0.05, 0.5],
      rockColors: ['#cfc9c0', '#f2efe9', '#9aa4ad'],
      sourceTitle: '实测地形 · Galileo SSI / USGS',
      sourceNote: 'Yelland 双脊 · DTM 62 m + 正射 12 m（Bland et al. 2021 控制网）；近景颗粒为程序化补足',
    },
    sunEl: 0.42,
    sunAz: 2.05,
    sunColor: '#f4f8ff',
    sunGlow: 0.6,
    skyZenith: '#010208',
    skyHorizon: '#0a0f16',
    haze: '#080c12',
    hazeBand: 0.04,
    stars: 0.5,
    // 真实的木卫二几乎没有散落石块，冰面非常干净
    rocks: {
      colorA: '#cfc9c0', colorB: '#8a8078',
      small: 180, medium: 50, large: 8,
      radiusSmall: 24, radius: 55, radiusLarge: 100,
    },
    palette: ['#cdc6bd', '#eeeae2', '#8a6a58', '#f8f6f1'],
    rough: 0.9,
    fogDensity: 0.0002,
    ridge: false,
    rocks: { count: 12 },
    skyBodies: [
      { angularDeg: 16, az: 0.15, el: 0.44, colorA: '#e8dcc0', colorB: '#8a5a30', bands: 46, gain: 1.5 },
    ],
    eye: 14,
  },
  triton: {
    name: '海卫一 · 地表',
    detail: 'crack',
    detailTile: 2.6,
    detailBump: 0.95,
    typeIndex: GROUND_TYPES.ice,
    sunEl: 0.38,
    sunAz: 2.15,
    sunColor: '#e8f0ff',
    sunGlow: 0.25,
    skyZenith: '#010108',
    skyHorizon: '#080b12',
    haze: '#070a10',
    hazeBand: 0.04,
    stars: 0.7,
    palette: ['#b9b3b3', '#ded9d7', '#6a6464', '#f2efee'],
    rough: 1.0,
    fogDensity: 0.00022,
    ridge: true,
    ridgeHeight: 0.03,
    ridgeColor: '#2a2530',
    skyBodies: [
      { angularDeg: 8, az: 0.3, el: 0.5, colorA: '#2c4f92', colorB: '#4a74b4', bands: 30, gain: 1.2 },
    ],
    eye: 1.7,
  },
};


/* ---------------- 深处剖面（⚠️ 推测示意，没有实拍） ----------------

   没有任何探测器进过巨行星内部。这一层按内部结构模型做示意：
     · 木星/土星：氢 → 金属氢（约 0.8 R 处），温度上万 K
     · 天王星/海王星："冰"幔（水/氨/甲烷超临界流体），理论上会下钻石雨
   界面上常驻一句"推测剖面 · 无人到达"，不冒充实拍。
*/
export const DEEP_CFG = {
  jupiter: {
    name: '木星 · 深处',
    skyTop: '#0a0603',
    skyBottom: '#c25a14',
    coreColor: '#ffb464',
    coreStrength: 3.4,
    coreSize: 2.6,
    // 云层是逆光的剪影：比背景暗，才看得出"有厚度"
    bands: ['#170d05', '#4a2a10'],
    fog: '#2a1204',
    particles: 'ember',
    particleColor: '#ffb070',
    particleSize: 30,
    particleCount: 1800,
    note: '木星内部：约 0.8 个半径处氢转为金属氢，温度上万 K',
  },
  saturn: {
    name: '土星 · 深处',
    skyTop: '#0a0803',
    skyBottom: '#b9882a',
    coreColor: '#ffd896',
    coreStrength: 3.0,
    coreSize: 2.8,
    bands: ['#181204', '#4c3c14'],
    fog: '#241a06',
    particles: 'ember',
    particleColor: '#ffd090',
    particleSize: 28,
    particleCount: 1500,
    note: '土星内部：金属氢层比木星更厚，核心相对更小',
  },
  uranus: {
    name: '天王星 · 深处',
    skyTop: '#03080c',
    skyBottom: '#1d6c80',
    coreColor: '#9df0ff',
    coreStrength: 2.8,
    coreSize: 2.8,
    bands: ['#06171d', '#12414d'],
    fog: '#082028',
    particles: 'diamond',
    particleColor: '#bfe8ff',
    particleSize: 20,
    particleCount: 1300,
    note: '天王星内部：氢氦外壳下的冰幔，甲烷高压下可能析出碳（钻石雨）',
  },
  neptune: {
    name: '海王星 · 深处',
    skyTop: '#04060e',
    skyBottom: '#2b4fa8',
    coreColor: '#9db8ff',
    coreStrength: 3.2,
    coreSize: 2.6,
    bands: ['#050d1e', '#132a55'],
    fog: '#0a1430',
    particles: 'diamond',
    particleColor: '#cfe0ff',
    particleSize: 22,
    particleCount: 1500,
    note: '海王星内部：高温高压冰幔，内部热流比天王星强得多',
  },
};

/* ---------------- 近景层里的卫星 ----------------
   size 是视直径（弧度，示意放大过：真实视直径只有 0.5–4°，点不中也看不清）。
   颜色用来在近景层里把卫星"画"成一个有明暗的球，而不是一个亮点。 */
export const MOON_SKY = {
  moon: { lon: 0.42, lat: 0.24, size: 0.10, a: '#efeae0', b: '#8d8880' },
  io: { lon: 0.5, lat: 0.28, size: 0.085, a: '#f0e2a8', b: '#b0702c' },
  europa: { lon: 0.66, lat: 0.32, size: 0.078, a: '#f2f6fa', b: '#a9bccb' },
  ganymede: { lon: 0.78, lat: 0.2, size: 0.092, a: '#c9c3b8', b: '#6f6559' },
  callisto: { lon: 0.88, lat: 0.38, size: 0.088, a: '#a29a8e', b: '#4e4740' },
  titan: { lon: 0.36, lat: 0.42, size: 0.1, a: '#e8b96a', b: '#a9701f' },
  enceladus: { lon: 0.5, lat: 0.34, size: 0.07, a: '#fbfdff', b: '#c2d2de' },
  mimas: { lon: 0.7, lat: 0.14, size: 0.062, a: '#dcdcd6', b: '#8f8d88' },
  iapetus: { lon: 0.86, lat: 0.46, size: 0.074, a: '#8d8880', b: '#2b2926' },
  phobos: { lon: 0.55, lat: 0.12, size: 0.058, a: '#9a9086', b: '#4a423b' },
  deimos: { lon: 0.72, lat: 0.5, size: 0.05, a: '#a8a196', b: '#544d45' },
  triton: { lon: 0.6, lat: 0.3, size: 0.076, a: '#e6dcdd', b: '#9c8b90' },
  titania: { lon: 0.44, lat: 0.44, size: 0.068, a: '#c2c2c6', b: '#6b6a70' },
  miranda: { lon: 0.8, lat: 0.16, size: 0.058, a: '#c6cace', b: '#70747a' },
  ariel: { lon: 0.56, lat: 0.2, size: 0.064, a: '#d8dade', b: '#7f838a' },
  oberon: { lon: 0.9, lat: 0.3, size: 0.066, a: '#b2aea8', b: '#5b5751' },
  proteus: { lon: 0.5, lat: 0.42, size: 0.055, a: '#8a8e94', b: '#41464c' },
  nereid: { lon: 0.8, lat: 0.12, size: 0.048, a: '#948f89', b: '#4a4641' },
  // 补的四颗：土星中环外侧三颗冰卫星 + 天王星最暗的一颗
  tethys: { lon: 0.46, lat: 0.3, size: 0.06, a: '#eef2f4', b: '#b9c4cc' },
  dione: { lon: 0.62, lat: 0.2, size: 0.062, a: '#d8dcde', b: '#a4acb0' },
  rhea: { lon: 0.78, lat: 0.36, size: 0.064, a: '#c9cdcd', b: '#8f9594' },
  umbriel: { lon: 0.36, lat: 0.42, size: 0.056, a: '#6e6e70', b: '#3a3a3c' },
};


/* ---------------- 其余卫星的地表（都是无大气的黑天 + 满天星） ---------------- */

/* 无大气天体共用的天空：黑、星多、地平线一点点尘霾 */
const AIRLESS = {
  typeIndex: GROUND_TYPES.craters,
  sunEl: 0.42,
  sunAz: 2.1,
  sunColor: '#fffaf2',
  sunGlow: 0.65,
  sunSize: 0.0075,
  skyZenith: '#01020a',
  skyHorizon: '#0d0f16',
  haze: '#0b0d13',
  hazeBand: 0.07,
  stars: 0.65,
  detail: 'rock',
  detailTile: 2.4,
  detailBump: 0.68,
  macroAmp: 9.0,
  rough: 1.2,
  fogDensity: 0.00012,
  mesas: 7,
  strata: 14,
  mesaNear: 2600,
  mesaFar: 5200,
  mesaHeight: 60,
  mesaHeightVar: 150,
  rocks: {
    colorA: '#8a8278', colorB: '#39352f',
    small: 1100, medium: 380, large: 70, radius: 85,
  },
  eye: 1.7,
};

export const MOON_GROUND_EXTRA = {
  /* ---- 火星的两颗小卫星：火星占满天空 ---- */
  /* 土卫六：Cassini RADAR 实测地形。大气用橙色霾近似；机位 300 m 低空。 */
  titan: {
    name: '土卫六 · 地表',
    heightfield: {
      dir: 'titan',
      label: '土卫六',
      albedo: 'titan_albedo.jpg',
      dem: 'titan_dem.png',
      normal: 'titan_normal.png',
      ao: 'titan_ao.jpg',
      normalStrength: 0.55,
      widthM: 42222.8,
      heightM: 134826.7,
      minM: -1024.8,
      maxM: -403.17,
      centerM: -895.89,
      radiusM: 2575000,
      curvature: 1,
      horizonM: 39300,
      cameraX: 11000,
      cameraZ: 0,
      yaw0: -Math.PI / 2,
      segX: 512,
      segY: 512,
      gain: 2.4,
      ambient: 0.22,
      albedoTint: [1.0, 0.70, 0.40],
      detailScale: 0.04,
      microBump: 0.18,
      // 土卫六：橙色霾把远处糊掉，近景靠沙丘纹 + 冰砾撑
      fineDetail: 0.9,
      detailTile: 2.0,
      detailBump: 0.7,
      nearDetail: 0.9,
      rockCount: 160,
      rockRadius: 420,
      rockSize: [0.8, 6.5],
      rockColors: ['#7a5634', '#b07a48', '#e0b070'],
      sourceTitle: '实测地形 · Cassini RADAR / Cornell',
      sourceNote: '32 ppd 实测地形 1.4 km + HiSAR 351 m；北极 72°N，低空 300 m 视角；近景颗粒为程序化补足',
    },
    skyZenith: '#2a160b',
    skyHorizon: '#c9884a',
    haze: '#a96632',
    hazeBand: 0.78,
    hazeStrength: 0.85,
    stars: 0,
    sunColor: '#ffd6a0',
    sunEl: 0.35,
    sunAz: 3.6,
    sunGlow: 0.35,
    fogDensity: 0.00006,
    eye: 300,
    fov: 64,
    skyBodies: [
      { angularDeg: 5.7, az: -0.15, el: 0.28, tex: 'saturn.jpg', rings: '#e8dcc8', gain: 1.0 },
    ],
  },
  phobos: {
    ...AIRLESS,    name: '火卫一 · 地表',
    /* 不是程序化沙漠：USGS Astrogeology 的 Mars Express 数据。
       DEM：Phobos_ME_HRSC_DEM_Global_2ppd.tif（100 m/px，裁 Stickney 坑 120°×80°）
       影像：Phobos_ME_SRC_Mosaic_Global_16ppd.tif（12 m/px）
       产品页：astrogeology.usgs.gov/search/map/phobos_mars_express_hrsc_dem_global_100m
       切图脚本：tools/prepare-phobos-terrain.py */
    heightfield: {
      dir: 'phobos',
      label: '火卫一',
      albedo: 'phobos_albedo.jpg',
      dem: 'phobos_dem.png',
      normal: 'phobos_normal.png',
      ao: 'phobos_ao.jpg',
      normalStrength: 0.85,
      widthM: 23244,
      heightM: 15498,
      minM: -1545,
      maxM: 2448,
      centerM: 130,
      radiusM: 11100,
      curvature: 1.0,
      horizonM: 200,
      segX: 512,
      segY: 340,
      gain: 1.35,
      ambient: 0.05,
      albedoTint: [0.42, 0.40, 0.37],
      // 电影近景：DEM 100 m/像素、正射 12 m/像素，1.7 m 眼高下近处只有几米，
      // 颗粒靠细节贴图 + 碎屑补（火卫一没有大气，石头边缘很硬）
      fineDetail: 1.2,
      detailTile: 0.62,
      detailBump: 1.1,
      nearDetail: 1.1,
      rockCount: 700,
      rockRadius: 40,
      rockSize: [0.03, 0.72],
      rockColors: ['#8b8178', '#a8a096', '#5d574f', '#cfc8bc'],
      sourceTitle: '实测地形 · USGS / ESA Mars Express',
      sourceNote: 'DEM 100 m + SRC 影像 12 m，裁 Stickney 坑；近景颗粒为程序化补足',
    },
    // 无大气：天空纯黑、没有霾、没有远山剪影
    skyZenith: '#000000',
    skyHorizon: '#000000',
    haze: '#000000',
    hazeBand: 0,
    stars: 0.95,
    ridge: false,
    fogDensity: 0,
    // 太阳在镜头背后，火星正面被照亮；火星视直径按真实 42.4°
    sunEl: 0.55,
    sunAz: 3.35,
    sunColor: '#fffaf2',
    sunGlow: 0.5,
    sunSize: 0.0075,
    eye: 1.7,
    skyBodies: [
      { angularDeg: 42.4, az: 0.0, el: 0.24, tex: 'mars.jpg', gain: 1.15 },
    ],
  },
  deimos: {
    ...AIRLESS,
    name: '火卫二 · 地表',
    palette: ['#7a736a', '#94908a', '#4a463f'],
    skyBodies: [
      { angularDeg: 15, az: -0.2, el: 0.36, colorA: '#b06a42', colorB: '#63381f', bands: 0, gain: 1.1 },
    ],
  },
  /* ---- 木星的两颗伽利略卫星 ---- */
  ganymede: {
    ...AIRLESS,
    name: '木卫三 · 地表',
    /* 知识卡说"沟槽地与老坑地"：亮冰被拉开成平行沟脊，
       暗区是坑多的老地壳。配色往冷白走，和木卫四的暗灰拉开距离。 */
    palette: ['#b9c4cc', '#dbe4ea', '#7d8b95', '#f2f6f8'],
    rough: 0.9,
    ridge: true, ridgeHeight: 0.03, ridgeColor: '#3e3a34',
    skyBodies: [
      { angularDeg: 7.6, az: 0.2, el: 0.4, colorA: '#e8dcc0', colorB: '#7a4a26', bands: 40, gain: 1.4 },
    ],
  },
  callisto: {
    ...AIRLESS,
    name: '木卫四 · 地表',
    /* 知识卡说"撞击坑最密集的地方之一"：没有沟脊、没有年轻地表，
       整片都是暗色老地壳 + 亮坑缘，所以配电压暗、坑密度拉满。 */
    palette: ['#4a453f', '#6a6259', '#2b2823', '#8f867a'],
    rough: 1.4,
    skyBodies: [
      { angularDeg: 4.2, az: -0.1, el: 0.42, colorA: '#e8dcc0', colorB: '#7a4a26', bands: 40, gain: 1.35 },
    ],
  },
  /* ---- 土星的冰卫星：土星和环占掉半个天空 ---- */
  enceladus: {
    ...AIRLESS,
    typeIndex: GROUND_TYPES.ice,
    name: '土卫二 · 地表',
    detail: 'crack',
    /* 真实地形：Cassini ISS 全球 DEM 200 m（Schenk 2024）+ 全球镶嵌 100 m。
       选 20°S / 180°E 的坑原，避开南极极端拉伸。 */
    heightfield: {
      dir: 'enceladus',
      label: '土卫二',
      albedo: 'enceladus_albedo.jpg',
      dem: 'enceladus_dem.png',
      normal: 'enceladus_normal.png',
      ao: 'enceladus_ao.jpg',
      normalStrength: 0.75,
      widthM: 30070.2,
      heightM: 32000,
      minM: -713.8,
      maxM: 1522.75,
      centerM: 511.73,
      radiusM: 256200,
      curvature: 1,
      horizonM: 1750,
      yaw0: -Math.PI / 2,
      segX: 512,
      segY: 512,
      gain: 1.6,
      ambient: 0.08,
      albedoTint: [0.98, 0.99, 1.0],
      detailScale: 0.065,
      microBump: 0.34,
      // 冰质卫星：颗粒细、反照率高，细节给弱一点，否则像塑料
      fineDetail: 0.9,
      detailTile: 1.8,
      detailBump: 0.8,
      nearDetail: 0.9,
      rockCount: 260,
      rockRadius: 60,
      rockSize: [0.05, 0.55],
      rockColors: ['#e8eef4', '#fbfdff', '#9fb0bf'],
      sourceTitle: '实测地形 · Cassini ISS / USGS',
      sourceNote: '全球 DEM 200 m（Schenk 2024）+ 镶嵌 100 m；20°S/180°E 坑缘 30 km 裁片；近景颗粒为程序化补足',
    },
    eye: 6,
    palette: ['#e8eef4', '#fbfdff', '#9fb0bf'],
    rough: 0.8,
    sunColor: '#f4f8ff',
    sunGlow: 0.5,
    skyBodies: [
      {
        angularDeg: 24, az: 0.15, el: 0.34, colorA: '#e4d6b4', colorB: '#b09a72', bands: 30, gain: 1.2,
        rings: '#e8dcc8',
      },
    ],
  },
  mimas: {
    ...AIRLESS,
    name: '土卫一 · 地表',
    palette: ['#9a9a96', '#bab8b2', '#5e5c58'],
    sunColor: '#f4f8ff',
    sunGlow: 0.5,
    skyBodies: [
      {
        angularDeg: 30, az: -0.2, el: 0.3, colorA: '#e4d6b4', colorB: '#b09a72', bands: 30, gain: 1.2,
        rings: '#e8dcc8',
      },
    ],
  },
  iapetus: {
    ...AIRLESS,
    name: '土卫八 · 地表',
    palette: ['#3a3835', '#6e6a64', '#1e1c1a'],
    skyBodies: [
      {
        angularDeg: 2.2, az: 0.1, el: 0.45, colorA: '#e4d6b4', colorB: '#b09a72', bands: 24, gain: 1.3,
        rings: '#e8dcc8',
      },
    ],
  },
  /* ---- 天王星的卫星 ---- */
  titania: {
    ...AIRLESS,
    name: '天卫三 · 地表',
    palette: ['#8a8a8e', '#a8a7ab', '#565559'],
    sunColor: '#eaf6ff',
    sunGlow: 0.4,
    ridge: true, ridgeHeight: 0.035, ridgeColor: '#3a3a3e',
    skyBodies: [
      { angularDeg: 6.5, az: 0.2, el: 0.4, colorA: '#a8dce4', colorB: '#7fb0b6', bands: 22, gain: 1.0 },
    ],
  },
  miranda: {
    ...AIRLESS,
    name: '天卫五 · 地表',
    palette: ['#7e8288', '#a2a6ac', '#4e5156'],
    ridge: true, ridgeHeight: 0.05, ridgeColor: '#33363a',
    sunColor: '#eaf6ff',
    sunGlow: 0.4,
    skyBodies: [
      { angularDeg: 18, az: -0.15, el: 0.36, colorA: '#a8dce4', colorB: '#7fb0b6', bands: 22, gain: 1.0 },
    ],
  },
  ariel: {
    ...AIRLESS,
    typeIndex: GROUND_TYPES.ice,
    name: '天卫一 · 地表',
    palette: ['#a8acb0', '#c8ccd0', '#6e7276'],
    rough: 0.9,
    sunColor: '#eaf6ff',
    sunGlow: 0.4,
    skyBodies: [
      { angularDeg: 15, az: 0.25, el: 0.32, colorA: '#a8dce4', colorB: '#7fb0b6', bands: 22, gain: 1.0 },
    ],
  },
  oberon: {
    ...AIRLESS,
    name: '天卫四 · 地表',
    palette: ['#6a6660', '#8a867e', '#3e3b37'],
    sunColor: '#eaf6ff',
    sunGlow: 0.4,
    skyBodies: [
      { angularDeg: 5, az: 0.05, el: 0.44, colorA: '#a8dce4', colorB: '#7fb0b6', bands: 22, gain: 1.0 },
    ],
  },
  /* ---- 海王星的卫星 ---- */
  proteus: {
    ...AIRLESS,
    name: '海卫八 · 地表',
    palette: ['#4e5258', '#6a6e74', '#2e3136'],
    sunColor: '#dfe8ff',
    sunGlow: 0.3,
    skyBodies: [
      { angularDeg: 20, az: 0.2, el: 0.34, colorA: '#2c4f92', colorB: '#4a74b4', bands: 26, gain: 0.9 },
    ],
  },
  nereid: {
    ...AIRLESS,
    name: '海卫二 · 地表',
    palette: ['#5e5a56', '#7a7672', '#35322e'],
    sunColor: '#dfe8ff',
    sunGlow: 0.25,
    skyBodies: [
      { angularDeg: 2.5, az: -0.1, el: 0.46, colorA: '#2c4f92', colorB: '#4a74b4', bands: 26, gain: 0.9 },
    ],
  },
};

/* 补的四颗（土卫三/四/五 + 天卫二）：都是已成像的圆形冰卫星，
   和现有 14 颗卫星地表共用同一套管线，只是配色和"招牌地形"不同。 */
Object.assign(MOON_GROUND_EXTRA, {
  tethys: {
    ...AIRLESS,
    name: '土卫三 · 地表',
    palette: ['#eef2f6', '#fbfdff', '#b7c2ca', '#ffffff'],
    detailTile: 2.0,
    detailBump: 0.80,
    rocks: { count: 500 },
    ridge: true,
    ridgeHeight: 0.03,
    ridgeColor: '#9fb0bd',
    // 冰反照率 0.8：环境光要压住，不然一片死白
    ambient: 0.45,
  },
  dione: {
    ...AIRLESS,
    name: '土卫四 · 地表',
    palette: ['#d2d7d9', '#eef1f2', '#98a1a5', '#ffffff'],
    detailTile: 2.2,
    detailBump: 0.85,
    rocks: { count: 600 },
    ridge: true,
    ridgeHeight: 0.035,
    ridgeColor: '#8f9aa2',
    ambient: 0.50,
  },
  rhea: {
    ...AIRLESS,
    name: '土卫五 · 地表',
    palette: ['#bfc3c2', '#dcdedd', '#878c8b', '#f4f5f4'],
    detailTile: 2.0,
    detailBump: 0.95,
    rocks: { count: 700 },
    ridge: true,
    ridgeHeight: 0.04,
    ridgeColor: '#7f8684',
    ambient: 0.50,
  },
  umbriel: {
    ...AIRLESS,
    name: '天卫二 · 地表',
    // 天王星卫星里最暗的一颗：反照率 0.21，配色压到深灰
    palette: ['#4a4a4c', '#666668', '#2c2c2e', '#8e8e90'],
    detailTile: 2.0,
    detailBump: 1.0,
    rocks: { count: 500 },
    ridge: true,
    ridgeHeight: 0.04,
    ridgeColor: '#2a2a2c',
    ambient: 0.60,
  },
});
/* 合并进主表（放文件末尾合并，省得上面那张表被撑得很长） */
Object.assign(GROUND_CFG, MOON_GROUND_EXTRA);

/* ---------------- 地表"招牌地形" ----------------
   同一套程序化地表，靠这几组参数把各天体的特征区分开：
     crater*  撞击坑的深度（米）/ 间距（1/米）/ 密度（0~1）
     groove*  构造沟脊的起伏（米）/ 波长（1/米）/ 走向
   依据（NASA / USGS 行星地质资料，取"最典型地貌"而非平均值）：
     · 月球：高地被撞击坑"饱和"，是太阳系最标准的坑原；月海才是平坦玄武岩。
     · 水星：同样坑密度极高，另有全球性的**叶状陡崖**（lobate scarps，如 Discovery Rupes
       长约 550 km、高约 2 km）——这是水星收缩造成的，用低频沟脊近似。
     · 金星：Magellan 雷达只数出约 1,000 个撞击坑（整颗星！），地表 80% 是火山平原，
       所以坑密度最低；高地（tesserae）才有明显构造起伏。
     · 火星：北部平原被沙与尘覆盖，坑多被埋掉，近景以沙丘为主（typeIndex = dunes）。
     · 木卫四：太阳系撞击坑最饱和的表面之一（Valhalla 多环盆地直径约 3,800 km）。
     · 木卫三：34–35% 是古老暗区（坑多），65–66% 是年轻亮区（被构造改造成**平行沟脊**
       sulci）——所以坑中等 + 强沟脊。
     · 土卫一：坑密度饱和，Herschel 坑直径约 130 km（约卫星直径的 1/3）。
     · 土卫八：坑多，另有赤道脊与"阴阳脸"（Cassini Regio 暗区）。
     · 天卫三 / 天卫五 / 天卫一：Voyager 2 拍到大量**峡谷与断崖**（Verona Rupes 高约 20 km），
       所以沟脊权重要高，火星那种沙丘纹反而不该有。
     · 海卫一：**cantaloupe terrain**（"哈密瓜地形"）——不是陨石坑，是成片的凹坑/穹丘。
   注意：有实测 DEM 的五个天体（火卫一 / 木卫一 / 木卫二 / 土卫二 / 土卫六）和地球全景
   不走这套参数，它们的形状来自真实数据。 */
const LANDFORM = {
  moon:      { landformLabel: '月海与高地坑原', craterAmp: 8, craterScale: 1 / 45, craterDensity: 0.9 },
  mercury:   { landformLabel: '坑原 + 叶状陡崖', craterAmp: 9, craterScale: 1 / 50, craterDensity: 0.85, grooveAmp: 6, grooveFreq: 1 / 500, grooveAngle: 0.6 },
  venus:     { landformLabel: '火山平原 + 马克斯韦尔山', craterAmp: 3, craterScale: 1 / 80, craterDensity: 0.12, grooveAmp: 1.5, grooveFreq: 1 / 300, grooveAngle: 0.3 },
  mars:      { landformLabel: '沙丘与岩石平原', craterAmp: 4, craterScale: 1 / 110, craterDensity: 0.35 },
  deimos:    { landformLabel: '平滑风化层', craterAmp: 2.5, craterScale: 1 / 40, craterDensity: 0.5 },
  ganymede:  { landformLabel: '沟槽地 + 老坑地', craterAmp: 4, craterScale: 1 / 60, craterDensity: 0.35, grooveAmp: 12, grooveFreq: 1 / 70, grooveAngle: 0.4 },
  callisto:  { landformLabel: '撞击坑饱和的老地壳', craterAmp: 12, craterScale: 1 / 45, craterDensity: 1.0 },
  mimas:     { landformLabel: '赫歇尔坑 + 饱和坑原', craterAmp: 12, craterScale: 1 / 50, craterDensity: 0.95 },
  iapetus:   { landformLabel: '赤道脊 + 阴阳脸', craterAmp: 9, craterScale: 1 / 50, craterDensity: 0.9 },
  titania:   { landformLabel: '峡谷与断崖', craterAmp: 7, craterScale: 1 / 60, craterDensity: 0.55, grooveAmp: 8, grooveFreq: 1 / 170, grooveAngle: 1.2 },
  miranda:   { landformLabel: '断崖与拼贴地形', craterAmp: 5, craterScale: 1 / 55, craterDensity: 0.6, grooveAmp: 17, grooveFreq: 1 / 190, grooveAngle: 0.9 },
  ariel:     { landformLabel: '断块台地 + 亮平原', craterAmp: 4.5, craterScale: 1 / 60, craterDensity: 0.4, grooveAmp: 7, grooveFreq: 1 / 150, grooveAngle: 0.4 },
  oberon:    { landformLabel: '老坑地 + 孤峰', craterAmp: 10, craterScale: 1 / 45, craterDensity: 0.9 },
  proteus:   { landformLabel: '不规则小天体坑原', craterAmp: 8, craterScale: 1 / 45, craterDensity: 0.85 },
  nereid:    { landformLabel: '不规则小天体', craterAmp: 7, craterScale: 1 / 45, craterDensity: 0.8 },
  triton:    { landformLabel: '哈密瓜地形', craterAmp: 3, craterScale: 1 / 70, craterDensity: 0.25, grooveAmp: 3, grooveFreq: 1 / 150, grooveAngle: 0.2 },
  tethys:    { landformLabel: '伊萨卡峡谷 + 坑原', craterAmp: 6, craterScale: 1 / 55, craterDensity: 0.75, grooveAmp: 12, grooveFreq: 1 / 380, grooveAngle: 0.25 },
  dione:     { landformLabel: '冰崖 + 坑原', craterAmp: 6, craterScale: 1 / 60, craterDensity: 0.7, grooveAmp: 9, grooveFreq: 1 / 240, grooveAngle: 1.0 },
  rhea:      { landformLabel: '饱和坑原', craterAmp: 9, craterScale: 1 / 45, craterDensity: 0.95 },
  umbriel:   { landformLabel: '暗色坑地 + Wunda 环', craterAmp: 7, craterScale: 1 / 50, craterDensity: 0.85 },
};

for (const [id, land] of Object.entries(LANDFORM)) {
  if (GROUND_CFG[id]) Object.assign(GROUND_CFG[id], land);
}
/* ---------------- 招牌地标 ----------------
   每颗天体挑一个"一看就知道是哪颗星"的具名地貌，做成真的几何（见 ground.js 的 _landmarkHeight）。
   数值是近景可读的缩放版，方向/成因按真实资料：
     · 土卫三：伊萨卡峡谷（真实宽约 100 km、长逾 2,000 km）→ 站在谷底看两侧谷肩
     · 土卫八：赤道脊（真实高约 13 km、长约 1,300 km）→ 一道长墙
     · 天卫五：Verona Rupes（真实高约 20 km，太阳系最高已知断崖）→ 单侧崖面
     · 水星：叶状陡崖 Discovery Rupes（长约 550 km、高约 2 km）→ 单侧崖面
     · 火星：奥林帕斯山（真实高 21.9 km、底径约 600 km）→ 远处盾状火山剪影
     · 土卫一：赫歇尔坑（真实直径约 130 km，约为卫星直径的 1/3）→ 远处一圈坑缘
     · 木卫四：Valhalla 多环盆地（真实外环直径约 3,800 km）→ 同心环脊
     · 天卫二：Wunda 环（直径约 130 km 的亮环）→ 近处一圈低矮环脊
     · 天卫三：梅萨峡谷（长约 1,500 km）→ 斜穿的深槽
     · 天卫一：断块台地 → 一排正断层台阶
     · 天卫四：约 11 km 高的孤峰 → 尖角孤峰剪影
     · 金星：马克斯韦尔山（高约 11 km，金星最高点）→ 带锯齿的山墙 */
const LANDMARK = {
  tethys: { type: 'canyon', x: 70, half: 165, depth: 26, fade: 3000 },
  iapetus: { type: 'ridge', x: -300, half: 140, height: 95, fade: 3000 },
  miranda: { type: 'scarp', x: -60, width: 45, height: 150, fade: 2200 },
  mercury: { type: 'scarp', x: -130, width: 80, height: 95, fade: 2600 },
  mars: { type: 'shield', x: -400, z: 2400, radius: 1900, height: 700 },
  mimas: { type: 'bowl', radius: 1150, width: 380, height: 230 },
  callisto: { type: 'rings', x: -500, z: 2600, inner: 800, freq: 1 / 700, amp: 95, falloff: 2000 },
  umbriel: { type: 'bowl', radius: 850, width: 300, height: 130 },
  /* 天王星的三颗大卫星都是同一身灰白冰壳，光看表面底噪很难分出谁是谁，
     所以各给一座"招牌地标"，剪影一眼就能分开：
       · 天卫三：梅萨峡谷（真实长约 1,500 km、宽约 75 km）→ 斜穿过画面的深槽
       · 天卫一：断块台地（正断层把地表切成一级一级）→ 一排退到天边的台阶
       · 天卫四：约 11 km 高的孤峰（Voyager 2 拍到的最高峰）→ 尖角孤峰 */
  titania: { type: 'canyon', angle: 0.75, x: -150, half: 165, depth: 55, fade: 2600 },
  ariel: { type: 'steps', angle: -1.32, x: 300, step: 210, rise: 78, levels: 4, fade: 3400, wobble: 0.55 },
  oberon: { type: 'peak', x: -260, z: 2450, radius: 900, height: 470 },
  /* 金星：马克斯韦尔山（真实高出平均半径约 11 km，金星最高点，比珠峰还高；
     Magellan 雷达测到它是一条被推覆挤压起来的山带，坡度远陡于月球高地）。
     金星雾很厚（fogDensity 0.00075，约 900 m 就衰减一半），所以放得比火星那座近，
     否则整座山会被霾吃掉。 */
  venus: { type: 'massif', angle: 0.35, x: -360, z: 1400, radius: 950, height: 520, freq: 1 / 190 },
};

for (const [id, lm] of Object.entries(LANDMARK)) {
  if (GROUND_CFG[id]) GROUND_CFG[id].landmark = lm;
}