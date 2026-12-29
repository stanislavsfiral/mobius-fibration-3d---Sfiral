(() => {
  const App = window.SfiralApp = window.SfiralApp || {};
  const STORAGE_KEY = 'sfiralium_models_lib_v1';
  const PI = Math.PI;
  const PI_SQ_8 = (PI * PI) / 8;
  const R0 = 70;
  const KZ = 7 / 9;
  const MAX_TXT_POINTS = 20000;
  const FRACTAL_NEST4_SCALES = [
    1,
    0.5, 0.5,
    0.25, 0.25, 0.25, 0.25,
    0.125, 0.125, 0.125, 0.125, 0.125, 0.125, 0.125, 0.125
  ];
  function evalX0(u) {
    if (u <= 0.8) return R0 * Math.cos(2.5 * PI * u);
    const d = u - 0.8;
    const q = 1 - 5 * d;
    const s = 5 * d;
    return R0 * (q ** 3) * (1 + 15 * d + (6 - PI_SQ_8) * s * s);
  }
  function evalY0(u) {
    if (u <= 0.8) return R0 * Math.sin(2.5 * PI * u);
    const d = u - 0.8;
    const q = 1 - 5 * d;
    return 2.5 * PI * R0 * d * q * (1 + 5 * d * q);
  }
  function evalZ0(u) {
    return 90 * (1 - u);
  }
  function evalX1(s) { return s >= 0 ? evalX0(1 - s) : -evalX0(1 + s); }
  function evalY1(s) { return s >= 0 ? evalY0(1 - s) : -evalY0(1 + s); }
  function evalZ1(s) { return s >= 0 ? evalZ0(1 - s) : -evalZ0(1 + s); }
  function sampleBranch(fn, samples) {
    const pts = [];
    for (let i = 0; i <= samples; i++) {
      const t = -1 + (2 * i) / samples;
      const x1 = evalX1(t);
      const y1 = evalY1(t);
      const z1 = evalZ1(t);
      pts.push(fn(x1, y1, z1, KZ * z1));
    }
    return pts;
  }
  const BUILTIN_MODELS = [
    {
      id: 'ring4_c2',
      name: 'Кольцо из 4 сфиралей',
      title: 'Модель кольцо из 4х сфиралей',
      short: '×4',
      src: 'Модель кольцо из 4х сфиралей _2.txt',
      description: 'Четыре C²-сфирали в кольцевой стыковке (±70, k_z = 7/9).',
      branches: [
        (x, y, z, kz) => [70 + x, y, -70 + kz],
        (x, y, z, kz) => [70 - kz, y, 70 + x],
        (x, y, z, kz) => [-70 - x, y, 70 - kz],
        (x, y, z, kz) => [-70 + kz, y, -70 - x]
      ]
    },
    {
      id: 'ring3_c2',
      name: 'Кольцо из 3 сфиралей',
      title: 'Модель кольцо из трёх сфиралей',
      short: '×3',
      src: 'модель кольцо из трех сфиралей.txt',
      description: 'Три C²-сфирали в треугольном кольце.',
      branches: [
        (x, y, z) => [51.97 + x, y, -40.45 + z],
        (x, y, z) => [-60.95 - 0.5 * x + 0.866025 * z, y, -24.79 - 0.866025 * x - 0.5 * z],
        (x, y, z) => [8.98 - 0.5 * x - 0.866025 * z, y, 65.25 + 0.866025 * x - 0.5 * z]
      ]
    },
    {
      id: 'superpos_vert2',
      name: 'Суперпозиция вертикаль (2 сфирали)',
      title: 'Суперпозиция вертикаль из двух сфиралей',
      short: '2V',
      src: 'суперпозиция вертикаль красный из двух сфиралей с общим витком.txt',
      description: 'Две зеркальные ветви с общим витком и смещением ±42.',
      branches: [
        (x, y, z, kz) => [x, y, -42 + kz],
        (x, y, z, kz) => [x, -y, 42 - kz]
      ]
    },
    {
      id: 'chain3_horiz',
      name: 'Цепочка ×3 (горизонталь)',
      title: 'Цепочка из 3 сфиралей — горизонтальный способ',
      short: 'C3H',
      src: 'цепочка из 3 сфиралей горизонтальный способ состыковки _2.txt',
      description: 'Горизонтальная стыковка трёх сфиралей (±140).',
      branches: [
        (x, y, z, kz) => [x, y, kz],
        (x, y, z, kz) => [140 - x, -y, kz],
        (x, y, z, kz) => [-140 - x, -y, kz]
      ]
    },
    {
      id: 'chain3_diag',
      name: 'Цепочка ×3 (диагональ)',
      title: 'Цепочка из 3 сфиралей — диагональный способ',
      short: 'C3D',
      src: 'цепочка из 3 сфиралей диагональный способ состыковки _2.txt',
      description: 'Диагональная стыковка трёх сфиралей в плоскости XZ.',
      branches: [
        (x, y, z, kz) => [x, y, kz],
        (x, y, z, kz) => [140 + x, y, 140 + kz],
        (x, y, z, kz) => [-140 + x, y, -140 + kz]
      ]
    },
    {
      id: 'chain2_vert',
      name: 'Цепочка ×2 (вертикаль)',
      title: 'Цепочка из 2 сфиралей — вертикальный способ',
      short: 'C2V',
      src: 'цепочка из 2 сфиралей вертикальный способ состыковки _2.txt',
      description: 'Вертикальная состыковка двух сфиралей (±70).',
      branches: [
        (x, y, z, kz) => [x, y, -70 + kz],
        (x, y, z, kz) => [x, -y, 70 - kz]
      ]
    },
    {
      id: 'fractal_nest4',
      name: 'Фрактальная вложенность 4 ур.',
      title: 'Фрактальная вложенность 4 уровня',
      short: 'F4',
      src: 'Фрактальная вложенность 4 ур _2.txt',
      description: '15 вложенных сфиралей масштабов 1, 0.5, 0.25 и 0.125.',
      scales: FRACTAL_NEST4_SCALES,
      branches: [
        (x, y, z, kz) => [-0.34 + x, y, 0.03 + kz],
        (x, y, z, kz) => [34.92 - 0.5 * x, 0.5 * y, 34.99 - 0.5 * kz],
        (x, y, z, kz) => [-35.13 - 0.5 * x, -0.4 + 0.5 * y, -34.9 - 0.5 * kz],
        (x, y, z, kz) => [-52.64 + 0.25 * x, 0.07 + 0.25 * y, -52.26 + 0.25 * kz],
        (x, y, z, kz) => [-17.62 + 0.25 * x, 0.13 + 0.25 * y, -17.33 + 0.25 * kz],
        (x, y, z, kz) => [52.24 + 0.25 * x, 0.13 + 0.25 * y, 52.59 + 0.25 * kz],
        (x, y, z, kz) => [17.22 + 0.25 * x, 0.07 + 0.25 * y, 17.65 + 0.25 * kz],
        (x, y, z, kz) => [-61.45 - 0.125 * x, 0.03 + 0.125 * y, -61.02 - 0.125 * kz],
        (x, y, z, kz) => [-43.8 - 0.125 * x, 0.05 + 0.125 * y, -43.44 - 0.125 * kz],
        (x, y, z, kz) => [-26.1 - 0.125 * x, 0.08 + 0.125 * y, -25.94 - 0.125 * kz],
        (x, y, z, kz) => [-9.1 - 0.125 * x, 0.15 + 0.125 * y, -8.68 - 0.125 * kz],
        (x, y, z, kz) => [61.1 - 0.125 * x, 0.15 + 0.125 * y, 61.39 - 0.125 * kz],
        (x, y, z, kz) => [43.4 - 0.125 * x, 0.1 + 0.125 * y, 43.74 - 0.125 * kz],
        (x, y, z, kz) => [26 - 0.125 * x, 0.08 + 0.125 * y, 26.4 - 0.125 * kz],
        (x, y, z, kz) => [8.5 - 0.125 * x, 0.04 + 0.125 * y, 8.98 - 0.125 * kz]
      ]
    },
    {
      id: 'sfiral_seed',
      name: 'Сфиральное семечко',
      title: 'Сфиральное семечко (30 ветвей)',
      short: 'SEED',
      src: 'Сфиральное семечко модель.txt',
      description: '30 ориентированных ветвей с матричными поворотами.',
      branches: [
        (x, y, z, kz) => [-0.17 + x, y, kz],
        (x, y, z, kz) => [0.17 + kz, -y, x],
        (x, y, z) => [0.03 - 0.169187 * x + 0.932828 * y + 0.247436 * z, -0.02 + 0.121439 * x + 0.340056 * y - 0.725302 * z, 0.17 - 0.978074 * x - 0.119139 * y - 0.132856 * z],
        (x, y, z) => [-0.03 + 0.318109 * x - 0.932837 * y - 0.131582 * z, 0.02 - 0.932533 * x - 0.340036 * y + 0.094483 * z, -0.17 - 0.170846 * x + 0.11912 * y - 0.760722 * z],
        (x, y, z) => [0.03 - 0.169258 * x + 0.121624 * y - 0.760697 * z, -0.16 + 0.932852 * x + 0.339982 * y - 0.092679 * z, -0.06 + 0.318023 * x - 0.932534 * y - 0.133002 * z],
        (x, y, z) => [-0.03 - 0.978071 * x - 0.121478 * y - 0.131582 * z, 0.16 - 0.11912 * x - 0.340036 * y + 0.72554 * z, 0.06 - 0.170846 * x + 0.932533 * y + 0.247418 * z],
        (x, y, z) => [-0.08 + 0.445327 * x + 0.665976 * y + 0.465472 * z, 0.03 - 0.190581 * x + 0.723588 * y - 0.515978 * z, 0.15 - 0.87485 * x + 0.181374 * y + 0.349344 * z],
        (x, y, z) => [0.08 + 0.598559 * x - 0.665935 * y + 0.346313 * z, -0.03 - 0.663405 * x - 0.72362 * y - 0.148122 * z, -0.15 + 0.449021 * x - 0.181397 * y - 0.680489 * z],
        (x, y, z) => [0.1 - 0.579836 * x + 0.5706 * y - 0.452321 * z, -0.13 + 0.768954 * x + 0.147371 * y - 0.483845 * z, 0.05 - 0.269257 * x - 0.807897 * y - 0.407724 * z],
        (x, y, z) => [-0.1 - 0.5816 * x - 0.57054 * y - 0.450994 * z, 0.13 - 0.622034 * x - 0.14744 * y + 0.598099 * z, -0.05 - 0.524229 * x + 0.807927 * y - 0.209334 * z],
        (x, y, z) => [-0.13 + 0.736126 * x - 0.277572 * y - 0.480131 * z, -0.09 + 0.496282 * x + 0.841521 * y + 0.165989 * z, -0.08 + 0.460242 * x - 0.463461 * y + 0.588949 * z],
        (x, y, z) => [0.13 - 0.617178 * x + 0.27763 * y + 0.572612 * z, 0.09 + 0.213371 * x - 0.841564 * y + 0.385956 * z, 0.08 + 0.75734 * x + 0.463348 * y + 0.3579 * z],
        (x, y, z) => [0.08 - 0.452153 * x + 0.887017 * y + 0.07279 * z, -0.06 + 0.35764 * x + 0.276419 * y - 0.693787 * z, 0.14 - 0.817099 * x - 0.369855 * y - 0.343947 * z],
        (x, y, z) => [-0.08 + 0.093544 * x - 0.887037 * y - 0.351651 * z, 0.06 - 0.89194 * x - 0.276436 * y + 0.278294 * z, -0.14 - 0.442371 * x + 0.369796 * y - 0.635478 * z],
        (x, y, z) => [-0.02 + 0.092703 * x - 0.131318 * y - 0.767664 * z, -0.15 + 0.845523 * x + 0.533873 * y + 0.006522 * z, -0.09 + 0.52583 * x - 0.835305 * y + 0.124852 * z],
        (x, y, z) => [0.02 - 0.986992 * x + 0.131342 * y + 0.072114 * z, 0.15 + 0.008349 * x - 0.534058 * y + 0.657538 * z, 0.09 + 0.160554 * x + 0.835183 * y + 0.409122 * z],
        (x, y, z) => [-0.16 + 0.933751 * x + 0.159441 * y + 0.249237 * z, 0.01 - 0.086476 * x + 0.969273 * y - 0.179112 * z, 0.06 - 0.347318 * x + 0.18732 * y + 0.71466 * z],
        (x, y, z) => [0.16 + 0.320563 * x - 0.159478 * y + 0.726215 * z, -0.01 - 0.230428 * x - 0.969243 * y - 0.067228 * z, -0.06 + 0.918772 * x - 0.187444 * y - 0.27024 * z],
        (x, y, z) => [0.08 - 0.452233 * x + 0.357665 * y - 0.635479 * z, -0.15 + 0.886978 * x + 0.276457 * y - 0.287716 * z, -0.02 + 0.09357 * x - 0.891991 * y - 0.343983 * z],
        (x, y, z) => [-0.08 - 0.817043 * x - 0.357807 * y - 0.351651 * z, 0.15 - 0.369796 * x - 0.276436 * y + 0.689918 * z, 0.02 - 0.442371 * x + 0.89194 * y + 0.072756 * z],
        (x, y, z) => [-0.16 + 0.919044 * x - 0.202906 * y - 0.262824 * z, -0.04 + 0.245361 * x + 0.965467 * y + 0.068126 * z, -0.05 + 0.308475 * x - 0.163412 * y + 0.728849 * z],
        (x, y, z) => [0.16 - 0.337953 * x + 0.202742 * y + 0.71483 * z, 0.04 + 0.087524 * x - 0.965521 * y + 0.19069 * z, 0.05 + 0.937084 * x + 0.163297 * y + 0.239988 * z],
        (x, y, z) => [-0.03 + 0.15042 * x + 0.828532 * y + 0.419501 * z, -0.009962 * x + 0.546809 * y - 0.651154 * z, 0.17 - 0.988572 * x + 0.120558 * y + 0.070393 * z],
        (x, y, z) => [0.03 + 0.539182 * x - 0.828683 * y + 0.116842 * z, -0.837338 * x - 0.546596 * y - 0.007649 * z, -0.17 + 0.090263 * x - 0.120487 * y - 0.768913 * z],
        (x, y, z) => [-0.08 + 0.445318 * x - 0.190496 * y - 0.680457 * z, -0.12 + 0.665878 * x + 0.72368 * y + 0.14106 * z, -0.1 + 0.59858 * x - 0.663323 * y + 0.349312 * z],
        (x, y, z) => [0.08 - 0.874838 * x + 0.190426 * y + 0.346435 * z, 0.12 + 0.181511 * x - 0.723644 * y + 0.517905 * z, 0.1 + 0.449123 * x + 0.663383 * y + 0.465505 * z],
        (x, y, z) => [-0.13 + 0.757343 * x + 0.454698 * y + 0.364545 * z, 0.03 - 0.202032 * x + 0.845683 * y - 0.384197 * z, 0.11 - 0.620978 * x + 0.27941 * y + 0.569595 * z],
        (x, y, z) => [0.13 + 0.468652 * x - 0.454949 * y + 0.588951 * z, -0.03 - 0.493914 * x - 0.845631 * y - 0.157405 * z, -0.11 + 0.732403 * x - 0.279158 * y - 0.483009 * z],
        (x, y, z) => [0.09 - 0.531353 * x + 0.805227 * y - 0.204711 * z, -0.11 + 0.619999 * x + 0.157914 * y - 0.597759 * z, 0.1 - 0.577292 * x - 0.571553 * y - 0.45356 * z],
        (x, y, z) => [-0.09 - 0.263462 * x - 0.805111 * y - 0.41331 * z, 0.11 - 0.768538 * x - 0.157758 * y + 0.482261 * z, -0.1 - 0.583041 * x + 0.571759 * y - 0.448929 * z]
      ]
    }
  ];
  function sanitizeModel(m) {
    if (!m || m.id == null || !Array.isArray(m.links)) return null;
    const links = [];
    for (const l of m.links) {
      if (!l || !Array.isArray(l.points)) continue;
      const points = [];
      for (const p of l.points) {
        if (!Array.isArray(p) || p.length < 3) continue;
        const x = Number(p[0]), y = Number(p[1]), z = Number(p[2]);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
        points.push([x, y, z]);
      }
      if (points.length >= 2) {
        links.push({ points, scale: Number.isFinite(l.scale) && l.scale > 0 ? l.scale : 1, closed: Boolean(l.closed) });
      }
    }
    if (!links.length) return null;
    return Object.assign({}, m, { links, custom: true });
  }
  let customModels = [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) customModels = (JSON.parse(raw) || []).map(sanitizeModel).filter(Boolean);
  } catch (_) {}
  function saveCustom() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(customModels)); } catch (_) {}
  }
  function getAll() {
    const builtins = BUILTIN_MODELS.map((m) => ({
      id: m.id,
      name: m.name,
      title: m.title,
      short: m.short,
      src: m.src,
      description: m.description,
      builtin: true
    }));
    return [...builtins, ...customModels.map((m) => Object.assign({}, m, { custom: true }))];
  }
  function getById(id) {
    const key = String(id);
    return BUILTIN_MODELS.find((m) => String(m.id) === key) ||
      customModels.find((m) => String(m.id) === key) || null;
  }
  function isCustom(id) {
    const key = String(id);
    return customModels.some((m) => String(m.id) === key);
  }
  const NUM_RE = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  function extractNumbers(line) {
    // Вариант с десятичной запятой и разделителем ';' — "1,5; -2,3; 4,0"
    if (line.indexOf(';') >= 0 && /,\d/.test(line) && !/\.\d/.test(line)) {
      const parts = line.split(';')
        .map((s) => s.replace(/[(){}\[\]\s]/g, '').replace(',', '.'))
        .filter((s) => s !== '');
      const vals = parts.map(Number);
      if (vals.length >= 3 && vals.every(Number.isFinite)) return vals;
    }
    const m = line.match(NUM_RE);
    return m ? m.map(Number) : [];
  }
  function parseTxtModel(content, fileName) {
    const text = String(content || '').replace(/^\uFEFF/, '');
    const points = [];
    const pushTriple = (a, b, c) => {
      if (points.length >= MAX_TXT_POINTS) return;
      const prev = points[points.length - 1];
      if (prev && prev[0] === a && prev[1] === b && prev[2] === c) return;
      points.push([a, b, c]);
    };
    for (const raw of text.split(/\r?\n/)) {
      // отрезаем комментарии и пропускаем строки с формулами/заголовками
      const line = raw.replace(/\/\/.*$/, '').replace(/#.*$/, '').trim();
      if (!line || line.indexOf('=') >= 0) continue;
      const probe = line.replace(/[eE][+-]?\d+/g, '');
      if (/[^\d\s.,;:()\[\]+\-]/.test(probe)) continue;
      const nums = extractNumbers(line);
      if (nums.length < 3) continue;
      if (nums.length % 3 === 0) {
        for (let i = 0; i + 2 < nums.length; i += 3) pushTriple(nums[i], nums[i + 1], nums[i + 2]);
      } else {
        pushTriple(nums[0], nums[1], nums[2]);
      }
    }
    // Запасной вариант: сплошной поток чисел во всём файле
    if (points.length < 2) {
      points.length = 0;
      const all = text.match(NUM_RE) || [];
      for (let i = 0; i + 2 < all.length && points.length < MAX_TXT_POINTS; i += 3) {
        pushTriple(Number(all[i]), Number(all[i + 1]), Number(all[i + 2]));
      }
    }
    const cleanName = String(fileName || 'model.txt').replace(/\.txt$/i, '').trim() || 'Модель .txt';
    return {
      id: `txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      title: fileName || cleanName,
      short: 'TXT',
      src: fileName || 'model.txt',
      description: `Импортированная модель из .txt · ${points.length} точек.`,
      custom: true,
      pointCount: points.length,
      links: points.length >= 2 ? [{ points, scale: 1 }] : []
    };
  }
  function importTxt(content, fileName) {
    const model = parseTxtModel(content, fileName);
    if (!model.links.length) {
      return { error: 'В файле не найдено координат. Формат: три числа X Y Z на строку.' };
    }
    customModels.push(model);
    saveCustom();
    return model;
  }
  function removeCustom(id) {
    const key = String(id);
    const before = customModels.length;
    customModels = customModels.filter((m) => String(m.id) !== key);
    if (customModels.length !== before) saveCustom();
    return customModels.length !== before;
  }
  function restoreCustom(model) {
    const clean = sanitizeModel(model);
    if (!clean || getById(clean.id)) return false;
    customModels.push(clean);
    saveCustom();
    return true;
  }
  function clearCustom() {
    customModels = [];
    saveCustom();
  }
  function buildGeometry(id, samples) {
    const m = getById(id);
    if (!m) return { links: [] };
    if (Array.isArray(m.branches)) {
      const n = m.branches.length;
      const s = samples || (n > 12 ? 96 : n > 4 ? 144 : 180);
      const scales = Array.isArray(m.scales) ? m.scales : null;
      const links = m.branches.map((fn, i) => ({
        points: sampleBranch(fn, s),
        scale: scales && Number.isFinite(scales[i]) ? scales[i] : 1
      }));
      return { links };
    }
    return { links: Array.isArray(m.links) ? m.links : [] };
  }
  const api = { getAll, getById, isCustom, importTxt, removeCustom, restoreCustom, clearCustom, buildGeometry };
  App.modelsLib = api;
  window.ModelsLibrary = api;
})();