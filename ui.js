(() => {
  const App = window.SfiralApp = window.SfiralApp || {};
  const els = {};
  let callbacks = {};
  let activeModel = 'mobius';
  let currentToolMode = 'grab';
  let isLight = false;
  let draggingSfiralKey = null;
  let sfiralRangeRefs = {};
  let toastTimer = 0;
  function byId(id) {
    return document.getElementById(id);
  }
  function getModelsLib() {
    if (App.modelsLib) return App.modelsLib;
    if (window.ModelsLibrary) return window.ModelsLibrary;
    if (window.App && window.App.modelsLib) return window.App.modelsLib;
    return null;
  }
  function collectElements() {
    els.modelTitle = byId('modelTitle');
    els.presetLabel = byId('presetLabel');
    els.themeBtn = byId('themeBtn');
    els.infoBtn = byId('infoBtn');
    els.dock = byId('dock');
    els.collapseBtn = byId('collapseBtn');
    els.tabMobius = byId('tabMobius');
    els.tabSfiral = byId('tabSfiral');
    els.mobiusControls = byId('mobiusControls');
    els.sfiralControls = byId('sfiralControls');
    els.mobiusPresetBtns = [byId('p1'), byId('p2'), byId('p3'), byId('p4')];
    els.rC1 = byId('rC1');
    els.vC1 = byId('vC1');
    els.rC2 = byId('rC2');
    els.vC2 = byId('vC2');
    els.rStiff = byId('rStiff');
    els.vStiff = byId('vStiff');
    els.vCutMode = byId('vCutMode');
    els.cmPaper = byId('cmPaper');
    els.cmCloth = byId('cmCloth');
    els.sfiralPresetBtns = [byId('sp1'), byId('sp2'), byId('sp3'), byId('sp4'), byId('sp5')];
    els.libSelect = byId('libSelect');
    els.libImportFile = byId('libImportFile');
    els.libDelBtn = byId('libDelBtn');
    els.vLibCount = byId('vLibCount');
    els.sfiralSliders = byId('sfiralSliders');
    els.bPlay = byId('bPlay');
    els.bCurv = byId('bCurv');
    els.chkPivot = byId('chkPivot');
    els.statVal = byId('statVal');
    els.mGrab = byId('mGrab');
    els.mOrbit = byId('mOrbit');
    els.bCenter = byId('bCenter');
    els.bReset = byId('bReset');
    els.infoModal = byId('infoModal');
    els.closeInfo = byId('closeInfo');
    els.cardTitle = byId('cardTitle');
    els.cardText = byId('cardText');
    els.cardSrc = byId('cardSrc');
    els.kulakAvatar = byId('kulakAvatar');
    els.toast = byId('toast');
  }
  function hideToast() {
    clearTimeout(toastTimer);
    if (els.toast) {
      els.toast.classList.remove('show');
      els.toast.classList.add('hidden');
    }
  }
  function showToast(msg, actionLabel, actionFn) {
    if (!els.toast) return;
    clearTimeout(toastTimer);
    els.toast.innerHTML = '';
    const span = document.createElement('span');
    span.textContent = msg;
    els.toast.appendChild(span);
    if (actionLabel && typeof actionFn === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-action';
      btn.textContent = actionLabel;
      btn.addEventListener('click', () => { hideToast(); actionFn(); });
      els.toast.appendChild(btn);
    }
    els.toast.classList.remove('hidden');
    void els.toast.offsetWidth;
    els.toast.classList.add('show');
    toastTimer = setTimeout(hideToast, actionLabel ? 7000 : 4200);
  }
  function listLibraryModels(lib) {
    if (!lib) return [];
    if (typeof lib.getAll === 'function') return lib.getAll() || [];
    if (typeof lib.list === 'function') return lib.list() || [];
    if (Array.isArray(lib.models)) return lib.models;
    return [];
  }
  function isCustomLibraryModel(lib, model) {
    if (!model) return false;
    if (lib && typeof lib.isCustom === 'function') return Boolean(lib.isCustom(model.id));
    return Boolean(model.custom || model.isCustom || model.userDefined);
  }
  function refreshLibrarySelect(selectedId) {
    const lib = getModelsLib();
    const models = listLibraryModels(lib);
    if (els.vLibCount) {
      els.vLibCount.textContent = models.length ? `${models.length} шт.` : '0';
    }
    if (!els.libSelect) return;
    const currentVal = selectedId != null ? String(selectedId) : String(els.libSelect.value || '');
    els.libSelect.innerHTML = '';
    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = '— Стандартные пресеты (1–5) —';
    els.libSelect.appendChild(defOpt);
    for (let i = 0; i < models.length; i++) {
      const m = models[i];
      if (!m || m.id == null) continue;
      const opt = document.createElement('option');
      opt.value = String(m.id);
      const tag = isCustomLibraryModel(lib, m) ? ' [польз.]' : '';
      opt.textContent = (m.name || m.title || m.id) + tag;
      els.libSelect.appendChild(opt);
    }
    const exists = models.some((m) => String(m.id) === currentVal);
    els.libSelect.value = exists ? currentVal : '';
    syncLibraryDeleteButton();
  }
  function syncLibraryDeleteButton() {
    if (!els.libDelBtn) return;
    const lib = getModelsLib();
    const id = els.libSelect ? els.libSelect.value : '';
    if (!lib || !id) {
      els.libDelBtn.classList.add('hidden');
      return;
    }
    const models = listLibraryModels(lib);
    const found = models.find((m) => String(m.id) === String(id));
    els.libDelBtn.classList.toggle('hidden', !isCustomLibraryModel(lib, found));
  }
  function applyLibrarySelection(id) {
    const cleanId = id ? String(id) : '';
    const lib = getModelsLib();
    if (!cleanId) {
      syncLibraryDeleteButton();
      if (callbacks.onLibraryModelChange) {
        callbacks.onLibraryModelChange('');
      } else if (App.sfiral) {
        const presetId = App.sfiral.state ? App.sfiral.state.presetId || 1 : 1;
        if (typeof App.sfiral.clearLibraryModel === 'function') App.sfiral.clearLibraryModel();
        else if (App.sfiral.state) App.sfiral.state.libraryId = '';
        updateSfiralCard(presetId);
        updateStatus();
      }
      return;
    }
    const models = listLibraryModels(lib);
    const model = models.find((m) => String(m.id) === cleanId);
    if (callbacks.onLibraryModelChange) {
      callbacks.onLibraryModelChange(cleanId, model);
    } else if (App.sfiral) {
      if (typeof App.sfiral.loadLibraryModel === 'function') {
        App.sfiral.loadLibraryModel(cleanId);
      } else if (App.sfiral.state) {
        App.sfiral.state.libraryId = cleanId;
      }
      for (let i = 0; i < els.sfiralPresetBtns.length; i++) {
        if (els.sfiralPresetBtns[i]) els.sfiralPresetBtns[i].classList.remove('preset-active');
      }
      if (model) {
        updateCardContent(
          model.short || model.name || 'Библиотека',
          model.title || model.name || cleanId,
          model.description || model.text || 'Модель из библиотеки Desmos / .txt.',
          model.src || 'models_library.js'
        );
      }
      updateStatus();
    }
    syncLibraryDeleteButton();
  }
  function importTxtModel(file) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      showToast('Файл слишком большой (до 8 МБ)');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => showToast('Не удалось прочитать файл');
    reader.onload = () => {
      const content = String(reader.result || '');
      const fileName = file.name || 'model.txt';
      if (callbacks.onLibraryImport) {
        callbacks.onLibraryImport(content, fileName);
        return;
      }
      const lib = getModelsLib();
      if (!lib || typeof lib.importTxt !== 'function') {
        showToast('Библиотека моделей недоступна');
        return;
      }
      const imported = lib.importTxt(content, fileName);
      if (!imported || imported.error) {
        showToast((imported && imported.error) || 'Импорт не удался');
        return;
      }
      refreshLibrarySelect(String(imported.id));
      applyLibrarySelection(String(imported.id));
      showToast(`Импортировано: ${imported.name}`);
    };
    reader.readAsText(file);
  }
  function deleteSelectedLibraryModel() {
    const lib = getModelsLib();
    const id = els.libSelect ? els.libSelect.value : '';
    if (!lib || !id) return;
    const model = typeof lib.getById === 'function' ? lib.getById(id) : null;
    let removed = false;
    if (typeof lib.removeCustom === 'function') removed = lib.removeCustom(id);
    else if (typeof lib.deleteModel === 'function') removed = lib.deleteModel(id);
    else if (typeof lib.remove === 'function') removed = lib.remove(id);
    if (!removed) {
      showToast('Эту модель нельзя удалить');
      return;
    }
    refreshLibrarySelect('');
    applyLibrarySelection('');
    if (model && typeof lib.restoreCustom === 'function') {
      showToast(`Удалено: ${model.name || id}`, 'Вернуть', () => {
        if (lib.restoreCustom(model)) {
          refreshLibrarySelect(String(model.id));
          applyLibrarySelection(String(model.id));
        }
      });
    } else {
      showToast('Модель удалена');
    }
  }
  function syncSfiralPresetLabels() {
    const presets = App.CONFIG.SFIRAL_PRESETS;
    for (let i = 0; i < els.sfiralPresetBtns.length; i++) {
      const btn = els.sfiralPresetBtns[i];
      const p = presets[i + 1];
      if (!btn || !p) continue;
      if (p.btnLabel) btn.textContent = p.btnLabel;
      btn.title = p.short || '';
    }
  }
  function syncMobiusStiffBounds() {
    if (!els.rStiff || !App.CONFIG || !App.CONFIG.MOBIUS) return;
    const cfg = App.CONFIG.MOBIUS;
    if (cfg.MIN_STIFF != null) els.rStiff.min = String(cfg.MIN_STIFF);
    if (cfg.MAX_STIFF != null) els.rStiff.max = String(cfg.MAX_STIFF);
  }
  function syncMobiusCutMode() {
    const defaultMode = (App.CONFIG && App.CONFIG.MOBIUS && App.CONFIG.MOBIUS.DEFAULT_CUT_MODE === 'cloth')
      ? 'cloth'
      : 'paper';
    const mode = (App.mobius && App.mobius.state && App.mobius.state.cutMode)
      ? App.mobius.state.cutMode
      : defaultMode;
    const isPaper = mode !== 'cloth';
    if (els.vCutMode) els.vCutMode.textContent = isPaper ? 'Бумага' : 'Ткань';
    if (els.cmPaper) {
      els.cmPaper.classList.toggle('tab-active', isPaper);
      els.cmPaper.setAttribute('aria-pressed', String(isPaper));
    }
    if (els.cmCloth) {
      els.cmCloth.classList.toggle('tab-active', !isPaper);
      els.cmCloth.setAttribute('aria-pressed', String(!isPaper));
    }
  }
  function setTheme(light) {
    isLight = Boolean(light);
    document.documentElement.setAttribute('data-theme', isLight ? 'light' : 'dark');
    if (els.themeBtn) {
      els.themeBtn.textContent = isLight ? '☾ Тёмная' : '☀ Светлая';
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isLight ? '#f4f6fb' : '#070b14');
    }
    if (App.renderer) {
      App.renderer.invalidateTheme();
    }
    if (callbacks.onThemeChange) {
      callbacks.onThemeChange(isLight);
    }
  }
  function updateStatus(explicitText) {
    if (!els.statVal) return;
    if (typeof explicitText === 'string') {
      els.statVal.textContent = explicitText;
      return;
    }
    if (activeModel === 'sfiral' && App.sfiral) {
      els.statVal.textContent = App.sfiral.getStatusText();
    } else if (App.mobius) {
      els.statVal.textContent = App.mobius.getStatusText();
    }
  }
  function updateCardContent(shortLabel, title, text, src) {
    if (els.presetLabel) els.presetLabel.textContent = shortLabel;
    if (els.cardTitle) els.cardTitle.textContent = title;
    if (els.cardText) els.cardText.textContent = text;
    if (els.cardSrc) els.cardSrc.textContent = src;
  }
  function updateMobiusCard(num) {
    const presets = App.CONFIG.MOBIUS_PRESETS;
    const id = presets[num] ? Number(num) : 1;
    const p = presets[id];
    updateCardContent(p.short, p.title, p.text, p.src);
    for (let i = 0; i < els.mobiusPresetBtns.length; i++) {
      const btn = els.mobiusPresetBtns[i];
      if (btn) btn.classList.toggle('preset-active', i + 1 === id);
    }
  }
  function syncMobiusControls() {
    if (!App.mobius) return;
    const st = App.mobius.state;
    if (els.rC1) els.rC1.value = st.c1;
    if (els.vC1) els.vC1.textContent = Math.round(st.c1 * 100) + '%';
    if (els.rC2) els.rC2.value = st.c2;
    if (els.vC2) els.vC2.textContent = Math.round(st.c2 * 100) + '%';
    if (els.rStiff) els.rStiff.value = st.paperStiff;
    if (els.vStiff) els.vStiff.textContent = Math.round(st.paperStiff * 100) + '%';
    syncMobiusCutMode();
    updateStatus();
  }
  function updateSfiralCard(num) {
    const presets = App.CONFIG.SFIRAL_PRESETS;
    const id = presets[num] ? Number(num) : 1;
    const p = presets[id];
    updateCardContent(p.short, p.title, p.text, p.src);
    for (let i = 0; i < els.sfiralPresetBtns.length; i++) {
      const btn = els.sfiralPresetBtns[i];
      if (btn) btn.classList.toggle('preset-active', i + 1 === id);
    }
    if (els.libSelect) {
      els.libSelect.value = '';
      syncLibraryDeleteButton();
    }
  }
  function isZoneDisabled(ctrl, params) {
    const isZoneAll = params.twistZone != null && Number(params.twistZone) === 2;
    if (!isZoneAll) return false;
    return Boolean(ctrl.zoneLocalOnly) || ctrl.key === 'twistProfile' || ctrl.key === 'twistWidth';
  }
  function buildColorRow(colorMode) {
    const row = document.createElement('div');
    row.className = 'color-row';
    const labelSpan = document.createElement('span');
    labelSpan.textContent = 'Цвета';
    row.appendChild(labelSpan);
    const group = document.createElement('div');
    group.className = 'color-group';
    const hexMap = App.sfiral.getColorsHex ? App.sfiral.getColorsHex() : {};
    const specs = Number(colorMode) === 1
      ? [
          { key: 'duplexRed', title: 'Сторона A', label: 'A' },
          { key: 'duplexBlue', title: 'Сторона B', label: 'B' },
          { key: 'duplexEdge', title: 'Кромка', label: 'К' }
        ]
      : [
          { key: 'leftCoil', title: 'Виток V⁻', label: 'V⁻' },
          { key: 'sZone', title: 'Зона S', label: 'S' },
          { key: 'rightCoil', title: 'Виток V⁺', label: 'V⁺' }
        ];
    for (let j = 0; j < specs.length; j++) {
      const sp = specs[j];
      const chip = document.createElement('label');
      chip.className = 'color-chip';
      chip.title = sp.title;
      const txt = document.createElement('span');
      txt.textContent = sp.label;
      const inp = document.createElement('input');
      inp.type = 'color';
      inp.value = hexMap[sp.key] || '#ffffff';
      inp.addEventListener('input', () => {
        if (App.sfiral.setColor) App.sfiral.setColor(sp.key, inp.value);
      });
      chip.appendChild(txt);
      chip.appendChild(inp);
      group.appendChild(chip);
    }
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'color-reset';
    resetBtn.textContent = '↺';
    resetBtn.title = 'Вернуть стандартные цвета';
    resetBtn.addEventListener('click', () => {
      if (App.sfiral.resetColors) App.sfiral.resetColors();
      const prevScroll = els.sfiralSliders ? els.sfiralSliders.scrollTop : 0;
      renderSfiralControls(App.sfiral.state.presetId);
      if (els.sfiralSliders) els.sfiralSliders.scrollTop = prevScroll;
    });
    group.appendChild(resetBtn);
    row.appendChild(group);
    return row;
  }
  function renderSfiralControls(num) {
    if (!els.sfiralSliders || !App.sfiral) return;
    const presets = App.CONFIG.SFIRAL_PRESETS;
    const st = App.sfiral.state;
    const libId = st.libraryId;
    const id = presets[num] ? Number(num) : st.presetId;
    const preset = presets[id];
    const params = st.params;
    const controls = libId
      ? (App.CONFIG.SFIRAL_LIBRARY_CONTROLS || (preset && preset.controls) || [])
      : ((preset && preset.controls) || []);
    if (libId) {
      for (let i = 0; i < els.sfiralPresetBtns.length; i++) {
        if (els.sfiralPresetBtns[i]) els.sfiralPresetBtns[i].classList.remove('preset-active');
      }
    }
    els.sfiralSliders.innerHTML = '';
    sfiralRangeRefs = {};
    draggingSfiralKey = null;
    if (!controls.length) return;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < controls.length; i++) {
      const ctrl = controls[i];
      const val = params[ctrl.key];
      if (ctrl.type === 'colors') {
        frag.appendChild(buildColorRow(params.colorMode));
      } else if (ctrl.type === 'range') {
        const zoneDisabled = isZoneDisabled(ctrl, params);
        const row = document.createElement('div');
        row.className = 'slider-row';
        if (zoneDisabled) {
          row.classList.add('is-disabled');
          row.title = 'Не действует в режиме «Вся модель»';
        } else if (ctrl.title) {
          row.title = ctrl.title;
        }
        const labelSpan = document.createElement('span');
        if (ctrl.color) {
          const dot = document.createElement('span');
          dot.className = 'dot';
          dot.style.background = ctrl.color;
          labelSpan.appendChild(dot);
        }
        labelSpan.appendChild(document.createTextNode(ctrl.label));
        const valSpan = document.createElement('span');
        valSpan.className = 'val';
        valSpan.textContent = ctrl.fmt ? ctrl.fmt(val) : String(val);
        row.appendChild(labelSpan);
        row.appendChild(valSpan);
        const input = document.createElement('input');
        input.type = 'range';
        input.min = String(ctrl.min);
        input.max = String(ctrl.max);
        input.step = String(ctrl.step);
        input.value = String(val);
        input.setAttribute('aria-label', ctrl.label);
        if (zoneDisabled) input.disabled = true;
        const releaseDrag = () => {
          if (draggingSfiralKey === ctrl.key) draggingSfiralKey = null;
        };
        input.addEventListener('pointerdown', () => {
          draggingSfiralKey = ctrl.key;
        });
        input.addEventListener('pointerup', releaseDrag);
        input.addEventListener('pointercancel', releaseDrag);
        input.addEventListener('change', releaseDrag);
        input.addEventListener('blur', releaseDrag);
        input.addEventListener('input', () => {
          const v = parseFloat(input.value);
          valSpan.textContent = ctrl.fmt ? ctrl.fmt(v) : String(v);
          App.sfiral.setParam(ctrl.key, v);
          updateStatus();
          if (callbacks.onSfiralParamChange) {
            callbacks.onSfiralParamChange(ctrl.key, v);
          }
        });
        frag.appendChild(row);
        frag.appendChild(input);
        sfiralRangeRefs[ctrl.key] = {
          input,
          valEl: valSpan,
          fmt: ctrl.fmt || ((v) => String(v))
        };
      } else if (ctrl.type === 'seg') {
        const zoneDisabled = isZoneDisabled(ctrl, params);
        const row = document.createElement('div');
        row.className = 'seg-row';
        if (zoneDisabled) {
          row.classList.add('is-disabled');
          row.title = 'Не действует в режиме «Вся модель»';
        } else if (ctrl.title) {
          row.title = ctrl.title;
        }
        const labelSpan = document.createElement('span');
        labelSpan.textContent = ctrl.label;
        const btnGroup = document.createElement('div');
        btnGroup.className = 'seg-btns';
        if (Array.isArray(ctrl.options) && ctrl.options.length > 3) {
          btnGroup.classList.add('seg-wrap');
        }
        const btnList = [];
        for (let j = 0; j < ctrl.options.length; j++) {
          const opt = ctrl.options[j];
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = opt.label;
          const straightDisabled = Boolean(opt.straightOnly) && Number(params.diracBase) !== 2;
          const isDisabled = zoneDisabled || straightDisabled;
          if (isDisabled) {
            btn.disabled = true;
            btn.title = straightDisabled
              ? 'Доступно только для «Прямой Дирак»'
              : 'Не действует в режиме «Вся модель»';
          } else if (opt.title) {
            btn.title = opt.title;
          }
          if (Number(val) === Number(opt.value)) {
            btn.classList.add('on');
          }
          btn.addEventListener('click', () => {
            if (btn.disabled) return;
            for (let k = 0; k < btnList.length; k++) {
              btnList[k].el.classList.toggle('on', Number(btnList[k].value) === Number(opt.value));
            }
            App.sfiral.setParam(ctrl.key, opt.value);
            if (ctrl.key === 'colorMode' || ctrl.key === 'diracBase' || ctrl.key === 'twistZone') {
              const prevScroll = els.sfiralSliders.scrollTop;
              renderSfiralControls(id);
              els.sfiralSliders.scrollTop = prevScroll;
            } else {
              updateStatus();
            }
            if (callbacks.onSfiralParamChange) {
              callbacks.onSfiralParamChange(ctrl.key, opt.value);
            }
          });
          btnGroup.appendChild(btn);
          btnList.push({ el: btn, value: opt.value });
        }
        row.appendChild(labelSpan);
        row.appendChild(btnGroup);
        frag.appendChild(row);
      }
    }
    els.sfiralSliders.appendChild(frag);
    updateStatus();
  }
  function syncSfiralDynamicParam(key, value) {
    const ref = sfiralRangeRefs[key];
    if (!ref) return;
    if (draggingSfiralKey === key) return;
    ref.input.value = String(value);
    ref.valEl.textContent = ref.fmt(value);
  }
  function syncPlayButton() {
    if (!els.bPlay || !App.sfiral) return;
    const playing = App.sfiral.state.playing;
    els.bPlay.classList.toggle('on', playing);
    els.bPlay.textContent = playing ? '⏸ Пауза' : '▶ Анимация';
  }
  function syncCurvatureButton() {
    if (!els.bCurv || !App.sfiral) return;
    els.bCurv.classList.toggle('on', App.sfiral.state.showCurvature);
  }
  function syncToolButtons() {
    const isSfiral = activeModel === 'sfiral';
    if (els.mGrab) {
      els.mGrab.disabled = isSfiral;
      els.mGrab.classList.toggle('on', !isSfiral && currentToolMode === 'grab');
    }
    if (els.mOrbit) {
      els.mOrbit.classList.toggle('on', isSfiral || currentToolMode === 'orbit');
    }
  }
  function setToolMode(mode) {
    currentToolMode = mode === 'orbit' ? 'orbit' : 'grab';
    syncToolButtons();
  }
  function setActiveModel(model) {
    activeModel = model === 'sfiral' ? 'sfiral' : 'mobius';
    const isSfiral = activeModel === 'sfiral';
    if (els.tabMobius) {
      els.tabMobius.classList.toggle('tab-active', !isSfiral);
      els.tabMobius.setAttribute('aria-selected', String(!isSfiral));
    }
    if (els.tabSfiral) {
      els.tabSfiral.classList.toggle('tab-active', isSfiral);
      els.tabSfiral.setAttribute('aria-selected', String(isSfiral));
    }
    if (els.mobiusControls) els.mobiusControls.classList.toggle('hidden', isSfiral);
    if (els.sfiralControls) els.sfiralControls.classList.toggle('hidden', !isSfiral);
    if (els.modelTitle) {
      els.modelTitle.textContent = isSfiral ? 'Сфиральная топология' : 'Мёбиусная топология';
    }
    if (isSfiral && App.sfiral) {
      const libId = App.sfiral.state ? App.sfiral.state.libraryId : '';
      if (libId) {
        refreshLibrarySelect(libId);
        applyLibrarySelection(libId);
      } else {
        updateSfiralCard(App.sfiral.state.presetId);
      }
      syncPlayButton();
      syncCurvatureButton();
    } else if (App.mobius) {
      updateMobiusCard(App.mobius.state.presetId);
      syncMobiusControls();
    }
    syncToolButtons();
    updateStatus();
  }
  function selectMobiusCutMode(mode) {
    if (App.mobius && App.mobius.setCutMode) {
      App.mobius.setCutMode(mode);
    }
    syncMobiusCutMode();
    updateStatus();
    if (callbacks.onMobiusCutModeChange) {
      callbacks.onMobiusCutModeChange(mode);
    }
  }
  function tryLoadKulakAvatar() {
    if (!els.kulakAvatar) return;
    const testImg = new Image();
    testImg.onload = () => {
      const img = document.createElement('img');
      img.src = 'kulak_photo.jpg';
      img.alt = 'Л. А. Кулак';
      img.className = 'avatar';
      els.kulakAvatar.replaceWith(img);
      els.kulakAvatar = img;
    };
    testImg.src = 'kulak_photo.jpg';
  }
  function openInfo() {
    if (!els.infoModal) return;
    els.infoModal.classList.remove('hidden');
    if (els.closeInfo) els.closeInfo.focus();
  }
  function closeInfo() {
    if (!els.infoModal) return;
    els.infoModal.classList.add('hidden');
    if (els.infoBtn) els.infoBtn.focus();
  }
  function bindEvents() {
    if (els.themeBtn) {
      els.themeBtn.addEventListener('click', () => setTheme(!isLight));
    }
    if (els.collapseBtn && els.dock) {
      els.collapseBtn.addEventListener('click', () => {
        const collapsed = els.dock.classList.toggle('collapsed');
        els.collapseBtn.textContent = collapsed ? 'Открыть' : 'Свернуть';
      });
    }
    if (els.infoBtn) {
      els.infoBtn.addEventListener('click', openInfo);
    }
    if (els.closeInfo) {
      els.closeInfo.addEventListener('click', closeInfo);
    }
    if (els.infoModal) {
      els.infoModal.addEventListener('click', (e) => {
        if (e.target === els.infoModal) closeInfo();
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !els.infoModal.classList.contains('hidden')) {
          closeInfo();
        }
      });
    }
    if (els.tabMobius) {
      els.tabMobius.addEventListener('click', () => {
        if (callbacks.onSelectModel) callbacks.onSelectModel('mobius');
        else setActiveModel('mobius');
      });
    }
    if (els.tabSfiral) {
      els.tabSfiral.addEventListener('click', () => {
        if (callbacks.onSelectModel) callbacks.onSelectModel('sfiral');
        else setActiveModel('sfiral');
      });
    }
    for (let i = 0; i < els.mobiusPresetBtns.length; i++) {
      const btn = els.mobiusPresetBtns[i];
      const num = i + 1;
      if (!btn) continue;
      btn.addEventListener('click', () => {
        if (callbacks.onMobiusPreset) {
          callbacks.onMobiusPreset(num);
        } else if (App.mobius) {
          App.mobius.applyPreset(num);
          syncMobiusControls();
          updateMobiusCard(num);
        }
      });
    }
    if (els.rC1) {
      els.rC1.addEventListener('input', () => {
        const val = parseFloat(els.rC1.value);
        if (els.vC1) els.vC1.textContent = Math.round(val * 100) + '%';
        if (App.mobius) App.mobius.setC1(val);
        updateStatus();
      });
    }
    if (els.rC2) {
      els.rC2.addEventListener('input', () => {
        const val = parseFloat(els.rC2.value);
        if (els.vC2) els.vC2.textContent = Math.round(val * 100) + '%';
        if (App.mobius) App.mobius.setC2(val);
        updateStatus();
      });
    }
    if (els.rStiff) {
      els.rStiff.addEventListener('input', () => {
        const val = parseFloat(els.rStiff.value);
        if (els.vStiff) els.vStiff.textContent = Math.round(val * 100) + '%';
        if (App.mobius) App.mobius.setStiff(val);
      });
    }
    if (els.cmPaper) {
      els.cmPaper.addEventListener('click', () => selectMobiusCutMode('paper'));
    }
    if (els.cmCloth) {
      els.cmCloth.addEventListener('click', () => selectMobiusCutMode('cloth'));
    }
    for (let i = 0; i < els.sfiralPresetBtns.length; i++) {
      const btn = els.sfiralPresetBtns[i];
      const num = i + 1;
      if (!btn) continue;
      btn.addEventListener('click', () => {
        if (els.libSelect) {
          els.libSelect.value = '';
          syncLibraryDeleteButton();
        }
        if (callbacks.onSfiralPreset) {
          callbacks.onSfiralPreset(num);
        } else if (App.sfiral) {
          App.sfiral.applyPreset(num);
          renderSfiralControls(num);
          updateSfiralCard(num);
        }
      });
    }
    if (els.libSelect) {
      els.libSelect.addEventListener('change', () => {
        applyLibrarySelection(els.libSelect.value);
      });
    }
    if (els.libImportFile) {
      els.libImportFile.addEventListener('change', () => {
        const file = els.libImportFile.files && els.libImportFile.files[0];
        if (file) importTxtModel(file);
        els.libImportFile.value = '';
      });
    }
    if (els.libDelBtn) {
      els.libDelBtn.addEventListener('click', deleteSelectedLibraryModel);
    }
    if (els.bPlay) {
      els.bPlay.addEventListener('click', () => {
        if (!App.sfiral) return;
        App.sfiral.togglePlay();
        syncPlayButton();
      });
    }
    if (els.bCurv) {
      els.bCurv.addEventListener('click', () => {
        if (!App.sfiral) return;
        App.sfiral.toggleCurvature();
        syncCurvatureButton();
        updateStatus();
      });
    }
    if (els.chkPivot) {
      els.chkPivot.addEventListener('change', () => {
        if (callbacks.onTogglePivot) callbacks.onTogglePivot(els.chkPivot.checked);
      });
    }
    if (els.mGrab) {
      els.mGrab.addEventListener('click', () => {
        if (activeModel === 'sfiral') return;
        if (callbacks.onSetMode) callbacks.onSetMode('grab');
        else setToolMode('grab');
      });
    }
    if (els.mOrbit) {
      els.mOrbit.addEventListener('click', () => {
        if (callbacks.onSetMode) callbacks.onSetMode('orbit');
        else setToolMode('orbit');
      });
    }
    if (els.bCenter) {
      els.bCenter.addEventListener('click', () => {
        if (callbacks.onCenter) callbacks.onCenter();
      });
    }
    if (els.bReset) {
      els.bReset.addEventListener('click', () => {
        if (callbacks.onReset) callbacks.onReset();
      });
    }
  }
  function init(opts = {}) {
    callbacks = opts || {};
    collectElements();
    syncSfiralPresetLabels();
    syncMobiusStiffBounds();
    syncMobiusCutMode();
    refreshLibrarySelect('');
    isLight = document.documentElement.getAttribute('data-theme') === 'light';
    bindEvents();
    tryLoadKulakAvatar();
  }
  App.ui = {
    init,
    setTheme,
    setActiveModel,
    setToolMode,
    updateMobiusCard,
    syncMobiusControls,
    syncMobiusCutMode,
    updateSfiralCard,
    updateCardContent,
    renderSfiralControls,
    syncSfiralDynamicParam,
    syncPlayButton,
    syncCurvatureButton,
    updateStatus,
    refreshLibrarySelect,
    showToast,
    getShowPivot: () => (els.chkPivot ? els.chkPivot.checked : true)
  };
})();