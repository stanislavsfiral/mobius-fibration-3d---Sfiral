(() => {
  const App = window.SfiralApp = window.SfiralApp || {};
  const ROOT_CFG = App.CONFIG || {};
  const CFG = ROOT_CFG.SFIRAL || {};
  const PRESETS = ROOT_CFG.SFIRAL_PRESETS || {};
  const CAM_CFG = ROOT_CFG.CAMERA || { TARGET_RADIUS: 3.2 };
  const CFG_COLORS = CFG.COLORS || {};
  const PI = Math.PI;
  const HALF_PI = PI * 0.5;
  const PI_SQ_8 = (PI * PI) / 8;
  const CUT_RAMP = 0.12;
  const S_ZONE_END = 0.20;
  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }
  function rgbToHex(rgb) {
    const ch = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
    return `#${ch(rgb[0])}${ch(rgb[1])}${ch(rgb[2])}`;
  }
  function hexToRgb(hex) {
    if (typeof hex !== 'string') return null;
    const clean = hex.trim().replace(/^#/, '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16)
    ];
  }
  function makeDefaultColors() {
    return {
      leftCoil: (CFG_COLORS.leftCoil || [255, 176, 32]).slice(),
      sZone: (CFG_COLORS.sZone || [158, 240, 26]).slice(),
      rightCoil: (CFG_COLORS.rightCoil || [22, 179, 198]).slice(),
      duplexRed: (CFG_COLORS.duplexRed || [222, 34, 34]).slice(),
      duplexBlue: (CFG_COLORS.duplexBlue || [24, 114, 224]).slice(),
      duplexEdge: (CFG_COLORS.duplexEdge || [188, 198, 212]).slice()
    };
  }
  function makeBaseParams() {
    return Object.assign({
      c1: 0,
      c2: 0,
      cutGap: 1.0,
      R0: 1.0,
      lambda: 1.0,
      kz: 0.04,
      Rb: 1.0,
      omega0Mul: 0,
      diracTurns: 1,
      diracPhase: 0,
      diracRigidity: 1,
      twistMode: 0,
      twistZone: 0,
      twistProfile: 0,
      twistWidth: 0.45,
      colorMode: 0,
      sFlip: 0,
      sFlipAlt: 0,
      meshDensity: 2
    }, CFG.BASE_PARAMS || {});
  }
  const state = {
    presetId: 1,
    libraryId: '',
    libraryName: '',
    libraryTag: '',
    key: 'classic',
    params: makeBaseParams(),
    colors: makeDefaultColors(),
    playing: false,
    showCurvature: false,
    normScale: 1,
    maxKappa: 0,
    minKappa: 0,
    diracDir: 1,
    diracHold: 0,
    topo: { tw: 0, twLeft: 0, twRight: 0, wr: 0, wrLeft: 0, wrRight: 0, lk: 0 }
  };
  let geometry = {
    ribbons: [],
    allPoints: [],
    markers: {},
    maxKappa: 0,
    minKappa: 0,
    key: 'classic',
    showCurvature: false,
    colorMode: 0,
    isCut: false
  };
  function getModelsLib() {
    if (App.modelsLib) return App.modelsLib;
    if (window.ModelsLibrary) return window.ModelsLibrary;
    if (window.App && window.App.modelsLib) return window.App.modelsLib;
    return null;
  }
  function quintic(t) {
    const u = clamp(t, 0, 1);
    return u * u * u * (10 + u * (-15 + 6 * u));
  }
  function normVec(x, y, z) {
    const l = Math.hypot(x, y, z);
    if (l < 1e-10) return { x: 0, y: 0, z: 1 };
    return { x: x / l, y: y / l, z: z / l };
  }
  function cross(ax, ay, az, bx, by, bz) {
    return {
      x: ay * bz - az * by,
      y: az * bx - ax * bz,
      z: ax * by - ay * bx
    };
  }
  function rotateAroundAxis(v, ax, ay, az, ang) {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const dot = ax * v.x + ay * v.y + az * v.z;
    const kxv = cross(ax, ay, az, v.x, v.y, v.z);
    const omc = 1 - c;
    return {
      x: v.x * c + kxv.x * s + ax * dot * omc,
      y: v.y * c + kxv.y * s + ay * dot * omc,
      z: v.z * c + kxv.z * s + az * dot * omc
    };
  }
  function rotY(P, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return { x: P.x * c + P.z * s, y: P.y, z: -P.x * s + P.z * c };
  }
  function twistStation(st, phi) {
    if (Math.abs(phi) < 1e-7) return;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const nx = c * st.nx + s * st.bx;
    const ny = c * st.ny + s * st.by;
    const nz = c * st.nz + s * st.bz;
    const bx = -s * st.nx + c * st.bx;
    const by = -s * st.ny + c * st.by;
    const bz = -s * st.nz + c * st.bz;
    st.nx = nx; st.ny = ny; st.nz = nz;
    st.bx = bx; st.by = by; st.bz = bz;
  }
  function buildTwistTable(zone, width, profile) {
    const z = clamp(Math.round(Number(zone) || 0), 0, 2);
    const w = clamp(width != null ? Number(width) : 0.45, 0.15, 1.0);
    const prof = Number(profile) === 1 ? 1 : 0;
    if (z === 2) {
      const delta = 0.05;
      return { zone: 2, lut: null, delta, normD: Math.hypot(1, delta) - delta };
    }
    const M = 256;
    const dt = 1 / M;
    const g = new Float64Array(M + 1);
    for (let i = 0; i <= M; i++) {
      const t = i * dt;
      let val = 0;
      if (z === 0) {
        if (prof === 1) {
          val = t < w ? (1 - quintic(t / w)) : 0;
        } else {
          const sigma = 0.36 * w;
          const invS2 = 1 / (sigma * sigma);
          const raw = Math.exp(-t * t * invS2);
          const minRaw = Math.exp(-invS2);
          val = clamp((raw - minRaw) / (1 - minRaw), 0, 1);
        }
      } else {
        if (t <= S_ZONE_END) {
          val = 0;
        } else if (prof === 1) {
          const t0 = clamp(1 - 0.80 * w, S_ZONE_END, 0.90);
          if (t <= t0) {
            val = 0;
          } else {
            const ramp = Math.max(0.05, 0.22 * (1 - t0));
            val = quintic(clamp((t - t0) / ramp, 0, 1));
          }
        } else {
          const tMid = 0.60;
          const hw = 0.40 * w;
          const d = Math.abs(t - tMid) / hw;
          val = d < 1 ? (1 - quintic(d)) : 0;
        }
      }
      g[i] = val;
    }
    const lut = new Float64Array(M + 1);
    lut[0] = 0;
    for (let i = 1; i <= M; i++) {
      lut[i] = lut[i - 1] + 0.5 * (g[i - 1] + g[i]) * dt;
    }
    const total = lut[M];
    if (total > 1e-12) {
      for (let i = 1; i <= M; i++) lut[i] /= total;
    } else {
      for (let i = 1; i <= M; i++) lut[i] = i * dt;
    }
    lut[M] = 1;
    const delta = z === 0 ? 0.06 : 0;
    const normD = delta > 0 ? (Math.hypot(1, delta) - delta) : 1;
    return { zone: z, lut, delta, normD };
  }
  function evalTwistF(table, s) {
    const a = clamp(Math.abs(s), 0, 1);
    let absF = a;
    if (table.lut) {
      const M = table.lut.length - 1;
      const pos = a * M;
      const i0 = Math.floor(pos);
      const i1 = i0 < M ? i0 + 1 : M;
      const frac = pos - i0;
      absF = table.lut[i0] * (1 - frac) + table.lut[i1] * frac;
    }
    return s < 0 ? -absF : absF;
  }
  function evalTwistE(table, s) {
    const absF = Math.abs(evalTwistF(table, s));
    if (table.delta <= 0) return absF;
    return (Math.hypot(absF, table.delta) - table.delta) / table.normD;
  }
  function computeTwistAndWrithe(stations, closed) {
    const n = stations.length;
    if (n < 4) return { tw: 0, twLeft: 0, twRight: 0, wr: 0, wrLeft: 0, wrRight: 0, lk: 0 };
    let twSum = 0, twLeftSum = 0, twRightSum = 0;
    const segCount = closed ? n : n - 1;
    for (let i = 0; i < segCount; i++) {
      const a = stations[i];
      const b = stations[(i + 1) % n];
      const dnx = b.nx - a.nx, dny = b.ny - a.ny, dnz = b.nz - a.nz;
      const bmx = 0.5 * (a.bx + b.bx), bmy = 0.5 * (a.by + b.by), bmz = 0.5 * (a.bz + b.bz);
      const dTwSin = dnx * bmx + dny * bmy + dnz * bmz;
      const dTwCos = 0.5 * (a.nx * b.nx + a.ny * b.ny + a.nz * b.nz + a.bx * b.bx + a.by * b.by + a.bz * b.bz);
      const dTw = Math.atan2(dTwSin, dTwCos);
      twSum += dTw;
      const sMid = 0.5 * (a.s + b.s);
      if (sMid < -1e-6) twLeftSum += dTw;
      else if (sMid > 1e-6) twRightSum += dTw;
      else { twLeftSum += 0.5 * dTw; twRightSum += 0.5 * dTw; }
    }
    const invTwoPi = 1 / (2 * PI);
    const tw = twSum * invTwoPi;
    const twLeft = twLeftSum * invTwoPi;
    const twRight = twRightSum * invTwoPi;
    const step = Math.max(1, Math.floor(n / 72));
    const idx = [];
    for (let i = 0; i < n; i += step) idx.push(i);
    if (!closed && idx[idx.length - 1] !== n - 1) idx.push(n - 1);
    const m = idx.length;
    const segs = [];
    const segMax = closed ? m : m - 1;
    for (let i = 0; i < segMax; i++) {
      const p0 = stations[idx[i]];
      const p1 = stations[idx[(i + 1) % m]];
      segs.push({
        x: 0.5 * (p0.x + p1.x), y: 0.5 * (p0.y + p1.y), z: 0.5 * (p0.z + p1.z),
        dx: p1.x - p0.x, dy: p1.y - p0.y, dz: p1.z - p0.z,
        s: 0.5 * (p0.s + p1.s)
      });
    }
    let wrSum = 0, wrLeftSum = 0, wrRightSum = 0;
    const sc = segs.length;
    for (let i = 0; i < sc; i++) {
      const a = segs[i];
      for (let j = i + 1; j < sc; j++) {
        if (Math.abs(i - j) <= 1 || (closed && i === 0 && j === sc - 1)) continue;
        const b = segs[j];
        const rx = a.x - b.x, ry = a.y - b.y, rz = a.z - b.z;
        const r2 = rx * rx + ry * ry + rz * rz;
        if (r2 < 1e-6) continue;
        const r3 = r2 * Math.sqrt(r2);
        const cx = a.dy * b.dz - a.dz * b.dy;
        const cy = a.dz * b.dx - a.dx * b.dz;
        const cz = a.dx * b.dy - a.dy * b.dx;
        const contrib = (cx * rx + cy * ry + cz * rz) / r3;
        wrSum += contrib;
        if (a.s < 0 && b.s < 0) wrLeftSum += contrib;
        else if (a.s > 0 && b.s > 0) wrRightSum += contrib;
      }
    }
    const wr = wrSum * invTwoPi;
    const wrLeft = wrLeftSum * invTwoPi;
    const wrRight = wrRightSum * invTwoPi;
    return { tw, twLeft, twRight, wr, wrLeft, wrRight, lk: tw + wr };
  }
  function evalC2Base0(u, R0, omega0) {
    if (u <= 0.8) {
      const k = 2.5 * PI;
      const th = k * u;
      const ct = Math.cos(th), st = Math.sin(th);
      return {
        x: R0 * ct, y: R0 * st, z: 90 * (1 - u),
        dx: -R0 * k * st, dy: R0 * k * ct, dz: -90,
        ddx: -R0 * k * k * ct, ddy: -R0 * k * k * st, ddz: 0,
        alpha: omega0 * (u - 0.8)
      };
    }
    const p = 5 * (u - 0.8);
    const p2 = p * p, p3 = p2 * p, p4 = p3 * p, p5 = p4 * p;
    const q = 1 - p;
    const s5 = 10 * p3 - 15 * p4 + 6 * p5;
    const ds5 = 30 * p2 * q * q;
    const dds5 = 60 * p * (1 - 3 * p + 2 * p2);
    const h = p2 - 3 * p3 + 3 * p4 - p5;
    const dh = 2 * p - 9 * p2 + 12 * p3 - 5 * p4;
    const ddh = 2 - 18 * p + 36 * p2 - 20 * p3;
    const f = 1 - s5 - PI_SQ_8 * h;
    const df = -ds5 - PI_SQ_8 * dh;
    const ddf = -dds5 - PI_SQ_8 * ddh;
    const g = HALF_PI * (p - 2 * p3 + p4);
    const dg = HALF_PI * (1 - 6 * p2 + 4 * p3);
    const ddg = HALF_PI * (-12 * p + 12 * p2);
    const alpha = 0.2 * omega0 * p * q * q * q * (1 + 3 * p);
    return {
      x: R0 * f, y: R0 * g, z: 90 * (1 - u),
      dx: 5 * R0 * df, dy: 5 * R0 * dg, dz: -90,
      ddx: 25 * R0 * ddf, ddy: 25 * R0 * ddg, ddz: 0,
      alpha
    };
  }
  function evalC2Curve(s, prm) {
    const R0 = prm.R0, lam = prm.lambda, kz = prm.kz;
    const omega0 = (prm.omega0Mul || 0) * PI;
    if (s >= 0) {
      const b = evalC2Base0(1 - s, R0, omega0);
      return {
        x: lam * b.x, y: lam * b.y, z: lam * kz * b.z,
        vx: -lam * b.dx, vy: -lam * b.dy, vz: -lam * kz * b.dz,
        ax: lam * b.ddx, ay: lam * b.ddy, az: lam * kz * b.ddz,
        alpha: -b.alpha
      };
    }
    const b = evalC2Base0(1 + s, R0, omega0);
    return {
      x: -lam * b.x, y: -lam * b.y, z: -lam * kz * b.z,
      vx: -lam * b.dx, vy: -lam * b.dy, vz: -lam * kz * b.dz,
      ax: -lam * b.ddx, ay: -lam * b.ddy, az: -lam * kz * b.ddz,
      alpha: -b.alpha
    };
  }
  function computeDiscreteCurvature(pts, closed) {
    const n = pts.length;
    if (n < 3) return { min: 0, max: 0, vals: new Array(n).fill(0), norm: new Array(n).fill(0) };
    const vals = new Array(n);
    let minK = Infinity, maxK = 0;
    for (let i = 0; i < n; i++) {
      let iPrev = i - 1, iNext = i + 1;
      if (closed) { iPrev = (i - 1 + n) % n; iNext = (i + 1) % n; }
      else if (i === 0) { iPrev = 0; iNext = 2; }
      else if (i === n - 1) { iPrev = n - 3; iNext = n - 1; }
      const p0 = pts[iPrev], p1 = pts[i], p2 = pts[iNext];
      const v1x = p1.x - p0.x, v1y = p1.y - p0.y, v1z = p1.z - p0.z;
      const v2x = p2.x - p1.x, v2y = p2.y - p1.y, v2z = p2.z - p1.z;
      const v3x = p2.x - p0.x, v3y = p2.y - p0.y, v3z = p2.z - p0.z;
      const denom = Math.hypot(v1x, v1y, v1z) * Math.hypot(v2x, v2y, v2z) * Math.hypot(v3x, v3y, v3z);
      let k = 0;
      if (denom > 1e-10) {
        const cr = cross(v1x, v1y, v1z, v2x, v2y, v2z);
        k = (2 * Math.hypot(cr.x, cr.y, cr.z)) / denom;
      }
      vals[i] = k;
      if (k < minK) minK = k;
      if (k > maxK) maxK = k;
    }
    const norm = new Array(n);
    const span = maxK - minK;
    for (let i = 0; i < n; i++) norm[i] = span > 1e-9 ? Math.pow((vals[i] - minK) / span, 0.72) : 0;
    return { min: Number.isFinite(minK) ? minK : 0, max: maxK, vals, norm };
  }
  function buildOpenBishopFrames(pts, omega0) {
    const n = pts.length;
    const tangents = new Array(n);
    for (let i = 0; i < n; i++) {
      const pm = i === 0 ? pts[0] : pts[i - 1];
      const pp = i === n - 1 ? pts[n - 1] : pts[i + 1];
      tangents[i] = normVec(pp.x - pm.x, pp.y - pm.y, pp.z - pm.z);
    }
    const T0 = tangents[0];
    const xyLen = Math.hypot(T0.x, T0.y);
    const N0 = xyLen >= 1e-5 ? normVec(-T0.y / xyLen, T0.x / xyLen, 0) : { x: 0, y: 1, z: 0 };
    const rawN = new Array(n);
    rawN[0] = N0;
    for (let i = 1; i < n; i++) {
      const prevT = tangents[i - 1], curT = tangents[i], prevN = rawN[i - 1];
      const axis = cross(prevT.x, prevT.y, prevT.z, curT.x, curT.y, curT.z);
      const axisLen = Math.hypot(axis.x, axis.y, axis.z);
      if (axisLen < 1e-7) rawN[i] = { x: prevN.x, y: prevN.y, z: prevN.z };
      else {
        const dot = clamp(prevT.x * curT.x + prevT.y * curT.y + prevT.z * curT.z, -1, 1);
        rawN[i] = rotateAroundAxis(prevN, axis.x / axisLen, axis.y / axisLen, axis.z / axisLen, Math.acos(dot));
      }
    }
    const frames = new Array(n);
    for (let i = 0; i < n; i++) {
      const u = n > 1 ? i / (n - 1) : 0;
      const T = tangents[i], N = rawN[i];
      const B = cross(T.x, T.y, T.z, N.x, N.y, N.z);
      const twist = omega0 * (u - 0.5);
      const ct = Math.cos(twist), st = Math.sin(twist);
      frames[i] = {
        tx: T.x, ty: T.y, tz: T.z,
        nx: ct * N.x + st * B.x, ny: ct * N.y + st * B.y, nz: ct * N.z + st * B.z,
        bx: -st * N.x + ct * B.x, by: -st * N.y + ct * B.y, bz: -st * N.z + ct * B.z
      };
    }
    return frames;
  }
  function buildClosedBishopFrames(pts, omega0) {
    const n = pts.length;
    const tangents = new Array(n);
    for (let i = 0; i < n; i++) {
      const pm = pts[(i - 1 + n) % n], pp = pts[(i + 1) % n];
      tangents[i] = normVec(pp.x - pm.x, pp.y - pm.y, pp.z - pm.z);
    }
    const T0 = tangents[0];
    const ref = Math.abs(T0.z) < 0.85 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
    const rawN0 = cross(ref.x, ref.y, ref.z, T0.x, T0.y, T0.z);
    const N0 = normVec(rawN0.x, rawN0.y, rawN0.z);
    const rawN = new Array(n);
    rawN[0] = N0;
    for (let i = 1; i < n; i++) {
      const prevT = tangents[i - 1], curT = tangents[i], prevN = rawN[i - 1];
      const axis = cross(prevT.x, prevT.y, prevT.z, curT.x, curT.y, curT.z);
      const axisLen = Math.hypot(axis.x, axis.y, axis.z);
      if (axisLen < 1e-7) rawN[i] = { x: prevN.x, y: prevN.y, z: prevN.z };
      else {
        const dot = clamp(prevT.x * curT.x + prevT.y * curT.y + prevT.z * curT.z, -1, 1);
        rawN[i] = rotateAroundAxis(prevN, axis.x / axisLen, axis.y / axisLen, axis.z / axisLen, Math.acos(dot));
      }
    }
    const lastT = tangents[n - 1], lastN = rawN[n - 1];
    const closeAxis = cross(lastT.x, lastT.y, lastT.z, T0.x, T0.y, T0.z);
    const closeLen = Math.hypot(closeAxis.x, closeAxis.y, closeAxis.z);
    let endN = lastN;
    if (closeLen >= 1e-7) {
      const dot = clamp(lastT.x * T0.x + lastT.y * T0.y + lastT.z * T0.z, -1, 1);
      endN = rotateAroundAxis(lastN, closeAxis.x / closeLen, closeAxis.y / closeLen, closeAxis.z / closeLen, Math.acos(dot));
    }
    const cr = cross(endN.x, endN.y, endN.z, N0.x, N0.y, N0.z);
    const holonomy = Math.atan2(cr.x * T0.x + cr.y * T0.y + cr.z * T0.z, endN.x * N0.x + endN.y * N0.y + endN.z * N0.z);
    const frames = new Array(n);
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const T = tangents[i], N = rawN[i];
      const B = cross(T.x, T.y, T.z, N.x, N.y, N.z);
      const twist = holonomy * u + omega0 * 0.4 * Math.sin(2 * PI * u);
      const ct = Math.cos(twist), st = Math.sin(twist);
      frames[i] = {
        tx: T.x, ty: T.y, tz: T.z,
        nx: ct * N.x + st * B.x, ny: ct * N.y + st * B.y, nz: ct * N.z + st * B.z,
        bx: -st * N.x + ct * B.x, by: -st * N.y + ct * B.y, bz: -st * N.z + ct * B.z
      };
    }
    return frames;
  }
  function buildStationsFromCenterline(pts, sVals, closed, omega0, halfW) {
    const n = pts.length;
    const frames = closed ? buildClosedBishopFrames(pts, omega0) : buildOpenBishopFrames(pts, omega0);
    const curv = computeDiscreteCurvature(pts, closed);
    const stations = new Array(n);
    for (let i = 0; i < n; i++) {
      const p = pts[i], fr = frames[i];
      stations[i] = {
        x: p.x, y: p.y, z: p.z,
        nx: fr.nx, ny: fr.ny, nz: fr.nz,
        bx: fr.bx, by: fr.by, bz: fr.bz,
        u: closed ? i / n : (n > 1 ? i / (n - 1) : 0),
        s: sVals[i], k: curv.vals[i], kNorm: curv.norm[i], halfW
      };
    }
    return { stations, minK: curv.min, maxK: curv.max };
  }
  function applySFlipToStations(stations, sFlipOn, sFlipAlt, linkCount, perLink, linkIndex) {
    if (!sFlipOn) return;
    const n = stations.length;
    if (linkCount <= 1) {
      for (let i = 0; i < n; i++) {
        const t = clamp((stations[i].s + 0.22) / 0.44, 0, 1);
        twistStation(stations[i], PI * quintic(t));
      }
      return;
    }
    for (let i = 0; i < n; i++) {
      const li = linkIndex != null ? linkIndex : Math.min(linkCount - 1, Math.floor(i / perLink));
      const localF = linkIndex != null ? (i / perLink) : ((i - li * perLink) / perLink);
      const sign = (sFlipAlt && (li % 2 === 1)) ? -1 : 1;
      const t = clamp((localF - 0.38) / 0.24, 0, 1);
      const acc = sFlipAlt ? ((li % 2 === 1) ? PI : 0) : (li * PI);
      twistStation(stations[i], acc + sign * PI * quintic(t));
    }
  }
  function applyDiracTwistToStations(stations, basePts, sVals, prm, closed, linkCount, perLink, linkIndex) {
    const baseFrames = closed ? buildClosedBishopFrames(basePts, 0) : buildOpenBishopFrames(basePts, 0);
    const curv = computeDiscreteCurvature(basePts, closed);
    const twistMode = prm.twistMode != null ? Number(prm.twistMode) : 0;
    const isMirror = twistMode === 1 || twistMode === 3;
    const twistSign = (twistMode === 2 || twistMode === 3) ? -1 : 1;
    const twistTable = buildTwistTable(
      prm.twistZone != null ? Number(prm.twistZone) : 0,
      prm.twistWidth,
      prm.twistProfile
    );
    const turnMag = Math.abs(prm.diracTurns || 0);
    const tau = clamp(prm.diracPhase || 0, 0, 1);
    const { evenTurns, remTurns } = splitDiracTurns(turnMag);
    const effectiveMag = evenTurns * (1 - tau) + remTurns;
    const steps = closed ? basePts.length : basePts.length - 1;
    for (let i = 0; i < basePts.length; i++) {
      const u = closed ? i / basePts.length : (steps > 0 ? i / steps : 0);
      const s = sVals[i];
      const fr = baseFrames[i];
      const li = linkIndex != null ? linkIndex : Math.min(linkCount - 1, Math.floor(i / perLink));
      const localS = linkIndex != null ? s : (-1 + 2 * ((i - li * perLink) / perLink));
      let phi = 0;
      if (isMirror) {
        const envE = evalTwistE(twistTable, s);
        if (linkCount > 1) {
          const linkSign = (li % 2 === 1) ? -1 : 1;
          phi = -2 * PI * effectiveMag * twistSign * linkSign * (1 - envE);
        } else {
          phi = 2 * PI * effectiveMag * twistSign * envE;
        }
      } else {
        let uEff = u;
        if (twistTable.zone !== 2) {
          if (linkCount > 1) {
            uEff = (li + 0.5 * (1 + evalTwistF(twistTable, localS))) / linkCount;
          } else {
            uEff = 0.5 * (1 + evalTwistF(twistTable, s));
          }
        }
        phi = 2 * PI * effectiveMag * twistSign * (uEff - 0.5);
      }
      const st = stations[i];
      st.nx = fr.nx; st.ny = fr.ny; st.nz = fr.nz;
      st.bx = fr.bx; st.by = fr.by; st.bz = fr.bz;
      st.u = u; st.s = s; st.k = curv.vals[i]; st.kNorm = curv.norm[i];
      twistStation(st, phi);
    }
    applySFlipToStations(stations, Number(prm.sFlip) === 1, Number(prm.sFlipAlt) === 1, linkCount, perLink, linkIndex);
    return { minK: curv.min, maxK: curv.max };
  }
  function buildOpenC2Stations(steps, prm, halfW) {
    const stations = new Array(steps + 1);
    let minK = Infinity, maxK = 0;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, s = -1 + 2 * u;
      const ev = evalC2Curve(s, prm);
      const speed = Math.hypot(ev.vx, ev.vy, ev.vz) || 1e-8;
      const Tx = ev.vx / speed, Ty = ev.vy / speed, Tz = ev.vz / speed;
      const xyLen = Math.hypot(Tx, Ty);
      const U1 = xyLen < 1e-6 ? { x: 1, y: 0, z: 0 } : { x: -Ty / xyLen, y: Tx / xyLen, z: 0 };
      const U2 = cross(Tx, Ty, Tz, U1.x, U1.y, U1.z);
      const va = cross(ev.vx, ev.vy, ev.vz, ev.ax, ev.ay, ev.az);
      const kappa = Math.hypot(va.x, va.y, va.z) / (speed * speed * speed);
      if (kappa < minK) minK = kappa;
      if (kappa > maxK) maxK = kappa;
      const ca = Math.cos(ev.alpha), sa = Math.sin(ev.alpha);
      const nx = ca * U1.x + sa * U2.x, ny = ca * U1.y + sa * U2.y, nz = ca * U1.z + sa * U2.z;
      const bVec = cross(Tx, Ty, Tz, nx, ny, nz);
      stations[i] = { x: ev.x, y: ev.y, z: ev.z, nx, ny, nz, bx: bVec.x, by: bVec.y, bz: bVec.z, u, s, k: kappa, kNorm: 0, halfW };
    }
    const span = maxK - minK;
    for (let i = 0; i <= steps; i++) stations[i].kNorm = span > 1e-10 ? (stations[i].k - minK) / span : 0;
    return { stations, minK: Number.isFinite(minK) ? minK : 0, maxK };
  }
  function evalCutOpen(u, c, closed) {
    if (c <= 0.0001) return 0;
    if (c >= 0.9999) return 1;
    const lead = c * (1 + CUT_RAMP);
    if (!closed) return u >= lead ? 0 : quintic(clamp((lead - u) / CUT_RAMP, 0, 1));
    if (u >= lead) return 0;
    const tipFade = quintic(clamp((lead - u) / CUT_RAMP, 0, 1));
    const wrapEndOpen = lead > 1 ? quintic(clamp((lead - 1) / CUT_RAMP, 0, 1)) : 0;
    return tipFade * Math.max(wrapEndOpen, quintic(clamp(u / CUT_RAMP, 0, 1)));
  }
  function getDensity() {
    return clamp(Math.round(Number(state.params.meshDensity) || 2), 1, 3);
  }
  function makeRibbonFromStations(stations, closed, prm, role, color, alpha, allPoints, forceHighWidth = false) {
    const nSt = stations.length;
    const c1 = clamp(prm.c1 || 0, 0, 1);
    const c2 = clamp(prm.c2 || 0, 0, 1);
    const c2A = clamp(c2 * 2, 0, 1);
    const c2B = clamp((c2 - 0.5) * 2, 0, 1);
    const gap = prm.cutGap != null ? prm.cutGap : 1.0;
    const dens = getDensity();
    const highWidthSubdiv = dens >= 2 && (nSt <= 650 || Boolean(forceHighWidth) || dens >= 3);
    const pts = new Array(nSt * 8);
    const cutStates = new Array(nSt);
    for (let i = 0; i < nSt; i++) {
      const st = stations[i];
      const o1 = evalCutOpen(st.u, c1, closed);
      const o2A = evalCutOpen(st.u, c2A, closed);
      const o2B = evalCutOpen(st.u, c2B, closed);
      cutStates[i] = { o1, o2A, o2B };
      const bw = st.halfW * 0.5;
      const g1 = 0.70 * bw * gap, g2 = 0.35 * bw * gap;
      const b1 = 0.40 * bw * gap, b2 = 0.20 * bw * gap;
      const d0 = -(g1 * o1 + g2 * o2A * (2 - o1));
      const d1 = -(g1 * o1 - g2 * o2A * o1);
      const d2 = (g1 * o1 - g2 * o2B * o1);
      const d3 = (g1 * o1 + g2 * o2B * (2 - o1));
      const l0 = -(b1 * o1 + b2 * o2A * (2 - o1));
      const l1 = -(b1 * o1 - b2 * o2A * o1);
      const l2 = (b1 * o1 - b2 * o2B * o1);
      const l3 = (b1 * o1 + b2 * o2B * (2 - o1));
      const bands = [[-2 * bw + d0, -bw + d0, l0], [-bw + d1, d1, l1], [d2, bw + d2, l2], [bw + d3, 2 * bw + d3, l3]];
      const off = i * 8;
      for (let b = 0; b < 4; b++) {
        const [vL, vR, lift] = bands[b];
        const pL = { x: st.x + vL * st.nx + lift * st.bx, y: st.y + vL * st.ny + lift * st.by, z: st.z + vL * st.nz + lift * st.bz, sx: 0, sy: 0, sz: 0 };
        const pR = { x: st.x + vR * st.nx + lift * st.bx, y: st.y + vR * st.ny + lift * st.by, z: st.z + vR * st.nz + lift * st.bz, sx: 0, sy: 0, sz: 0 };
        pts[off + b * 2] = pL;
        pts[off + b * 2 + 1] = pR;
        allPoints.push(pL, pR);
      }
    }
    const quads = [], edges = [];
    const segCount = closed ? nSt : nSt - 1;
    for (let i = 0; i < segCount; i++) {
      const iNext = (i + 1) % nSt;
      const aOff = i * 8, bOff = iNext * 8;
      const sA = stations[i], sB = stations[iNext];
      const sMid = closed ? sA.s : (sA.s + sB.s) * 0.5;
      const kNorm = (sA.kNorm + sB.kNorm) * 0.5;
      const csA = cutStates[i], csB = cutStates[iNext];
      const o1Max = Math.max(csA.o1, csB.o1), o2AMax = Math.max(csA.o2A, csB.o2A), o2BMax = Math.max(csA.o2B, csB.o2B);
      const split1 = o1Max > 0.002, split2A = o2AMax > 0.002, split2B = o2BMax > 0.002;
      if (split2A) quads.push({ a: aOff + 0, b: bOff + 0, c: bOff + 1, d: aOff + 1, s: sMid, kNorm, band: 0, open: o2AMax });
      if (split2B) quads.push({ a: aOff + 6, b: bOff + 6, c: bOff + 7, d: aOff + 7, s: sMid, kNorm, band: 3, open: o2BMax });
      if (split1) {
        quads.push({ a: aOff + (split2A ? 2 : 0), b: bOff + (split2A ? 2 : 0), c: bOff + 3, d: aOff + 3, s: sMid, kNorm, band: split2A ? 1 : 0.5, open: o1Max });
        quads.push({ a: aOff + 4, b: bOff + 4, c: bOff + (split2B ? 5 : 7), d: aOff + (split2B ? 5 : 7), s: sMid, kNorm, band: split2B ? 2 : 2.5, open: o1Max });
      } else if (!split2A && !split2B) {
        if (highWidthSubdiv) {
          for (let k = 0; k < 4; k++) quads.push({ a: aOff + k * 2, b: bOff + k * 2, c: bOff + k * 2 + 1, d: aOff + k * 2 + 1, s: sMid, kNorm, band: -1, open: 0 });
        } else {
          quads.push({ a: aOff + 0, b: bOff + 0, c: bOff + 3, d: aOff + 3, s: sMid, kNorm, band: -1, open: 0 });
          quads.push({ a: aOff + 4, b: bOff + 4, c: bOff + 7, d: aOff + 7, s: sMid, kNorm, band: -1, open: 0 });
        }
      } else {
        quads.push({ a: aOff + (split2A ? 2 : 0), b: bOff + (split2A ? 2 : 0), c: bOff + (split2B ? 5 : 7), d: aOff + (split2B ? 5 : 7), s: sMid, kNorm, band: -1, open: 0 });
      }
      edges.push({ a: aOff + 0, b: bOff + 0, kind: 'outer' }, { a: aOff + 7, b: bOff + 7, kind: 'outer' });
      if (split1) edges.push({ a: aOff + 3, b: bOff + 3, kind: 'cut1' }, { a: aOff + 4, b: bOff + 4, kind: 'cut1' });
      else edges.push({ a: aOff + 3, b: bOff + 3, kind: 'guide' });
      if (split2A) edges.push({ a: aOff + 1, b: bOff + 1, kind: 'cut2' }, { a: aOff + 2, b: bOff + 2, kind: 'cut2' });
      if (split2B) edges.push({ a: aOff + 5, b: bOff + 5, kind: 'cut2' }, { a: aOff + 6, b: bOff + 6, kind: 'cut2' });
    }
    let cutC1 = null, cutC2 = null;
    if (c1 > 0.002 && c1 < 0.998) cutC1 = pts[clamp(Math.floor(Math.min(0.999, c1 * (1 + CUT_RAMP)) * (nSt - 1)), 0, nSt - 1) * 8 + 3];
    if (c2 > 0.002 && c2 < 0.998) {
      const isSecond = c2 >= 0.5;
      const localC = isSecond ? (c2 - 0.5) * 2 : c2 * 2;
      cutC2 = pts[clamp(Math.floor(Math.min(0.999, localC * (1 + CUT_RAMP)) * (nSt - 1)), 0, nSt - 1) * 8 + (isSecond ? 5 : 1)];
    }
    return {
      role, color, alpha, closed, pts, quads, edges, cutC1, cutC2,
      centerStart: pts[3], centerMid: pts[(nSt >> 1) * 8 + 3], centerEnd: pts[(nSt - 1) * 8 + 3]
    };
  }
  function normalizeGeometry(allPoints, refitScale) {
    const n = allPoints.length;
    if (n === 0) return;
    if (refitScale || !Number.isFinite(state.normScale) || state.normScale <= 0) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let i = 0; i < n; i++) {
        const p = allPoints[i];
        if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
        if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
      }
      const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
      let maxRSq = 0;
      for (let i = 0; i < n; i++) {
        const p = allPoints[i];
        const rSq = (p.x - cx) ** 2 + (p.y - cy) ** 2 + (p.z - cz) ** 2;
        if (rSq > maxRSq) maxRSq = rSq;
      }
      state.normScale = CAM_CFG.TARGET_RADIUS / (Math.sqrt(maxRSq) || 1);
    }
    const sc = state.normScale;
    for (let i = 0; i < n; i++) { allPoints[i].x *= sc; allPoints[i].y *= sc; allPoints[i].z *= sc; }
  }
  function splitDiracTurns(turns) {
    const absN = Math.abs(turns), sign = turns < 0 ? -1 : 1;
    const pairCount = (Math.abs((absN % 2) - 1.5) < 0.01) ? Math.round(absN / 2) : Math.floor(absN / 2);
    const evenTurns = sign * 2 * pairCount;
    return { evenTurns, remTurns: turns - evenTurns };
  }
  function buildChainCenterline(count, prm, dens) {
    const curvePrm = { R0: prm.R0, lambda: prm.lambda, kz: prm.kz, omega0Mul: 0 };
    const perLink = (count === 2 ? 120 : 96) * dens;
    const zUnit = 90 * prm.kz * prm.lambda;
    const pts = [], sVals = [], sNodeIndices = [];
    for (let m = 0; m < count; m++) {
      const zOff = (2 * m - (count - 1)) * zUnit;
      const flipped = (m % 2 === 1);
      const jEnd = (m === count - 1) ? perLink : perLink - 1;
      for (let j = 0; j <= jEnd; j++) {
        const f = j / perLink, s = flipped ? (1 - 2 * f) : (-1 + 2 * f);
        const ev = evalC2Curve(s, curvePrm);
        if (j === (perLink >> 1)) sNodeIndices.push(pts.length);
        pts.push({ x: ev.x, y: flipped ? -ev.y : ev.y, z: zOff + (flipped ? -ev.z : ev.z) });
        sVals.push(s);
      }
    }
    return { pts, sVals, sNodeIndices, perLink };
  }
  function buildRing6Centerline(prm, dens) {
    const curvePrm = { R0: prm.R0, lambda: prm.lambda, kz: prm.kz, omega0Mul: 0 };
    const perLink = 72 * dens;
    const A = { x: prm.R0 * prm.lambda, y: 0, z: 90 * prm.kz * prm.lambda };
    const T = new Array(6);
    T[0] = { x: 0, y: 0, z: 0 };
    let sumX = 0, sumZ = 0;
    for (let m = 0; m < 5; m++) {
      const rCur = rotY(A, (m * PI) / 3), rNxt = rotY(A, ((m + 1) * PI) / 3);
      T[m + 1] = { x: T[m].x - rCur.x - rNxt.x, y: 0, z: T[m].z - rCur.z - rNxt.z };
      sumX += T[m + 1].x; sumZ += T[m + 1].z;
    }
    const cx = sumX / 6, cz = sumZ / 6;
    for (let m = 0; m < 6; m++) { T[m].x -= cx; T[m].z -= cz; }
    const pts = [], sVals = [], sNodeIndices = [];
    for (let m = 0; m < 6; m++) {
      const ang = (m * PI) / 3, off = T[m];
      for (let j = 0; j < perLink; j++) {
        const s = 1 - (2 * j) / perLink;
        const ev = evalC2Curve(s, curvePrm);
        const rp = rotY({ x: ev.x, y: ev.y, z: ev.z }, ang);
        if (j === (perLink >> 1)) sNodeIndices.push(pts.length);
        pts.push({ x: off.x + rp.x, y: rp.y, z: off.z + rp.z });
        sVals.push(s);
      }
    }
    return { pts, sVals, sNodeIndices, perLink };
  }
  function buildClassicC2(refitScale) {
    const prm = state.params, dens = getDensity();
    const halfW = (prm.Rb * prm.R0 * prm.lambda) / 7;
    const data = buildOpenC2Stations(144 * dens, prm, halfW);
    applySFlipToStations(data.stations, Number(prm.sFlip) === 1, false, 1, data.stations.length);
    state.topo = computeTwistAndWrithe(data.stations, false);
    const isTwisted = Math.abs(prm.omega0Mul || 0) > 1e-4 || Number(prm.sFlip) === 1;
    const allPoints = [];
    const rb = makeRibbonFromStations(data.stations, false, prm, 'sfiral-zones', state.colors.rightCoil, 0.96, allPoints, isTwisted);
    normalizeGeometry(allPoints, refitScale);
    state.minKappa = data.minK; state.maxKappa = data.maxK;
    return {
      ribbons: [rb], allPoints,
      markers: { vMinus: rb.centerStart, sNodes: [{ p: rb.centerMid, label: 'S' }], vPlus: rb.centerEnd, cutC1: rb.cutC1 ? [rb.cutC1] : [], cutC2: rb.cutC2 ? [rb.cutC2] : [] },
      minKappa: state.minKappa, maxKappa: state.maxKappa, key: 'classic', showCurvature: state.showCurvature,
      colorMode: Number(prm.colorMode) || 0, isCut: prm.c1 > 0.002 || prm.c2 > 0.002
    };
  }
  function buildChainC2(count, refitScale) {
    const prm = state.params, dens = getDensity();
    const ch = buildChainCenterline(count, prm, dens);
    const halfW = (prm.Rb * prm.R0 * prm.lambda) / 7;
    const data = buildStationsFromCenterline(ch.pts, ch.sVals, false, (prm.omega0Mul || 0) * PI, halfW);
    applySFlipToStations(data.stations, Number(prm.sFlip) === 1, Number(prm.sFlipAlt) === 1, count, ch.perLink);
    state.topo = computeTwistAndWrithe(data.stations, false);
    const isTwisted = Math.abs(prm.omega0Mul || 0) > 1e-4 || Number(prm.sFlip) === 1;
    const allPoints = [];
    const rb = makeRibbonFromStations(data.stations, false, prm, 'sfiral-zones', state.colors.rightCoil, 0.96, allPoints, isTwisted);
    normalizeGeometry(allPoints, refitScale);
    state.minKappa = data.minK; state.maxKappa = data.maxK;
    const sNodes = ch.sNodeIndices.map((idx, k) => ({ p: rb.pts[idx * 8 + 3], label: count === 2 ? `S${k + 1}` : '' }));
    return {
      ribbons: [rb], allPoints,
      markers: { vMinus: rb.centerStart, sNodes, vPlus: rb.centerEnd, cutC1: rb.cutC1 ? [rb.cutC1] : [], cutC2: rb.cutC2 ? [rb.cutC2] : [] },
      minKappa: state.minKappa, maxKappa: state.maxKappa, key: state.key, showCurvature: state.showCurvature,
      colorMode: Number(prm.colorMode) || 0, isCut: prm.c1 > 0.002 || prm.c2 > 0.002
    };
  }
  function buildRing6C2(refitScale) {
    const prm = state.params, dens = getDensity();
    const rg = buildRing6Centerline(prm, dens);
    const halfW = (prm.Rb * prm.R0 * prm.lambda) / 7.5;
    const data = buildStationsFromCenterline(rg.pts, rg.sVals, true, (prm.omega0Mul || 0) * PI, halfW);
    applySFlipToStations(data.stations, Number(prm.sFlip) === 1, Number(prm.sFlipAlt) === 1, 6, rg.perLink);
    state.topo = computeTwistAndWrithe(data.stations, true);
    const isTwisted = Math.abs(prm.omega0Mul || 0) > 1e-4 || Number(prm.sFlip) === 1;
    const allPoints = [];
    const rb = makeRibbonFromStations(data.stations, true, prm, 'sfiral-zones', state.colors.rightCoil, 0.96, allPoints, isTwisted);
    normalizeGeometry(allPoints, refitScale);
    state.minKappa = data.minK; state.maxKappa = data.maxK;
    const sNodes = rg.sNodeIndices.map((idx) => ({ p: rb.pts[idx * 8 + 3], label: '' }));
    return {
      ribbons: [rb], allPoints,
      markers: { sNodes, cutC1: rb.cutC1 ? [rb.cutC1] : [], cutC2: rb.cutC2 ? [rb.cutC2] : [] },
      minKappa: state.minKappa, maxKappa: state.maxKappa, key: 'ring6', showCurvature: state.showCurvature,
      colorMode: Number(prm.colorMode) || 0, isCut: prm.c1 > 0.002 || prm.c2 > 0.002
    };
  }
  function buildDiracC2(refitScale) {
    const prm = state.params, dens = getDensity();
    const baseKind = Number(prm.diracBase) || 2;
    const isStraight = baseKind === 2, isRing = baseKind === 5, isChain = baseKind === 3 || baseKind === 4;
    const isRigid = isStraight ? (prm.diracRigidity != null ? Number(prm.diracRigidity) !== 0 : false) : true;
    const twistMode = prm.twistMode != null ? Number(prm.twistMode) : 0;
    const isMirror = twistMode === 1 || twistMode === 3;
    const twistSign = (twistMode === 2 || twistMode === 3) ? -1 : 1;
    const twistTable = buildTwistTable(prm.twistZone != null ? Number(prm.twistZone) : 0, prm.twistWidth, prm.twistProfile);
    const closedRibbon = isRing && isRigid;
    const curvePrm = { R0: prm.R0, lambda: prm.lambda, kz: prm.kz, omega0Mul: 0 };
    let basePts = [], sVals = [], linkCount = 1, perLink = 160 * dens, sNodeIndices = [];
    if (isStraight) {
      const steps = 160 * dens; perLink = steps;
      for (let i = 0; i <= steps; i++) { const s = -1 + 2 * (i / steps); sVals.push(s); basePts.push({ x: s * prm.R0 * 2.0, y: 0, z: 0 }); }
    } else if (baseKind === 1) {
      const steps = 160 * dens; perLink = steps; sNodeIndices = [steps >> 1];
      for (let i = 0; i <= steps; i++) { const s = -1 + 2 * (i / steps); sVals.push(s); const ev = evalC2Curve(s, curvePrm); basePts.push({ x: ev.x, y: ev.y, z: ev.z }); }
    } else if (isChain) {
      linkCount = baseKind === 3 ? 2 : 4;
      const ch = buildChainCenterline(linkCount, prm, dens);
      basePts = ch.pts; sVals = ch.sVals; perLink = ch.perLink; sNodeIndices = ch.sNodeIndices;
    } else {
      linkCount = 6;
      const rg = buildRing6Centerline(prm, dens);
      basePts = rg.pts; sVals = rg.sVals; perLink = rg.perLink; sNodeIndices = rg.sNodeIndices;
    }
    const steps = closedRibbon ? basePts.length : basePts.length - 1;
    const baseFrames = isRing ? buildClosedBishopFrames(basePts, 0) : buildOpenBishopFrames(basePts, 0);
    if (refitScale || !Number.isFinite(state.normScale) || state.normScale <= 0) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let i = 0; i < basePts.length; i++) {
        const p = basePts[i];
        if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
        if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
      }
      const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
      let maxRSq = 0;
      for (let i = 0; i < basePts.length; i++) {
        const p = basePts[i];
        const rSq = (p.x - cx) ** 2 + (p.y - cy) ** 2 + (p.z - cz) ** 2;
        if (rSq > maxRSq) maxRSq = rSq;
      }
      state.normScale = CAM_CFG.TARGET_RADIUS / (Math.sqrt(maxRSq) || 1);
    }
    const turnMag = Math.abs(prm.diracTurns || 0);
    const tau = clamp(prm.diracPhase || 0, 0, 1);
    const { evenTurns, remTurns } = splitDiracTurns(turnMag);
    const effectiveMag = evenTurns * (1 - tau) + remTurns;
    const halfW = (prm.Rb * prm.R0 * prm.lambda) / (isRing ? 7.5 : 7.0);
    let stations, minK = 0, maxK = 0;
    if (isRigid) {
      const curv = computeDiscreteCurvature(basePts, closedRibbon);
      minK = curv.min; maxK = curv.max;
      stations = new Array(basePts.length);
      for (let i = 0; i < basePts.length; i++) {
        const u = closedRibbon ? i / basePts.length : (steps > 0 ? i / steps : 0);
        const s = sVals[i], fr = baseFrames[i];
        let phi = 0;
        if (isMirror) {
          const envE = evalTwistE(twistTable, s);
          if (linkCount > 1) {
            const linkIdx = Math.min(linkCount - 1, Math.floor(i / perLink));
            const linkSign = (isChain && (linkIdx % 2 === 1)) ? -1 : 1;
            phi = -2 * PI * effectiveMag * twistSign * linkSign * (1 - envE);
          } else phi = 2 * PI * effectiveMag * twistSign * envE;
        } else {
          let uEff = u;
          if (twistTable.zone !== 2) {
            if (linkCount > 1) {
              const linkIdx = Math.min(linkCount - 1, Math.floor(i / perLink));
              const localS = -1 + 2 * ((i - linkIdx * perLink) / perLink);
              uEff = (linkIdx + 0.5 * (1 + evalTwistF(twistTable, localS))) / linkCount;
            } else uEff = 0.5 * (1 + evalTwistF(twistTable, s));
          }
          phi = 2 * PI * effectiveMag * twistSign * (uEff - 0.5);
        }
        const st = { x: basePts[i].x, y: basePts[i].y, z: basePts[i].z, nx: fr.nx, ny: fr.ny, nz: fr.nz, bx: fr.bx, by: fr.by, bz: fr.bz, u, s, k: curv.vals[i], kNorm: curv.norm[i], halfW };
        twistStation(st, phi);
        stations[i] = st;
      }
      if (!isStraight) applySFlipToStations(stations, Number(prm.sFlip) === 1, Number(prm.sFlipAlt) === 1, linkCount, perLink);
    } else {
      const ds = new Array(steps);
      for (let i = 0; i < steps; i++) {
        const pA = basePts[i], pB = basePts[(i + 1) % basePts.length];
        ds[i] = Math.hypot(pB.x - pA.x, pB.y - pA.y, pB.z - pA.z);
      }
      const signedEven = evenTurns * twistSign, signedRem = remTurns * twistSign;
      const alpha = HALF_PI * tau, sa = Math.sin(alpha), ca = Math.cos(alpha);
      const sa2 = sa * sa, ca2 = ca * ca, saca = sa * ca;
      const posPts = new Array(basePts.length), locT = new Array(basePts.length), locN = new Array(basePts.length), locB = new Array(basePts.length);
      for (let i = 0; i < basePts.length; i++) {
        const u = steps > 0 ? i / steps : 0, s = sVals[i];
        const paramU = isMirror ? evalTwistE(twistTable, s) : (twistTable.zone === 2 ? u : 0.5 * (1 + evalTwistF(twistTable, s)));
        const th = PI * signedEven * paramU, ct = Math.cos(th), st = Math.sin(th);
        const we = sa2 + ca2 * ct, xe = saca * (1 - ct), ze = ca * st;
        const phiR = PI * signedRem * paramU, cr = Math.cos(phiR), sr = Math.sin(phiR);
        const w = cr * we - sr * ze, x = cr * xe, y = sr * xe, z = cr * ze + sr * we;
        const c1x = 1 - 2 * (y * y + z * z), c1y = 2 * (x * y + w * z), c1z = 2 * (x * z - w * y);
        const c2x = 2 * (x * y - w * z), c2y = 1 - 2 * (x * x + z * z), c2z = 2 * (y * z + w * x);
        const c3x = 2 * (x * z + w * y), c3y = 2 * (y * z - w * x), c3z = 1 - 2 * (x * x + y * y);
        const fr = baseFrames[i];
        locN[i] = { x: c1x * fr.nx + c1y * fr.bx + c1z * fr.tx, y: c1x * fr.ny + c1y * fr.by + c1z * fr.tz, z: c1x * fr.nz + c1y * fr.bz + c1z * fr.tz };
        locB[i] = { x: c2x * fr.nx + c2y * fr.bx + c2z * fr.tx, y: c2x * fr.ny + c2y * fr.by + c2z * fr.tz, z: c2x * fr.nz + c2y * fr.bz + c2z * fr.tz };
        locT[i] = { x: c3x * fr.nx + c3y * fr.bx + c3z * fr.tx, y: c3x * fr.ny + c3y * fr.by + c3z * fr.tz, z: c3x * fr.nz + c3y * fr.bz + c3z * fr.tz };
      }
      posPts[0] = { x: 0, y: 0, z: 0 };
      for (let i = 1; i < basePts.length; i++) {
        const len = ds[i - 1], tPrev = locT[i - 1], tCur = locT[i];
        posPts[i] = { x: posPts[i - 1].x + 0.5 * (tPrev.x + tCur.x) * len, y: posPts[i - 1].y + 0.5 * (tPrev.y + tCur.y) * len, z: posPts[i - 1].z + 0.5 * (tPrev.z + tCur.z) * len };
      }
      const lastIdx = basePts.length - 1;
      const ax = 0.5 * (posPts[0].x + posPts[lastIdx].x), ay = 0.5 * (posPts[0].y + posPts[lastIdx].y), az = 0.5 * (posPts[0].z + posPts[lastIdx].z);
      for (let i = 0; i < basePts.length; i++) { posPts[i].x -= ax; posPts[i].y -= ay; posPts[i].z -= az; }
      const curv = computeDiscreteCurvature(posPts, false);
      minK = curv.min; maxK = curv.max;
      stations = new Array(basePts.length);
      for (let i = 0; i < basePts.length; i++) {
        stations[i] = { x: posPts[i].x, y: posPts[i].y, z: posPts[i].z, nx: locN[i].x, ny: locN[i].y, nz: locN[i].z, bx: locB[i].x, by: locB[i].y, bz: locB[i].z, u: steps > 0 ? i / steps : 0, s: sVals[i], k: curv.vals[i], kNorm: curv.norm[i], halfW };
      }
    }
    state.topo = computeTwistAndWrithe(stations, closedRibbon);
    const allPoints = [];
    const rb = makeRibbonFromStations(stations, closedRibbon, prm, 'sfiral-zones', state.colors.rightCoil, 0.97, allPoints, true);
    normalizeGeometry(allPoints, false);
    state.minKappa = minK; state.maxKappa = maxK;
    const sNodes = isStraight ? [] : sNodeIndices.map((idx, k) => ({ p: rb.pts[idx * 8 + 3], label: baseKind === 1 ? 'S' : (baseKind === 3 ? `S${k + 1}` : '') }));
    return {
      ribbons: [rb], allPoints,
      markers: { vMinus: closedRibbon ? null : rb.centerStart, sNodes, vPlus: closedRibbon ? null : rb.centerEnd, cutC1: rb.cutC1 ? [rb.cutC1] : [], cutC2: rb.cutC2 ? [rb.cutC2] : [] },
      minKappa: state.minKappa, maxKappa: state.maxKappa, key: 'dirac', showCurvature: state.showCurvature,
      colorMode: prm.colorMode != null ? Number(prm.colorMode) : 1, isCut: prm.c1 > 0.002 || prm.c2 > 0.002
    };
  }
  function balanceMixedLinks(links) {
    if (!Array.isArray(links)) return [];
    const out = [];
    for (const lk of links) {
      if (!lk || !Array.isArray(lk.points)) continue;
      const points = [];
      for (const p of lk.points) {
        if (!Array.isArray(p) || p.length < 3) continue;
        const x = Number(p[0]), y = Number(p[1]), z = Number(p[2]);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
        const prev = points[points.length - 1];
        if (prev && prev[0] === x && prev[1] === y && prev[2] === z) continue;
        points.push([x, y, z]);
      }
      if (points.length < 2) continue;
      const scale = Number.isFinite(lk.scale) && lk.scale > 0 ? clamp(lk.scale, 0.02, 4) : 1;
      out.push({ points, scale, closed: Boolean(lk.closed) });
    }
    return out;
  }
  function buildLibraryGeometry(libId, refitScale) {
    const lib = getModelsLib();
    const built = lib && typeof lib.buildGeometry === 'function' ? lib.buildGeometry(libId) : null;
    const links = balanceMixedLinks(built && Array.isArray(built.links) ? built.links : []);
    if (!links.length) return buildClassicC2(refitScale);
    const prm = state.params;
    // Характерный размер самой модели: ширина ленты считается от него, а не от R0
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const lk of links) {
      for (const p of lk.points) {
        if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
        if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
      }
    }
    const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
    let maxRSq = 0;
    for (const lk of links) {
      for (const p of lk.points) {
        const rSq = (p[0] - cx) ** 2 + (p[1] - cy) ** 2 + (p[2] - cz) ** 2;
        if (rSq > maxRSq) maxRSq = rSq;
      }
    }
    const modelR = Math.sqrt(maxRSq) || 1;
    const closeTol = Math.max(1e-6, modelR * 1e-4);
    const unitW = Math.max(1e-6, modelR * 0.045 * (prm.Rb || 1));
    const allPoints = [], ribbons = [], sNodes = [], cutC1 = [], cutC2 = [];
    let minK = Infinity, maxK = 0;
    let twSum = 0, twLSum = 0, twRSum = 0, wrSum = 0, lkSum = 0;
    const hasTwist = Math.abs(prm.diracTurns || 0) > 1e-4;
    const hasFlip = Number(prm.sFlip) === 1;
    for (let idx = 0; idx < links.length; idx++) {
      const lk = links[idx];
      let pts = lk.points.map((p) => ({ x: p[0], y: p[1], z: p[2] }));
      if (pts.length < 2) continue;
      let closed = Boolean(lk.closed);
      const first = pts[0], last = pts[pts.length - 1];
      const endGap = Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z);
      // Замкнутый контур: убираем дублированную точку шва, иначе кадр ломается
      if (pts.length > 3 && endGap < closeTol) {
        closed = true;
        pts = pts.slice(0, -1);
      }
      const n = pts.length;
      const sVals = pts.map((_, i) => -1 + (2 * i) / (n - 1));
      const halfW = unitW * lk.scale;
      const builtSt = buildStationsFromCenterline(pts, sVals, closed, 0, halfW);
      let kMin = builtSt.minK, kMax = builtSt.maxK;
      if (hasTwist) {
        const c = applyDiracTwistToStations(builtSt.stations, pts, sVals, prm, closed, links.length, n, idx);
        kMin = c.minK; kMax = c.maxK;
      } else if (hasFlip) {
        applySFlipToStations(builtSt.stations, true, Number(prm.sFlipAlt) === 1, links.length, n, idx);
      }
      if (kMin < minK) minK = kMin;
      if (kMax > maxK) maxK = kMax;
      const topo = computeTwistAndWrithe(builtSt.stations, closed);
      twSum += topo.tw; twLSum += topo.twLeft; twRSum += topo.twRight; wrSum += topo.wr; lkSum += topo.lk;
      const rb = makeRibbonFromStations(builtSt.stations, closed, prm, 'sfiral-zones', state.colors.rightCoil, 0.96, allPoints, true);
      ribbons.push(rb);
      if (rb.centerMid) sNodes.push({ p: rb.centerMid, label: links.length <= 4 ? `S${idx + 1}` : '' });
      if (rb.cutC1) cutC1.push(rb.cutC1);
      if (rb.cutC2) cutC2.push(rb.cutC2);
    }
    if (!ribbons.length) return buildClassicC2(refitScale);
    normalizeGeometry(allPoints, refitScale);
    state.topo = { tw: twSum, twLeft: twLSum, twRight: twRSum, wr: wrSum, wrLeft: 0, wrRight: 0, lk: lkSum };
    state.minKappa = Number.isFinite(minK) ? minK : 0;
    state.maxKappa = maxK;
    return {
      ribbons, allPoints,
      markers: { sNodes, cutC1, cutC2 },
      minKappa: state.minKappa, maxKappa: state.maxKappa, key: 'dirac', showCurvature: state.showCurvature,
      colorMode: Number(prm.colorMode) || 0, isCut: prm.c1 > 0.002 || prm.c2 > 0.002
    };
  }
  function rebuild(refitScale = true) {
    if (state.libraryId) {
      geometry = buildLibraryGeometry(state.libraryId, refitScale);
      return geometry;
    }
    switch (state.key) {
      case 'classic': geometry = buildClassicC2(refitScale); break;
      case 'chain2': geometry = buildChainC2(2, refitScale); break;
      case 'chain4': geometry = buildChainC2(4, refitScale); break;
      case 'ring6': geometry = buildRing6C2(refitScale); break;
      case 'dirac': geometry = buildDiracC2(refitScale); break;
      default: geometry = buildClassicC2(refitScale);
    }
    return geometry;
  }
  function applyPreset(num) {
    const id = PRESETS[num] ? Number(num) : 1;
    const preset = PRESETS[id] || { key: 'classic', defaults: {}, defaultCurvature: false };
    state.presetId = id;
    state.libraryId = '';
    state.libraryName = '';
    state.libraryTag = '';
    state.key = preset.key || 'classic';
    state.params = Object.assign({}, makeBaseParams(), preset.defaults || {});
    state.showCurvature = Boolean(preset.defaultCurvature);
    state.normScale = 0;
    state.diracDir = 1;
    state.diracHold = 0;
    rebuild(true);
    return preset;
  }
  function loadLibraryModel(id) {
    const cleanId = id ? String(id) : '';
    if (!cleanId) { clearLibraryModel(); return; }
    const lib = getModelsLib();
    const m = lib && typeof lib.getById === 'function' ? lib.getById(cleanId) : null;
    state.libraryId = cleanId;
    state.libraryName = m ? (m.name || m.title || cleanId) : cleanId;
    state.libraryTag = m && m.short ? m.short : 'TXT';
    state.key = 'library';
    // Чистые параметры: остатки пресета (скрутка, разрезы, цвет) не должны гнуть модель
    state.params = Object.assign({}, makeBaseParams(), {
      Rb: 1.0, meshDensity: 2, colorMode: 0,
      c1: 0, c2: 0, cutGap: 1.0, omega0Mul: 0,
      sFlip: 0, sFlipAlt: 0,
      diracTurns: 0, diracPhase: 0,
      twistMode: 0, twistZone: 0, twistProfile: 0, twistWidth: 0.45
    });
    state.normScale = 0;
    state.diracDir = 1;
    state.diracHold = 0;
    rebuild(true);
  }
  function clearLibraryModel() {
    applyPreset(state.presetId || 1);
  }
  function setParam(key, value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return;
    state.params[key] = num;
    if (key === 'diracBase') state.params.diracRigidity = (num === 2) ? 0 : 1;
    if (key === 'diracRigidity' && Number(state.params.diracBase) !== 2) state.params.diracRigidity = 1;
    if (key === 'diracPhase') state.diracHold = 0;
    const keepScale = key === 'c1' || key === 'c2' || key === 'cutGap' || key === 'Rb' ||
      key === 'omega0Mul' || key === 'diracPhase' || key === 'diracTurns' ||
      key === 'colorMode' || key === 'sFlip' || key === 'sFlipAlt' ||
      key === 'diracRigidity' || key === 'twistMode' || key === 'twistZone' ||
      key === 'twistProfile' || key === 'twistWidth' || key === 'meshDensity';
    rebuild(!keepScale);
  }
  function setColor(key, hex) {
    if (!Object.prototype.hasOwnProperty.call(state.colors, key)) return;
    const rgb = hexToRgb(hex);
    if (rgb) state.colors[key] = rgb;
  }
  function resetColors() {
    state.colors = makeDefaultColors();
  }
  function getColorsHex() {
    const out = {};
    for (const k of Object.keys(state.colors)) out[k] = rgbToHex(state.colors[k]);
    return out;
  }
  function togglePlay() { state.playing = !state.playing; return state.playing; }
  function setPlaying(val) { state.playing = Boolean(val); return state.playing; }
  function toggleCurvature() { state.showCurvature = !state.showCurvature; geometry.showCurvature = state.showCurvature; return state.showCurvature; }
  function step(dt = 0.016, isDraggingOrbit = false) {
    if (!state.playing) return false;
    const safeDt = Math.min(dt, 0.05);
    const phaseMode = (state.key === 'dirac' || state.key === 'library') && Math.abs(state.params.diracTurns || 0) > 1e-3;
    if (phaseMode) {
      if (state.diracHold > 0) { state.diracHold -= safeDt; return false; }
      let next = (state.params.diracPhase || 0) + state.diracDir * safeDt * 0.28;
      if (next >= 1) { next = 1; state.diracDir = -1; state.diracHold = 0.75; }
      else if (next <= 0) { next = 0; state.diracDir = 1; state.diracHold = 0.75; }
      state.params.diracPhase = next;
      rebuild(false);
      return true;
    }
    if (!isDraggingOrbit && App.camera) App.camera.rotateYaw(safeDt * 0.48);
    return false;
  }
  function getBounds() {
    return App.camera ? App.camera.computeBounds(geometry.allPoints) : null;
  }
  function fmtTopoVal(v) {
    return (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
  }
  function getStatusText() {
    const t = state.topo;
    const tw = fmtTopoVal(t.tw), wr = fmtTopoVal(t.wr), lk = fmtTopoVal(t.lk);
    if (state.libraryId) {
      return `${state.libraryTag || 'TXT'} · Tw ${tw} Wr ${wr} Lk ${lk}`;
    }
    if (state.key === 'dirac') {
      const base = Number(state.params.diracBase) || 2;
      const names = { 1: 'Сфираль', 2: 'Дирак', 3: '×2', 4: '×4', 5: 'Кольцо' };
      const modeTag = (base === 2 && Number(state.params.diracRigidity) === 0) ? 'SU(2)' : 'C²';
      return `${names[base]} (${modeTag}) · Tw ${tw} Wr ${wr} Lk ${lk}`;
    }
    if (state.key === 'ring6') return `Lk ${lk} (Tw ${tw} + Wr ${wr})`;
    if (state.showCurvature) return `κmax ${state.maxKappa < 1 ? state.maxKappa.toFixed(3) : state.maxKappa.toFixed(2)}`;
    return `C² · Tw ${tw} Wr ${wr}`;
  }
  App.sfiral = {
    state,
    applyPreset,
    loadLibraryModel,
    clearLibraryModel,
    setParam,
    setColor,
    resetColors,
    getColors: () => state.colors,
    getColorsHex,
    togglePlay,
    setPlaying,
    toggleCurvature,
    rebuild,
    step,
    getGeometry: () => geometry,
    getBounds,
    getStatusText
  };
})();