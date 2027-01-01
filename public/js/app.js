/* ============================================================
   VTUwise Result Portal — app.js
   USN lookup, live captcha fetch, marksheet, charts,
   PDF/CSV export, manual semester entry, and cohort ranks.
   ============================================================ */

'use strict';

(function () {
  const USN_RE = /^\d[A-Z]{2}\d{2}[A-Z]{2}\d{3}$/;
  const THEME_KEY = 'vtu_theme';
  const HISTORY_KEY = 'vtu_history';

  const API = {
    exams: '/api/exams',
    student: '/api/student',
    captcha: '/api/captcha',
    submit: '/api/submit',
    manual: '/api/manual',
    rank: '/api/rank',
  };

  const state = {
    exams: [],
    currentData: null,
    currentUSN: '',
    source: '',
    perfChart: null,
    captchaSession: null,
    captchaAbort: null,
    captchaTimer: null,
    otherSession: null,
    rankType: 'class',
    rankSem: 'all',
    activeSection: 'search',
    wizardStep: 1,
    examFilter: 'All',
    cachedPreview: null,
    lookupSeq: 0,
    errorTimer: null,
    toastTimer: null,
  };

  const $ = (id) => document.getElementById(id);

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function timeAgo(ts) {
    const m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + 'm ago';
    const h = Math.round(m / 60);
    if (h < 24) return h + 'h ago';
    return Math.round(h / 24) + 'd ago';
  }

  async function apiJson(url, options) {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({ success: false, error: 'Invalid server response.' }));
    if (!res.ok && !data.error) throw new Error('Request failed (' + res.status + ')');
    return data;
  }

  // ============================================================
  // LOADER / ERROR / TOAST
  // ============================================================
  function showLoader(msg) {
    $('loaderMsg').textContent = msg || 'Loading...';
    $('loaderOverlay').style.display = 'grid';
  }

  function hideLoader() {
    $('loaderOverlay').style.display = 'none';
  }

  function showError(msg) {
    $('errorMsg').textContent = msg;
    $('errorBanner').style.display = 'block';
    clearTimeout(state.errorTimer);
    state.errorTimer = setTimeout(hideError, 7000);
  }

  function hideError() {
    $('errorBanner').style.display = 'none';
    clearTimeout(state.errorTimer);
  }

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      el.style.display = 'none';
    }, 2800);
  }

  // ============================================================
  // THEME (warm light paper default, graphite-pine dark toggle)
  // ============================================================
  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem(THEME_KEY, t); } catch {}
    if (state.perfChart && state.currentData && state.currentData.semesters) {
      const semKeys = Object.keys(state.currentData.semesters).map(Number).sort((a, b) => a - b);
      buildChart(semKeys, state.currentData.semesters);
    }
  }

  function initTheme() {
    let saved = 'light';
    try { saved = localStorage.getItem(THEME_KEY) || 'light'; } catch {}
    applyTheme(saved);
  }

  // ============================================================
  // HISTORY
  // ============================================================
  function getHistory() {
    try {
      const h = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      return Array.isArray(h) ? h : [];
    } catch {
      return [];
    }
  }

  function saveHistory(usn, name) {
    const upper = String(usn || '').toUpperCase();
    if (!upper) return;
    let h = getHistory().filter((e) => e.usn !== upper);
    h.unshift({ usn: upper, name: name || '', ts: Date.now() });
    h = h.slice(0, 12);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(h)); } catch {}
  }

  function renderHistory() {
    const panel = $('historyPanel');
    const list = $('historyList');
    const h = getHistory();
    if (!h.length) {
      list.innerHTML = '<div class="history-empty">No recent searches yet.</div>';
      return;
    }
    list.innerHTML = h
      .map(
        (e) => `
      <button type="button" class="history-item" data-usn="${esc(e.usn)}">
        <span class="history-item-left">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
          <span>${esc(e.usn)}</span>
          ${e.name ? `<span class="history-item-name">${esc(e.name)}</span>` : ''}
        </span>
        <span class="hist-time">${esc(timeAgo(e.ts))}</span>
      </button>`
      )
      .join('');

    list.querySelectorAll('.history-item').forEach((el) => {
      el.addEventListener('click', () => {
        const usn = el.dataset.usn;
        $('usnInput').value = usn;
        validateUSN();
        panel.style.display = 'none';
        $('historyBtn').setAttribute('aria-expanded', 'false');
        doSearch(usn);
      });
    });
  }

  // ============================================================
  // EXAMS
  // ============================================================
  function renderExamOptions() {
    const filter = state.examFilter || 'All';
    const filtered = filter === 'All'
      ? state.exams
      : state.exams.filter((e) => (e.type || 'Regular') === filter);
    const list = filtered.length ? filtered : state.exams;
    const prev = $('examSelect').value;
    const opts = list
      .map((e) => `<option value="${esc(e.id)}">${esc(e.name)} (${esc(e.type || 'Regular')})</option>`)
      .join('');
    const fallback = '<option value="dj27">Dec 2026 / Jan 2027 (Regular)</option>';
    $('examSelect').innerHTML = opts || fallback;
    if (prev && list.some((e) => e.id === prev)) {
      $('examSelect').value = prev;
    }
    const selectedId = $('examSelect').value;

    // Render VTUMATE-style clickable exam cards with type badge
    const cardList = $('examCardList');
    if (cardList) {
      cardList.innerHTML = list
        .map((e) => {
          const t = e.type || 'Regular';
          const tCls = 't-' + t.toLowerCase().replace(/[^a-z]/g, '');
          const selCls = e.id === selectedId ? ' selected' : '';
          return `
            <button type="button" class="exam-card-item${selCls}" data-exam-id="${esc(e.id)}" role="option" aria-selected="${e.id === selectedId ? 'true' : 'false'}">
              <span>${esc(e.name)}</span>
              <span class="exam-type-badge ${tCls}">${esc(t)}</span>
            </button>`;
        })
        .join('');
      cardList.querySelectorAll('.exam-card-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          $('examSelect').value = btn.dataset.examId;
          state.captchaSession = null;
          cardList.querySelectorAll('.exam-card-item').forEach((b) => {
            const active = b === btn;
            b.classList.toggle('selected', active);
            b.setAttribute('aria-selected', active ? 'true' : 'false');
          });
          goToWizardStep(3);
          loadCaptcha();
        });
      });
    }

    const allOpts = state.exams
      .map((e) => `<option value="${esc(e.id)}">${esc(e.name)} · ${esc(e.type || 'Regular')}</option>`)
      .join('');
    $('otherExam').innerHTML = allOpts || fallback;

    const otherList = $('otherExamCardList');
    if (otherList) {
      const otherSelected = $('otherExam').value || (state.exams[0] && state.exams[0].id) || '';
      otherList.innerHTML = state.exams
        .map((e) => {
          const t = e.type || 'Regular';
          const tCls = 't-' + t.toLowerCase().replace(/[^a-z]/g, '');
          const selCls = e.id === otherSelected ? ' selected' : '';
          return `
            <button type="button" class="exam-card-item${selCls}" data-exam-id="${esc(e.id)}" role="option" aria-selected="${e.id === otherSelected ? 'true' : 'false'}">
              <span>${esc(e.name)}</span>
              <span class="exam-type-badge ${tCls}">${esc(t)}</span>
            </button>`;
        })
        .join('');
      otherList.querySelectorAll('.exam-card-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          $('otherExam').value = btn.dataset.examId;
          $('customUrl').value = '';
          state.otherSession = null;
          otherList.querySelectorAll('.exam-card-item').forEach((b) => {
            const active = b === btn;
            b.classList.toggle('selected', active);
            b.setAttribute('aria-selected', active ? 'true' : 'false');
          });
          loadOtherCaptcha();
        });
      });
    }
  }

  async function loadExams() {
    try {
      const data = await apiJson(API.exams);
      state.exams = data.exams || [];
    } catch {
      state.exams = [];
    }
    renderExamOptions();
  }

  function selectedExamName() {
    const id = $('examSelect').value;
    const found = state.exams.find((e) => e.id === id);
    return found ? `${found.name} (${found.type || 'Regular'})` : id;
  }

  function goToWizardStep(step) {
    state.wizardStep = step;
    hideError();

    $('wizardStep1').style.display = step === 1 ? 'flex' : 'none';
    $('wizardStep2').style.display = step === 2 ? 'flex' : 'none';
    $('captchaPanel').style.display = step === 3 ? 'block' : 'none';

    const b1 = $('stepBtn1');
    const b2 = $('stepBtn2');
    const b3 = $('stepBtn3');
    const lines = document.querySelectorAll('#stepTracker .step-line');

    b1.className = 'step-pill' + (step === 1 ? ' active' : ' done');
    b2.className = 'step-pill' + (step === 2 ? ' active' : step > 2 ? ' done' : '');
    b3.className = 'step-pill' + (step === 3 ? ' active' : '');

    b1.disabled = false;
    b2.disabled = step < 2 && !USN_RE.test(($('usnInput').value || '').toUpperCase().trim());
    b3.disabled = step < 3;

    if (lines[0]) lines[0].classList.toggle('done', step > 1);
    if (lines[1]) lines[1].classList.toggle('done', step > 2);

    const usn = String($('usnInput').value || '').toUpperCase().trim();
    if (step === 2) {
      state.currentUSN = usn;
      $('step2UsnLabel').textContent = usn;
      renderExamOptions();
    } else if (step === 3) {
      state.currentUSN = usn;
      $('step3UsnLabel').textContent = usn;
      $('step3ExamLabel').textContent = selectedExamName();
    }
  }

  // ============================================================
  // NAVIGATION (search / result / other / manual / rank)
  // ============================================================
  function showSection(name) {
    state.activeSection = name;
    hideError();
    $('historyPanel').style.display = 'none';
    $('historyBtn').setAttribute('aria-expanded', 'false');

    $('searchSection').style.display = name === 'search' ? 'block' : 'none';
    $('resultSection').style.display = name === 'result' ? 'block' : 'none';
    $('otherSection').style.display = name === 'other' ? 'block' : 'none';
    $('manualSection').style.display = name === 'manual' ? 'block' : 'none';
    $('rankSection').style.display = name === 'rank' ? 'block' : 'none';

    const showBnav = !!state.currentData && name !== 'search';
    $('vwDock').style.display = showBnav ? 'flex' : 'none';

    if (name === 'search') {
      try {
        history.replaceState(null, '', location.pathname + location.search);
      } catch {}
    }

    // Active bottom nav highlight
    const activeMap = {
      result: 'bnavResult',
      other: 'bnavOtherSem',
      rank: state.rankType === 'university' ? 'bnavUnivRank' : 'bnavClassRank',
    };
    ['bnavResult', 'bnavOtherSem', 'bnavClassRank', 'bnavUnivRank'].forEach((id) => {
      $(id).classList.toggle('vd-active', activeMap[name] === id);
    });

    if (name === 'other' && state.currentData) {
      $('otherUsnLabel').textContent = state.currentUSN;
      $('otherUsnBadge').textContent = state.currentUSN;
      $('otherCaptcha').style.display = 'none';
      $('otherCaptchaInput').value = '';
      $('customUrl').value = '';
      $('otherExamResolved').textContent = '';
      renderExamOptions();
      const cached = Object.keys(state.currentData.semesters || {})
        .map(Number)
        .filter(Boolean)
        .sort((a, b) => a - b);
      const hint = $('otherCachedHint');
      if (cached.length) {
        hint.textContent = `✅ Already cached: ${cached.map((s) => 'Semester ' + s).join(', ')} (will be refreshed if re-fetched)`;
        hint.style.display = 'block';
      } else {
        hint.style.display = 'none';
      }
    } else if (name === 'manual' && state.currentData) {
      prepareManualForm();
    } else if (name === 'rank' && state.currentData) {
      loadRanks();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ============================================================
  // USN VALIDATION
  // ============================================================
  async function checkSavedPreview(usn) {
    const seq = ++state.lookupSeq;
    state.cachedPreview = null;
    const notice = $('savedNotice');
    if (!USN_RE.test(usn)) {
      notice.style.display = 'none';
      return;
    }
    try {
      const json = await apiJson(`${API.student}?usn=${encodeURIComponent(usn)}`);
      if (seq !== state.lookupSeq) return;
      if (json.success && json.data) {
        state.cachedPreview = json;
        const sems = Object.keys(json.data.semesters || {}).map(Number).sort((a, b) => a - b);
        const name = (json.data.student && json.data.student.name) || 'Student';
        $('savedNoticeTitle').textContent = `${json.source === 'sample' ? 'Sample' : 'Saved'}: ${name}`;
        $('savedNoticeSub').textContent = sems.length
          ? `Semesters ${sems.join(', ')} ready · or Continue to fetch live from VTU.`
          : 'Click View Saved or Continue to fetch live.';
        notice.style.display = 'flex';
      } else {
        notice.style.display = 'none';
      }
    } catch {
      if (seq === state.lookupSeq) notice.style.display = 'none';
    }
  }

  function validateUSN() {
    const input = $('usnInput');
    const clean = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    if (input.value !== clean) input.value = clean;

    const badge = $('usnBadge');
    const hint = $('usnHint');
    const btn = $('searchBtn');
    const nextBtn = $('step1NextBtn');

    if (!clean) {
      badge.className = 'usn-badge';
      badge.textContent = '';
      btn.disabled = true;
      nextBtn.disabled = true;
      $('savedNotice').style.display = 'none';
      hint.textContent = 'Format: 1XX22CS001 (10 characters)';
      return false;
    }

    const ok = USN_RE.test(clean);
    badge.className = 'usn-badge ' + (ok ? 'valid' : 'invalid');
    badge.textContent = ok ? '✓ Valid' : '✗ Invalid';
    btn.disabled = !ok;
    nextBtn.disabled = !ok;
    hint.textContent = ok ? 'USN looks valid! Click Continue to pick an exam.' : 'Format: 1XX22CS001 (10 characters)';
    if (ok) checkSavedPreview(clean);
    else $('savedNotice').style.display = 'none';
    return ok;
  }

  // ============================================================
  // SEARCH & CAPTCHA FLOW (3-step: 1 USN -> 2 Exam -> 3 Code)
  // ============================================================
  async function doSearch(usnRaw, forceLive) {
    const usn = String(usnRaw || $('usnInput').value || '').toUpperCase().trim();
    if (!USN_RE.test(usn)) {
      showError('Please enter a valid 10-character VTU USN (e.g. 1XX22CS001).');
      return;
    }
    state.currentUSN = usn;
    $('usnInput').value = usn;
    validateUSN();
    hideError();

    if (forceLive) {
      showSection('search');
      goToWizardStep(2);
      return;
    }

    showLoader('Checking database...');
    try {
      const json = await apiJson(`${API.student}?usn=${encodeURIComponent(usn)}`);
      hideLoader();

      if (json.success && json.data) {
        saveHistory(usn, json.data.student && json.data.student.name);
        renderResult(json.data, json.source || 'saved');
      } else {
        showSection('search');
        goToWizardStep(2);
      }
    } catch (err) {
      hideLoader();
      showError(err.message || 'Network error. Please check your connection.');
    }
  }

  function stopCaptchaTimer() {
    if (state.captchaTimer) {
      clearInterval(state.captchaTimer);
      state.captchaTimer = null;
    }
  }

  function cancelCaptcha() {
    stopCaptchaTimer();
    if (state.captchaAbort) {
      state.captchaAbort.abort();
      state.captchaAbort = null;
    }
    $('captchaLoader').style.display = 'none';
    $('refreshCaptcha').classList.remove('is-loading');
    $('cancelCaptcha').style.display = 'none';
    $('submitCaptcha').disabled = false;
    $('captchaStatus').textContent = 'Cancelled — tap refresh to try again.';
  }

  async function loadCaptcha() {
    const refreshBtn = $('refreshCaptcha');
    if (state.captchaAbort) state.captchaAbort.abort();
    stopCaptchaTimer();

    const abort = new AbortController();
    state.captchaAbort = abort;

    const loaderEl = $('captchaLoader');
    const imgEl = $('captchaImg');
    const inputEl = $('captchaInput');
    const statusEl = $('captchaStatus');

    refreshBtn.classList.add('is-loading');
    loaderEl.style.display = 'grid';
    imgEl.style.display = 'none';
    inputEl.value = '';
    $('submitCaptcha').disabled = true;
    $('cancelCaptcha').style.display = 'inline-flex';
    statusEl.textContent = 'Connecting to results.vtu.ac.in...';

    const started = Date.now();
    state.captchaTimer = setInterval(() => {
      const secs = Math.floor((Date.now() - started) / 1000);
      statusEl.textContent = secs >= 4
        ? `VTU server is slow... ${secs}s`
        : `Loading captcha... ${secs}s`;
    }, 500);

    try {
      const examId = $('examSelect').value;
      const json = await apiJson(API.captcha, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examId }),
        signal: abort.signal,
      });

      if (json && json.success && json.captcha) {
        state.captchaSession = json.sessionId;
        imgEl.src = '';
        imgEl.src = json.captcha;
        imgEl.style.display = 'block';
        const secs = ((json.tookMs || Date.now() - started) / 1000).toFixed(1);
        statusEl.textContent = `Loaded in ${secs}s — enter captcha (case-sensitive)`;
        setTimeout(() => inputEl.focus(), 50);
      } else {
        statusEl.textContent = 'Failed to load captcha. Press refresh or try another exam.';
        showError((json && json.error) || 'Failed to load captcha.');
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      statusEl.textContent = 'Could not reach VTU server. Press refresh to retry.';
      showError((err && err.message) || 'Could not reach the server. Try again.');
    } finally {
      stopCaptchaTimer();
      if (state.captchaAbort === abort) state.captchaAbort = null;
      loaderEl.style.display = 'none';
      refreshBtn.classList.remove('is-loading');
      $('cancelCaptcha').style.display = 'none';
      $('submitCaptcha').disabled = false;
    }
  }

  async function submitCaptchaFn() {
    const captchaVal = $('captchaInput').value.trim();
    if (!state.captchaSession) {
      await loadCaptcha();
      return;
    }
    if (!captchaVal) {
      showError('Please enter the captcha.');
      $('captchaInput').focus();
      return;
    }

    hideError();
    showLoader('Fetching result from VTU...');

    try {
      const json = await apiJson(API.submit, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: state.captchaSession,
          usn: state.currentUSN,
          captcha: captchaVal,
        }),
      });
      hideLoader();

      if (json.success && json.data) {
        $('captchaPanel').style.display = 'none';
        state.captchaSession = null;
        saveHistory(state.currentUSN, json.data.student && json.data.student.name);
        renderResult(json.data, json.source || 'live');
        showToast('Live result fetched & saved!');
      } else {
        showError(json.error || 'Something went wrong.');
        if (json.retry) {
          setTimeout(loadCaptcha, 600);
        }
      }
    } catch (err) {
      hideLoader();
      showError(err.message || 'Network error. Please try again.');
    }
  }

  // ============================================================
  // RESULT RENDERING
  // ============================================================
  function renderResult(data, source) {
    state.currentData = data;
    state.currentUSN = data.student.usn.toUpperCase();
    state.source = source || (data.student.sample ? 'sample' : 'saved');

    try {
      history.replaceState(null, '', `#usn=${encodeURIComponent(state.currentUSN)}`);
    } catch {}

    const { student, semesters } = data;
    const VTU = window.VTU;

    // Source badge matching reference
    const sourceBadge = $('sourceBadge');
    const sourceMap = {
      live:   { cls: 'live',   text: '🔄 Live' },
      saved:  { cls: 'cache',  text: '⚡ Cached' },
      cache:  { cls: 'cache',  text: '⚡ Cached' },
      sample: { cls: 'sample', text: '🧪 Sample' },
      manual: { cls: 'live',   text: '✏️ Manual' },
    };
    const metaBadge = sourceMap[state.source] || sourceMap.saved;
    sourceBadge.className = 'source-badge ' + metaBadge.cls;
    sourceBadge.textContent = metaBadge.text;

    // Profile card
    const initials = (student.name || 'ST')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0] || '')
      .join('')
      .toUpperCase() || '?';

    const meta = VTU.metaFromUSN(student.usn);
    $('profileInitials').textContent = initials;
    $('profileName').textContent = student.name || 'Student';
    $('profileUSN').textContent = student.usn;
    $('profileBranch').textContent = student.branch || meta.branch || 'N/A';
    $('profileBatch').textContent = student.batch ? 'Batch ' + student.batch : meta.batch ? 'Batch ' + meta.batch : 'N/A';

    const semKeys = Object.keys(semesters || {}).map(Number).sort((a, b) => a - b);
    const overall = VTU.computeOverall(semesters, student.usn);

    $('statSems').textContent = semKeys.length;
    $('statCGPA').textContent = overall.cgpa > 0 ? overall.cgpa.toFixed(2) : '–';
    $('statPass').textContent = semKeys.length ? overall.passPercent + '%' : '–';
    $('statEqPct').textContent = overall.cgpa > 0 ? `Equivalent ${overall.equivalentPercent}% (VTU)` : 'VTU 10-point scale';
    $('statCreditsNote').textContent = overall.totalCredits ? `${overall.earnedCredits}/${overall.totalCredits} credits earned` : 'Credit-mapped';
    $('passBarFill').style.width = `${Math.max(0, Math.min(100, overall.passPercent || 0))}%`;
    const backlogEl = $('statBacklogs');
    backlogEl.textContent = String(overall.backlogs || 0);
    backlogEl.classList.toggle('has-backlog', overall.backlogs > 0);
    backlogEl.classList.toggle('no-backlog', overall.backlogs === 0);
    $('statBacklogNote').textContent = overall.backlogs > 0
      ? `${overall.backlogs} subject${overall.backlogs === 1 ? '' : 's'} to clear`
      : 'All cleared';

    // Populate SGPA dropdown + Rank basis dropdown
    const sgpaSel = $('sgpaSemSelect');
    const rankSel = $('rankSem');
    sgpaSel.innerHTML = '<option value="">Select Semester</option>';
    rankSel.innerHTML = '<option value="all">Overall CGPA</option>';

    semKeys.forEach((sem) => {
      const opt = document.createElement('option');
      opt.value = sem;
      opt.textContent = 'Semester ' + sem;
      sgpaSel.appendChild(opt);

      const ropt = document.createElement('option');
      ropt.value = sem;
      ropt.textContent = 'Semester ' + sem + ' SGPA';
      rankSel.appendChild(ropt);
    });

    if (semKeys.length) {
      const latest = semKeys[semKeys.length - 1];
      sgpaSel.value = String(latest);
      const sgpa = VTU.computeSGPA(semesters[latest] || [], student.usn, latest);
      $('sgpaResult').textContent = sgpa > 0 ? sgpa.toFixed(2) : '–';
    } else {
      $('sgpaResult').textContent = '–';
    }

    // Build semester accordion cards (first auto-opens, matching reference)
    const grid = $('semestersGrid');
    grid.innerHTML = '';
    semKeys.forEach((sem, idx) => {
      const subjects = semesters[sem] || [];
      const sgpa = VTU.computeSGPA(subjects, student.usn, sem);
      grid.appendChild(buildSemCard(sem, subjects, sgpa, idx));
    });
    const first = grid.querySelector('.sem-card');
    if (first) first.classList.add('open');

    // Build performance chart
    buildChart(semKeys, semesters);

    // Show result section
    $('chartCard').style.display = 'none';
    showSection('result');
    $('resultSection').classList.add('fade-in');
  }

  function buildSemCard(sem, subjects, sgpa, idx) {
    const div = document.createElement('div');
    div.className = 'sem-card glass-card slide-up';
    div.style.animationDelay = (idx * 0.07) + 's';

    const passCount = subjects.filter((s) => s.result === 'P').length;
    const meta = `${subjects.length} subjects · ${passCount} passed`;

    div.innerHTML = `
      <button type="button" class="sem-header" aria-expanded="${idx === 0 ? 'true' : 'false'}">
        <div class="sem-header-left">
          <div class="sem-number">${sem}</div>
          <div>
            <div class="sem-title">Semester ${sem}</div>
            <div class="sem-meta">${meta}</div>
          </div>
        </div>
        <div class="sem-header-right">
          ${sgpa > 0 ? `<div class="sem-sgpa-pill">SGPA ${sgpa.toFixed(2)}</div>` : ''}
          <svg class="sem-toggle-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <polyline points="6 9 12 15 18 9"/>
          </svg>
        </div>
      </button>
      <div class="sem-body">
        ${buildSubjectTable(subjects)}
      </div>
    `;

    const hdr = div.querySelector('.sem-header');
    hdr.addEventListener('click', () => {
      const open = div.classList.toggle('open');
      hdr.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    return div;
  }

  function gradeBadge(subject) {
    const g = window.VTU && window.VTU.letterGrade ? window.VTU.letterGrade(subject) : '--';
    let cls = '';
    if (g === 'O' || g === 'A+' || g === 'A') cls = 'g-high';
    else if (g === 'B+' || g === 'B') cls = 'g-mid';
    else if (g === 'C' || g === 'P') cls = 'g-low';
    else if (g === 'F' || g === 'AB') cls = 'g-fail';
    return `<span class="grade-pill ${cls}">${esc(g)}</span>`;
  }

  function buildSubjectTable(subjects) {
    const rows = subjects
      .map(
        (s) => `
      <tr>
        <td class="td-code">${esc(s.subject_code)}</td>
        <td class="td-name">${esc(s.subject_name)}</td>
        <td class="td-marks">${s.internal ?? '–'}</td>
        <td class="td-marks">${s.external ?? '–'}</td>
        <td class="td-total">${s.total ?? '–'}</td>
        <td class="td-marks">${gradeBadge(s)}</td>
        <td class="td-result">${resultBadge(s.result)}</td>
      </tr>`
      )
      .join('');

    return `
      <div class="table-wrap">
        <table class="ledger-table">
          <thead>
            <tr>
              <th>Sub Code</th>
              <th>Subject Name</th>
              <th>IA</th>
              <th>EA</th>
              <th>Total</th>
              <th>Grade</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  function resultBadge(result) {
    const labels = { P: 'PASS', F: 'FAIL', AB: 'ABSENT', RV: 'RV', WH: 'WH', '--': 'N/A' };
    const cls = { P: 'P', F: 'F', AB: 'AB', RV: 'RV', WH: 'WH', '--': 'NA' };
    const r = result || '--';
    return `<span class="badge badge-${cls[r] || 'NA'}">${labels[r] || r}</span>`;
  }

  // ============================================================
  // PERFORMANCE CHART (exact dual-axis config from reference)
  // ============================================================
  function buildChart(semKeys, semesters) {
    if (typeof Chart === 'undefined') return;
    const canvas = $('performanceChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (state.perfChart) {
      state.perfChart.destroy();
      state.perfChart = null;
    }

    const VTU = window.VTU;
    const sgpas = semKeys.map((k) => {
      const v = VTU.computeSGPA(semesters[k] || [], state.currentUSN, k);
      return v > 0 ? parseFloat(v.toFixed(2)) : null;
    });
    const passes = semKeys.map((k) => {
      const subs = semesters[k] || [];
      const p = subs.filter((s) => s.result === 'P').length;
      const t = subs.filter((s) => s.result !== 'AB').length;
      return t > 0 ? Math.round((p / t) * 100) : null;
    });

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const gridColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.07)';
    const textColor = isDark ? '#94a3b8' : '#64748b';
    const brandColor = isDark ? '#818cf8' : '#4f46e5';
    const brandFill = isDark ? 'rgba(129,140,248,0.42)' : 'rgba(79,70,229,0.34)';
    const emColor = isDark ? '#34d399' : '#00bb7f';
    const emFill = isDark ? 'rgba(52,211,153,0.12)' : 'rgba(0,187,127,0.10)';

    state.perfChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: semKeys.map((s) => 'Sem ' + s),
        datasets: [
          {
            label: 'SGPA',
            data: sgpas,
            backgroundColor: brandFill,
            borderColor: brandColor,
            borderWidth: 2,
            borderRadius: 8,
            yAxisID: 'y',
          },
          {
            label: 'Pass %',
            data: passes,
            type: 'line',
            borderColor: emColor,
            backgroundColor: emFill,
            fill: true,
            tension: 0.38,
            pointRadius: 4.5,
            pointBackgroundColor: emColor,
            yAxisID: 'y1',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: isDark ? '#0a0a0a' : '#1e1b4b',
            borderColor: isDark ? '#1f1f1f' : 'rgba(255,255,255,0.14)',
            borderWidth: 1,
            callbacks: {
              label: (c) => {
                const lbl = c.dataset.label;
                const v = c.parsed.y;
                if (v === null) return lbl + ': N/A';
                return lbl === 'SGPA' ? `SGPA: ${v}` : `Pass: ${v}%`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { color: gridColor },
            ticks: { color: textColor, font: { family: "'DM Sans'" } },
          },
          y: {
            min: 0,
            max: 10,
            grid: { color: gridColor },
            ticks: { color: textColor, font: { family: "'JetBrains Mono'" } },
            title: { display: true, text: 'SGPA', color: textColor },
          },
          y1: {
            min: 0,
            max: 100,
            position: 'right',
            grid: { drawOnChartArea: false },
            ticks: {
              color: textColor,
              font: { family: "'JetBrains Mono'" },
              callback: (v) => v + '%',
            },
            title: { display: true, text: 'Pass %', color: textColor },
          },
        },
      },
    });
  }

  function toggleChartCard(forceOpen) {
    if (!state.currentData) return;
    if (state.activeSection !== 'result') showSection('result');
    const card = $('chartCard');
    const willShow = forceOpen === undefined ? card.style.display === 'none' : !!forceOpen;
    card.style.display = willShow ? 'block' : 'none';
    if (willShow) {
      if (state.perfChart) state.perfChart.resize();
      else {
        const semKeys = Object.keys(state.currentData.semesters || {}).map(Number).sort((a, b) => a - b);
        buildChart(semKeys, state.currentData.semesters);
      }
      setTimeout(() => card.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    }
  }

  // ============================================================
  // OTHER SEM RESULTS (merge another exam sitting via captcha)
  // ============================================================
  async function loadOtherCaptcha() {
    const customUrl = $('customUrl').value.trim();
    const examId = $('otherExam').value;

    let payload;
    if (customUrl) {
      payload = { url: customUrl };
    } else if (examId) {
      payload = { examId };
    } else {
      showError('Please select an exam sitting.');
      return;
    }

    const refreshBtn = $('otherRefresh');
    refreshBtn.classList.add('is-loading');
    hideError();
    showLoader('Loading captcha...');
    try {
      const json = await apiJson(API.captcha, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      hideLoader();
      if (!json.success) throw new Error(json.error || 'Could not load captcha.');
      state.otherSession = json.sessionId;
      $('otherCaptchaImg').src = '';
      $('otherCaptchaImg').src = json.captcha;
      $('otherCaptchaInput').value = '';
      $('otherExamResolved').textContent = json.examName ? `Loaded from: ${json.examName}` : '';
      $('otherCaptcha').style.display = 'block';
      setTimeout(() => $('otherCaptchaInput').focus(), 60);
    } catch (err) {
      hideLoader();
      showError(err.message || 'Could not load captcha.');
    } finally {
      refreshBtn.classList.remove('is-loading');
    }
  }

  async function submitOtherCaptcha() {
    if (!state.currentData) return;
    const captchaVal = $('otherCaptchaInput').value.trim();
    if (!state.otherSession) {
      await loadOtherCaptcha();
      return;
    }
    if (!captchaVal) {
      showError('Please enter the captcha.');
      return;
    }
    hideError();
    showLoader('Fetching and merging exam result...');
    try {
      const json = await apiJson(API.submit, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: state.otherSession,
          usn: state.currentUSN,
          captcha: captchaVal,
        }),
      });
      hideLoader();
      if (!json.success) {
        showError(json.error || 'Could not fetch other semester.');
        if (json.retry) setTimeout(loadOtherCaptcha, 600);
        return;
      }
      state.otherSession = null;
      renderResult(json.data, 'live');
      showToast('✅ Other semester result merged!');
    } catch (err) {
      hideLoader();
      showError(err.message || 'Failed to merge exam.');
    }
  }

  // ============================================================
  // ADD 1ST SEM / MANUAL ENTRY
  // ============================================================
  function prepareManualForm() {
    if (!state.currentData) return;
    $('manualUsnBadge').textContent = state.currentUSN;
    $('manualName').value = state.currentData.student.name || '';
    const tbody = $('manualRows');
    if (!tbody.children.length) {
      addManualRow();
      addManualRow();
      addManualRow();
    }
  }

  function addManualRow(prefill) {
    const p = prefill || {};
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input class="in-code" placeholder="BCS101" value="${esc(p.subject_code || '')}" /></td>
      <td><input class="in-name" placeholder="Subject name" value="${esc(p.subject_name || '')}" /></td>
      <td><input class="in-num in-ia" type="number" min="0" max="100" placeholder="IA" value="${esc(p.internal ?? '')}" /></td>
      <td><input class="in-num in-ea" type="number" min="0" max="100" placeholder="EA" value="${esc(p.external ?? '')}" /></td>
      <td><input class="in-num in-total" type="number" min="0" max="100" placeholder="Tot" value="${esc(p.total ?? '')}" /></td>
      <td><input class="in-num in-cr" type="number" min="0" max="12" placeholder="Auto" value="${esc(p.credits ?? '')}" /></td>
      <td>
        <select class="in-res">
          <option value="P">PASS</option>
          <option value="F">FAIL</option>
          <option value="RV">RV</option>
          <option value="AB">ABSENT</option>
          <option value="WH">WH</option>
        </select>
      </td>
      <td><button type="button" class="row-del" aria-label="Remove row">&times;</button></td>
    `;

    const ia = tr.querySelector('.in-ia');
    const ea = tr.querySelector('.in-ea');
    const tot = tr.querySelector('.in-total');
    const code = tr.querySelector('.in-code');
    const cr = tr.querySelector('.in-cr');
    const autoSum = () => {
      const a = ia.value === '' ? null : Number(ia.value);
      const e = ea.value === '' ? null : Number(ea.value);
      if (a !== null || e !== null) tot.value = String((a || 0) + (e || 0));
    };
    ia.addEventListener('input', autoSum);
    ea.addEventListener('input', autoSum);
    code.addEventListener('blur', () => {
      if (!cr.value && code.value.trim() && state.currentUSN && window.VTU) {
        cr.placeholder = String(window.VTU.creditFor(state.currentUSN, { subject_code: code.value.trim() }));
      }
    });
    tr.querySelector('.row-del').addEventListener('click', () => {
      if ($('manualRows').children.length > 1) tr.remove();
    });
    $('manualRows').appendChild(tr);
  }

  async function saveManual(e) {
    e.preventDefault();
    if (!state.currentData) return;
    const subjects = [...$('manualRows').querySelectorAll('tr')]
      .map((tr) => ({
        subject_code: tr.querySelector('.in-code').value.trim().toUpperCase(),
        subject_name: tr.querySelector('.in-name').value.trim(),
        internal: tr.querySelector('.in-ia').value,
        external: tr.querySelector('.in-ea').value,
        total: tr.querySelector('.in-total').value,
        credits: tr.querySelector('.in-cr').value,
        result: tr.querySelector('.in-res').value,
      }))
      .filter((s) => s.subject_code && s.subject_name);

    if (!subjects.length) {
      showError('Enter at least one subject with code and name.');
      return;
    }

    const sem = Number($('manualSem').value);
    hideError();
    showLoader('Saving semester result...');
    try {
      const json = await apiJson(API.manual, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          usn: state.currentUSN,
          name: $('manualName').value.trim() || state.currentData.student.name,
          semester: sem,
          subjects,
        }),
      });
      hideLoader();
      if (!json.success) throw new Error(json.error || 'Could not save semester.');
      $('manualRows').innerHTML = '';
      renderResult(json.data, 'manual');
      showToast(`✅ Semester ${sem} result added!`);
    } catch (err) {
      hideLoader();
      showError(err.message || 'Save failed.');
    }
  }

  // ============================================================
  // CLASS & UNIVERSITY RANKS
  // ============================================================
  async function loadRanks() {
    if (!state.currentData) return;
    hideError();
    const type = state.rankType;
    const sem = state.rankSem;
    $('rankTitle').textContent = type === 'class' ? 'Class Rank' : 'University Rank';

    document.querySelectorAll('#rankType .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.type === type);
    });
    ['bnavClassRank', 'bnavUnivRank'].forEach((id) => $(id).classList.remove('vd-active'));
    $(type === 'university' ? 'bnavUnivRank' : 'bnavClassRank').classList.add('vd-active');

    try {
      const json = await apiJson(
        `${API.rank}?usn=${encodeURIComponent(state.currentUSN)}&type=${encodeURIComponent(type)}&sem=${encodeURIComponent(sem)}`
      );
      if (!json.success) {
        showError(json.error || 'Could not compute rank.');
        return;
      }

      $('rankNote').textContent = json.note || '';
      $('rankCountLabel').textContent = `${json.total} ranked`;

      const me = json.me;
      const pct = me && json.total > 1 ? Math.round(((json.total - me.rank) / (json.total - 1)) * 100) : me ? 100 : 0;
      $('myRankCard').innerHTML = me
        ? `
        <div>
          <small>Your ${type === 'class' ? 'Class' : 'University'} Standing</small>
          <div class="my-rank-big">#${me.rank}</div>
        </div>
        <div class="my-rank-stats">
          <div><strong>${me.score.toFixed(2)}</strong><span>${sem === 'all' ? 'CGPA' : `Sem ${sem} SGPA`}</span></div>
          <div><strong>${me.passPercent}%</strong><span>Pass Rate</span></div>
          <div><strong>Top ${100 - pct === 0 ? 1 : 100 - pct}%</strong><span>of ${json.total}</span></div>
        </div>`
        : '<div><small>Standing</small><div class="my-rank-big">–</div></div>';

      const rows = (json.rows || [])
        .map((r) => {
          const isMe = r.usn === state.currentUSN;
          const medalCls = r.rank <= 3 ? `r${r.rank}` : '';
          return `
          <tr class="${isMe ? 'me' : ''}">
            <td><span class="rank-medal ${medalCls}">${r.rank}</span></td>
            <td class="td-code">${esc(r.usn)}${isMe ? '<span class="you-tag">You</span>' : ''}</td>
            <td class="td-name">${esc(r.name)}${r.sample ? ' <span class="source-badge sample" style="margin-left:6px">Sample</span>' : ''}</td>
            <td class="td-total">${r.score.toFixed(2)}</td>
            <td class="td-marks">${r.cgpa.toFixed(2)}</td>
            <td class="td-marks">${r.passPercent}%</td>
          </tr>`;
        })
        .join('');

      $('rankTable').innerHTML = `
        <thead>
          <tr>
            <th>Rank</th>
            <th>USN</th>
            <th>Student</th>
            <th>${sem === 'all' ? 'Score' : `Sem ${sem}`}</th>
            <th>CGPA</th>
            <th>Pass %</th>
          </tr>
        </thead>
        <tbody>${rows || '<tr><td colspan="6" style="text-align:center;padding:24px;">No cohort records yet.</td></tr>'}</tbody>
      `;
    } catch (err) {
      showError(err.message || 'Could not load ranks.');
    }
  }

  // ============================================================
  // PDF DOWNLOAD (jsPDF + AutoTable, matches reference palette)
  // ============================================================
  function generatePDF() {
    if (!state.currentData) return;
    if (!window.jspdf || !window.jspdf.jsPDF) {
      window.print();
      return;
    }
    const { student, semesters } = state.currentData;
    const VTU = window.VTU;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const primaryColor = [79, 70, 229];
    const W = 210;

    // Header
    doc.setFillColor(...primaryColor);
    doc.rect(0, 0, W, 30, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text('VTUwise Result Portal', 14, 12);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text('Visvesvaraya Technological University', 14, 20);
    doc.text('Generated: ' + new Date().toLocaleDateString(), 14, 26);

    // Student info
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.text(student.name || 'Student', 14, 44);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(80, 80, 80);
    const meta = VTU.metaFromUSN(student.usn);
    doc.text('USN: ' + student.usn, 14, 50);
    doc.text('Branch: ' + (student.branch || meta.branch || 'N/A'), 14, 56);
    doc.text('Batch: ' + (student.batch || meta.batch || 'N/A'), 14, 62);

    const { cgpa } = VTU.computeOverall(semesters, state.currentUSN);
    if (cgpa > 0) {
      doc.setTextColor(...primaryColor);
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text('CGPA: ' + cgpa.toFixed(2), W - 14, 50, { align: 'right' });
    }

    doc.setDrawColor(...primaryColor);
    doc.setLineWidth(0.5);
    doc.line(14, 66, W - 14, 66);

    let y = 74;
    const semKeys = Object.keys(semesters || {}).map(Number).sort((a, b) => a - b);

    semKeys.forEach((sem) => {
      const subjects = semesters[sem] || [];
      const sgpa = VTU.computeSGPA(subjects, state.currentUSN, sem);

      if (y > 250) {
        doc.addPage();
        y = 20;
      }
      doc.setFillColor(238, 242, 255);
      doc.rect(14, y - 5, W - 28, 8, 'F');
      doc.setTextColor(...primaryColor);
      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.text(`Semester ${sem}` + (sgpa > 0 ? `   SGPA: ${sgpa.toFixed(2)}` : ''), 16, y);
      y += 5;

      const head = [['Sub Code', 'Subject Name', 'IA', 'EA', 'Total', 'Grade', 'Result']];
      const body = subjects.map((s) => [
        s.subject_code,
        s.subject_name,
        s.internal ?? '–',
        s.external ?? '–',
        s.total ?? '–',
        VTU.letterGrade ? VTU.letterGrade(s) : '–',
        s.result || '–',
      ]);

      doc.autoTable({
        startY: y,
        head,
        body,
        styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2.5 },
        headStyles: { fillColor: primaryColor, textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: {
          0: { cellWidth: 24, fontStyle: 'bold' },
          1: { cellWidth: 74 },
          2: { cellWidth: 11, halign: 'center' },
          3: { cellWidth: 11, halign: 'center' },
          4: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
          5: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
          6: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
        },
        margin: { left: 14, right: 14 },
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index === 6) {
            const v = data.cell.raw;
            if (v === 'P') data.cell.styles.textColor = [16, 185, 129];
            if (v === 'F') data.cell.styles.textColor = [239, 68, 68];
            if (v === 'RV') data.cell.styles.textColor = [168, 85, 247];
          }
        },
      });

      y = doc.lastAutoTable.finalY + 8;
    });

    const pageCount = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(7.5);
      doc.setTextColor(150, 150, 150);
      doc.text(
        `Page ${i} of ${pageCount}  |  VTUwise Result Portal  |  For informational use only`,
        W / 2,
        292,
        { align: 'center' }
      );
    }

    doc.save(`VTU_Result_${student.usn}.pdf`);
    showToast(`Saved VTU_Result_${student.usn}.pdf`);
  }

  // ============================================================
  // CSV EXPORT
  // ============================================================
  function exportCsv() {
    if (!state.currentData) return;
    const { student, semesters } = state.currentData;
    const VTU = window.VTU;
    const lines = [['USN', 'Name', 'Semester', 'Subject Code', 'Subject Name', 'IA', 'EA', 'Total', 'Grade', 'Credits', 'Result']];
    Object.keys(semesters || {})
      .map(Number)
      .sort((a, b) => a - b)
      .forEach((sem) => {
        (semesters[sem] || []).forEach((s, idx) => {
          lines.push([
            student.usn,
            student.name,
            sem,
            s.subject_code,
            s.subject_name,
            s.internal ?? '',
            s.external ?? '',
            s.total ?? '',
            VTU.letterGrade ? VTU.letterGrade(s) : '',
            VTU.creditFor(student.usn, s, sem, idx),
            s.result || '',
          ]);
        });
      });

    const csv = lines.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${student.usn}_marks.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('CSV exported');
  }

  // ============================================================
  // QUICK ACTIONS SHEET
  // ============================================================
  function openSheet() {
    $('vwSheet').classList.add('open');
    $('vwFab').classList.add('open');
    $('vwSheet').setAttribute('aria-hidden', 'false');
    $('vwFab').setAttribute('aria-expanded', 'true');
  }

  function closeSheet() {
    $('vwSheet').classList.remove('open');
    $('vwFab').classList.remove('open');
    $('vwSheet').setAttribute('aria-hidden', 'true');
    $('vwFab').setAttribute('aria-expanded', 'false');
  }

  function needUSN() {
    if (!state.currentData || !state.currentUSN) {
      showError('No result loaded. Please search a USN first.');
      return '';
    }
    return state.currentUSN;
  }

  // ============================================================
  // BIND EVENTS
  // ============================================================
  function bindEvents() {
    // Theme
    $('themeToggle').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      applyTheme(cur === 'dark' ? 'light' : 'dark');
    });

    // Brand home (click or Enter/Space)
    const goHome = (e) => {
      e.preventDefault();
      showSection('search');
      goToWizardStep(1);
      $('usnInput').focus();
    };
    $('brandHome').addEventListener('click', goHome);
    $('brandHome').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') goHome(e);
    });

    // History toggle
    $('historyBtn').addEventListener('click', () => {
      renderHistory();
      const panel = $('historyPanel');
      const willOpen = panel.style.display === 'none';
      panel.style.display = willOpen ? 'block' : 'none';
      $('historyBtn').setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    $('clearHistory').addEventListener('click', () => {
      try { localStorage.removeItem(HISTORY_KEY); } catch {}
      $('historyPanel').style.display = 'none';
      $('historyBtn').setAttribute('aria-expanded', 'false');
      showToast('Search history cleared');
    });

    // Close error
    $('closeError').addEventListener('click', hideError);

    // Search form & 3-step wizard
    $('usnInput').addEventListener('input', validateUSN);
    $('searchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      if (state.wizardStep === 1 && validateUSN()) {
        goToWizardStep(2);
      } else if (state.wizardStep === 2) {
        goToWizardStep(3);
        loadCaptcha();
      } else if (state.wizardStep === 3 && $('captchaInput').value.trim()) {
        submitCaptchaFn();
      }
    });

    $('step1NextBtn').addEventListener('click', () => {
      if (!validateUSN()) return;
      goToWizardStep(2);
    });
    $('openSavedBtn').addEventListener('click', () => {
      if (state.cachedPreview && state.cachedPreview.data) {
        const u = state.cachedPreview.data.student.usn;
        saveHistory(u, state.cachedPreview.data.student.name);
        renderResult(state.cachedPreview.data, state.cachedPreview.source || 'saved');
      } else {
        doSearch();
      }
    });
    $('step2EditUsn').addEventListener('click', () => goToWizardStep(1));
    $('step2BackBtn').addEventListener('click', () => goToWizardStep(1));
    $('step2NextBtn').addEventListener('click', () => {
      goToWizardStep(3);
      loadCaptcha();
    });
    $('step3BackBtn').addEventListener('click', () => {
      cancelCaptcha();
      goToWizardStep(2);
    });
    $('step3ChangeExam').addEventListener('click', () => {
      cancelCaptcha();
      goToWizardStep(2);
    });
    $('stepBtn1').addEventListener('click', () => goToWizardStep(1));
    $('stepBtn2').addEventListener('click', () => {
      if (USN_RE.test(($('usnInput').value || '').toUpperCase().trim())) goToWizardStep(2);
    });

    document.querySelectorAll('#examTypeFilters .filter-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        state.examFilter = chip.dataset.filter || 'All';
        document.querySelectorAll('#examTypeFilters .filter-chip').forEach((c) => {
          c.classList.toggle('active', c === chip);
        });
        renderExamOptions();
        state.captchaSession = null;
      });
    });

    $('examSelect').addEventListener('change', () => {
      state.captchaSession = null;
    });

    // Captcha controls
    $('refreshCaptcha').addEventListener('click', loadCaptcha);
    $('cancelCaptcha').addEventListener('click', cancelCaptcha);
    $('submitCaptcha').addEventListener('click', submitCaptchaFn);
    $('captchaInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitCaptchaFn();
      }
    });

    // Sample chips
    document.querySelectorAll('.sample-chip').forEach((chip) => {
      chip.addEventListener('click', () => doSearch(chip.dataset.usn));
    });

    // Result toolbar
    $('backBtn').addEventListener('click', () => {
      showSection('search');
      goToWizardStep(1);
      $('captchaInput').value = '';
      $('usnInput').focus();
    });
    $('fetchLiveBtn').addEventListener('click', () => {
      if (!needUSN()) return;
      $('usnInput').value = state.currentUSN;
      validateUSN();
      showSection('search');
      goToWizardStep(2);
    });
    $('downloadBtn').addEventListener('click', generatePDF);
    $('exportCsvBtn').addEventListener('click', exportCsv);
    $('copyUsnBtn').addEventListener('click', async () => {
      if (!state.currentUSN) return;
      try {
        await navigator.clipboard.writeText(state.currentUSN);
        showToast('Copied ' + state.currentUSN);
      } catch {
        showToast(state.currentUSN);
      }
    });

    // SGPA quick select
    $('sgpaSemSelect').addEventListener('change', (e) => {
      const sem = e.target.value;
      if (!state.currentData || !sem) {
        $('sgpaResult').textContent = '–';
        return;
      }
      const sgpa = window.VTU.computeSGPA(state.currentData.semesters[sem] || [], state.currentUSN, Number(sem));
      $('sgpaResult').textContent = sgpa > 0 ? sgpa.toFixed(2) : '–';
    });

    // Calc bar action buttons
    $('add1SemBtn').addEventListener('click', () => {
      if (!needUSN()) return;
      $('manualSem').value = '1';
      showSection('manual');
    });
    $('otherSemBtn').addEventListener('click', () => {
      if (!needUSN()) return;
      showSection('other');
    });

    // Chart close button
    $('closeChartBtn').addEventListener('click', () => toggleChartCard(false));

    // Other Sem view
    $('otherBackBtn').addEventListener('click', () => showSection('result'));
    $('otherCaptchaBtn').addEventListener('click', loadOtherCaptcha);
    $('otherRefresh').addEventListener('click', loadOtherCaptcha);
    $('otherSubmit').addEventListener('click', submitOtherCaptcha);
    $('otherCaptchaInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitOtherCaptcha();
      }
    });

    // Manual view
    $('manualBackBtn').addEventListener('click', () => showSection('result'));
    $('addRowBtn').addEventListener('click', () => addManualRow());
    $('manualForm').addEventListener('submit', saveManual);

    // Rank view
    $('rankBackBtn').addEventListener('click', () => showSection('result'));
    document.querySelectorAll('#rankType .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.rankType = btn.dataset.type;
        loadRanks();
      });
    });
    $('rankSem').addEventListener('change', (e) => {
      state.rankSem = e.target.value;
      loadRanks();
    });

    // Floating dock + quick actions sheet
    $('vwFab').addEventListener('click', () => {
      $('vwSheet').classList.contains('open') ? closeSheet() : openSheet();
    });
    $('vwSheetBd').addEventListener('click', closeSheet);

    let touchY = 0;
    $('vwSheetPanel').addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
    $('vwSheetPanel').addEventListener('touchend', (e) => {
      if (e.changedTouches[0].clientY - touchY > 60) closeSheet();
    }, { passive: true });

    const goToResult = () => { if (needUSN()) showSection('result'); closeSheet(); };
    const goToOtherSem = () => { if (needUSN()) showSection('other'); closeSheet(); };
    const goToAdd1Sem = () => { if (needUSN()) { $('manualSem').value = '1'; showSection('manual'); } closeSheet(); };
    const goToClassRank = () => { if (needUSN()) { state.rankType = 'class'; showSection('rank'); } closeSheet(); };
    const goToUnivRank = () => { if (needUSN()) { state.rankType = 'university'; showSection('rank'); } closeSheet(); };
    const goToChart = () => { if (needUSN()) toggleChartCard(true); closeSheet(); };

    $('bnavResult').addEventListener('click', goToResult);
    $('bnavOtherSem').addEventListener('click', goToOtherSem);
    $('bnavClassRank').addEventListener('click', goToClassRank);
    $('bnavUnivRank').addEventListener('click', goToUnivRank);

    $('fshResult').addEventListener('click', goToResult);
    $('fshOtherSem').addEventListener('click', goToOtherSem);
    $('fshAdd1Sem').addEventListener('click', goToAdd1Sem);
    $('fshClassRank').addEventListener('click', goToClassRank);
    $('fshUnivRank').addEventListener('click', goToUnivRank);
    $('fshChart').addEventListener('click', goToChart);
    $('fshPdf').addEventListener('click', () => { closeSheet(); generatePDF(); });
    $('fshCsv').addEventListener('click', () => { closeSheet(); exportCsv(); });

    // Disable right-click context menu
    document.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    // ESC closes sheet & history
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeSheet();
        $('historyPanel').style.display = 'none';
        $('historyBtn').setAttribute('aria-expanded', 'false');
      }
    });
  }

  // ============================================================
  // INIT
  // ============================================================
  async function init() {
    initTheme();
    bindEvents();
    validateUSN();
    await loadExams();

    const hashMatch = (location.hash || '').match(/usn=([A-Z0-9]{10})/i);
    if (hashMatch) {
      doSearch(hashMatch[1].toUpperCase());
    }
  }

  init();
})();
