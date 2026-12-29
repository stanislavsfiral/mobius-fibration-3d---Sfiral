(() => {
  const App = window.SfiralApp = window.SfiralApp || {};
  const CFG = App.CONFIG.MOBIUS;
  const PRESETS = App.CONFIG.MOBIUS_PRESETS;

  const N = CFG.N;
  const M = CFG.M;
  const HALF_N = N >> 1;
  const R0 = CFG.R0;
  const HALF_W = CFG.HALF_W;
  const SEG_COUNT = 4 * N;

  const INITIAL_STIFF = Math.max(2.5, Number(CFG.DEFAULT_STIFF) || 2.5);

  const MAX_FRAME_DRAG = 0.45;
  const MAX_SUBSTEP_DRAG = 0.04;
  const MAX_DRAG_SUBSTEPS = 12;
  const MIN_SEG_DIST_CROSS = 0.28;
  const MIN_SEG_DIST_SIDE = 0.22;

  let particles = [];
  let constraints = [];
  let quads = [];
  let segMeta = [];

  const segMidX = new Float32Array(SEG_COUNT);
  const segMidY = new Float32Array(SEG_COUNT);
  const segMidZ = new Float32Array(SEG_COUNT);
  const segRad = new Float32Array(SEG_COUNT);

  const state = {
    presetId: 1,
    c1: 0,
    c2: 0,
    dynamoMode: false,
    paperStiff: INITIAL_STIFF,
    cutMode: 'paper', // 'paper' — аккуратно без волны ткани, 'cloth' — мягкий с импульсом
    simTime: 0,
    grabbedIdx: -1,
    grabDepth: 0,
    activeConstraints: 0,
    totalConstraints: 0
  };

  const dragDelta = { x: 0, y: 0, z: 0 };
  const pendingDrag = { x: 0, y: 0, z: 0 };

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function idx(i, j) {
    i = ((i % N) + N) % N;
    return i * M + j;
  }

  function stepMap(i, j, step) {
    let ni = i + step;
    let nj = j;
    if (ni >= N) {
      ni -= N;
      nj = M - 1 - nj;
    } else if (ni < 0) {
      ni += N;
      nj = M - 1 - nj;
    }
    return idx(ni, nj);
  }

  function makeParticle(x, y, z, i, j) {
    return { x, y, z, ox: x, oy: y, oz: z, sx: 0, sy: 0, sz: 0, i, j };
  }

  function distance(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function addConstraint(a, b, stiff, cutGroup, cutPos, isBend = false) {
    const rest = distance(particles[a], particles[b]);
    constraints.push({ a, b, rest, stiff, cutGroup, cutPos, isBend, active: true });
  }

  // Один непрерывный разрез c2 по всей двойной длине разрезанной c1 ленты:
  // 0.0–0.5 — первый виток (j = 1), 0.5–1.0 — второй виток (j = M - 3)
  function isC2Cut(grp, cutPos) {
    if (state.c2 <= 0) return false;
    if (grp === 2) return cutPos * 0.5 < state.c2;
    if (grp === 3) return (0.5 + cutPos * 0.5) < state.c2;
    return false;
  }

  function isBoundaryCut(b, cutPos) {
    if (b === 0) return isC2Cut(2, cutPos);
    if (b === 1) return state.c1 > 0 && cutPos < state.c1;
    if (b === 2) return isC2Cut(3, cutPos);
    return false;
  }

  function hasOpenCutBetween(lo, hi, iIndex) {
    const cutPos = iIndex / N;
    for (let b = lo; b < hi; b++) {
      if (isBoundaryCut(b, cutPos)) return true;
    }
    return false;
  }

  function zeroVelocities() {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.ox = p.x;
      p.oy = p.y;
      p.oz = p.z;
    }
  }

  function dampVelocities(factor) {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.ox = p.x - (p.x - p.ox) * factor;
      p.oy = p.y - (p.y - p.oy) * factor;
      p.oz = p.z - (p.z - p.oz) * factor;
    }
  }

  function applyCuts() {
    let activeCount = 0;
    const c1 = state.c1;

    for (let k = 0; k < constraints.length; k++) {
      const con = constraints[k];
      let cut = false;
      if (con.cutGroup === 1 && c1 > 0 && con.cutPos < c1) cut = true;
      if ((con.cutGroup === 2 || con.cutGroup === 3) && isC2Cut(con.cutGroup, con.cutPos)) cut = true;
      con.active = !cut;
      if (con.active) activeCount++;
    }

    state.activeConstraints = activeCount;
    state.totalConstraints = constraints.length;
    if (state.cutMode === 'paper') {
      dampVelocities(0.35);
    }
    return activeCount;
  }

  function buildSegmentsMeta() {
    segMeta = new Array(SEG_COUNT);
    for (let b = 0; b < 4; b++) {
      const j0 = b * 2;
      const j1 = j0 + 1;
      for (let i = 0; i < N; i++) {
        const nextI = (i + 1) % N;
        const twist = (i === N - 1);
        const nj0 = twist ? (M - 1 - j0) : j0;
        const nj1 = twist ? (M - 1 - j1) : j1;
        segMeta[b * N + i] = {
          b,
          i,
          a0: idx(i, j0),
          a1: idx(i, j1),
          b0: idx(nextI, nj0),
          b1: idx(nextI, nj1)
        };
      }
    }
  }

  function preSettlePaper(passes = 24) {
    const stiff = clamp(state.paperStiff, 0.2, 3.0);
    const bendMul = stiff <= 1.0 ? stiff * 0.68 : 0.68 + ((stiff - 1.0) / 2.0) * 0.27;
    const stretchMul = 0.96;

    for (let it = 0; it < passes; it++) {
      if (state.c1 > 0 || state.c2 > 0) {
        separateAllCutEdges(true, 0.25);
      }
      solveConstraints(bendMul, stretchMul);
      if (it % 2 === 1) {
        resolveSegmentCollisions();
      }
      zeroVelocities();
    }
  }

  function initMesh() {
    particles = [];
    constraints = [];
    quads = [];
    state.grabbedIdx = -1;
    state.simTime = 0;
    pendingDrag.x = 0;
    pendingDrag.y = 0;
    pendingDrag.z = 0;

    for (let i = 0; i < N; i++) {
      const u = (i / N) * Math.PI * 2;
      const cu = Math.cos(u);
      const su = Math.sin(u);
      const half = u * 0.5;
      const ch = Math.cos(half);
      const sh = Math.sin(half);

      for (let j = 0; j < M; j++) {
        const t = (j / (M - 1)) * 2 - 1;
        const s = t * HALF_W;
        const warpY = state.dynamoMode ? Math.sin(u * 2) * 0.38 : 0;
        const x = (R0 + s * ch) * cu;
        const y = s * sh + warpY;
        const z = (R0 + s * ch) * su;
        particles.push(makeParticle(x, y, z, i, j));
      }
    }

    for (let i = 0; i < N; i++) {
      const nextI = (i + 1) % N;
      const twist = (i === N - 1);
      const mapJ = (j) => twist ? (M - 1 - j) : j;

      for (let j = 0; j < M; j++) {
        const a = idx(i, j);
        // Продольное растяжение + усиленные длинные связи изгиба (не пересекают разрезы)
        addConstraint(a, idx(nextI, mapJ(j)), 1.0, 0, i / N, false);
        addConstraint(a, stepMap(i, j, 2), 0.96, 0, i / N, true);
        addConstraint(a, stepMap(i, j, 3), 0.86, 0, i / N, true);
        addConstraint(a, stepMap(i, j, 4), 0.72, 0, i / N, true);
        addConstraint(a, stepMap(i, j, 5), 0.56, 0, i / N, true);
        addConstraint(a, stepMap(i, j, 6), 0.42, 0, i / N, true);

        if (j < M - 1) {
          const c = idx(i, j + 1);
          let grp = 0;
          if (j === M / 2 - 1) grp = 1;
          else if (j === 1) grp = 2;
          else if (j === M - 3) grp = 3;
          addConstraint(a, c, 1.0, grp, i / N, false);
        }

        if (j < M - 1) {
          const d1 = idx(nextI, mapJ(j + 1));
          const d2 = idx(nextI, mapJ(j));
          const a2 = idx(i, j + 1);
          let grp = 0;
          if (j === M / 2 - 1) grp = 1;
          else if (j === 1) grp = 2;
          else if (j === M - 3) grp = 3;
          addConstraint(a, d1, 0.95, grp, i / N, false);
          addConstraint(a2, d2, 0.95, grp, i / N, false);
        }

        if (j < M - 2) {
          const e = idx(i, j + 2);
          let grp = 0;
          if (j <= M / 2 - 1 && j + 2 >= M / 2) grp = 1;
          else if (j <= 1 && j + 2 >= 2) grp = 2;
          else if (j <= M - 3 && j + 2 >= M - 2) grp = 3;
          addConstraint(a, e, 0.92, grp, i / N, true);
        }

        if (j < M - 3) {
          const f = idx(i, j + 3);
          let grp = 0;
          if (j <= M / 2 - 1 && j + 3 >= M / 2) grp = 1;
          else if (j <= 1 && j + 3 >= 2) grp = 2;
          else if (j <= M - 3 && j + 3 >= M - 2) grp = 3;
          addConstraint(a, f, 0.80, grp, i / N, true);
        }
      }
    }

    for (let i = 0; i < N; i++) {
      const nextI = (i + 1) % N;
      const twist = (i === N - 1);
      const mapJ = (j) => twist ? (M - 1 - j) : j;

      for (let j = 0; j < M - 1; j++) {
        let grp = 0;
        if (j === M / 2 - 1) grp = 1;
        else if (j === 1) grp = 2;
        else if (j === M - 3) grp = 3;

        let band = 0;
        if (j < 2) band = 0;
        else if (j < 4) band = 1;
        else if (j < 6) band = 2;
        else band = 3;

        quads.push({
          a: idx(i, j),
          b: idx(nextI, mapJ(j)),
          c: idx(nextI, mapJ(j + 1)),
          d: idx(i, j + 1),
          grp,
          cutPos: i / N,
          band
        });
      }
    }

    buildSegmentsMeta();
    applyCuts();

    if (state.cutMode === 'paper' && (state.c1 > 0 || state.c2 > 0)) {
      preSettlePaper(26);
    }
    zeroVelocities();
  }

  function solveConstraints(bendMul, stretchMul) {
    const grabbed = state.grabbedIdx;
    const len = constraints.length;

    for (let k = 0; k < len; k++) {
      const con = constraints[k];
      if (!con.active) continue;
      const a = particles[con.a];
      const b = particles[con.b];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      const s = Math.min(0.96, con.stiff * (con.isBend ? bendMul : stretchMul));
      const err = (d - con.rest) / d * s;

      const aGrab = (con.a === grabbed);
      const bGrab = (con.b === grabbed);
      if (!aGrab && !bGrab) {
        const half = err * 0.5;
        const ox = dx * half;
        const oy = dy * half;
        const oz = dz * half;
        a.x += ox; a.y += oy; a.z += oz;
        b.x -= ox; b.y -= oy; b.z -= oz;
      } else {
        // Небольшая податливость у захваченной точки (0.08) не даёт бумаге растягиваться как резине
        const wA = aGrab ? 0.08 : 1.0;
        const wB = bGrab ? 0.08 : 1.0;
        const inv = err / (wA + wB);
        const fA = inv * wA;
        const fB = inv * wB;
        a.x += dx * fA; a.y += dy * fA; a.z += dz * fA;
        b.x -= dx * fB; b.y -= dy * fB; b.z -= dz * fB;
      }
    }
  }

  // Непрерывные столкновения сегмент-сегмент между полосами (не дают выдернуть сцепленные кольца)
  function resolveSegmentCollisions() {
    for (let k = 0; k < SEG_COUNT; k++) {
      const sm = segMeta[k];
      const a0 = particles[sm.a0];
      const a1 = particles[sm.a1];
      const b0 = particles[sm.b0];
      const b1 = particles[sm.b1];
      const p0x = 0.5 * (a0.x + a1.x);
      const p0y = 0.5 * (a0.y + a1.y);
      const p0z = 0.5 * (a0.z + a1.z);
      const p1x = 0.5 * (b0.x + b1.x);
      const p1y = 0.5 * (b0.y + b1.y);
      const p1z = 0.5 * (b0.z + b1.z);
      segMidX[k] = 0.5 * (p0x + p1x);
      segMidY[k] = 0.5 * (p0y + p1y);
      segMidZ[k] = 0.5 * (p0z + p1z);
      segRad[k] = 0.5 * Math.hypot(p1x - p0x, p1y - p0y, p1z - p0z) + 0.02;
    }

    for (let idxA = 0; idxA < SEG_COUNT; idxA++) {
      const sA = segMeta[idxA];
      const mxA = segMidX[idxA];
      const myA = segMidY[idxA];
      const mzA = segMidZ[idxA];
      const radA = segRad[idxA] + MIN_SEG_DIST_CROSS;

      const pa0 = particles[sA.a0];
      const pa1 = particles[sA.a1];
      const pb0 = particles[sA.b0];
      const pb1 = particles[sA.b1];

      for (let idxB = idxA + 1; idxB < SEG_COUNT; idxB++) {
        const bound = radA + segRad[idxB];
        const cdx = segMidX[idxB] - mxA;
        if (cdx > bound || cdx < -bound) continue;
        const cdy = segMidY[idxB] - myA;
        if (cdy > bound || cdy < -bound) continue;
        const cdz = segMidZ[idxB] - mzA;
        if (cdz > bound || cdz < -bound) continue;

        const sB = segMeta[idxB];
        let dIdx = sB.i - sA.i;
        let crossed = false;
        if (dIdx > HALF_N) { dIdx -= N; crossed = true; }
        else if (dIdx < -HALF_N) { dIdx += N; crossed = true; }
        const absD = dIdx < 0 ? -dIdx : dIdx;

        let minD = MIN_SEG_DIST_CROSS;
        if (absD <= 2) {
          const effBA = crossed ? (3 - sA.b) : sA.b;
          if (effBA === sB.b) continue;
          const loB = effBA < sB.b ? effBA : sB.b;
          const hiB = effBA < sB.b ? sB.b : effBA;
          const loA = crossed ? (3 - hiB) : loB;
          const hiA = crossed ? (3 - loB) : hiB;
          if (!hasOpenCutBetween(loB, hiB, sB.i) || !hasOpenCutBetween(loA, hiA, sA.i)) continue;
          minD = MIN_SEG_DIST_SIDE;
        }

        const qa0 = particles[sB.a0];
        const qa1 = particles[sB.a1];
        const qb0 = particles[sB.b0];
        const qb1 = particles[sB.b1];

        const p0x = 0.5 * (pa0.x + pa1.x);
        const p0y = 0.5 * (pa0.y + pa1.y);
        const p0z = 0.5 * (pa0.z + pa1.z);
        const p1x = 0.5 * (pb0.x + pb1.x);
        const p1y = 0.5 * (pb0.y + pb1.y);
        const p1z = 0.5 * (pb0.z + pb1.z);

        const q0x = 0.5 * (qa0.x + qa1.x);
        const q0y = 0.5 * (qa0.y + qa1.y);
        const q0z = 0.5 * (qa0.z + qa1.z);
        const q1x = 0.5 * (qb0.x + qb1.x);
        const q1y = 0.5 * (qb0.y + qb1.y);
        const q1z = 0.5 * (qb0.z + qb1.z);

        const d1x = p1x - p0x, d1y = p1y - p0y, d1z = p1z - p0z;
        const d2x = q1x - q0x, d2y = q1y - q0y, d2z = q1z - q0z;
        const rx = p0x - q0x, ry = p0y - q0y, rz = p0z - q0z;

        const aa = d1x * d1x + d1y * d1y + d1z * d1z;
        const ee = d2x * d2x + d2y * d2y + d2z * d2z;
        const f = d2x * rx + d2y * ry + d2z * rz;

        let s = 0;
        let t = 0;
        if (aa <= 1e-8 && ee <= 1e-8) {
          s = 0; t = 0;
        } else if (aa <= 1e-8) {
          s = 0; t = clamp(f / ee, 0, 1);
        } else {
          const c = d1x * rx + d1y * ry + d1z * rz;
          if (ee <= 1e-8) {
            t = 0; s = clamp(-c / aa, 0, 1);
          } else {
            const bb = d1x * d2x + d1y * d2y + d1z * d2z;
            const denom = aa * ee - bb * bb;
            s = denom > 1e-10 ? clamp((bb * f - c * ee) / denom, 0, 1) : 0;
            t = (bb * s + f) / ee;
            if (t < 0) {
              t = 0;
              s = clamp(-c / aa, 0, 1);
            } else if (t > 1) {
              t = 1;
              s = clamp((bb - c) / aa, 0, 1);
            }
          }
        }

        const vx = (q0x + t * d2x) - (p0x + s * d1x);
        const vy = (q0y + t * d2y) - (p0y + s * d1y);
        const vz = (q0z + t * d2z) - (p0z + s * d1z);
        const dSq = vx * vx + vy * vy + vz * vz;
        if (dSq >= minD * minD) continue;

        let nx, ny, nz, dist;
        if (dSq > 1e-8) {
          dist = Math.sqrt(dSq);
          nx = vx / dist;
          ny = vy / dist;
          nz = vz / dist;
        } else {
          dist = 0;
          const cx = d1y * d2z - d1z * d2y;
          const cy = d1z * d2x - d1x * d2z;
          const cz = d1x * d2y - d1y * d2x;
          const cl = Math.hypot(cx, cy, cz);
          if (cl > 1e-6) {
            nx = cx / cl; ny = cy / cl; nz = cz / cl;
          } else {
            nx = 0; ny = 1; nz = 0;
          }
        }

        // Обе полосы (включая захваченную) раздвигаются симметрично — нельзя протащить кольцо сквозь кольцо
        const push = (minD - dist) * 0.48;
        const oms = 1 - s;
        const omt = 1 - t;
        const normA = 1 / (oms * oms + s * s);
        const normB = 1 / (omt * omt + t * t);

        const wa0 = oms * normA;
        const wa1 = s * normA;
        const wb0 = omt * normB;
        const wb1 = t * normB;

        const px = nx * push;
        const py = ny * push;
        const pz = nz * push;

        pa0.x -= px * wa0; pa0.y -= py * wa0; pa0.z -= pz * wa0;
        pa1.x -= px * wa0; pa1.y -= py * wa0; pa1.z -= pz * wa0;
        pb0.x -= px * wa1; pb0.y -= py * wa1; pb0.z -= pz * wa1;
        pb1.x -= px * wa1; pb1.y -= py * wa1; pb1.z -= pz * wa1;

        qa0.x += px * wb0; qa0.y += py * wb0; qa0.z += pz * wb0;
        qa1.x += px * wb0; qa1.y += py * wb0; qa1.z += pz * wb0;
        qb0.x += px * wb1; qb0.y += py * wb1; qb0.z += pz * wb1;
        qb1.x += px * wb1; qb1.y += py * wb1; qb1.z += pz * wb1;
      }
    }
  }

  function separateCutEdge(iA, iB, minD, isPaper, strength) {
    const pA = particles[iA];
    const pB = particles[iB];
    const dx = pB.x - pA.x;
    const dy = pB.y - pA.y;
    const dz = pB.z - pA.z;
    const d = Math.hypot(dx, dy, dz) || 1e-5;
    if (d < minD) {
      const f = (minD - d) * strength / d;
      const sx = dx * f;
      const sy = dy * f;
      const sz = dz * f;
      if (iA !== state.grabbedIdx) {
        pA.x -= sx; pA.y -= sy; pA.z -= sz;
        if (isPaper) {
          pA.ox -= sx; pA.oy -= sy; pA.oz -= sz;
        }
      }
      if (iB !== state.grabbedIdx) {
        pB.x += sx; pB.y += sy; pB.z += sz;
        if (isPaper) {
          pB.ox += sx; pB.oy += sy; pB.oz += sz;
        }
      }
    }
  }

  function separateAllCutEdges(isPaper, strength) {
    const minD1 = isPaper ? Math.max(CFG.CUT_SEP_DIST, 0.22) : CFG.CUT_SEP_DIST;
    const minD2 = isPaper ? Math.max(CFG.CUT_SEP_DIST * 0.85, 0.19) : (CFG.CUT_SEP_DIST * 0.85);
    for (let i = 0; i < N; i++) {
      const cutPos = i / N;
      if (state.c1 > 0 && cutPos < state.c1) {
        separateCutEdge(idx(i, M / 2 - 1), idx(i, M / 2), minD1, isPaper, strength);
      }
      if (isC2Cut(2, cutPos)) {
        separateCutEdge(idx(i, 1), idx(i, 2), minD2, isPaper, strength);
      }
      if (isC2Cut(3, cutPos)) {
        separateCutEdge(idx(i, M - 3), idx(i, M - 2), minD2, isPaper, strength);
      }
    }
  }

  function step(isDraggingOrbit = false) {
    state.simTime += 0.03;
    if (state.dynamoMode && !isDraggingOrbit && App.camera) {
      App.camera.rotateYaw(0.008);
    }

    const isPaper = state.cutMode === 'paper';
    const stiff = clamp(state.paperStiff, 0.2, 3.0);
    const bendMul = stiff <= 1.0 ? stiff * 0.68 : 0.68 + ((stiff - 1.0) / 2.0) * 0.27;
    const stretchMul = stiff <= 1.0 ? 0.80 + 0.16 * stiff : 0.96;

    const dragLen = Math.hypot(pendingDrag.x, pendingDrag.y, pendingDrag.z);
    const baseSubsteps = stiff > 2.0 ? 4 : (stiff > 1.1 ? 3 : 2);
    const dragSubsteps = dragLen > 1e-6 ? Math.min(MAX_DRAG_SUBSTEPS, Math.ceil(dragLen / MAX_SUBSTEP_DRAG)) : 1;
    const substeps = Math.max(baseSubsteps, dragSubsteps);

    const totalIters = Math.round(16 + stiff * 8);
    const itersPerSub = Math.max(3, Math.round(totalIters / substeps));

    const baseDamping = isPaper ? 0.68 : CFG.DAMPING;
    const subDamping = Math.pow(baseDamping, 1 / substeps);
    const maxSubVel = (isPaper ? 0.065 : 0.13) / Math.sqrt(substeps);

    const stepDragX = pendingDrag.x / substeps;
    const stepDragY = pendingDrag.y / substeps;
    const stepDragZ = pendingDrag.z / substeps;
    pendingDrag.x = 0;
    pendingDrag.y = 0;
    pendingDrag.z = 0;

    const grabbed = state.grabbedIdx;
    const dynAmp = 0.0035 / substeps;
    const sepStrength = isPaper ? (0.14 / Math.max(1, substeps * 0.5)) : (0.12 / Math.max(1, substeps * 0.5));

    for (let sub = 0; sub < substeps; sub++) {
      for (let i = 0; i < particles.length; i++) {
        if (i === grabbed) continue;
        const p = particles[i];
        let vx = (p.x - p.ox) * subDamping;
        let vy = (p.y - p.oy) * subDamping;
        let vz = (p.z - p.oz) * subDamping;
        const vLen = Math.hypot(vx, vy, vz);
        if (vLen > maxSubVel) {
          const sc = maxSubVel / vLen;
          vx *= sc; vy *= sc; vz *= sc;
        }
        p.ox = p.x;
        p.oy = p.y;
        p.oz = p.z;
        p.x += vx;
        p.y += vy;
        p.z += vz;

        if (state.dynamoMode) {
          const phase = (p.i / N) * Math.PI * 2 + state.simTime * 1.8;
          const sign = (p.j < M / 2) ? 1 : -1;
          p.y += Math.sin(phase) * dynAmp * sign;
        }
      }

      if (grabbed >= 0) {
        const gp = particles[grabbed];
        gp.x += stepDragX;
        gp.y += stepDragY;
        gp.z += stepDragZ;
        gp.ox = gp.x;
        gp.oy = gp.y;
        gp.oz = gp.z;
      }

      for (let it = 0; it < itersPerSub; it++) {
        solveConstraints(bendMul, stretchMul);
        if (it === itersPerSub - 1 || (substeps <= 3 && it % 3 === 2)) {
          resolveSegmentCollisions();
        }
      }

      if (state.c1 > 0 || state.c2 > 0) {
        separateAllCutEdges(isPaper, sepStrength);
      }
    }

    if (grabbed >= 0) {
      const gp = particles[grabbed];
      gp.ox = gp.x;
      gp.oy = gp.y;
      gp.oz = gp.z;
    }
  }

  function applyPreset(num) {
    const p = PRESETS[num] || PRESETS[1];
    state.presetId = PRESETS[num] ? Number(num) : 1;
    state.c1 = p.c1;
    state.c2 = p.c2;
    state.dynamoMode = p.dynamo;
    state.grabbedIdx = -1;
    initMesh();
    return p;
  }

  function setC1(val) {
    state.c1 = clamp(val, 0, 1);
    return applyCuts();
  }

  function setC2(val) {
    state.c2 = clamp(val, 0, 1);
    return applyCuts();
  }

  function setStiff(val) {
    state.paperStiff = clamp(val, 0.2, 3.0);
  }

  function setCutMode(mode) {
    state.cutMode = (mode === 'cloth') ? 'cloth' : 'paper';
    if (state.cutMode === 'paper') {
      dampVelocities(0.35);
    }
  }

  function pickParticle(mx, my, maxDist = 38) {
    let best = -1;
    let bestD = maxDist;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.sz <= 0.15) continue;
      const d = Math.hypot(p.sx - mx, p.sy - my);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  function grab(index) {
    if (index < 0 || index >= particles.length) {
      state.grabbedIdx = -1;
      pendingDrag.x = 0;
      pendingDrag.y = 0;
      pendingDrag.z = 0;
      return false;
    }
    state.grabbedIdx = index;
    state.grabDepth = particles[index].sz;
    pendingDrag.x = 0;
    pendingDrag.y = 0;
    pendingDrag.z = 0;
    return true;
  }

  function dragGrabbed(dx, dy, w, h) {
    if (state.grabbedIdx < 0 || !App.camera) return false;
    const cam = App.camera.getBasis();
    App.camera.screenDeltaToWorld(dx, dy, state.grabDepth, w, h, cam, dragDelta);
    pendingDrag.x += dragDelta.x;
    pendingDrag.y += dragDelta.y;
    pendingDrag.z += dragDelta.z;
    const len = Math.hypot(pendingDrag.x, pendingDrag.y, pendingDrag.z);
    if (len > MAX_FRAME_DRAG) {
      const sc = MAX_FRAME_DRAG / len;
      pendingDrag.x *= sc;
      pendingDrag.y *= sc;
      pendingDrag.z *= sc;
    }
    return true;
  }

  function releaseGrab() {
    state.grabbedIdx = -1;
    pendingDrag.x = 0;
    pendingDrag.y = 0;
    pendingDrag.z = 0;
  }

  function isGrabbing() {
    return state.grabbedIdx >= 0;
  }

  function getBounds() {
    return App.camera ? App.camera.computeBounds(particles) : null;
  }

  function getMarkerPoints() {
    const markers = { c1: null, c2: null, grabbed: null };
    if (state.c1 > 0 && state.c1 < 1) {
      markers.c1 = particles[idx(Math.floor(state.c1 * N) % N, M / 2 - 1)];
    }
    if (state.c2 > 0 && state.c2 < 1) {
      const j = state.c2 < 0.5 ? 1 : M - 3;
      const localT = state.c2 < 0.5 ? state.c2 * 2 : (state.c2 - 0.5) * 2;
      markers.c2 = particles[idx(Math.floor(localT * N) % N, j)];
    }
    if (state.grabbedIdx >= 0) {
      markers.grabbed = particles[state.grabbedIdx];
    }
    return markers;
  }

  function getStatusText() {
    const modeTag = state.cutMode === 'paper' ? 'Бумага' : 'Ткань';
    return `${modeTag} · ${state.activeConstraints}/${state.totalConstraints}`;
  }

  App.mobius = {
    N,
    M,
    state,
    idx,
    isC2Cut,
    initMesh,
    applyCuts,
    applyPreset,
    step,
    setC1,
    setC2,
    setStiff,
    setCutMode,
    pickParticle,
    grab,
    dragGrabbed,
    releaseGrab,
    isGrabbing,
    getBounds,
    getMarkerPoints,
    getStatusText,
    getParticles: () => particles,
    getQuads: () => quads,
    getConstraints: () => constraints
  };
})();