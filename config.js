(() => {
  const App = window.SfiralApp = window.SfiralApp || {};
  const fmtNum = (digits = 2) => (v) => Number(v).toFixed(digits);
  const fmtInt = (v) => String(Math.round(v));
  const fmtPi = (v) => `${Number(v).toFixed(2)}π`;
  const fmtPct = (v) => `${Math.round(v * 100)}%`;
  const fmtRatio = (v) => {
    if (Math.abs(v - 7 / 9) < 0.006) return '7/9';
    return Number(v).toFixed(2);
  };
  const fmtTurns = (v) => {
    const absV = Math.abs(Number(v));
    const deg = Math.round(absV * 360);
    const num = Math.abs(absV % 1) < 1e-6 ? String(Math.round(absV)) : absV.toFixed(1);
    return `${num} (${deg}°)`;
  };
  const CAMERA = {
    DEFAULT_YAW: 0.65,
    DEFAULT_PITCH: 0.42,
    DEFAULT_DIST: 6.2,
    MIN_DIST: 1.8,
    MAX_DIST: 20.0,
    MIN_PITCH: -1.48,
    MAX_PITCH: 1.48,
    FOV_DESKTOP: 0.90,
    FOV_MOBILE: 0.98,
    CENTER_Y_DESKTOP: 0.50,
    CENTER_Y_MOBILE: 0.42,
    TARGET_RADIUS: 2.35
  };
  const MOBIUS = {
    N: 56,
    M: 8,
    R0: 2.0,
    HALF_W: 0.56,
    DAMPING: 0.90,
    ITERS: 28,
    MIN_COLLISION_DIST: 0.30,
    CUT_SEP_DIST: 0.16,
    MIN_STIFF: 0.2,
    MAX_STIFF: 3.0,
    DEFAULT_STIFF: 2.5,
    DEFAULT_CUT_MODE: 'paper',
    BAND_COLORS: [
      [255, 176, 32],
      [22, 179, 198],
      [53, 208, 255],
      [255, 46, 136]
    ],
    DYNAMO_COLORS: {
      pos: [255, 162, 24],
      neg: [30, 198, 255]
    }
  };
  const MOBIUS_PRESETS = {
    1: {
      short: '1. Гранула среды · Монополь',
      title: 'Гранула среды — Мёбиусный Монополь',
      text: 'Исходная целая лента моделирует спинирующий Мёбиусный Монополь — гранулу квантовой среды. Её можно вращать вокруг реального центра и тянуть за любой край.',
      src: '«Субстанция. Атом. Теория Всего»; публ. 29479.',
      c1: 0, c2: 0, dynamo: false
    },
    2: {
      short: '2. 1-е двуделение · c₁ = 100%',
      title: '1-е двуделение (Фибрация и инфогеном)',
      text: 'После разреза c₁ по центру лента не распадается на два кольца, а остаётся единым удвоенным контуром.',
      src: 'Публ. 29484 и 29632.',
      c1: 1, c2: 0, dynamo: false
    },
    3: {
      short: '3. 2-е двуделение · c₂ = 100%',
      title: '2-е двуделение (Фибрация Хопфа)',
      text: 'Один непрерывный разрез c₂ проходит по всей двойной длине уже разрезанной c₁ ленты (0–50% первый виток, 50–100% второй).',
      src: 'Публ. 27501 и 29499.',
      c1: 1, c2: 1, dynamo: false
    },
    4: {
      short: '4. Диполь и динамо (+ / −)',
      title: 'Гидромагнитное динамо и Мёбиусный диполь',
      text: 'Биполярная окраска (+ янтарный и − голубой) с непрерывным вращением вокруг центра и лёгкой осцилляцией витков.',
      src: 'Публ. 29512 и 29657.',
      c1: 1, c2: 0, dynamo: true
    }
  };
  const SFIRAL = {
    COLORS: {
      leftCoil: [255, 176, 32],
      sZone: [158, 240, 26],
      rightCoil: [22, 179, 198],
      diracBack: [68, 92, 172],
      duplexRed: [222, 34, 34],
      duplexBlue: [24, 114, 224],
      duplexEdge: [188, 198, 212]
    },
    CURVATURE_STOPS: [
      { t: 0.00, rgb: [30, 120, 255] },
      { t: 0.25, rgb: [22, 205, 218] },
      { t: 0.50, rgb: [158, 240, 26] },
      { t: 0.75, rgb: [255, 176, 32] },
      { t: 1.00, rgb: [255, 46, 136] }
    ],
    BASE_PARAMS: {
      c1: 0.0,
      c2: 0.0,
      cutGap: 1.0,
      R0: 70,
      lambda: 1.0,
      kz: 7 / 9,
      omega0Mul: 0.0,
      Rb: 1.1,
      meshDensity: 2,
      colorMode: 0,
      sFlip: 0,
      sFlipAlt: 0,
      diracBase: 2,
      diracRigidity: 0,
      twistZone: 0,
      twistMode: 0,
      twistProfile: 0,
      twistWidth: 0.45,
      diracTurns: 2.0,
      diracPhase: 0.0
    }
  };
  const CTRL = {
    colorMode: {
      key: 'colorMode', type: 'seg', label: 'Окраска ленты',
      options: [
        { value: 0, label: 'Зоны' },
        { value: 1, label: 'Красн/Син' }
      ]
    },
    ribbonColors: {
      key: 'ribbonColors', type: 'colors', label: 'Цвета ленты'
    },
    meshDensity: {
      key: 'meshDensity', type: 'seg', label: 'Сетка (полигоны)',
      options: [
        { value: 1, label: '1×' },
        { value: 2, label: '2×' },
        { value: 3, label: '3×' }
      ]
    },
    sFlip: {
      key: 'sFlip', type: 'seg', label: 'S-петля (переворот)',
      options: [
        { value: 0, label: '0°' },
        { value: 1, label: '180°' }
      ]
    },
    sFlipAlt: {
      key: 'sFlipAlt', type: 'seg', label: 'Знак в соседних S',
      options: [
        { value: 0, label: 'Один знак' },
        { value: 1, label: 'Черед. ±' }
      ]
    },
    c1: {
      key: 'c1', type: 'range', label: 'Разрез c₁ (по центру)',
      min: 0.0, max: 1.0, step: 0.01, fmt: fmtPct, color: '#ffb020'
    },
    c2: {
      key: 'c2', type: 'range', label: 'Разрез c₂ (вдоль половин)',
      min: 0.0, max: 1.0, step: 0.01, fmt: fmtPct, color: '#ff2e88'
    },
    cutGap: {
      key: 'cutGap', type: 'range', label: 'Развод разрезанных лент',
      min: 0.2, max: 2.4, step: 0.05, fmt: fmtNum(2), color: '#9ef01a'
    },
    Rb: {
      key: 'Rb', type: 'range', label: 'R_b (ширина ленты)',
      min: 0.25, max: 3.0, step: 0.05, fmt: fmtNum(2), color: '#ff2e88'
    },
    omega0Mul: {
      key: 'omega0Mul', type: 'range', label: 'ω₀ (закрутка ленты)',
      min: 0.0, max: 5.0, step: 0.1, fmt: fmtPi, color: '#9ef01a'
    },
    R0: {
      key: 'R0', type: 'range', label: 'R₀ (радиус витка)',
      min: 30, max: 120, step: 1, fmt: fmtInt, color: '#16b3c6'
    },
    lambda: {
      key: 'lambda', type: 'range', label: 'λ (масштаб)',
      min: 0.1, max: 2.0, step: 0.05, fmt: fmtNum(2), color: '#35d0ff'
    },
    kz: {
      key: 'kz', type: 'range', label: 'k_z (шаг по оси Z)',
      min: 0.25, max: 1.6, step: 0.005, fmt: fmtRatio, color: '#ffb020'
    },
    diracBase: {
      key: 'diracBase', type: 'seg', label: 'Основа / сборка',
      options: [
        { value: 1, label: 'Сфираль C²' },
        { value: 2, label: 'Прямой Дирак' },
        { value: 3, label: 'Цепочка ×2' },
        { value: 4, label: 'Цепочка ×4' },
        { value: 5, label: 'Кольцо ×6' }
      ]
    },
    diracRigidity: {
      key: 'diracRigidity', type: 'seg', label: 'Каркас оси',
      options: [
        { value: 1, label: 'Жёсткий C²' },
        { value: 0, label: 'Обвод SU(2)', straightOnly: true }
      ]
    },
    twistMode: {
      key: 'twistMode', type: 'seg', label: 'Направление скрутки',
      options: [
        { value: 0, label: 'Правая', title: 'Односторонняя правая скрутка (+Tw)' },
        { value: 2, label: 'Левая', title: 'Односторонняя левая скрутка (−Tw)' },
        { value: 1, label: 'L↔R', title: 'Зеркально-антисимметричная: левая на V⁻, правая на V⁺ (ΣTw = 0)' },
        { value: 3, label: 'R↔L', title: 'Зеркально-антисимметричная: правая на V⁻, левая на V⁺ (ΣTw = 0)' }
      ]
    },
    twistZone: {
      key: 'twistZone', type: 'seg', label: 'Зона скрутки',
      options: [
        { value: 0, label: 'S-петля', title: 'Концентрация в S-переходе, ширина расширяется наружу на витки' },
        { value: 1, label: 'Витки', title: 'S-петля остаётся ровной, кручение идёт на V⁻ и V⁺' },
        { value: 2, label: 'Вся модель', title: 'Равномерная скрутка по всей длине' }
      ]
    },
    twistProfile: {
      key: 'twistProfile', type: 'seg', label: 'Профиль скрутки', zoneLocalOnly: true,
      options: [
        { value: 0, label: 'Центр', title: 'Пик в центре выбранной зоны' },
        { value: 1, label: 'Плавный', title: 'Равномерное плато с плавными краями' }
      ]
    },
    twistWidth: {
      key: 'twistWidth', type: 'range', label: 'Ширина зоны скрутки', zoneLocalOnly: true,
      min: 0.15, max: 1.0, step: 0.02, fmt: fmtPct, color: '#35d0ff'
    },
    diracTurns: {
      key: 'diracTurns', type: 'range', label: 'Скрутка n (оборотов)',
      min: 0.0, max: 4.0, step: 0.5, fmt: fmtTurns, color: '#ffb020'
    },
    diracPhase: {
      key: 'diracPhase', type: 'range', label: 'Анимация / фаза τ',
      min: 0.0, max: 1.0, step: 0.005, fmt: fmtPct, color: '#9ef01a'
    }
  };
  const SFIRAL_PRESETS = {
    1: {
      key: 'classic',
      btnLabel: '1. C²-Сфираль',
      short: '1. Открытая C²-лента · V⁻ — S — V⁺',
      title: 'Открытая Сфираль (C²-лента)',
      text: 'Два зеркально-антисимметричных витка (V⁻ и V⁺) с полиномиальным C²-переходом 5-й степени в S-петле. Переключатель «S-петля» меняет проход без переворота (0°) или с переворотом на 180°, а «Красн/Син» и пикеры цвета позволяют настроить наглядную окраску.',
      src: 'О. С. Басаргин (Zenodo 15133508); С. Л. Черненко (Zenodo 24786323).',
      defaultCurvature: false,
      defaults: { c1: 0, c2: 0, cutGap: 1.0, R0: 70, lambda: 1.0, kz: 7 / 9, omega0Mul: 0.8, Rb: 1.1, meshDensity: 2, colorMode: 0, sFlip: 0 },
      controls: [CTRL.colorMode, CTRL.ribbonColors, CTRL.meshDensity, CTRL.sFlip, CTRL.c1, CTRL.c2, CTRL.cutGap, CTRL.Rb, CTRL.omega0Mul, CTRL.R0, CTRL.kz, CTRL.lambda]
    },
    2: {
      key: 'chain2',
      btnLabel: '2. Цепочка ×2',
      short: '2. Цепочка из 2 C²-Сфиралей · k_z = 7/9',
      title: 'Цепочка из 2 Сфиралей (гладкая стыковка C²)',
      text: 'Две C²-Сфираль со сдвигами ±90·k_z (вторая повёрнута на 180° вокруг оси X для точного C²-стыка по одной оси). Переключатели «S-петля» и «Знак в соседних S» сравнивают накопление переворотов и взаимную компенсацию.',
      src: 'Desmos-модель цепочки из 2 Сфиралей (C²-формула).',
      defaultCurvature: false,
      defaults: { c1: 0, c2: 0, cutGap: 1.0, R0: 70, lambda: 1.0, kz: 7 / 9, omega0Mul: 0.0, Rb: 1.05, meshDensity: 2, colorMode: 0, sFlip: 0, sFlipAlt: 0 },
      controls: [CTRL.colorMode, CTRL.ribbonColors, CTRL.meshDensity, CTRL.sFlip, CTRL.sFlipAlt, CTRL.c1, CTRL.c2, CTRL.cutGap, CTRL.Rb, CTRL.omega0Mul, CTRL.R0, CTRL.kz]
    },
    3: {
      key: 'chain4',
      btnLabel: '3. Цепочка ×4',
      short: '3. Цепочка из 4 C²-Сфиралей · k_z = 1',
      title: 'Цепочка из 4 Сфиралей (гладкая стыковка C²)',
      text: 'Четыре последовательно состыкованные C²-Сфираль со сдвигами (2m − 3)·90·k_z. Стыки непрерывны по кривизне.',
      src: 'Desmos-модель цепочки из 4 Сфиралей (C²-формула).',
      defaultCurvature: false,
      defaults: { c1: 0, c2: 0, cutGap: 1.0, R0: 70, lambda: 1.0, kz: 1.0, omega0Mul: 0.0, Rb: 1.0, meshDensity: 2, colorMode: 0, sFlip: 0, sFlipAlt: 0 },
      controls: [CTRL.colorMode, CTRL.ribbonColors, CTRL.meshDensity, CTRL.sFlip, CTRL.sFlipAlt, CTRL.c1, CTRL.c2, CTRL.cutGap, CTRL.Rb, CTRL.omega0Mul, CTRL.R0, CTRL.kz]
    },
    4: {
      key: 'ring6',
      btnLabel: '4. Кольцо ×6',
      short: '4. Замкнутое кольцо из 6 C²-Сфиралей',
      title: 'Замкнутое кольцо из 6 Сфиралей',
      text: 'Шесть C²-Сфиралей образуют замкнутый шестиугольный контур. Разрез c₁ делит ориентируемое кольцо на 2 отдельных кольца, а c₂ — на 4.',
      src: 'Desmos-модель кольца из 6 Сфиралей (C²-формула).',
      defaultCurvature: false,
      defaults: { c1: 0, c2: 0, cutGap: 1.0, R0: 70, lambda: 1.0, kz: 1.0, omega0Mul: 0.0, Rb: 0.95, meshDensity: 2, colorMode: 0, sFlip: 0, sFlipAlt: 0 },
      controls: [CTRL.colorMode, CTRL.ribbonColors, CTRL.meshDensity, CTRL.sFlip, CTRL.sFlipAlt, CTRL.c1, CTRL.c2, CTRL.cutGap, CTRL.Rb, CTRL.omega0Mul, CTRL.R0, CTRL.kz]
    },
    5: {
      key: 'dirac',
      btnLabel: '5. Дирак · SU(2)',
      short: '5. Дирак · Скрутка ремня, Сфиралей, цепочек и кольца',
      title: 'Дирак и скрутка на разных основах',
      text: '«Обвод SU(2)» доступен только для «Прямой Дирак» — для Сфираль, цепочек и кольца автоматически фиксируется «Жёсткий C²», чтобы модель не сплющивалась. Можно выбрать направление (Правая, Левая, зеркальные L↔R и R↔L), зону скрутки (S-петля, Витки, Вся модель), профиль и ширину зоны.',
      src: 'Группа π₁(SO(3)) = ℤ₂; теорема Кэлугэряну — Уайта Lk = Tw + Wr.',
      defaultCurvature: false,
      defaults: {
        c1: 0, c2: 0, cutGap: 1.0, R0: 70, lambda: 1.0, kz: 7 / 9, omega0Mul: 0.0, Rb: 1.45,
        meshDensity: 2, colorMode: 1, sFlip: 0, sFlipAlt: 0,
        diracBase: 2, diracRigidity: 0, twistZone: 0, twistMode: 0, twistProfile: 0, twistWidth: 0.45,
        diracTurns: 2.0, diracPhase: 0.0
      },
      controls: [
        CTRL.colorMode, CTRL.ribbonColors, CTRL.meshDensity,
        CTRL.diracBase, CTRL.diracRigidity, CTRL.twistMode,
        CTRL.twistZone, CTRL.twistProfile, CTRL.twistWidth,
        CTRL.diracTurns, CTRL.diracPhase,
        CTRL.sFlip, CTRL.sFlipAlt, CTRL.c1, CTRL.c2, CTRL.cutGap, CTRL.Rb, CTRL.kz
      ]
    }
  };
  const SFIRAL_LIBRARY_CONTROLS = [
    CTRL.colorMode, CTRL.ribbonColors, CTRL.meshDensity,
    CTRL.Rb, CTRL.c1, CTRL.c2, CTRL.cutGap,
    CTRL.twistMode, CTRL.twistZone, CTRL.twistProfile, CTRL.twistWidth,
    CTRL.diracTurns, CTRL.diracPhase
  ];
  App.CONFIG = {
    CAMERA,
    MOBIUS,
    MOBIUS_PRESETS,
    SFIRAL,
    SFIRAL_PRESETS,
    SFIRAL_LIBRARY_CONTROLS
  };
})();