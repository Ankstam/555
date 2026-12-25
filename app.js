(function () {
  const DATA_KEY = 'fc_data_store_v4';
  const CFG_KEY = 'fc_config_store_v4';
  const BUILTIN = window.FLASHCARD_DATA;
  const GH = window.GitHubSync;

  const $ = (id) => document.getElementById(id);

  const memStorage = {};
  function storageGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : (key in memStorage ? memStorage[key] : fallback);
    } catch (_) {
      return key in memStorage ? memStorage[key] : fallback;
    }
  }
  function storageSet(key, val) {
    memStorage[key] = val;
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }

  const defaultConfig = {
    thinkTime: 15,
    answerTime: 12,
    filterSubject: 'all',
    filterChapter: 'all',
    filterType: 'all',
    fontSize: 'md',
    autoFit: true,
    autoPlay: true,
    shuffle: false,
    loop: true,
    starOnly: false,
    wakeLock: true,
    starredIds: []
  };

  function createDefaultData() {
    return {
      subjects: [...BUILTIN.DEFAULT_SUBJECTS],
      chapters: JSON.parse(JSON.stringify(BUILTIN.DEFAULT_CHAPTERS)),
      items: JSON.parse(JSON.stringify(BUILTIN.DEFAULT_ITEMS)),
      updatedAt: Date.now()
    };
  }

  // 全局状态
  let store = storageGet(DATA_KEY, null) || createDefaultData();
  let config = Object.assign({}, defaultConfig, storageGet(CFG_KEY, {}));
  let ghConn = GH.loadConn();

  let deck = [];
  let currentIndex = 0;
  let phase = 'think'; // 'think' | 'answer'
  let paused = false;
  let remainSec = config.thinkTime;
  let totalPhaseSec = config.thinkTime;
  let timerHandle = null;
  let wakeLockSentinel = null;
  let editingId = null;
  let pendingDeleteId = null;
  let autoBackupTimer = null;
  let lbScale = 1;

  // ---------- 工具函数 ----------
  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  function genId() {
    return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatCircledItems(str) {
    const escaped = escapeHtml(str).replace(/\n/g, '<br>');
    // 让 ②③④⑤ 自动换行对齐更清晰
    return escaped.replace(/([②③④⑤⑥⑦⑧⑨⑩])/g, '<br>$1');
  }

  function sanitizeSvg(raw) {
    if (!raw || typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed.toLowerCase().includes('<svg')) return '';
    return trimmed
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son\w+="[^"]*"/gi, '')
      .replace(/\son\w+='[^']*'/gi, '')
      .replace(/javascript:/gi, '');
  }

  function renderMath(el) {
    if (!el || typeof window.renderMathInElement !== 'function') return;
    try {
      window.renderMathInElement(el, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
          { left: '\\[', right: '\\]', display: true }
        ],
        throwOnError: false,
        strict: false
      });
    } catch (_) {}
  }

  function persistData(triggerCloud = true) {
    store.updatedAt = Date.now();
    storageSet(DATA_KEY, store);
    if (triggerCloud) scheduleAutoBackup();
  }

  function persistConfig(triggerCloud = true) {
    storageSet(CFG_KEY, config);
    if (triggerCloud) scheduleAutoBackup();
  }

  function ensureSubjectChapter(subject, chapter) {
    if (subject && !store.subjects.includes(subject)) {
      store.subjects.push(subject);
    }
    if (subject) {
      if (!Array.isArray(store.chapters[subject])) store.chapters[subject] = [];
      if (chapter && !store.chapters[subject].includes(chapter)) {
        store.chapters[subject].push(chapter);
      }
    }
  }

  // ---------- 零滚动自适应缩放引擎 ----------
  function fitContainer(container, inner, minScale = 0.54) {
    if (!container || !inner) return;
    inner.style.transform = '';
    inner.style.width = '';
    inner.style.fontSize = '';
    const svgs = inner.querySelectorAll('.diagram-box svg');
    svgs.forEach((s) => { s.style.maxHeight = ''; });

    if (!config.autoFit) return;

    const availH = container.clientHeight - 4;
    const availW = container.clientWidth - 4;
    if (availH <= 40 || availW <= 80) return;

    if (inner.scrollHeight <= availH && inner.scrollWidth <= availW) return;

    let low = minScale;
    let high = 1.0;
    let best = minScale;

    for (let i = 0; i < 8; i++) {
      const mid = (low + high) / 2;
      inner.style.fontSize = (mid * 100).toFixed(1) + '%';
      svgs.forEach((s) => { s.style.maxHeight = Math.max(66, Math.round(165 * mid)) + 'px'; });
      if (inner.scrollHeight <= availH && inner.scrollWidth <= availW) {
        best = mid;
        low = mid;
      } else {
        high = mid;
      }
    }

    inner.style.fontSize = (best * 100).toFixed(1) + '%';
    svgs.forEach((s) => { s.style.maxHeight = Math.max(64, Math.round(165 * best)) + 'px'; });

    // 极限内容数学兜底 transform 缩放，确保 100% 免滚动
    const curH = inner.scrollHeight;
    const curW = inner.scrollWidth;
    if (curH > availH || curW > availW) {
      const ratio = Math.min(availH / curH, availW / curW, 1) * 0.985;
      inner.style.transformOrigin = 'top left';
      inner.style.transform = `scale(${ratio.toFixed(3)})`;
      inner.style.width = (100 / ratio).toFixed(2) + '%';
    }
  }

  function autoFitStage() {
    requestAnimationFrame(() => {
      if (phase === 'think') {
        fitContainer($('questionView'), $('questionFitInner'), 0.56);
      } else {
        fitContainer($('ansLeftCol'), $('ansLeftInner'), 0.54);
        fitContainer($('ansRightCol'), $('ansRightInner'), 0.52);
      }
    });
  }

  // ---------- 牌组构建与渲染 ----------
  function rebuildDeck(keepCurrentId = null) {
    let list = store.items.filter((item) => {
      if (config.filterSubject !== 'all' && item.subject !== config.filterSubject) return false;
      if (config.filterChapter !== 'all' && (item.chapter || '') !== config.filterChapter) return false;
      if (config.filterType !== 'all' && item.type !== config.filterType) return false;
      if (config.starOnly && !config.starredIds.includes(item.id)) return false;
      return true;
    });

    if (config.shuffle) {
      list = [...list];
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
    }

    deck = list;
    if (keepCurrentId) {
      const idx = deck.findIndex((i) => i.id === keepCurrentId);
      currentIndex = idx >= 0 ? idx : 0;
    } else if (currentIndex >= deck.length) {
      currentIndex = 0;
    }
    loadCard(currentIndex, 'think');
  }

  function renderSvgInto(boxEl, svgStr, invert) {
    const clean = sanitizeSvg(svgStr);
    if (!clean) {
      boxEl.innerHTML = '';
      boxEl.classList.add('hidden');
      boxEl.classList.remove('invert-dark');
      return;
    }
    boxEl.innerHTML = clean;
    boxEl.classList.remove('hidden');
    boxEl.classList.toggle('invert-dark', !!invert);
  }

  function loadCard(idx, targetPhase = 'think') {
    if (!deck.length) {
      $('questionView').classList.add('hidden');
      $('answerView').classList.add('hidden');
      $('emptyView').classList.remove('hidden');
      $('progressText').textContent = '0 / 0';
      $('countdownText').textContent = '--';
      stopTimer();
      return;
    }

    $('emptyView').classList.add('hidden');
    currentIndex = ((idx % deck.length) + deck.length) % deck.length;
    const item = deck[currentIndex];
    phase = targetPhase;

    // 顶栏信息
    $('subjectBadge').textContent = item.subject || '未分类';
    $('typeBadge').textContent = item.type === 'question' ? '题目' : '知识点';
    if (item.chapter) {
      $('chapterBadge').textContent = item.chapter;
      $('chapterBadge').classList.remove('hidden');
    } else {
      $('chapterBadge').classList.add('hidden');
    }
    $('progressText').textContent = `${currentIndex + 1} / ${deck.length}`;

    const starred = config.starredIds.includes(item.id);
    $('starBtn').textContent = starred ? '★' : '☆';
    $('starBtn').classList.toggle('starred', starred);

    // 思考视图
    $('qMetaLine').textContent = [item.subject, item.chapter, item.type === 'question' ? '题目' : '知识点'].filter(Boolean).join(' · ');
    $('qText').innerHTML = formatCircledItems(item.question);
    renderSvgInto($('qSvgWrap'), item.svgSlot === 'question' ? item.svg : '', item.svgInvert);

    // 答案视图
    $('aReviewText').innerHTML = formatCircledItems(item.question);
    renderSvgInto($('aReviewSvg'), item.svgSlot === 'question' ? item.svg : '', item.svgInvert);
    $('aMainText').innerHTML = formatCircledItems(item.answer);

    const stepsArr = Array.isArray(item.steps) ? item.steps.filter((s) => String(s).trim()) : [];
    const stepsEl = $('aStepsList');
    stepsEl.innerHTML = '';
    if (stepsArr.length) {
      stepsArr.forEach((s, i) => {
        const div = document.createElement('div');
        div.className = 'step-card';
        div.innerHTML = `<span class="step-num">${i + 1}</span><div class="step-body">${formatCircledItems(s)}</div>`;
        stepsEl.appendChild(div);
      });
    } else {
      stepsEl.innerHTML = `<div class="step-card"><span class="step-num">✓</span><div class="step-body">本题暂无分步解析，可直接记忆左侧核心答案。</div></div>`;
    }
    renderSvgInto($('aAnswerSvg'), item.svgSlot !== 'question' ? item.svg : '', item.svgInvert);

    // 切换显示阶段
    const isThink = phase === 'think';
    $('questionView').classList.toggle('hidden', !isThink);
    $('answerView').classList.toggle('hidden', isThink);

    $('timerPill').className = 'timer-pill ' + (isThink ? 'phase-think' : 'phase-answer');
    $('topProgressBar').className = 'top-progress-bar ' + (isThink ? 'phase-think' : 'phase-answer');
    $('phaseLabel').textContent = isThink ? '思考倒计时' : '答案展示';
    $('togglePhaseIcon').textContent = isThink ? '◉' : '↺';
    $('togglePhaseLabel').textContent = isThink ? '看答案' : '回看题目';

    // 渲染 LaTeX 后执行零滚动缩放
    renderMath($('cardStage'));
    autoFitStage();

    // 重置计时
    totalPhaseSec = isThink ? Math.max(3, Number(config.thinkTime) || 15) : Math.max(3, Number(config.answerTime) || 12);
    remainSec = totalPhaseSec;
    updateTimerUI();
    startTimer();
  }

  // ---------- 计时器 ----------
  function updateTimerUI() {
    $('countdownText').textContent = `${Math.max(0, Math.ceil(remainSec))}s`;
    const pct = totalPhaseSec > 0 ? Math.max(0, Math.min(100, (remainSec / totalPhaseSec) * 100)) : 0;
    $('topProgressBar').style.width = `${pct}%`;
  }

  function stopTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  function startTimer() {
    stopTimer();
    if (!deck.length || !config.autoPlay) return;
    timerHandle = setInterval(() => {
      if (paused) return;
      remainSec -= 0.2;
      updateTimerUI();
      if (remainSec <= 0) {
        if (phase === 'think') {
          loadCard(currentIndex, 'answer');
        } else {
          if (currentIndex + 1 < deck.length) {
            loadCard(currentIndex + 1, 'think');
          } else if (config.loop) {
            loadCard(0, 'think');
          } else {
            paused = true;
            updatePauseUI();
            stopTimer();
            showToast('本轮知识点已全部刷完！');
          }
        }
      }
    }, 200);
  }

  function updatePauseUI() {
    $('pauseIcon').textContent = paused ? '▶' : '❚❚';
    $('pauseLabel').textContent = paused ? '继续' : '暂停';
  }

  // ---------- 全屏、常亮与视觉应用 ----------
  function applyVisualConfig() {
    document.body.classList.remove('font-sm', 'font-md', 'font-lg');
    document.body.classList.add('font-' + (config.fontSize || 'md'));
    document.body.classList.toggle('allow-scroll', !config.autoFit);
    autoFitStage();
    updateWakeLock();
  }

  async function updateWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      if (config.wakeLock && !wakeLockSentinel) {
        wakeLockSentinel = await navigator.wakeLock.request('screen');
        wakeLockSentinel.addEventListener('release', () => { wakeLockSentinel = null; });
      } else if (!config.wakeLock && wakeLockSentinel) {
        await wakeLockSentinel.release();
        wakeLockSentinel = null;
      }
    } catch (_) {}
  }

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        if (screen.orientation && screen.orientation.lock) {
          screen.orientation.lock('landscape').catch(() => {});
        }
      } else {
        await document.exitFullscreen();
      }
    } catch (_) {
      showToast('当前浏览器不支持自动全屏，请手动横屏');
    }
  }

  function updateOrientationHint() {
    const isPortrait = window.innerHeight > window.innerWidth;
    const banner = $('portraitBanner');
    if (isPortrait && !banner.dataset.dismissed) {
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
    autoFitStage();
  }

  // ---------- 下拉选项同步 ----------
  function fillSubjectSelect(sel, includeAll = false, selectedVal = null) {
    const cur = selectedVal !== null ? selectedVal : sel.value;
    sel.innerHTML = '';
    if (includeAll) sel.add(new Option('全部科目', 'all'));
    store.subjects.forEach((s) => sel.add(new Option(s, s)));
    if (cur && [...sel.options].some((o) => o.value === cur)) {
      sel.value = cur;
    }
  }

  function fillChapterSelect(sel, subject, includeAll = false, selectedVal = null) {
    const cur = selectedVal !== null ? selectedVal : sel.value;
    sel.innerHTML = '';
    if (includeAll) sel.add(new Option('全部章节', 'all'));
    else sel.add(new Option('（未分章节）', ''));

    let chapters = [];
    if (subject === 'all') {
      const set = new Set();
      Object.values(store.chapters).forEach((arr) => arr.forEach((c) => set.add(c)));
      chapters = [...set];
    } else {
      chapters = store.chapters[subject] || [];
    }
    chapters.forEach((c) => sel.add(new Option(c, c)));
    if (cur && [...sel.options].some((o) => o.value === cur)) {
      sel.value = cur;
    }
  }

  // ---------- 设置弹窗 ----------
  function openSettings() {
    paused = true;
    updatePauseUI();
    $('setThinkTime').value = config.thinkTime;
    $('setAnswerTime').value = config.answerTime;
    fillSubjectSelect($('setFilterSubject'), true, config.filterSubject);
    fillChapterSelect($('setFilterChapter'), config.filterSubject, true, config.filterChapter);
    $('setFilterType').value = config.filterType;
    $('setFontSize').value = config.fontSize;
    $('setAutoFit').checked = !!config.autoFit;
    $('setAutoPlay').checked = !!config.autoPlay;
    $('setShuffle').checked = !!config.shuffle;
    $('setLoop').checked = !!config.loop;
    $('setStarOnly').checked = !!config.starOnly;
    $('setWakeLock').checked = !!config.wakeLock;
    $('settingsModal').classList.remove('hidden');
  }

  function saveSettings() {
    config.thinkTime = Math.max(3, parseInt($('setThinkTime').value, 10) || 15);
    config.answerTime = Math.max(3, parseInt($('setAnswerTime').value, 10) || 12);
    config.filterSubject = $('setFilterSubject').value;
    config.filterChapter = $('setFilterChapter').value;
    config.filterType = $('setFilterType').value;
    config.fontSize = $('setFontSize').value;
    config.autoFit = $('setAutoFit').checked;
    config.autoPlay = $('setAutoPlay').checked;
    config.shuffle = $('setShuffle').checked;
    config.loop = $('setLoop').checked;
    config.starOnly = $('setStarOnly').checked;
    config.wakeLock = $('setWakeLock').checked;

    persistConfig(true);
    applyVisualConfig();
    $('settingsModal').classList.add('hidden');
    paused = false;
    updatePauseUI();
    rebuildDeck();
    showToast('设置已保存并生效');
  }

  // ---------- 导入与管理弹窗 ----------
  function openManageModal(tabId = 'tabImport') {
    paused = true;
    updatePauseUI();
    refreshAllManageUI();
    switchManageTab(tabId);
    $('manageModal').classList.remove('hidden');
  }

  function switchManageTab(tabId) {
    document.querySelectorAll('#manageTabs .tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabId);
    });
    document.querySelectorAll('#manageModal .tab-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== tabId);
    });
    if (tabId === 'tabBackup') {
      $('backupJsonPreview').value = JSON.stringify({ store, config }, null, 2);
    }
  }

  function refreshAllManageUI() {
    fillSubjectSelect($('impSubject'), false);
    fillChapterSelect($('impChapter'), $('impSubject').value, false);

    fillSubjectSelect($('mgrFilterSubject'), true);
    fillChapterSelect($('mgrFilterChapter'), $('mgrFilterSubject').value, true);
    renderMgrList();

    fillSubjectSelect($('taxSubjectSelect'), false);
    renderTaxonomyLists();
    fillGithubForm();
  }

  function clearSingleEditor() {
    editingId = null;
    $('editingBadge').classList.add('hidden');
    $('singleQ').value = '';
    $('singleA').value = '';
    $('singleSteps').value = '';
    $('singleSvgCode').value = '';
    $('svgInvertDark').checked = false;
    $('svgTargetSlot').value = 'answer';
    updateSvgPreview();
  }

  function updateSvgPreview() {
    const clean = sanitizeSvg($('singleSvgCode').value);
    const box = $('singleSvgPreview');
    if (!clean) {
      box.textContent = '暂无配图预览';
      box.classList.remove('invert-dark');
      return;
    }
    box.innerHTML = clean;
    box.classList.toggle('invert-dark', $('svgInvertDark').checked);
  }

  function saveSingleItem() {
    const subject = $('impSubject').value;
    const newChap = $('impNewChapter').value.trim();
    const chapter = newChap || $('impChapter').value || '';
    const type = $('impType').value;
    const question = $('singleQ').value.trim();
    const answer = $('singleA').value.trim();
    const steps = $('singleSteps').value.split('\n').map((s) => s.trim()).filter(Boolean);
    const svg = sanitizeSvg($('singleSvgCode').value);
    const svgSlot = $('svgTargetSlot').value;
    const svgInvert = $('svgInvertDark').checked;

    if (!question || !answer) {
      showToast('请至少填写问题与参考答案');
      return;
    }
    ensureSubjectChapter(subject, chapter);

    if (editingId) {
      const idx = store.items.findIndex((x) => x.id === editingId);
      if (idx >= 0) {
        store.items[idx] = { ...store.items[idx], subject, chapter, type, question, answer, steps, svg, svgSlot, svgInvert };
      }
      showToast('条目已更新');
    } else {
      store.items.push({ id: genId(), subject, chapter, type, question, answer, steps, svg, svgSlot, svgInvert });
      showToast('已添加到题库');
    }

    $('impNewChapter').value = '';
    clearSingleEditor();
    persistData(true);
    refreshAllManageUI();
    rebuildDeck();
  }

  function runBatchTextImport() {
    const raw = $('batchTextInput').value.trim();
    if (!raw) return showToast('请先输入待导入的文本');

    const subject = $('impSubject').value;
    const chapter = $('impNewChapter').value.trim() || $('impChapter').value || '';
    const type = $('impType').value;
    ensureSubjectChapter(subject, chapter);

    const blocks = raw.split(/\n\s*---\s*\n/);
    let added = 0;

    blocks.forEach((blk) => {
      const lines = blk.split('\n').map((l) => l.trim()).filter(Boolean);
      let q = '', a = '';
      const steps = [];
      let mode = '';
      lines.forEach((line) => {
        if (/^[Qq][:：]/.test(line)) { mode = 'q'; q += (q ? '\n' : '') + line.replace(/^[Qq][:：]\s*/, ''); }
        else if (/^[Aa][:：]/.test(line)) { mode = 'a'; a += (a ? '\n' : '') + line.replace(/^[Aa][:：]\s*/, ''); }
        else if (/^[Ss][:：]/.test(line)) { mode = 's'; steps.push(line.replace(/^[Ss][:：]\s*/, '')); }
        else if (mode === 'q') q += '\n' + line;
        else if (mode === 'a') a += '\n' + line;
        else if (mode === 's' && steps.length) steps[steps.length - 1] += '\n' + line;
      });
      if (q && a) {
        store.items.push({ id: genId(), subject, chapter, type, question: q, answer: a, steps, svg: '', svgSlot: 'answer', svgInvert: false });
        added++;
      }
    });

    if (!added) return showToast('未解析到有效条目，请检查 Q: / A: 格式');
    $('batchTextInput').value = '';
    persistData(true);
    refreshAllManageUI();
    rebuildDeck();
    showToast(`成功批量导入 ${added} 条内容`);
  }

  function importItemsArray(arr, fallbackSub, fallbackChap, fallbackType) {
    if (!Array.isArray(arr)) throw new Error('JSON 必须是数组格式');
    let added = 0;
    arr.forEach((raw) => {
      if (!raw || !raw.question || !raw.answer) return;
      const subject = raw.subject || fallbackSub || store.subjects[0] || '数学';
      const chapter = raw.chapter !== undefined ? raw.chapter : (fallbackChap || '');
      const type = raw.type === 'question' || raw.type === 'knowledge' ? raw.type : (fallbackType || 'knowledge');
      ensureSubjectChapter(subject, chapter);
      store.items.push({
        id: raw.id || genId(),
        subject,
        chapter,
        type,
        question: String(raw.question),
        answer: String(raw.answer),
        steps: Array.isArray(raw.steps) ? raw.steps.map(String) : [],
        svg: sanitizeSvg(raw.svg || ''),
        svgSlot: raw.svgSlot === 'question' ? 'question' : 'answer',
        svgInvert: !!raw.svgInvert
      });
      added++;
    });
    return added;
  }

  function renderMgrList() {
    const sub = $('mgrFilterSubject').value;
    const chap = $('mgrFilterChapter').value;
    const type = $('mgrFilterType').value;
    const kw = $('mgrSearchInput').value.trim().toLowerCase();

    const list = store.items.filter((it) => {
      if (sub !== 'all' && it.subject !== sub) return false;
      if (chap !== 'all' && (it.chapter || '') !== chap) return false;
      if (type !== 'all' && it.type !== type) return false;
      if (kw && !`${it.question} ${it.answer} ${it.chapter || ''}`.toLowerCase().includes(kw)) return false;
      return true;
    });

    $('mgrCountText').textContent = `共 ${list.length} 条`;
    const box = $('mgrItemList');
    box.innerHTML = '';

    list.forEach((it) => {
      const row = document.createElement('div');
      row.className = 'mgr-row';
      const isDelConfirm = pendingDeleteId === it.id;
      row.innerHTML = `
        <div class="mgr-row-info">
          <div class="mgr-row-meta">${escapeHtml(it.subject)}${it.chapter ? ' · ' + escapeHtml(it.chapter) : ''} · ${it.type === 'question' ? '题目' : '知识点'}${it.svg ? ' · 含SVG图' : ''}</div>
          <div class="mgr-row-q">${escapeHtml(it.question)}</div>
        </div>
        <div class="mgr-row-actions">
          <button class="btn btn-xs btn-secondary" data-edit="${it.id}" type="button">修改</button>
          <button class="btn btn-xs ${isDelConfirm ? 'btn-danger' : 'btn-secondary'}" data-del="${it.id}" type="button">${isDelConfirm ? '确认删除?' : '删除'}</button>
        </div>
      `;
      box.appendChild(row);
    });
  }

  function startEditItem(id) {
    const it = store.items.find((x) => x.id === id);
    if (!it) return;
    editingId = id;
    switchManageTab('tabImport');
    document.querySelectorAll('.chip-btn').forEach((b) => b.classList.toggle('active', b.dataset.impmode === 'single'));
    $('impModeSingle').classList.remove('hidden');
    $('impModeBatchText').classList.add('hidden');
    $('impModeBatchJson').classList.add('hidden');

    fillSubjectSelect($('impSubject'), false, it.subject);
    fillChapterSelect($('impChapter'), it.subject, false, it.chapter || '');
    $('impType').value = it.type;
    $('singleQ').value = it.question;
    $('singleA').value = it.answer;
    $('singleSteps').value = (it.steps || []).join('\n');
    $('singleSvgCode').value = it.svg || '';
    $('svgTargetSlot').value = it.svgSlot || 'answer';
    $('svgInvertDark').checked = !!it.svgInvert;
    $('editingBadge').classList.remove('hidden');
    updateSvgPreview();
  }

  // ---------- 科目与章节管理 ----------
  function renderTaxonomyLists() {
    const subBox = $('subjectMgrList');
    subBox.innerHTML = '';
    store.subjects.forEach((s) => {
      const count = store.items.filter((i) => i.subject === s).length;
      const row = document.createElement('div');
      row.className = 'tax-row';
      row.innerHTML = `
        <span>${escapeHtml(s)} <small class="muted-small">(${count}条)</small></span>
        <button class="btn btn-xs btn-danger" data-delsub="${escapeHtml(s)}" type="button">删除</button>
      `;
      subBox.appendChild(row);
    });

    const activeSub = $('taxSubjectSelect').value;
    const chapBox = $('chapterMgrList');
    chapBox.innerHTML = '';
    const chaps = store.chapters[activeSub] || [];
    chaps.forEach((c) => {
      const count = store.items.filter((i) => i.subject === activeSub && i.chapter === c).length;
      const row = document.createElement('div');
      row.className = 'tax-row';
      row.innerHTML = `
        <span>${escapeHtml(c)} <small class="muted-small">(${count}条)</small></span>
        <div class="mgr-row-actions">
          <button class="btn btn-xs btn-secondary" data-expchap="${escapeHtml(c)}" type="button">导出</button>
          <button class="btn btn-xs btn-danger" data-delchap="${escapeHtml(c)}" type="button">删除</button>
        </div>
      `;
      chapBox.appendChild(row);
    });
  }

  function downloadJson(obj, filename) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- 触屏/鼠标 SVG 迷你画板 ----------
  const drawState = { drawing: false, startX: 0, startY: 0, currentEl: null, history: [] };

  function getSvgPoint(evt) {
    const svg = $('drawCanvas');
    const pt = svg.createSVGPoint();
    pt.x = evt.clientX;
    pt.y = evt.clientY;
    const ctm = svg.getScreenCTM().inverse();
    return pt.matrixTransform(ctm);
  }

  function initDrawBoard() {
    const svg = $('drawCanvas');
    const layer = $('drawLayer');
    const ns = 'http://www.w3.org/2000/svg';

    svg.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      svg.setPointerCapture(e.pointerId);
      const p = getSvgPoint(e);
      const tool = $('drawTool').value;
      const color = $('drawColor').value;
      const width = $('drawWidth').value;

      if (tool === 'text') {
        const label = prompt('输入标注文字（如 F、mg、O）：');
        if (!label) return;
        const t = document.createElementNS(ns, 'text');
        t.setAttribute('x', p.x.toFixed(1));
        t.setAttribute('y', p.y.toFixed(1));
        t.setAttribute('fill', color);
        t.setAttribute('font-size', '14');
        t.textContent = label;
        layer.appendChild(t);
        drawState.history.push(t);
        return;
      }

      drawState.drawing = true;
      drawState.startX = p.x;
      drawState.startY = p.y;

      let el;
      if (tool === 'pen') {
        el = document.createElementNS(ns, 'path');
        el.setAttribute('d', `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
        el.setAttribute('fill', 'none');
      } else if (tool === 'line' || tool === 'arrow') {
        el = document.createElementNS(ns, 'line');
        el.setAttribute('x1', p.x.toFixed(1));
        el.setAttribute('y1', p.y.toFixed(1));
        el.setAttribute('x2', p.x.toFixed(1));
        el.setAttribute('y2', p.y.toFixed(1));
        if (tool === 'arrow') {
          $('drawArrowHead').querySelector('path').setAttribute('fill', color);
          el.setAttribute('marker-end', 'url(#drawArrowHead)');
        }
      } else if (tool === 'rect') {
        el = document.createElementNS(ns, 'rect');
        el.setAttribute('x', p.x.toFixed(1));
        el.setAttribute('y', p.y.toFixed(1));
        el.setAttribute('width', '1');
        el.setAttribute('height', '1');
        el.setAttribute('fill', 'none');
      } else if (tool === 'circle') {
        el = document.createElementNS(ns, 'ellipse');
        el.setAttribute('cx', p.x.toFixed(1));
        el.setAttribute('cy', p.y.toFixed(1));
        el.setAttribute('rx', '1');
        el.setAttribute('ry', '1');
        el.setAttribute('fill', 'none');
      }

      el.setAttribute('stroke', color);
      el.setAttribute('stroke-width', width);
      el.setAttribute('stroke-linecap', 'round');
      el.setAttribute('stroke-linejoin', 'round');
      layer.appendChild(el);
      drawState.currentEl = el;
      drawState.history.push(el);
    });

    svg.addEventListener('pointermove', (e) => {
      if (!drawState.drawing || !drawState.currentEl) return;
      const p = getSvgPoint(e);
      const tool = $('drawTool').value;
      const el = drawState.currentEl;

      if (tool === 'pen') {
        el.setAttribute('d', `${el.getAttribute('d')} L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
      } else if (tool === 'line' || tool === 'arrow') {
        el.setAttribute('x2', p.x.toFixed(1));
        el.setAttribute('y2', p.y.toFixed(1));
      } else if (tool === 'rect') {
        const x = Math.min(drawState.startX, p.x);
        const y = Math.min(drawState.startY, p.y);
        el.setAttribute('x', x.toFixed(1));
        el.setAttribute('y', y.toFixed(1));
        el.setAttribute('width', Math.abs(p.x - drawState.startX).toFixed(1));
        el.setAttribute('height', Math.abs(p.y - drawState.startY).toFixed(1));
      } else if (tool === 'circle') {
        el.setAttribute('cx', ((drawState.startX + p.x) / 2).toFixed(1));
        el.setAttribute('cy', ((drawState.startY + p.y) / 2).toFixed(1));
        el.setAttribute('rx', (Math.abs(p.x - drawState.startX) / 2).toFixed(1));
        el.setAttribute('ry', (Math.abs(p.y - drawState.startY) / 2).toFixed(1));
      }
    });

    const finishDraw = () => { drawState.drawing = false; drawState.currentEl = null; };
    svg.addEventListener('pointerup', finishDraw);
    svg.addEventListener('pointercancel', finishDraw);

    $('drawUndoBtn').addEventListener('click', () => {
      const last = drawState.history.pop();
      if (last && last.parentNode) last.parentNode.removeChild(last);
    });
    $('drawClearBtn').addEventListener('click', () => {
      layer.innerHTML = '';
      drawState.history = [];
    });
    $('drawApplyBtn').addEventListener('click', () => {
      const defs = svg.querySelector('defs').outerHTML;
      const content = layer.innerHTML;
      const out = `<svg viewBox="0 0 420 220" xmlns="http://www.w3.org/2000/svg">${defs}${content}</svg>`;
      $('singleSvgCode').value = out;
      updateSvgPreview();
      showToast('手绘 SVG 已写入配图框');
    });
  }

  // ---------- GitHub API 同步 ----------
  function setCloudDot(state) {
    const dot = $('cloudDot');
    dot.className = 'cloud-dot ' + state;
  }

  function logGh(msg) {
    $('ghStatusLog').textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
  }

  function fillGithubForm() {
    ghConn = GH.loadConn();
    $('ghOwner').value = ghConn.owner || '';
    $('ghRepo').value = ghConn.repo || '';
    $('ghBranch').value = ghConn.branch || 'main';
    $('ghDir').value = ghConn.dir || '';
    $('ghDataFile').value = ghConn.dataFile || 'flashcards-data.json';
    $('ghConfigFile').value = ghConn.configFile || 'flashcards-config.json';
    $('ghAutoBackup').checked = !!ghConn.autoBackup;
    $('ghTokenSingle').value = ghConn.tokenSingle || '';
    $('ghTokenPart1').value = ghConn.tokenPart1 || '';
    $('ghTokenPart2').value = ghConn.tokenPart2 || '';

    document.querySelectorAll('input[name="tokenMode"]').forEach((r) => {
      r.checked = r.value === (ghConn.tokenMode || 'single');
    });
    toggleTokenInputs(ghConn.tokenMode || 'single');
    setCloudDot(GH.resolveToken(ghConn) && ghConn.owner && ghConn.repo ? 'ready' : '');
  }

  function toggleTokenInputs(mode) {
    $('ghTokenSingleWrap').classList.toggle('hidden', mode !== 'single');
    $('ghTokenSplitWrap').classList.toggle('hidden', mode === 'single');
  }

  function readGithubFormAndSave() {
    const mode = document.querySelector('input[name="tokenMode"]:checked').value;
    ghConn = GH.saveConn({
      owner: $('ghOwner').value.trim(),
      repo: $('ghRepo').value.trim(),
      branch: $('ghBranch').value.trim() || 'main',
      dir: $('ghDir').value.trim(),
      tokenMode: mode,
      tokenSingle: $('ghTokenSingle').value.trim(),
      tokenPart1: $('ghTokenPart1').value.trim(),
      tokenPart2: $('ghTokenPart2').value.trim(),
      dataFile: $('ghDataFile').value.trim() || 'flashcards-data.json',
      configFile: $('ghConfigFile').value.trim() || 'flashcards-config.json',
      autoBackup: $('ghAutoBackup').checked
    });
    setCloudDot(GH.resolveToken(ghConn) && ghConn.owner && ghConn.repo ? 'ready' : '');
    return ghConn;
  }

  async function pushToGithub(which = 'all', silent = false) {
    const conn = readGithubFormAndSave();
    setCloudDot('syncing');
    if (!silent) logGh('正在推送到 GitHub...');
    try {
      if (which === 'all' || which === 'data') {
        await GH.putFileJson(conn, conn.dataFile, store, 'backup flashcards data');
      }
      if (which === 'all' || which === 'config') {
        await GH.putFileJson(conn, conn.configFile, config, 'backup flashcards config');
      }
      setCloudDot('ready');
      logGh(`推送成功（${which === 'all' ? '题库 + 配置' : which === 'data' ? '仅题库' : '仅配置'}）`);
      if (!silent) showToast('GitHub 云端备份成功');
    } catch (err) {
      setCloudDot('error');
      logGh('推送失败：' + err.message);
      if (!silent) showToast('同步失败：' + err.message);
    }
  }

  async function pullFromGithub(which = 'all', merge = false) {
    const conn = readGithubFormAndSave();
    setCloudDot('syncing');
    logGh('正在从 GitHub 拉取...');
    try {
      if (which === 'all' || which === 'data') {
        const res = await GH.getFileJson(conn, conn.dataFile);
        if (res.exists && res.content) {
          if (merge) {
            const remote = res.content;
            (remote.subjects || []).forEach((s) => ensureSubjectChapter(s, ''));
            if (remote.chapters) {
              Object.entries(remote.chapters).forEach(([s, arr]) => (arr || []).forEach((c) => ensureSubjectChapter(s, c)));
            }
            const map = new Map(store.items.map((i) => [i.id, i]));
            (remote.items || []).forEach((i) => map.set(i.id, i));
            store.items = [...map.values()];
          } else {
            store = res.content;
          }
          persistData(false);
        }
      }
      if (which === 'all' || which === 'config') {
        const res = await GH.getFileJson(conn, conn.configFile);
        if (res.exists && res.content) {
          config = Object.assign({}, defaultConfig, res.content);
          persistConfig(false);
        }
      }
      setCloudDot('ready');
      applyVisualConfig();
      refreshAllManageUI();
      rebuildDeck();
      logGh(`拉取成功（${merge ? '智能合并' : '覆盖本地'}）`);
      showToast('已从 GitHub 同步最新数据');
    } catch (err) {
      setCloudDot('error');
      logGh('拉取失败：' + err.message);
      showToast('拉取失败：' + err.message);
    }
  }

  function scheduleAutoBackup() {
    ghConn = GH.loadConn();
    if (!ghConn.autoBackup || !GH.resolveToken(ghConn) || !ghConn.owner || !ghConn.repo) return;
    clearTimeout(autoBackupTimer);
    autoBackupTimer = setTimeout(() => pushToGithub('all', true), 3000);
  }

  // ---------- 灯箱 ----------
  function openLightbox(boxEl) {
    const svg = boxEl.querySelector('svg');
    if (!svg) return;
    paused = true;
    updatePauseUI();
    lbScale = 1;
    const canvas = $('lightboxCanvas');
    canvas.innerHTML = svg.outerHTML;
    canvas.classList.toggle('invert-dark', boxEl.classList.contains('invert-dark'));
    $('svgLightbox').classList.remove('hidden');
  }

  function updateLightboxZoom() {
    const svg = $('lightboxCanvas').querySelector('svg');
    if (svg) svg.style.transform = `scale(${lbScale.toFixed(2)})`;
    $('lbZoomReset').textContent = Math.round(lbScale * 100) + '%';
  }

  // ---------- 事件绑定 ----------
  function bindEvents() {
    // 顶部与底部控制
    $('prevBtn').addEventListener('click', () => loadCard(currentIndex - 1, 'think'));
    $('nextBtn').addEventListener('click', () => loadCard(currentIndex + 1, 'think'));
    $('pauseBtn').addEventListener('click', () => {
      paused = !paused;
      updatePauseUI();
    });
    $('togglePhaseBtn').addEventListener('click', () => {
      if (!deck.length) return;
      loadCard(currentIndex, phase === 'think' ? 'answer' : 'think');
    });
    $('addTimeBtn').addEventListener('click', () => {
      if (!deck.length) return;
      remainSec += 5;
      totalPhaseSec = Math.max(totalPhaseSec, remainSec);
      updateTimerUI();
      showToast('已延长 5 秒');
    });
    $('starBtn').addEventListener('click', () => {
      if (!deck.length) return;
      const id = deck[currentIndex].id;
      const idx = config.starredIds.indexOf(id);
      if (idx >= 0) config.starredIds.splice(idx, 1);
      else config.starredIds.push(id);
      persistConfig(true);
      const starred = idx < 0;
      $('starBtn').textContent = starred ? '★' : '☆';
      $('starBtn').classList.toggle('starred', starred);
      showToast(starred ? '已加入薄弱题标星' : '已取消标星');
    });
    $('fullscreenBtn').addEventListener('click', toggleFullscreen);
    $('cloudBtn').addEventListener('click', () => openManageModal('tabGithub'));
    $('settingsBtn').addEventListener('click', openSettings);
    $('manageBtn').addEventListener('click', () => openManageModal('tabImport'));
    $('emptyOpenManageBtn').addEventListener('click', () => openManageModal('tabImport'));
    $('resetFilterBtn').addEventListener('click', () => {
      config.filterSubject = 'all';
      config.filterChapter = 'all';
      config.filterType = 'all';
      config.starOnly = false;
      persistConfig(true);
      rebuildDeck();
    });
    $('dismissBannerBtn').addEventListener('click', () => {
      $('portraitBanner').dataset.dismissed = '1';
      $('portraitBanner').classList.add('hidden');
    });

    // 关闭弹窗
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $(btn.dataset.close).classList.add('hidden');
        paused = false;
        updatePauseUI();
      });
    });

    // 设置弹窗
    $('setFilterSubject').addEventListener('change', () => {
      fillChapterSelect($('setFilterChapter'), $('setFilterSubject').value, true, 'all');
    });
    $('saveSettingsBtn').addEventListener('click', saveSettings);

    // 管理弹窗 Tabs
    document.querySelectorAll('#manageTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchManageTab(btn.dataset.tab));
    });

    // 定向导入模式切换
    $('impSubject').addEventListener('change', () => {
      fillChapterSelect($('impChapter'), $('impSubject').value, false);
    });
    document.querySelectorAll('.chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.chip-btn').forEach((b) => b.classList.toggle('active', b === btn));
        $('impModeSingle').classList.toggle('hidden', btn.dataset.impmode !== 'single');
        $('impModeBatchText').classList.toggle('hidden', btn.dataset.impmode !== 'batchText');
        $('impModeBatchJson').classList.toggle('hidden', btn.dataset.impmode !== 'batchJson');
      });
    });
    $('cancelEditBtn').addEventListener('click', clearSingleEditor);
    $('saveSingleBtn').addEventListener('click', saveSingleItem);
    $('runBatchTextBtn').addEventListener('click', runBatchTextImport);
    $('runBatchJsonBtn').addEventListener('click', () => {
      try {
        const arr = JSON.parse($('batchJsonInput').value);
        const sub = $('impSubject').value;
        const chap = $('impNewChapter').value.trim() || $('impChapter').value || '';
        const added = importItemsArray(arr, sub, chap, $('impType').value);
        $('batchJsonInput').value = '';
        persistData(true);
        refreshAllManageUI();
        rebuildDeck();
        showToast(`成功导入 ${added} 条 JSON`);
      } catch (e) {
        showToast('JSON 解析失败：' + e.message);
      }
    });
    $('batchJsonFile').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => { $('batchJsonInput').value = reader.result; };
      reader.readAsText(file);
      e.target.value = '';
    });

    // SVG 编辑器事件
    const tplSel = $('svgTemplateSelect');
    BUILTIN.SVG_TEMPLATES.forEach((t, i) => tplSel.add(new Option(t.name, i)));
    $('insertSvgTplBtn').addEventListener('click', () => {
      const tpl = BUILTIN.SVG_TEMPLATES[Number(tplSel.value)];
      if (tpl && tpl.code) {
        $('singleSvgCode').value = tpl.code;
        updateSvgPreview();
      }
    });
    $('toggleDrawBtn').addEventListener('click', () => $('drawBoardWrap').classList.toggle('hidden'));
    $('clearSvgBtn').addEventListener('click', () => { $('singleSvgCode').value = ''; updateSvgPreview(); });
    $('singleSvgCode').addEventListener('input', updateSvgPreview);
    $('svgInvertDark').addEventListener('change', updateSvgPreview);

    // 全部管理列表事件
    $('mgrFilterSubject').addEventListener('change', () => {
      fillChapterSelect($('mgrFilterChapter'), $('mgrFilterSubject').value, true, 'all');
      renderMgrList();
    });
    $('mgrFilterChapter').addEventListener('change', renderMgrList);
    $('mgrFilterType').addEventListener('change', renderMgrList);
    $('mgrSearchInput').addEventListener('input', renderMgrList);
    $('mgrItemList').addEventListener('click', (e) => {
      const editId = e.target.dataset.edit;
      const delId = e.target.dataset.del;
      if (editId) startEditItem(editId);
      else if (delId) {
        if (pendingDeleteId === delId) {
          store.items = store.items.filter((x) => x.id !== delId);
          pendingDeleteId = null;
          persistData(true);
          refreshAllManageUI();
          rebuildDeck();
          showToast('已删除该条目');
        } else {
          pendingDeleteId = delId;
          renderMgrList();
        }
      }
    });

    // 科目与章节管理
    $('taxSubjectSelect').addEventListener('change', renderTaxonomyLists);
    $('addSubjectBtn').addEventListener('click', () => {
      const name = $('newSubjectInput').value.trim();
      if (!name) return;
      ensureSubjectChapter(name, '');
      $('newSubjectInput').value = '';
      persistData(true);
      refreshAllManageUI();
      showToast(`已新增科目：${name}`);
    });
    $('addChapterBtn').addEventListener('click', () => {
      const sub = $('taxSubjectSelect').value;
      const chap = $('newChapterInput').value.trim();
      if (!sub || !chap) return;
      ensureSubjectChapter(sub, chap);
      $('newChapterInput').value = '';
      persistData(true);
      refreshAllManageUI();
      showToast(`已新增章节：${chap}`);
    });
    $('subjectMgrList').addEventListener('click', (e) => {
      const sub = e.target.dataset.delsub;
      if (!sub || store.subjects.length <= 1) return showToast('至少保留一个科目');
      store.subjects = store.subjects.filter((s) => s !== sub);
      delete store.chapters[sub];
      store.items = store.items.filter((i) => i.subject !== sub);
      persistData(true);
      refreshAllManageUI();
      rebuildDeck();
      showToast(`已删除科目 ${sub}`);
    });
    $('chapterMgrList').addEventListener('click', (e) => {
      const sub = $('taxSubjectSelect').value;
      const delC = e.target.dataset.delchap;
      const expC = e.target.dataset.expchap;
      if (delC) {
        store.chapters[sub] = (store.chapters[sub] || []).filter((c) => c !== delC);
        store.items.forEach((i) => { if (i.subject === sub && i.chapter === delC) i.chapter = ''; });
        persistData(true);
        refreshAllManageUI();
        showToast(`已删除章节 ${delC}`);
      } else if (expC) {
        const items = store.items.filter((i) => i.subject === sub && i.chapter === expC);
        downloadJson(items, `${sub}-${expC}.json`);
      }
    });
    $('exportSubjectBtn').addEventListener('click', () => {
      const sub = $('taxSubjectSelect').value;
      downloadJson(store.items.filter((i) => i.subject === sub), `${sub}-题库.json`);
    });
    $('importSubjectFile').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const arr = JSON.parse(reader.result);
          const added = importItemsArray(arr, $('taxSubjectSelect').value, '', 'knowledge');
          persistData(true);
          refreshAllManageUI();
          rebuildDeck();
          showToast(`已导入 ${added} 条到当前科目`);
        } catch (err) {
          showToast('导入失败：' + err.message);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    // GitHub 同步事件
    document.querySelectorAll('input[name="tokenMode"]').forEach((r) => {
      r.addEventListener('change', () => toggleTokenInputs(r.value));
    });
    $('ghSaveConnBtn').addEventListener('click', () => {
      readGithubFormAndSave();
      logGh('本地连接配置已保存。');
      showToast('本地连接配置已保存');
    });
    $('ghTestConnBtn').addEventListener('click', async () => {
      const conn = readGithubFormAndSave();
      logGh('正在测试连接...');
      try {
        const info = await GH.testConnection(conn);
        setCloudDot('ready');
        logGh(`连接成功！仓库：${info.fullName}（${info.private ? '私有' : '公开'}，默认分支：${info.defaultBranch}）`);
        showToast('GitHub 连接成功');
      } catch (err) {
        setCloudDot('error');
        logGh('连接失败：' + err.message);
        showToast('连接失败：' + err.message);
      }
    });
    $('ghExportConnBtn').addEventListener('click', () => {
      const conn = readGithubFormAndSave();
      downloadJson(GH.exportSplitConfig(conn), 'github-conn-split.json');
      showToast('已导出两段式连接配置');
    });
    $('ghImportConnFile').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          GH.parseImportedConn(JSON.parse(reader.result));
          fillGithubForm();
          showToast('连接配置已导入');
        } catch (err) {
          showToast('导入失败：' + err.message);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
    $('ghPushAllBtn').addEventListener('click', () => pushToGithub('all'));
    $('ghPullMergeBtn').addEventListener('click', () => pullFromGithub('all', true));
    $('ghPullOverwriteBtn').addEventListener('click', () => pullFromGithub('all', false));
    $('ghPushDataOnlyBtn').addEventListener('click', () => pushToGithub('data'));
    $('ghPullDataOnlyBtn').addEventListener('click', () => pullFromGithub('data', false));
    $('ghPushCfgOnlyBtn').addEventListener('click', () => pushToGithub('config'));
    $('ghPullCfgOnlyBtn').addEventListener('click', () => pullFromGithub('config', false));

    // 全量备份
    $('exportAllJsonBtn').addEventListener('click', () => downloadJson({ store, config }, 'daily-flashcards-backup.json'));
    $('copyAllJsonBtn').addEventListener('click', async () => {
      const txt = JSON.stringify({ store, config }, null, 2);
      try {
        await navigator.clipboard.writeText(txt);
        showToast('已复制到剪贴板');
      } catch (_) {
        $('backupJsonPreview').select();
        document.execCommand('copy');
        showToast('已复制（兼容模式）');
      }
    });
    $('importAllJsonFile').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (parsed.store && Array.isArray(parsed.store.items)) store = parsed.store;
          if (parsed.config) config = Object.assign({}, defaultConfig, parsed.config);
          persistData(true);
          persistConfig(true);
          applyVisualConfig();
          refreshAllManageUI();
          rebuildDeck();
          showToast('全量备份导入成功');
        } catch (err) {
          showToast('备份文件格式错误：' + err.message);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
    $('restoreDefaultBtn').addEventListener('click', () => {
      if (!confirm('确定恢复内置默认题库吗？本地新增题目将被替换。')) return;
      store = createDefaultData();
      persistData(true);
      refreshAllManageUI();
      rebuildDeck();
      showToast('已恢复默认题库');
    });

    // 配图点击放大灯箱
    ['qSvgWrap', 'aReviewSvg', 'aAnswerSvg'].forEach((id) => {
      $(id).addEventListener('click', () => openLightbox($(id)));
    });
    $('lbZoomIn').addEventListener('click', () => { lbScale = Math.min(3, lbScale + 0.25); updateLightboxZoom(); });
    $('lbZoomOut').addEventListener('click', () => { lbScale = Math.max(0.5, lbScale - 0.25); updateLightboxZoom(); });
    $('lbZoomReset').addEventListener('click', () => { lbScale = 1; updateLightboxZoom(); });
    $('lbClose').addEventListener('click', () => {
      $('svgLightbox').classList.add('hidden');
      paused = false;
      updatePauseUI();
    });

    // 全屏、窗口尺寸与可见性监听
    document.addEventListener('fullscreenchange', () => {
      $('fsLabel').textContent = document.fullscreenElement ? '退出' : '全屏';
      autoFitStage();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') updateWakeLock();
    });
    window.addEventListener('resize', updateOrientationHint);
    window.addEventListener('orientationchange', updateOrientationHint);

    // 键盘快捷键（外接键盘/电脑端调试顺手）
    document.addEventListener('keydown', (e) => {
      if (!$('settingsModal').classList.contains('hidden') || !$('manageModal').classList.contains('hidden')) return;
      if (e.code === 'Space') { e.preventDefault(); $('pauseBtn').click(); }
      else if (e.code === 'ArrowRight') $('nextBtn').click();
      else if (e.code === 'ArrowLeft') $('prevBtn').click();
      else if (e.code === 'Enter') $('togglePhaseBtn').click();
    });
  }

  // ---------- 初始化 ----------
  function init() {
    initDrawBoard();
    bindEvents();
    fillGithubForm();
    applyVisualConfig();
    updateOrientationHint();
    rebuildDeck();
  }

  window.addEventListener('DOMContentLoaded', init);
})();
