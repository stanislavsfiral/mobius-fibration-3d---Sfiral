(() => {
  const App = window.SfiralApp = window.SfiralApp || {};
  const CFG = App.CONFIG.CAMERA;

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  const state = {
    yaw: CFG.DEFAULT_YAW,
    pitch: CFG.DEFAULT_PITCH,
    dist: CFG.DEFAULT_DIST,
    target: { x: 0, y: 0, z: 0 },
    goalTarget: { x: 0, y: 0, z: 0 },
    goalDist: CFG.DEFAULT_DIST,
    hasGoalDist: false
  };

  function getViewport(w, h) {
    const isMobile = w < 640;
    const fov = Math.min(w, h) * (isMobile ? CFG.FOV_MOBILE : CFG.FOV_DESKTOP);
    const cx = w * 0.5;
    const cy = h * (isMobile ? CFG.CENTER_Y_MOBILE : CFG.CENTER_Y_DESKTOP);
    return { fov, cx, cy, isMobile };
  }

  // Базис орбитальной камеры вокруг реального центра (state.target)
  function getBasis() {
    const cy = Math.cos(state.yaw);
    const sy = Math.sin(state.yaw);
    const cp = Math.cos(state.pitch);
    const sp = Math.sin(state.pitch);

    const tx = state.target.x;
    const ty = state.target.y;
    const tz = state.target.z;

    const ox = state.dist * cp * sy;
    const oy = state.dist * sp;
    const oz = state.dist * cp * cy;

    const ex = tx + ox;
    const ey = ty + oy;
    const ez = tz + oz;

    // Направление взгляда: строго от глаза к пивоту target
    const fl = Math.hypot(ox, oy, oz) || 1;
    const fx = -ox / fl;
    const fy = -oy / fl;
    const fz = -oz / fl;

    // Правая ось экрана: forward × worldUp (как в версии 6)
    let rx = -fz;
    let ry = 0;
    let rz = fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl;
    rz /= rl;

    // Верхняя ось экрана: right × forward
    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;

    return { ex, ey, ez, fx, fy, fz, rx, ry, rz, ux, uy, uz, tx, ty, tz };
  }

  function projectPoint(x, y, z, cam, w, h, out) {
    const vp = getViewport(w, h);
    const dx = x - cam.ex;
    const dy = y - cam.ey;
    const dz = z - cam.ez;

    const pz = dx * cam.fx + dy * cam.fy + dz * cam.fz;
    const px = dx * cam.rx + dy * cam.ry + dz * cam.rz;
    const py = dx * cam.ux + dy * cam.uy + dz * cam.uz;

    const safeZ = pz > 0.1 ? pz : 0.1;
    const s = vp.fov / safeZ;

    const res = out || { sx: 0, sy: 0, sz: 0 };
    res.sx = vp.cx + px * s;
    res.sy = vp.cy - py * s;
    res.sz = pz;
    return res;
  }

  function projectList(points, cam, w, h) {
    const vp = getViewport(w, h);
    const fov = vp.fov;
    const cx = vp.cx;
    const cy = vp.cy;

    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const dx = p.x - cam.ex;
      const dy = p.y - cam.ey;
      const dz = p.z - cam.ez;

      const pz = dx * cam.fx + dy * cam.fy + dz * cam.fz;
      const px = dx * cam.rx + dy * cam.ry + dz * cam.rz;
      const py = dx * cam.ux + dy * cam.uy + dz * cam.uz;

      const s = pz > 0.1 ? fov / pz : fov / 0.1;
      p.sx = cx + px * s;
      p.sy = cy - py * s;
      p.sz = pz;
    }
  }

  // Перевод экранного сдвига (dx, dy) в мировой вектор на глубине depth
  function screenDeltaToWorld(dx, dy, depth, w, h, cam, out) {
    const vp = getViewport(w, h);
    const scale = (depth > 0.1 ? depth : state.dist) / vp.fov;
    const res = out || { x: 0, y: 0, z: 0 };
    res.x = (cam.rx * dx - cam.ux * dy) * scale;
    res.y = (cam.ry * dx - cam.uy * dy) * scale;
    res.z = (cam.rz * dx - cam.uz * dy) * scale;
    return res;
  }

  // Вычисление центра габаритов (визуальный пивот) и ограничивающего радиуса
  function computeBounds(points) {
    const n = points ? points.length : 0;
    if (n === 0) return null;

    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    let sumX = 0, sumY = 0, sumZ = 0;

    for (let i = 0; i < n; i++) {
      const p = points[i];
      if (!p) continue;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
      sumX += p.x;
      sumY += p.y;
      sumZ += p.z;
    }

    if (!Number.isFinite(minX)) return null;

    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;

    let maxRSq = 0;
    for (let i = 0; i < n; i++) {
      const p = points[i];
      if (!p) continue;
      const dx = p.x - cx;
      const dy = p.y - cy;
      const dz = p.z - cz;
      const rSq = dx * dx + dy * dy + dz * dz;
      if (rSq > maxRSq) maxRSq = rSq;
    }

    return {
      cx, cy, cz,
      massX: sumX / n,
      massY: sumY / n,
      massZ: sumZ / n,
      minX, maxX, minY, maxY, minZ, maxZ,
      radius: Math.sqrt(maxRSq),
      count: n
    };
  }

  function setTarget(x, y, z, instant = false) {
    state.goalTarget.x = x;
    state.goalTarget.y = y;
    state.goalTarget.z = z;
    if (instant) {
      state.target.x = x;
      state.target.y = y;
      state.target.z = z;
    }
  }

  function setTargetFromBounds(bounds, instant = false) {
    if (!bounds) {
      setTarget(0, 0, 0, instant);
      return;
    }
    setTarget(bounds.cx, bounds.cy, bounds.cz, instant);
  }

  function setDistance(d, instant = false) {
    const clamped = clamp(d, CFG.MIN_DIST, CFG.MAX_DIST);
    state.goalDist = clamped;
    if (instant) {
      state.dist = clamped;
      state.hasGoalDist = false;
    } else {
      state.hasGoalDist = true;
    }
  }

  function fitRadius(radius, instant = false) {
    const r = Math.max(0.5, radius || CFG.TARGET_RADIUS);
    // Удобная дистанция обзора с небольшим запасом под панель управления
    setDistance(r * 2.6, instant);
  }

  function orbit(dx, dy, speed = 0.008) {
    state.yaw -= dx * speed;
    state.pitch = clamp(state.pitch + dy * speed, CFG.MIN_PITCH, CFG.MAX_PITCH);
  }

  function rotateYaw(delta) {
    state.yaw += delta;
  }

  function zoomWheel(deltaY) {
    state.hasGoalDist = false;
    state.dist = clamp(state.dist * Math.exp(deltaY * 0.001), CFG.MIN_DIST, CFG.MAX_DIST);
    state.goalDist = state.dist;
  }

  // Масштаб для жеста «щипок» (ratio > 1 -> пальцы расходятся -> приближение)
  function zoomPinch(ratio) {
    if (!Number.isFinite(ratio) || ratio <= 0) return;
    state.hasGoalDist = false;
    state.dist = clamp(state.dist / ratio, CFG.MIN_DIST, CFG.MAX_DIST);
    state.goalDist = state.dist;
  }

  function pan(dx, dy, w, h) {
    const cam = getBasis();
    const d = screenDeltaToWorld(dx, dy, state.dist, w, h, cam);
    // Сдвиг пивота противоположен движению курсора, чтобы модель «ехала» за пальцем
    state.target.x -= d.x;
    state.target.y -= d.y;
    state.target.z -= d.z;
    state.goalTarget.x = state.target.x;
    state.goalTarget.y = state.target.y;
    state.goalTarget.z = state.target.z;
  }

  function step(dt = 0.016) {
    const safeDt = clamp(dt, 0.001, 0.1);
    const alpha = 1 - Math.exp(-10 * safeDt);

    const dx = state.goalTarget.x - state.target.x;
    const dy = state.goalTarget.y - state.target.y;
    const dz = state.goalTarget.z - state.target.z;

    if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1e-4) {
      state.target.x += dx * alpha;
      state.target.y += dy * alpha;
      state.target.z += dz * alpha;
    } else {
      state.target.x = state.goalTarget.x;
      state.target.y = state.goalTarget.y;
      state.target.z = state.goalTarget.z;
    }

    if (state.hasGoalDist) {
      const dd = state.goalDist - state.dist;
      if (Math.abs(dd) > 1e-3) {
        state.dist += dd * alpha;
      } else {
        state.dist = state.goalDist;
        state.hasGoalDist = false;
      }
    }
  }

  function reset(bounds, instant = false) {
    state.yaw = CFG.DEFAULT_YAW;
    state.pitch = CFG.DEFAULT_PITCH;
    if (bounds) {
      setTargetFromBounds(bounds, instant);
      fitRadius(bounds.radius, instant);
    } else {
      setTarget(0, 0, 0, instant);
      setDistance(CFG.DEFAULT_DIST, instant);
    }
  }

  App.camera = {
    state,
    getViewport,
    getBasis,
    projectPoint,
    projectList,
    screenDeltaToWorld,
    computeBounds,
    setTarget,
    setTargetFromBounds,
    setDistance,
    fitRadius,
    orbit,
    rotateYaw,
    zoomWheel,
    zoomPinch,
    pan,
    step,
    reset
  };
})();