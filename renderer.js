(() => {
  const App = window.SfiralApp = window.SfiralApp || {};
  const MOB_CFG = App.CONFIG.MOBIUS;
  const SF_CFG = App.CONFIG.SFIRAL;

  let canvas = null;
  let ctx = null;
  let w = 0;
  let h = 0;
  let dpr = 1;

  let cachedTheme = '';
  let theme = {
    isLight: false,
    g1: '#101a33',
    g2: '#050810',
    gd: '#141d3a',
    stroke: 'rgba(255,255,255,0.08)',
    txt: '#eef3ff',
    muted: '#93a8c8',
    panel: 'rgba(12,19,34,0.78)',
    line: 'rgba(140,175,230,0.28)',
    accent: '#16b3c6',
    amber: '#ffb020',
    pink: '#ff2e88',
    ok: '#9ef01a'
  };

  const LX_RAW = 0.5;
  const LY_RAW = 0.8;
  const LZ_RAW = 0.4;
  const LL = Math.hypot(LX_RAW, LY_RAW, LZ_RAW);
  const LX = LX_RAW / LL;
  const LY = LY_RAW / LL;
  const LZ = LZ_RAW / LL;

  const tmpB = { sx: 0, sy: 0, sz: 0 };
  const tmpTarget = { sx: 0, sy: 0, sz: 0 };

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function quintic(t) {
    const u = clamp(t, 0, 1);
    return u * u * u * (10 + u * (-15 + 6 * u));
  }

  function lerpRgb(c1, c2, t) {
    const u = clamp(t, 0, 1);
    return [
      c1[0] + (c2[0] - c1[0]) * u,
      c1[1] + (c2[1] - c1[1]) * u,
      c1[2] + (c2[2] - c1[2]) * u
    ];
  }

  function rgbStr(rgb, mul = 1, alpha = 1) {
    const r = clamp(Math.round(rgb[0] * mul), 0, 255);
    const g = clamp(Math.round(rgb[1] * mul), 0, 255);
    const b = clamp(Math.round(rgb[2] * mul), 0, 255);
    if (alpha >= 0.995) return `rgb(${r},${g},${b})`;
    return `rgba(${r},${g},${b},${clamp(alpha, 0, 1).toFixed(3)})`;
  }

  function getActivePalette() {
    if (App.sfiral && App.sfiral.getColors) {
      return App.sfiral.getColors();
    }
    return SF_CFG.COLORS;
  }

  function sampleCurvatureColor(t) {
    const stops = SF_CFG.CURVATURE_STOPS;
    const u = clamp(t, 0, 1);
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (u >= a.t && u <= b.t) {
        const local = (u - a.t) / (b.t - a.t || 1);
        return lerpRgb(a.rgb, b.rgb, local);
      }
    }
    return stops[stops.length - 1].rgb;
  }

  function sampleSfiralZoneColor(s, pal) {
    const left = pal.leftCoil || SF_CFG.COLORS.leftCoil;
    const mid = pal.sZone || SF_CFG.COLORS.sZone;
    const right = pal.rightCoil || SF_CFG.COLORS.rightCoil;
    const wZone = 0.36;

    if (s <= -wZone) return left;
    if (s >= wZone) return right;
    if (s < 0) return lerpRgb(left, mid, quintic((s + wZone) / wZone));
    return lerpRgb(mid, right, quintic(s / wZone));
  }

  function shadeCutBand(rgb, band, openAmount) {
    if (band < 0 || openAmount <= 0.01) return rgb;
    const bandTargets = MOB_CFG.BAND_COLORS;
    const idx = clamp(Math.round(band), 0, 3);
    const mixAmt = 0.22 * clamp(openAmount, 0, 1);
    return lerpRgb(rgb, bandTargets[idx], mixAmt);
  }

  function refreshTheme(force = false) {
    const htmlEl = document.documentElement;
    const attr = htmlEl.getAttribute('data-theme') || 'dark';
    if (!force && attr === cachedTheme) return;

    cachedTheme = attr;
    const cs = getComputedStyle(htmlEl);
    const read = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;

    theme = {
      isLight: attr === 'light',
      g1: read('--bg-grad-1', attr === 'light' ? '#ffffff' : '#101a33'),
      g2: read('--bg-grad-2', attr === 'light' ? '#dfe6f2' : '#050810'),
      gd: read('--bg-dynamo', attr === 'light' ? '#e8eefc' : '#141d3a'),
      stroke: read('--mesh-stroke', attr === 'light' ? 'rgba(20,30,50,0.10)' : 'rgba(255,255,255,0.08)'),
      txt: read('--txt', attr === 'light' ? '#141b2d' : '#eef3ff'),
      muted: read('--muted', attr === 'light' ? '#52627a' : '#93a8c8'),
      panel: read('--panel', attr === 'light' ? 'rgba(255,255,255,0.86)' : 'rgba(12,19,34,0.82)'),
      line: read('--line', attr === 'light' ? 'rgba(25,45,85,0.18)' : 'rgba(140,175,230,0.26)'),
      accent: read('--accent', attr === 'light' ? '#0c8fa1' : '#16b3c6'),
      amber: read('--amber', attr === 'light' ? '#c97f00' : '#ffb020'),
      pink: read('--accent2', attr === 'light' ? '#d61c6e' : '#ff2e88'),
      ok: read('--ok', attr === 'light' ? '#4d8f00' : '#9ef01a')
    };
  }

  function init(canvasEl) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d');
    refreshTheme(true);
    resize();
  }

  function resize() {
    if (!canvas || !ctx) return { w: 0, h: 0, dpr: 1 };
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth || window.innerWidth;
    h = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h, dpr };
  }

  function drawBackground(dynamoMode) {
    const grad = ctx.createRadialGradient(
      w * 0.5, h * 0.42, 20,
      w * 0.5, h * 0.5, Math.max(w, h) * 0.72
    );
    grad.addColorStop(0, dynamoMode ? theme.gd : theme.g1);
    grad.addColorStop(1, theme.g2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  function drawPivot(cam) {
    App.camera.projectPoint(cam.tx, cam.ty, cam.tz, cam, w, h, tmpTarget);
    if (tmpTarget.sz <= 0.15) return;

    const axisLen = 0.34;
    const axes = [
      { dx: axisLen, dy: 0, dz: 0, col: theme.isLight ? 'rgba(210,55,55,0.75)' : 'rgba(255,105,105,0.78)' },
      { dx: 0, dy: axisLen, dz: 0, col: theme.isLight ? 'rgba(55,145,25,0.75)' : 'rgba(158,240,26,0.78)' },
      { dx: 0, dy: 0, dz: axisLen, col: theme.isLight ? 'rgba(12,135,175,0.75)' : 'rgba(53,208,255,0.78)' }
    ];

    ctx.save();
    ctx.lineWidth = 1.35;
    for (let i = 0; i < axes.length; i++) {
      const a = axes[i];
      App.camera.projectPoint(cam.tx + a.dx, cam.ty + a.dy, cam.tz + a.dz, cam, w, h, tmpB);
      if (tmpB.sz <= 0.15) continue;
      ctx.strokeStyle = a.col;
      ctx.beginPath();
      ctx.moveTo(tmpTarget.sx, tmpTarget.sy);
      ctx.lineTo(tmpB.sx, tmpB.sy);
      ctx.stroke();
    }

    const r = 7;
    const ringCol = theme.isLight ? 'rgba(20,30,50,0.52)' : 'rgba(238,243,255,0.55)';
    ctx.strokeStyle = ringCol;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(tmpTarget.sx, tmpTarget.sy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(tmpTarget.sx - r - 4, tmpTarget.sy);
    ctx.lineTo(tmpTarget.sx - r + 2, tmpTarget.sy);
    ctx.moveTo(tmpTarget.sx + r - 2, tmpTarget.sy);
    ctx.lineTo(tmpTarget.sx + r + 4, tmpTarget.sy);
    ctx.moveTo(tmpTarget.sx, tmpTarget.sy - r - 4);
    ctx.lineTo(tmpTarget.sx, tmpTarget.sy - r + 2);
    ctx.moveTo(tmpTarget.sx, tmpTarget.sy + r - 2);
    ctx.lineTo(tmpTarget.sx, tmpTarget.sy + r + 4);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(tmpTarget.sx, tmpTarget.sy, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = theme.accent;
    ctx.fill();
    ctx.restore();
  }

  function drawDot(p, radius, fill, stroke, lineWidth = 2) {
    if (!p || p.sz <= 0.15) return;
    ctx.beginPath();
    ctx.arc(p.sx, p.sy, radius, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  function drawSfiralMarker(p, label, fill, radius = 5.0) {
    if (!p || p.sz <= 0.15) return;
    drawDot(p, radius, fill, theme.isLight ? '#ffffff' : '#070b14', 1.5);
    if (!label) return;

    ctx.save();
    ctx.font = '700 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = theme.isLight ? 'rgba(255,255,255,0.92)' : 'rgba(7,11,20,0.88)';
    ctx.lineWidth = 3;
    ctx.strokeText(label, p.sx + 9, p.sy);
    ctx.fillStyle = theme.txt;
    ctx.fillText(label, p.sx + 9, p.sy);
    ctx.restore();
  }

  function drawCurvatureLegend(geom) {
    const kMin = geom.minKappa || 0;
    const kMax = geom.maxKappa || 0;

    const fmtK = (v) => {
      if (v >= 100) return v.toFixed(0);
      if (v >= 10) return v.toFixed(1);
      if (v >= 1) return v.toFixed(2);
      if (v >= 0.01) return v.toFixed(3);
      return v.toFixed(4);
    };

    const boxW = w < 640 ? 128 : 162;
    const boxH = 44;
    const x = w - boxW - (w < 640 ? 10 : 12);
    const y = w < 640 ? 58 : 62;

    ctx.save();
    ctx.fillStyle = theme.panel;
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, y, boxW, boxH, 10);
    } else {
      ctx.rect(x, y, boxW, boxH);
    }
    ctx.fill();
    ctx.stroke();

    const pad = 10;
    const barW = boxW - pad * 2;
    const barX = x + pad;
    const barY = y + 20;
    const barH = 7;

    const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    const stops = SF_CFG.CURVATURE_STOPS;
    for (let i = 0; i < stops.length; i++) {
      grad.addColorStop(stops[i].t, rgbStr(stops[i].rgb));
    }
    ctx.fillStyle = grad;
    ctx.fillRect(barX, barY, barW, barH);

    ctx.font = '700 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = theme.txt;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('Кривизна κ(t)', barX, y + 6);

    ctx.font = '600 9.5px ui-monospace, Consolas, monospace';
    ctx.fillStyle = theme.muted;
    ctx.fillText(fmtK(kMin), barX, y + 30);
    ctx.textAlign = 'right';
    ctx.fillText(fmtK(kMax), barX + barW, y + 30);
    ctx.restore();
  }

  function renderMobius(cam, showPivot) {
    const mob = App.mobius;
    if (!mob) return;
    const particles = mob.getParticles();
    if (!particles || particles.length === 0) return;

    const quads = mob.getQuads();
    const c1 = mob.state.c1;
    const dynamoMode = mob.state.dynamoMode;

    App.camera.projectList(particles, cam, w, h);

    const drawList = [];
    for (let k = 0; k < quads.length; k++) {
      const q = quads[k];
      if (q.grp === 1 && c1 > 0 && q.cutPos < c1) continue;
      if ((q.grp === 2 || q.grp === 3) && mob.isC2Cut(q.grp, q.cutPos)) continue;
      const pa = particles[q.a];
      const pb = particles[q.b];
      const pc = particles[q.c];
      const pd = particles[q.d];
      const z = (pa.sz + pb.sz + pc.sz + pd.sz) * 0.25;
      if (z <= 0.15) continue;
      drawList.push({ q, pa, pb, pc, pd, z });
    }
    drawList.sort((u, v) => v.z - u.z);

    const baseShade = theme.isLight ? 0.52 : 0.34;
    const diffShade = theme.isLight ? 0.48 : 0.66;
    const bandColors = MOB_CFG.BAND_COLORS;
    const dynPos = MOB_CFG.DYNAMO_COLORS.pos;
    const dynNeg = MOB_CFG.DYNAMO_COLORS.neg;

    ctx.strokeStyle = theme.stroke;
    ctx.lineWidth = 0.6;

    for (let k = 0; k < drawList.length; k++) {
      const { q, pa, pb, pc, pd } = drawList[k];
      const v1x = pb.x - pa.x, v1y = pb.y - pa.y, v1z = pb.z - pa.z;
      const v2x = pd.x - pa.x, v2y = pd.y - pa.y, v2z = pd.z - pa.z;
      let nx = v1y * v2z - v1z * v2y;
      let ny = v1z * v2x - v1x * v2z;
      let nz = v1x * v2y - v1y * v2x;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;

      const dot = Math.abs(nx * LX + ny * LY + nz * LZ);
      const shade = baseShade + diffShade * dot;
      const col = dynamoMode ? (q.band < 2 ? dynPos : dynNeg) : bandColors[q.band];

      ctx.beginPath();
      ctx.moveTo(pa.sx, pa.sy);
      ctx.lineTo(pb.sx, pb.sy);
      ctx.lineTo(pc.sx, pc.sy);
      ctx.lineTo(pd.sx, pd.sy);
      ctx.closePath();
      ctx.fillStyle = rgbStr(col, shade, 1);
      ctx.fill();
      ctx.stroke();
    }

    if (showPivot) {
      drawPivot(cam);
    }

    const markers = mob.getMarkerPoints();
    if (markers.c1) drawDot(markers.c1, 6, '#ffb020', '#ffffff', 2);
    if (markers.c2) drawDot(markers.c2, 6, '#ff2e88', '#ffffff', 2);
    if (markers.grabbed && markers.grabbed.sz > 0.15) {
      ctx.beginPath();
      ctx.arc(markers.grabbed.sx, markers.grabbed.sy, 8, 0, Math.PI * 2);
      ctx.strokeStyle = '#9ef01a';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  function renderSfiral(cam, showPivot) {
    const sf = App.sfiral;
    if (!sf) return;
    const geom = sf.getGeometry();
    if (!geom || !geom.allPoints || geom.allPoints.length === 0) return;

    App.camera.projectList(geom.allPoints, cam, w, h);

    const pal = getActivePalette();
    const baseShade = theme.isLight ? 0.56 : 0.36;
    const diffShade = theme.isLight ? 0.44 : 0.64;
    const isDirac = geom.key === 'dirac';
    const isDuplex = geom.colorMode === 1;
    const diracBack = SF_CFG.COLORS.diracBack;
    const duplexRed = pal.duplexRed || SF_CFG.COLORS.duplexRed || [222, 34, 34];
    const duplexBlue = pal.duplexBlue || SF_CFG.COLORS.duplexBlue || [24, 114, 224];
    const duplexEdge = pal.duplexEdge || SF_CFG.COLORS.duplexEdge || [188, 198, 212];

    const outerStroke = isDuplex
      ? rgbStr(duplexEdge, theme.isLight ? 0.75 : 0.92, 0.95)
      : (theme.isLight ? 'rgba(18,28,48,0.42)' : 'rgba(235,244,255,0.34)');
    const guideStroke = theme.isLight ? 'rgba(20,32,56,0.28)' : 'rgba(255,255,255,0.26)';
    const cut1Stroke = theme.isLight ? '#d98200' : '#ffb020';
    const cut2Stroke = theme.isLight ? '#d61c6e' : '#ff2e88';

    const items = [];
    const ribbons = geom.ribbons || [];

    for (let rIdx = 0; rIdx < ribbons.length; rIdx++) {
      const rb = ribbons[rIdx];
      const pts = rb.pts;
      const quads = rb.quads;
      const edges = rb.edges;

      for (let k = 0; k < quads.length; k++) {
        const q = quads[k];
        const pa = pts[q.a];
        const pb = pts[q.b];
        const pc = pts[q.c];
        const pd = pts[q.d];
        const z = (pa.sz + pb.sz + pc.sz + pd.sz) * 0.25;
        if (z <= 0.15) continue;

        const v1x = pb.x - pa.x, v1y = pb.y - pa.y, v1z = pb.z - pa.z;
        const v2x = pd.x - pa.x, v2y = pd.y - pa.y, v2z = pd.z - pa.z;
        let nx = v1y * v2z - v1z * v2y;
        let ny = v1z * v2x - v1x * v2z;
        let nz = v1x * v2y - v1y * v2x;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;

        const dot = Math.abs(nx * LX + ny * LY + nz * LZ);
        const shade = baseShade + diffShade * dot;

        const vx = cam.ex - pa.x;
        const vy = cam.ey - pa.y;
        const vz = cam.ez - pa.z;
        const isFront = (nx * vx + ny * vy + nz * vz) >= 0;

        let rgb;
        if (geom.showCurvature) {
          rgb = sampleCurvatureColor(q.kNorm);
        } else if (isDuplex) {
          rgb = isFront ? duplexRed : duplexBlue;
        } else {
          rgb = sampleSfiralZoneColor(q.s, pal);
          if (isDirac && !isFront) {
            rgb = lerpRgb(diracBack, rgb, 0.22);
          }
        }

        if (!geom.showCurvature && !isDuplex && q.band >= 0) {
          rgb = shadeCutBand(rgb, q.band, q.open);
        }

        items.push({
          kind: 1,
          z,
          pa, pb, pc, pd,
          fill: rgbStr(rgb, shade, rb.alpha)
        });
      }

      for (let k = 0; k < edges.length; k++) {
        const ed = edges[k];
        const pa = pts[ed.a];
        const pb = pts[ed.b];
        const z = (pa.sz + pb.sz) * 0.5 - 0.008;
        if (z <= 0.15) continue;

        let stroke = outerStroke;
        let lw = isDuplex ? 1.35 : 1.05;
        if (ed.kind === 'cut1') {
          stroke = cut1Stroke;
          lw = 2.1;
        } else if (ed.kind === 'cut2') {
          stroke = cut2Stroke;
          lw = 1.95;
        } else if (ed.kind === 'guide') {
          stroke = guideStroke;
          lw = 0.85;
        }

        items.push({
          kind: 0,
          z,
          ax: pa.sx, ay: pa.sy,
          bx: pb.sx, by: pb.sy,
          stroke,
          lw
        });
      }
    }

    items.sort((u, v) => v.z - u.z);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      if (it.kind === 1) {
        ctx.beginPath();
        ctx.moveTo(it.pa.sx, it.pa.sy);
        ctx.lineTo(it.pb.sx, it.pb.sy);
        ctx.lineTo(it.pc.sx, it.pc.sy);
        ctx.lineTo(it.pd.sx, it.pd.sy);
        ctx.closePath();
        ctx.fillStyle = it.fill;
        ctx.fill();
        ctx.strokeStyle = it.fill;
        ctx.lineWidth = 0.55;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(it.ax, it.ay);
        ctx.lineTo(it.bx, it.by);
        ctx.strokeStyle = it.stroke;
        ctx.lineWidth = it.lw;
        ctx.stroke();
      }
    }

    if (showPivot) {
      drawPivot(cam);
    }

    const markers = geom.markers;
    if (markers) {
      if (markers.vMinus) drawSfiralMarker(markers.vMinus, 'V⁻', '#ffb020');
      if (markers.sNodes) {
        for (let i = 0; i < markers.sNodes.length; i++) {
          const sn = markers.sNodes[i];
          drawSfiralMarker(sn.p, sn.label, '#9ef01a', sn.label ? 5.0 : 3.8);
        }
      }
      if (markers.vPlus) drawSfiralMarker(markers.vPlus, 'V⁺', '#16b3c6');
      if (markers.cutC1) {
        for (let i = 0; i < markers.cutC1.length; i++) {
          drawDot(markers.cutC1[i], 6, '#ffb020', '#ffffff', 2);
        }
      }
      if (markers.cutC2) {
        for (let i = 0; i < markers.cutC2.length; i++) {
          drawDot(markers.cutC2[i], 6, '#ff2e88', '#ffffff', 2);
        }
      }
    }

    if (geom.showCurvature) {
      drawCurvatureLegend(geom);
    }
  }

  function render(opts) {
    if (!ctx || w <= 0 || h <= 0) return;
    refreshTheme(false);

    const activeModel = (opts && opts.activeModel) || 'mobius';
    const showPivot = !opts || opts.showPivot !== false;
    const isDynamo = activeModel === 'mobius' && App.mobius && App.mobius.state.dynamoMode;

    drawBackground(isDynamo);
    const cam = App.camera.getBasis();

    if (activeModel === 'sfiral') {
      renderSfiral(cam, showPivot);
    } else {
      renderMobius(cam, showPivot);
    }
  }

  App.renderer = {
    init,
    resize,
    getSize: () => ({ w, h, dpr }),
    invalidateTheme: () => refreshTheme(true),
    render
  };
})();