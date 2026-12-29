(() => {
  const App = window.SfiralApp = window.SfiralApp || {};
  const canvas = document.getElementById('c');
  if (!canvas) return;
  let activeModel = 'mobius';
  let toolMode = 'grab';
  let draggingOrbit = false;
  let draggingPan = false;
  let lastX = 0;
  let lastY = 0;
  const activePointers = new Map();
  let prevPinchDist = 0;
  let prevPinchMidX = 0;
  let prevPinchMidY = 0;
  let lastFrameTime = performance.now();
  const STATIC_CAMERA_KEYS = new Set([
    'c1', 'c2', 'cutGap', 'Rb', 'omega0Mul', 'diracTurns', 'diracPhase',
    'colorMode', 'sFlip', 'sFlipAlt', 'diracRigidity', 'twistMode',
    'meshDensity', 'twistProfile', 'twistWidth'
  ]);
  function getModelsLib() {
    if (App.modelsLib) return App.modelsLib;
    if (window.ModelsLibrary) return window.ModelsLibrary;
    if (window.App && window.App.modelsLib) return window.App.modelsLib;
    return null;
  }
  function getActiveBounds() {
    if (activeModel === 'sfiral' && App.sfiral) {
      return App.sfiral.getBounds();
    }
    return App.mobius ? App.mobius.getBounds() : null;
  }
  function centerCamera(instant = false, refit = true) {
    const bounds = getActiveBounds();
    if (!bounds || !App.camera) return;
    App.camera.setTargetFromBounds(bounds, instant);
    if (refit) {
      App.camera.fitRadius(bounds.radius, instant);
    }
  }
  function resetCameraToActive(instant = false) {
    const bounds = getActiveBounds();
    if (App.camera) {
      App.camera.reset(bounds, instant);
    }
  }
  function selectModel(model) {
    const next = model === 'sfiral' ? 'sfiral' : 'mobius';
    if (activeModel === next) return;
    activeModel = next;
    draggingOrbit = false;
    draggingPan = false;
    App.mobius.releaseGrab();
    App.ui.setActiveModel(activeModel);
    if (activeModel === 'sfiral') {
      if (!App.sfiral.state.libraryId) {
        App.ui.renderSfiralControls(App.sfiral.state.presetId);
        App.ui.updateSfiralCard(App.sfiral.state.presetId);
      }
      App.ui.syncPlayButton();
      App.ui.syncCurvatureButton();
    } else {
      App.ui.syncMobiusControls();
      App.ui.updateMobiusCard(App.mobius.state.presetId);
    }
    centerCamera(false, true);
  }
  function selectMobiusPreset(num) {
    App.mobius.applyPreset(num);
    App.ui.syncMobiusControls();
    App.ui.updateMobiusCard(num);
    centerCamera(false, true);
  }
  function selectSfiralPreset(num) {
    App.sfiral.applyPreset(num);
    App.ui.renderSfiralControls(num);
    App.ui.updateSfiralCard(num);
    App.ui.syncPlayButton();
    App.ui.syncCurvatureButton();
    centerCamera(false, true);
  }
  function selectLibraryModel(id, model) {
    if (!App.sfiral) return;
    const cleanId = id ? String(id) : '';
    if (!cleanId) {
      const presetId = (App.sfiral.state && App.sfiral.state.presetId) || 1;
      App.sfiral.applyPreset(presetId);
      App.ui.renderSfiralControls(presetId);
      App.ui.updateSfiralCard(presetId);
      App.ui.syncPlayButton();
      App.ui.syncCurvatureButton();
      App.ui.updateStatus();
      centerCamera(false, true);
      return;
    }
    if (App.sfiral.state.libraryId !== cleanId) {
      App.sfiral.loadLibraryModel(cleanId);
    }
    App.ui.refreshLibrarySelect(cleanId);
    App.ui.renderSfiralControls(App.sfiral.state.presetId);
    App.ui.syncPlayButton();
    App.ui.syncCurvatureButton();
    const lib = getModelsLib();
    const list = lib && typeof lib.getAll === 'function' ? lib.getAll() : [];
    const found = model || list.find((m) => String(m.id) === cleanId);
    if (found) {
      App.ui.updateCardContent(
        found.short || found.name || 'Библиотека',
        found.title || found.name || cleanId,
        found.description || found.text || 'Модель из библиотеки Desmos / .txt.',
        found.src || 'models_library.js'
      );
    }
    App.ui.updateStatus();
    centerCamera(false, true);
  }
  function importLibraryTxt(content, fileName) {
    const lib = getModelsLib();
    if (!lib || typeof lib.importTxt !== 'function') {
      App.ui.showToast('Библиотека моделей недоступна');
      return;
    }
    const imported = lib.importTxt(content, fileName);
    if (!imported || imported.error) {
      App.ui.showToast((imported && imported.error) || 'Не удалось импортировать файл');
      return;
    }
    const id = String(imported.id);
    App.ui.refreshLibrarySelect(id);
    selectLibraryModel(id, imported);
    const n = imported.pointCount ||
      (imported.links && imported.links[0] && imported.links[0].points.length) || 0;
    App.ui.showToast(`Импортировано: ${imported.name} · ${n} точек`);
  }
  function resetActive() {
    draggingOrbit = false;
    draggingPan = false;
    App.mobius.releaseGrab();
    if (activeModel === 'sfiral') {
      App.sfiral.setPlaying(false);
      const libId = App.sfiral.state.libraryId;
      if (libId) {
        App.sfiral.loadLibraryModel(libId);
        App.ui.refreshLibrarySelect(libId);
        App.ui.renderSfiralControls(App.sfiral.state.presetId);
      } else {
        App.sfiral.applyPreset(App.sfiral.state.presetId);
        App.ui.renderSfiralControls(App.sfiral.state.presetId);
        App.ui.updateSfiralCard(App.sfiral.state.presetId);
      }
      App.ui.syncPlayButton();
      App.ui.syncCurvatureButton();
    } else {
      App.mobius.setStiff(App.CONFIG.MOBIUS.DEFAULT_STIFF);
      App.mobius.applyPreset(App.mobius.state.presetId);
      App.ui.syncMobiusControls();
      App.ui.updateMobiusCard(App.mobius.state.presetId);
    }
    resetCameraToActive(false);
  }
  function pointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }
  function getPinchMetrics() {
    const iter = activePointers.values();
    const a = iter.next().value;
    const b = iter.next().value;
    return {
      dist: Math.hypot(b.x - a.x, b.y - a.y),
      midX: (a.x + b.x) * 0.5,
      midY: (a.y + b.y) * 0.5
    };
  }
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_) {}
    const pos = pointerPos(e);
    activePointers.set(e.pointerId, pos);
    if (activePointers.size === 2) {
      App.mobius.releaseGrab();
      draggingOrbit = false;
      draggingPan = false;
      const m = getPinchMetrics();
      prevPinchDist = m.dist;
      prevPinchMidX = m.midX;
      prevPinchMidY = m.midY;
      return;
    }
    if (activePointers.size > 2) return;
    lastX = pos.x;
    lastY = pos.y;
    if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
      draggingPan = true;
      return;
    }
    if (e.button === 2 || activeModel === 'sfiral' || toolMode === 'orbit') {
      draggingOrbit = true;
      return;
    }
    const picked = App.mobius.pickParticle(pos.x, pos.y);
    if (picked >= 0) {
      App.mobius.grab(picked);
    } else {
      draggingOrbit = true;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const pos = pointerPos(e);
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, pos);
    }
    const size = App.renderer.getSize();
    if (activePointers.size >= 2) {
      const m = getPinchMetrics();
      if (prevPinchDist > 1 && m.dist > 1) {
        App.camera.zoomPinch(m.dist / prevPinchDist);
      }
      const mdx = m.midX - prevPinchMidX;
      const mdy = m.midY - prevPinchMidY;
      if (Math.abs(mdx) + Math.abs(mdy) > 0) {
        App.camera.pan(mdx, mdy, size.w, size.h);
      }
      prevPinchDist = m.dist;
      prevPinchMidX = m.midX;
      prevPinchMidY = m.midY;
      return;
    }
    const dx = pos.x - lastX;
    const dy = pos.y - lastY;
    lastX = pos.x;
    lastY = pos.y;
    if (App.mobius.isGrabbing()) {
      App.mobius.dragGrabbed(dx, dy, size.w, size.h);
    } else if (draggingPan) {
      App.camera.pan(dx, dy, size.w, size.h);
    } else if (draggingOrbit) {
      App.camera.orbit(dx, dy);
    }
  });
  function handlePointerEnd(e) {
    activePointers.delete(e.pointerId);
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch (_) {}
    if (activePointers.size === 1) {
      const remaining = activePointers.values().next().value;
      lastX = remaining.x;
      lastY = remaining.y;
      prevPinchDist = 0;
      draggingPan = false;
      draggingOrbit = true;
      return;
    }
    if (activePointers.size === 0) {
      prevPinchDist = 0;
      draggingOrbit = false;
      draggingPan = false;
      App.mobius.releaseGrab();
    }
  }
  canvas.addEventListener('pointerup', handlePointerEnd);
  canvas.addEventListener('pointercancel', handlePointerEnd);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    App.camera.zoomWheel(e.deltaY);
  }, { passive: false });
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) * 0.001));
    lastFrameTime = now;
    if (activeModel === 'mobius') {
      App.mobius.step(draggingOrbit);
    } else if (App.sfiral) {
      const rebuilt = App.sfiral.step(dt, draggingOrbit);
      if (rebuilt) {
        App.ui.syncSfiralDynamicParam('diracPhase', App.sfiral.state.params.diracPhase);
        App.ui.updateStatus();
      }
    }
    App.camera.step(dt);
    App.renderer.render({
      activeModel,
      showPivot: App.ui.getShowPivot()
    });
    requestAnimationFrame(loop);
  }
  function boot() {
    const missing = ['CONFIG', 'camera', 'renderer', 'mobius', 'sfiral', 'ui'].filter((k) => !App[k]);
    if (missing.length) {
      const div = document.createElement('div');
      div.className = 'boot-error';
      div.textContent = 'Не загружены модули: ' + missing.join(', ') + '. Проверьте, что все .js файлы лежат рядом с index.html.';
      document.body.appendChild(div);
      return;
    }
    App.renderer.init(canvas);
    App.mobius.applyPreset(1);
    App.sfiral.applyPreset(1);
    App.ui.init({
      onSelectModel: selectModel,
      onMobiusPreset: selectMobiusPreset,
      onSfiralPreset: selectSfiralPreset,
      onLibraryModelChange: selectLibraryModel,
      onLibraryImport: importLibraryTxt,
      onSfiralParamChange: (key) => {
        if (!STATIC_CAMERA_KEYS.has(key)) {
          centerCamera(false, false);
        }
      },
      onSetMode: (mode) => {
        toolMode = mode === 'orbit' ? 'orbit' : 'grab';
        App.mobius.releaseGrab();
        App.ui.setToolMode(toolMode);
      },
      onCenter: () => centerCamera(false, true),
      onReset: resetActive
    });
    App.ui.setActiveModel('mobius');
    App.ui.renderSfiralControls(1);
    resetCameraToActive(true);
    window.addEventListener('resize', () => App.renderer.resize());
    window.addEventListener('orientationchange', () => {
      setTimeout(() => App.renderer.resize(), 150);
    });
    lastFrameTime = performance.now();
    requestAnimationFrame(loop);
  }
  boot();
})();