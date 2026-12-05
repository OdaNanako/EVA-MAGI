'use strict';

(function () {
  // PWA 与 iOS 原生壳里没有可关闭的窗口，隐藏标题栏的窗口按钮
  var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  var iosShell = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (standalone || iosShell) document.body.classList.add('no-window-controls');

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const bridge = window.magiBridge || null;
  const E = window.MAGIEngine;
  const AI = window.MAGIAI || null;

  const PRESETS = {
    standard: { label: '標准模型', desc: '三席使用各自原始判据，收益、關系、直覺三路互相制衡。', weights: null },
    reason: {
      label: '理性優先', desc: '抬高收益与風險权重，适合資源核算、合同、数字主導的議題。',
      weights: { 'MELCHIOR-1': { benefit: 0.62, relation: 0.05, growth: 0.28, intuition: 0.05, riskWeight: 1.0 } }
    },
    empathy: {
      label: '共情優先', desc: '抬高人際权重并放寬風險，适合人事、協作、長期關系議題。',
      weights: { 'BALTHASAR-2': { benefit: 0.1, relation: 0.62, growth: 0.13, intuition: 0.15, riskWeight: 0.3 } }
    },
    instinct: {
      label: '直覺優先', desc: '抬高長期趨勢与本能讀数，适合方向選擇、創作与時机議題。',
      weights: { 'CASPER-3': { benefit: 0.08, relation: 0.1, growth: 0.26, intuition: 0.56, riskWeight: 0.22 } }
    }
  };

  const DEFAULT_API = {
    mode: 'local', protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1', model: '', apiKey: '',
    temperature: 0.4, hasKey: false, keyTail: ''
  };
  const DEFAULT_SETTINGS = {
    sound: true, reducedMotion: false, preset: 'standard', weights: null,
    api: { ...DEFAULT_API }, personas: {}
  };
  let settings = { ...DEFAULT_SETTINGS, api: { ...DEFAULT_API } };
  let aiPresets = {
    providers: [],
    geminiModels: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'],
    personas: {}
  };
  let currentResult = null;
  let runToken = 0;
  // 思考阶段：每位人格独立在「否決 / 承認 / 保留」之间循环闪动
  const THINK_STANCES = [
    { key: 'OPPOSE', label: '否決' },
    { key: 'APPROVE', label: '承認' },
    { key: 'CONDITIONAL', label: '保留' }
  ];
  let thinkTimers = {};
  let skipRequested = false;
  let audioCtx = null;

  function fallbackPersonas() {
    if (AI && AI.DEFAULT_PERSONAS) return { ...AI.DEFAULT_PERSONAS };
    return { ...aiPresets.personas };
  }

  function normalizeSettings(saved) {
    const raw = saved && typeof saved === 'object' ? saved : {};
    const api = { ...DEFAULT_API, ...(raw.api && typeof raw.api === 'object' ? raw.api : {}) };
    if (api.apiKey) {
      api.hasKey = true;
      api.keyTail = api.apiKey.length > 4 ? api.apiKey.slice(-4) : '••••';
    }
    return {
      ...DEFAULT_SETTINGS,
      ...raw,
      api,
      personas: { ...fallbackPersonas(), ...(raw.personas && typeof raw.personas === 'object' ? raw.personas : {}) }
    };
  }

  function readLocalRaw() {
    try { return JSON.parse(localStorage.getItem('magi-settings') || '{}') || {}; }
    catch (_) { return {}; }
  }

  const store = {
    async list() {
      if (bridge) return bridge.listArchive();
      try { return JSON.parse(localStorage.getItem('magi-archive') || '[]'); } catch (_) { return []; }
    },
    async save(record) {
      if (bridge) return bridge.saveRecord(record);
      const records = await this.list();
      const index = records.findIndex((item) => item.id === record.id);
      if (index >= 0) records[index] = record; else records.unshift(record);
      localStorage.setItem('magi-archive', JSON.stringify(records));
      return record;
    },
    async remove(id) {
      if (bridge) return bridge.deleteRecord(id);
      const records = (await this.list()).filter((item) => item.id !== id);
      localStorage.setItem('magi-archive', JSON.stringify(records));
      return true;
    },
    async getSettings() {
      if (bridge) return normalizeSettings(await bridge.getSettings());
      const raw = readLocalRaw();
      const merged = AI ? AI.mergeApiSettings(DEFAULT_SETTINGS, raw) : { ...DEFAULT_SETTINGS, ...raw };
      return normalizeSettings(merged);
    },
    async setSettings(value) {
      const payload = { ...value, personas: { ...value.personas } };
      if (bridge) return normalizeSettings(await bridge.saveSettings(payload));
      const raw = readLocalRaw();
      const next = AI ? AI.mergeApiSettings(raw, payload) : { ...raw, ...payload };
      localStorage.setItem('magi-settings', JSON.stringify(next));
      return normalizeSettings(next);
    }
  };

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]);
  }

  function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
  function beat(ms) { return sleep(skipRequested ? 20 : ms); }

  function beep(freq = 520, duration = 0.05, type = 'sine', volume = 0.025) {
    if (!settings.sound) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(volume, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (_) { /* 音頻不可用時静默降級 */ }
  }

  let toastTimer = null;
  function toast(message) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  /* ---------------- 啓動自檢 ---------------- */
  async function boot() {
    const api = settings.api || {};
    const provider = api.protocol === 'gemini' ? 'GEMINI NATIVE' : 'OPENAI COMPAT';
    const lines = [
      '[ OK  ] NERV 中央總線握手完成',
      `[ OK  ] SHARED API  ${api.mode === 'ai' ? `${provider} / ${api.model || '未設模型'}` : '本地啓發式'}`,
      ...E.ADVISORS.map((a) => `[ OK  ] ${a.name}  ${a.title} / 人格載入`),
      '[ OK  ] 多数决協議 MAGI-3 載入完成',
      `[ READY] DIRECT LINK 已就緒 / ${settings.api.mode === 'ai' ? 'AI 議事' : '本地議事'}`
    ];
    const log = $('#bootLog');
    const progress = $('#bootProgress');
    for (let i = 0; i < lines.length; i += 1) {
      await sleep(300);
      const div = document.createElement('div');
      div.innerHTML = lines[i].replace('[ OK  ]', '<b>[ OK  ]</b>').replace('[ READY]', '<b>[ READY]</b>');
      log.appendChild(div);
      progress.style.width = `${((i + 1) / lines.length) * 100}%`;
      if (i % 2 === 0) beep(680 + i * 40, 0.035, 'square', 0.012);
    }
    const enter = $('#bootEnter');
    enter.disabled = false;
    enter.textContent = '進入系統 / ENTER';
    enter.focus();
  }

  /* ---------------- 輸入与階段 ---------------- */
  function collectInput() {
    return {
      question: $('#question').value.trim(),
      context: $('#context').value.trim(),
      optionsText: $('#optionsText').value.trim()
    };
  }

  function loadExample() {
    $('#question').value = '是否接下創意園二次元活動的策劃主責？';
    $('#context').value = '公司仍在停業期，這份工作是過渡；對方給出的資源有限，但能維持人脉与現金流。需要在保住精力和維持存在感之間取舍。';
    $('#optionsText').value = '';
    toast('示例已載入；候選方案留空，交給 MAGI 自己提取');
    beep(620, 0.06);
  }

  function setStep(step) {
    const order = ['input', 'deliberation', 'verdict'];
    $$('.step').forEach((el) => {
      el.classList.toggle('active', el.dataset.step === step);
      el.classList.toggle('done', order.indexOf(el.dataset.step) < order.indexOf(step));
    });
    order.forEach((name) => $(`#stage-${name}`).classList.toggle('active', name === step));
  }

  function setView(view) {
    $$('.nav-item').forEach((el) => el.classList.toggle('active', el.dataset.view === view));
    $$('.view').forEach((el) => el.classList.toggle('active', el.id === `view-${view}`));
    $('.content').scrollTop = 0;
    if (view === 'archive') renderArchive();
    beep(480, 0.035);
  }

  function setSeat(id, mode, text, score) {
    const side = $(`.seat[data-seat="${id}"]`);
    if (side) {
      side.classList.toggle('active', mode === 'active');
      const b = $('b', side);
      if (b && !thinkTimers[id]) b.textContent = text || mode.toUpperCase();
    }
    const card = $(`.advisor-card[data-seat="${id}"]`);
    if (card) {
      card.classList.toggle('live', mode === 'active');
      if (score != null) $('.readout-score', card).textContent = String(score);
      if (!thinkTimers[id]) $('.readout-stance', card).textContent = text || 'WAITING';
    }
    const wave = waveState[id];
    if (wave) wave.target = mode === 'active' ? 1 : (mode === 'done' ? 0.3 : 0.08);
  }

  function setNetworkVote(id, stance, label) {
    const group = $(`#magiNetwork [data-vote-group="${id}"]`);
    if (!group) return;
    const box = $('.vote-box', group);
    const text = $('.vote-text', group);
    // 外层席位框与席位名同步染色，不只是中间的投票框
    const seatParts = $$(`#magiNetwork [data-seat-group="${id}"]`);
    const all = [box, text].concat(seatParts);
    all.forEach((el) => el.classList.remove('is-pending', 'is-approve', 'is-reject', 'is-conditional'));
    const cls = stance === 'APPROVE' ? 'is-approve' : (stance === 'OPPOSE' ? 'is-reject' : 'is-conditional');
    all.forEach((el) => el.classList.add(cls));
    text.textContent = label;
  }

  /** 把某席位三处显示（网络投票框 / 侧栏席位 / 人格卡）同步成同一临时姿态 */
  function applyThinkingStance(id, stance) {
    setNetworkVote(id, stance.key, stance.label);
    const sideB = $(`.seat[data-seat="${id}"] b`);
    if (sideB) { sideB.textContent = stance.label; sideB.className = `stance-${stance.key}`; }
    const card = $(`.advisor-card[data-seat="${id}"]`);
    if (card) {
      card.classList.add('thinking');
      card.dataset.stance = stance.key;
      const readout = $('.readout-stance', card);
      if (readout) { readout.textContent = stance.label; readout.className = `readout-stance stance-${stance.key}`; }
    }
  }

  /** 中央 MAGI 核心的配色：思考时在三态间循环，终局时取裁决姿态 */
  function setCoreStance(key) {
    const cls = key === 'APPROVE' ? 'is-approve' : (key === 'OPPOSE' ? 'is-reject' : 'is-conditional');
    ['#magiNetwork .magi-core', '#magiNetwork .magi-label'].forEach((sel) => {
      const el = $(sel);
      if (!el) return;
      el.classList.remove('is-approve', 'is-reject', 'is-conditional');
      el.classList.add(cls);
    });
  }

  function startThinkingAnimation() {
    stopThinkingAnimation();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    E.ADVISORS.forEach((advisor, i) => {
      let phase = i % THINK_STANCES.length;
      applyThinkingStance(advisor.id, THINK_STANCES[phase]);
      // 三席错相、不同步频，避免像同一个开关在统一翻转
      thinkTimers[advisor.id] = setInterval(() => {
        phase = (phase + 1) % THINK_STANCES.length;
        applyThinkingStance(advisor.id, THINK_STANCES[phase]);
      }, 360 + i * 75);
    });
    let corePhase = 0;
    setCoreStance(THINK_STANCES[corePhase].key);
    thinkTimers.__core = setInterval(() => {
      corePhase = (corePhase + 1) % THINK_STANCES.length;
      setCoreStance(THINK_STANCES[corePhase].key);
    }, 510);
    $('#magiNetwork .magi-network').classList.add('is-thinking');
  }

  function stopThinkingAnimation() {
    Object.keys(thinkTimers).forEach((id) => clearInterval(thinkTimers[id]));
    thinkTimers = {};
    $('#magiNetwork .magi-network').classList.remove('is-thinking');
    $$('.advisor-card.thinking').forEach((card) => {
      card.classList.remove('thinking');
      delete card.dataset.stance;
    });
  }

  function resetTribunal() {
    E.ADVISORS.forEach((a) => {
      setSeat(a.id, 'idle', 'STANDBY', '--');
      setNetworkVote(a.id, null, '待機');
    });
    $('#transcript').innerHTML = '';
    $('#logCount').textContent = '0 / 6';
    $('#voteStrip').innerHTML = '';
    $('#networkReadout').textContent = 'DIRECT LINK / PROCESSING';
    $('#magiNetwork .magi-network').classList.add('is-scanning');
  }

  function appendLine(line) {
    const div = document.createElement('div');
    div.className = 'line';
    div.innerHTML = `
      <span class="who" style="color:${escapeHtml(line.color)}">${escapeHtml(line.speaker)}</span>
      <span class="tag stance-${escapeHtml(line.stance)}">${escapeHtml(line.tag)} · ${escapeHtml({ APPROVE: '承認', CONDITIONAL: '保留', OPPOSE: '否決' }[line.stance])}</span>
      <span class="text"><span class="src">${line.source === 'ai' ? 'AI' : 'LOCAL'}</span> ${escapeHtml(line.text)}</span>`;
    $('#transcript').appendChild(div);
    const pane = $('#transcript');
    pane.scrollTop = pane.scrollHeight;
    $('#logCount').textContent = `${$$('.line', pane).length} / 6`;
  }

  function renderVotes(advisors) {
    const strip = $('#voteStrip');
    strip.innerHTML = advisors.map((a) => `
      <div class="vote-cell">
        <div class="v-id">${escapeHtml(a.name)} · ${escapeHtml(a.vote.stanceLabel)}</div>
        <div class="v-choice">${escapeHtml(a.vote.choiceLabel)}</div>
        <div class="v-bar"><span style="background:${escapeHtml(a.color)};box-shadow:0 0 8px ${escapeHtml(a.color)}"></span></div>
        <div class="v-foot"><span>SCORE ${a.vote.score}</span><span>MARGIN +${a.vote.margin}</span></div>
      </div>`).join('');
    requestAnimationFrame(() => {
      $$('.v-bar span', strip).forEach((bar, i) => { bar.style.width = `${advisors[i].vote.score}%`; });
    });
  }

  /* ---------------- 議事流程 ---------------- */
  async function deliberate() {
    const input = collectInput();
    const validation = E.validateTopicInput(input);
    if (!validation.ok) {
      $('#formError').textContent = validation.errors.join('；');
      $('#formError').classList.remove('hidden');
      beep(220, 0.12, 'sawtooth', 0.02);
      return;
    }
    $('#formError').classList.add('hidden');
    currentResult = null;
    runToken += 1;
    const token = runToken;
    skipRequested = false;
    $('#archiveBtn').disabled = true;
    $('#motionTitle').textContent = `MOTION : ${input.question.slice(0, 40)}`;
    setStep('deliberation');
    setView('council');
    resetTribunal();
    startThinkingAnimation();

    const useAI = settings.api.mode === 'ai';
    let result;
    if (useAI && bridge) {
      E.ADVISORS.forEach((a) => setSeat(a.id, 'active', 'CONNECTING', '--'));
      try {
        result = await bridge.deliberateAI(input);
      } catch (err) {
        failRun(err);
        return;
      }
    } else if (useAI && AI) {
      E.ADVISORS.forEach((a) => setSeat(a.id, 'active', 'CONNECTING', '--'));
      try {
        const configs = AI.buildSeatConfigs(settings);
        const agenda = await AI.extractAgenda(configs, input);
        const prepared = {
          question: input.question,
          context: input.context,
          options: agenda.options.map((opt) => ({
            ...opt,
            scores: E.heuristicScores(`${input.question || ''} ${input.context || ''} ${opt.label}`)
          }))
        };
        const response = await AI.runAIDeliberation(configs, prepared);
        result = E.runDeliberationWithAI(prepared, response.seats);
        result.agendaSource = agenda.source;
        result.agendaError = agenda.error;
        result.degraded = response.degraded || agenda.source === 'placeholder';
      } catch (err) {
        failRun(err);
        return;
      }
    } else {
      result = E.runHeuristicDeliberation(input, settings.weights);
    }

    E.ADVISORS.forEach((a) => setSeat(a.id, 'idle', 'WAITING', '--'));
    for (let i = 0; i < result.transcript.length; i += 1) {
      if (token !== runToken) return;
      await beat(useAI ? 200 : 430);
      if (token !== runToken) return;
      const line = result.transcript[i];
      const advisor = result.advisors.find((a) => a.id === line.advisorId);
      setSeat(advisor.id, 'active', line.round === 1 ? 'SPEAKING' : 'REBUTTAL', advisor.vote.score);
      appendLine(line);
      beep(520 + i * 28, 0.035, 'square', 0.012);
    }
    if (token !== runToken) return;
    await beat(360);
    if (token !== runToken) return;
    stopThinkingAnimation();
    setCoreStance({ EXECUTE: 'APPROVE', CONDITIONAL: 'CONDITIONAL', DEBATE: 'CONDITIONAL', SUSPEND: 'OPPOSE' }[result.verdict.code] || 'CONDITIONAL');
    result.advisors.forEach((a) => {
      const stance = a.vote.stance;
      const label = { APPROVE: '承認', CONDITIONAL: '保留', OPPOSE: '否決' }[stance];
      setSeat(a.id, 'done', a.vote.stanceLabel, a.vote.score);
      setNetworkVote(a.id, stance, label);
      const sideB = $(`.seat[data-seat="${a.id}"] b`);
      if (sideB) { sideB.textContent = label; sideB.className = `stance-${stance}`; }
      const readout = $(`.advisor-card[data-seat="${a.id}"] .readout-stance`);
      if (readout) { readout.textContent = label; readout.className = `readout-stance stance-${stance}`; }
    });
    $('#magiNetwork .magi-network').classList.remove('is-scanning');
    $('#networkReadout').textContent = `DIRECT LINK / ${result.verdict.code}`;
    renderVotes(result.advisors);
    beep(880, 0.12, 'sine', 0.03);
    await beat(700);
    if (token !== runToken) return;
    currentResult = result;
    renderVerdict(result);
    setStep('verdict');
    $('#archiveBtn').disabled = false;
  }

  function failRun(err) {
    runToken += 1;
    stopThinkingAnimation();
    E.ADVISORS.forEach((a) => setSeat(a.id, 'idle', 'STANDBY', '--'));
    $('#magiNetwork .magi-network').classList.remove('is-scanning');
    setStep('input');
    $('#formError').textContent = `三席議事失敗：${(err && err.message) || err}`;
    $('#formError').classList.remove('hidden');
    toast('議事請求失敗，請檢査接口配置');
    beep(220, 0.12, 'sawtooth', 0.02);
  }

  function renderVerdict(result) {
    const v = result.verdict;
    const card = $('#verdictCard');
    card.dataset.code = v.code;
    const rows = result.options.map((opt) => {
      const cells = result.advisors.map((a) => {
        const score = a.scores[opt.id];
        const cls = score >= 65 ? 'hot' : (score < 45 ? 'low' : '');
        const marker = a.vote.choiceId === opt.id ? ' ◀' : '';
        return `<td class="${cls}">${score}${marker}</td>`;
      }).join('');
      return `<tr><td>${escapeHtml(opt.label)}${opt.id === v.chosenId ? ' ★' : ''}</td>${cells}</tr>`;
    }).join('');
    const degradedSeats = (v.sources || []).filter((s) => s.source !== 'ai');
    const degradedHtml = result.degraded
      ? `<div class="degraded-banner"><b>降級議事 / DEGRADED</b><br>${degradedSeats.map((s) => `${escapeHtml(s.advisorId)}：${escapeHtml(s.error || '未啓用 AI')}`).join('<br>')}${result.agendaError ? `<br>議題解析：${escapeHtml(result.agendaError)}` : ''}<br>以上席位使用本地啓發式讀数，不視爲 AI 輸出。</div>`
      : '';
    card.innerHTML = `
      ${degradedHtml}
      <div class="verdict-top">
        <div class="verdict-question">当前議題 / ${escapeHtml(result.id)}<b>${escapeHtml(result.question)}</b></div>
        <div class="stamp"><b>${escapeHtml(v.label)}</b><small>${escapeHtml(v.labelEn)}</small></div>
      </div>
      <div class="verdict-decision"><div class="k">SELECTED OPTION / 輸出方案</div><div class="v">${escapeHtml(v.chosenLabel || '无')}</div></div>
      <div class="verdict-meta">
        <div class="meta-item">共識席位<b>${v.consensus} / 3</b></div>
        <div class="meta-item">置信讀数<b>${v.confidence}%</b></div>
        <div class="meta-item">議事輪次<b>02</b></div>
        <div class="meta-item">議事模式<b>${result.mode === 'ai' ? 'AI 三席' : '本地啓發式'}</b></div>
        <div class="meta-item">候選方案<b>${{ ai: 'AI 提取', user: '用戶給出', placeholder: '占位方案' }[result.agendaSource] || '本地占位'}</b></div>
        <div class="meta-item">封存状態<b>${result.archived ? '已歸档' : '未歸档'}</b></div>
      </div>
      <div class="verdict-rationale">${escapeHtml(v.rationale)}</div>
      <div class="conditions"><h3>執行条件 / CONDITIONS</h3><ol>${v.conditions.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ol></div>
      <table class="score-table">
        <thead><tr><th>方案</th>${result.advisors.map((a) => `<th>${escapeHtml(a.name)}</th>`).join('')}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="fine-print">${result.mode === 'ai' ? `共用模型：${escapeHtml(settings.api.model || '已接入')}（${settings.api.protocol === 'gemini' ? 'Gemini 原生' : 'OpenAI 兼容'}）。席位来源：${(v.sources || []).map((s) => `${escapeHtml(s.advisorId)} ${s.source === 'ai' ? 'AI' : '本地'}`).join('　/　')}。` : '本次使用本地關鍵詞啓發式讀数，不含 AI 推理。'}<br>${escapeHtml(v.disclaimer)}　◀ 表示該席首選；★ 表示最終輸出方案。</p>`;
  }

  /* ---------------- 档案 ---------------- */
  function renderArchive() {
    const list = $('#archiveList');
    store.list().then((records) => {
      $('#archiveCount').textContent = `${records.length} RECORD${records.length === 1 ? '' : 'S'}`;
      if (!records.length) {
        list.innerHTML = '<div class="empty">NO RECORDS / 尚无封存档案</div>';
        return;
      }
      list.innerHTML = records.map((r) => `
        <div class="archive-item" data-id="${escapeHtml(r.id)}">
          <div>
            <div class="a-q">${escapeHtml(r.question)}</div>
            <div class="a-meta">${escapeHtml(r.id)}　/　${escapeHtml(new Date(r.createdAt).toLocaleString('zh-CN', { hour12: false }))}　/　${r.mode === 'ai' ? 'AI 三席' : '本地啓發式'}　/　輸出：${escapeHtml(r.verdict.chosenLabel)}</div>
          </div>
          <span class="badge" data-code="${escapeHtml(r.verdict.code)}">${escapeHtml(r.verdict.label)}</span>
          <button class="archive-del" title="刪除档案">✕</button>
        </div>`).join('');
      $$('.archive-item', list).forEach((item) => {
        item.addEventListener('click', (ev) => {
          if (ev.target.classList.contains('archive-del')) return;
          const record = records.find((r) => r.id === item.dataset.id);
          if (record) showArchiveDetail(record);
        });
        $('.archive-del', item).addEventListener('click', async () => {
          if (!window.confirm(`刪除档案 ${item.dataset.id}？此操作不可撤銷。`)) return;
          await store.remove(item.dataset.id);
          toast('档案已刪除');
          renderArchive();
        });
      });
    }).catch((err) => toast(`讀取档案失敗：${err.message}`));
  }

  function showArchiveDetail(record) {
    const v = record.verdict;
    $('#modalTitle').textContent = `档案詳情 // ${record.id}`;
    $('#modalBody').innerHTML = `
      <div class="verdict-question">${escapeHtml(record.question)}</div>
      ${record.context ? `<p class="fine-print">背景：${escapeHtml(record.context)}</p>` : ''}
      <div class="verdict-meta">
        <div class="meta-item">裁决<b>${escapeHtml(v.label)}</b></div>
        <div class="meta-item">輸出方案<b>${escapeHtml(v.chosenLabel || '无')}</b></div>
        <div class="meta-item">共識<b>${v.consensus} / 3</b></div>
        <div class="meta-item">置信<b>${v.confidence}%</b></div>
        <div class="meta-item">議事模式<b>${record.mode === 'ai' ? 'AI 三席' : '本地啓發式'}</b></div>
      </div>
      ${record.mode === 'ai' ? `<p class="fine-print">席位来源：${(v.sources || []).map((s) => `${escapeHtml(s.advisorId)} ${s.source === 'ai' ? escapeHtml(s.model || 'AI') : '本地降級'}`).join('　/　')}</p>` : ''}
      <div class="panel-head"><span>議事記錄</span><span class="panel-tag">2 ROUNDS</span></div>
      <div class="transcript" style="height:300px">
        ${record.transcript.map((line) => `<div class="line"><span class="who" style="color:${escapeHtml(line.color)}">${escapeHtml(line.speaker)}</span><span class="tag stance-${escapeHtml(line.stance)}">${escapeHtml(line.tag)}</span><span class="text">${escapeHtml(line.text)}</span></div>`).join('')}
      </div>
      <div class="conditions"><h3>当時的執行条件</h3><ol>${v.conditions.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ol></div>
      <p class="fine-print">${escapeHtml(v.disclaimer)} 復盤時請對照實際結果自行判定，系統不会自動替你認定命中。</p>`;
    $('#modal').classList.remove('hidden');
  }

  function downloadJson(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------------- 設定：單一 API + 三套人格 ---------------- */
  function renderPresets() {
    $('#presetList').innerHTML = Object.entries(PRESETS).map(([key, preset]) => `
      <div class="preset${settings.preset === key ? ' active' : ''}" data-preset="${key}">
        <b>${escapeHtml(preset.label)}</b><span>${escapeHtml(preset.desc)}</span>
      </div>`).join('');
    $$('.preset').forEach((el) => el.addEventListener('click', async () => {
      const key = el.dataset.preset;
      settings.preset = key;
      settings.weights = PRESETS[key].weights;
      await store.setSettings(settings);
      renderPresets();
      toast(`权重模板已切換：${PRESETS[key].label}`);
      beep(700, 0.06);
    }));
  }

  function renderReference() {
    $('#refGrid').innerHTML = E.ADVISORS.map((a) => `
      <div class="ref-card">
        <b>${escapeHtml(a.name)} / ${escapeHtml(a.title)}</b>
        <p>${escapeHtml(a.domain)}。首要判据：${escapeHtml(E.DIMENSIONS.find((d) => d.key === a.focus).label)}；風險懲罰系数 ${a.riskWeight}。</p>
      </div>`).join('');
  }

  function renderProviderPresets() {
    $('#providerPresets').innerHTML = aiPresets.providers.map((p) => `
      <button class="${/gemini/i.test(p.id) ? 'gemini' : ''}" data-provider="${escapeHtml(p.id)}"
        data-base="${escapeHtml(p.baseUrl)}" data-model="${escapeHtml(p.model)}" data-protocol="${escapeHtml(p.protocol || 'openai')}">
        ${escapeHtml(p.label)}</button>`).join('');
    $$('#providerPresets button').forEach((btn) => btn.addEventListener('click', () => {
      $('#apiMode').value = 'ai';
      $('#apiProtocol').value = btn.dataset.protocol;
      $('#apiBaseUrl').value = btn.dataset.base;
      $('#apiModel').value = btn.dataset.model;
      syncProtocolUi();
      toast(`已填入 ${btn.textContent.trim()}；補上 API Key 后保存`);
      beep(620, 0.05);
    }));
  }

  function renderGeminiModels() {
    const models = aiPresets.geminiModels || [];
    $('#geminiModels').innerHTML = models.map((m) => `<button data-model="${escapeHtml(m)}">${escapeHtml(m)}</button>`).join('');
    $$('#geminiModels button').forEach((btn) => btn.addEventListener('click', () => {
      $('#apiModel').value = btn.dataset.model;
      $$('#geminiModels button').forEach((b) => b.classList.toggle('active', b === btn));
      toast(`模型已設爲 ${btn.dataset.model}`);
    }));
  }

  function renderPersonas() {
    $('#personaConfigs').innerHTML = E.ADVISORS.map((a) => `
      <div class="persona-config" data-seat="${escapeHtml(a.id)}">
        <div class="pc-head"><b>${escapeHtml(a.name)}</b><span>${escapeHtml(a.title)}</span></div>
        <textarea data-persona="${escapeHtml(a.id)}" rows="7">${escapeHtml((settings.personas || {})[a.id] || (aiPresets.personas || {})[a.id] || '')}</textarea>
        <div class="pc-note">三席共用同一个 API，人格提示詞各自独立。修改后点上方「保存配置」生效。</div>
      </div>`).join('');
  }

  function syncProtocolUi() {
    const gemini = $('#apiProtocol').value === 'gemini';
    $('#geminiModelRow').classList.toggle('hidden', !gemini);
    $('#apiHint').textContent = gemini
      ? '密鑰只存本机、不回顯。国内直連 Google 通常不可達：請開啓全局 VPN（TUN / 系統代理模式），電腦端会自動跟随系統代理；手机端同樣需要全局 VPN，若遇 CORS 限制可切到「兼容端点」。2.5 系列對新帳號已停用（回傳 404），請改用 3.5 系列；若仍失敗，點「拉取可用模型」確認清單。'
      : '密鑰只保存在本机，界面不回顯完整内容。三席并行請求，任一席失敗会明確標注降級。Gemini 也可走 /v1beta/openai 兼容端点；网絡不通時請確認全局 VPN 已生效。';
  }

  function renderMode() {
    const mode = settings.api.mode === 'ai' ? 'ai' : 'local';
    $$('#modeSwitch button').forEach((btn) => btn.classList.toggle('active', btn.dataset.mode === mode));
    const notice = $('#aiNotice');
    if (mode !== 'ai') { notice.classList.add('hidden'); return; }
    const api = settings.api;
    const ready = !!(api.baseUrl && api.model && (api.hasKey || api.apiKey || /^http:\/\/(127\.0\.0\.1|localhost)/i.test(api.baseUrl)));
    notice.classList.remove('hidden');
    notice.classList.toggle('ready', ready);
    notice.textContent = !bridge && !AI
      ? '当前環境未加載 AI 客戶端，議事将使用本地啓發式讀数。'
      : ready
        ? `三席 AI 已就緒：共用 ${escapeHtml(api.protocol === 'gemini' ? 'Gemini 原生' : 'OpenAI 兼容')} 接口 / ${escapeHtml(api.model)}${bridge ? '' : '（密鑰僅存本机，直連需服務商允許跨域）'}。候選方案与五維讀数均由三席推導，你只需描述處境。`
        : '接口尚未配置完整：請到「系統設定 → SHARED API」選一个 Gemini 預設并填写 API Key，未就緒時議事会明確標注本地降級。';
  }

  function collectSettingsForm() {
    const personas = {};
    $$('#personaConfigs textarea[data-persona]').forEach((el) => { personas[el.dataset.persona] = el.value.trim(); });
    return {
      ...settings,
      personas,
      api: {
        ...settings.api,
        mode: $('#apiMode').value === 'ai' ? 'ai' : 'local',
        protocol: $('#apiProtocol').value === 'gemini' ? 'gemini' : 'openai',
        baseUrl: $('#apiBaseUrl').value.trim(),
        model: $('#apiModel').value.trim(),
        apiKey: $('#apiKey').value.trim()
      }
    };
  }

  async function saveApiConfig(notify = true) {
    const next = collectSettingsForm();
    try {
      settings = await store.setSettings(next);
      $('#apiKey').value = '';
      applySettingsToForm();
      renderMode();
      const status = $('#apiStatus');
      status.textContent = 'SAVED / 配置已保存';
      status.className = 'sc-status ok';
      if (notify) { toast('接口与人格配置已保存'); beep(760, 0.06); }
    } catch (err) {
      const status = $('#apiStatus');
      status.textContent = `ERROR / ${(err && err.message) || err}`;
      status.className = 'sc-status err';
      if (notify) toast(`保存失敗：${(err && err.message) || err}`);
      throw err;
    }
    return settings;
  }

  async function testApi() {
    const status = $('#apiStatus');
    status.textContent = 'CONNECTING…';
    status.className = 'sc-status';
    try {
      await saveApiConfig(false);
    } catch (_) { return; }
    if (bridge) {
      try {
        const res = await bridge.testApi();
        status.textContent = res.ok ? `OK / ${res.model}` : `FALLBACK / ${res.error || '未啓用 AI'}`;
        status.className = `sc-status ${res.ok ? 'ok' : 'err'}`;
        toast(res.ok ? '接口連通，三席将共用該模型' : '連接失敗：請確認全局 VPN 已生效，或填写可訪問的中轉地址');
        beep(res.ok ? 820 : 240, 0.06);
      } catch (err) {
        status.textContent = `ERROR / ${(err && err.message) || err}`;
        status.className = 'sc-status err';
      }
    } else if (AI) {
      const probe = {
        question: '連通性測試：是否維持現有方案？',
        context: '這是一次接口測試，不涉及真實决策。只驗證能否按格式返回結果。',
        options: [
          { id: 'O1', label: '維持現有方案', scores: { benefit: 3, risk: 3, relation: 3, growth: 3, intuition: 3 } },
          { id: 'O2', label: '調整方案', scores: { benefit: 3, risk: 3, relation: 3, growth: 3, intuition: 3 } }
        ]
      };
      try {
        const configs = AI.buildSeatConfigs(settings);
        const seat = await AI.callSeat(configs['MELCHIOR-1'], probe, E.ADVISORS[0]);
        status.textContent = seat.source === 'ai' ? `OK / ${seat.model}` : `FALLBACK / ${seat.error || '未啓用 AI'}`;
        status.className = `sc-status ${seat.source === 'ai' ? 'ok' : 'err'}`;
        toast(seat.source === 'ai' ? '接口連通，三席将共用該模型' : '接口未通過，請檢査配置');
        beep(seat.source === 'ai' ? 820 : 240, 0.06);
      } catch (err) {
        status.textContent = `ERROR / ${(err && err.message) || err}`;
        status.className = 'sc-status err';
      }
    } else {
      status.textContent = 'ERROR / 当前環境未加載 AI 客戶端';
      status.className = 'sc-status err';
    }
  }

  function applySettingsToForm() {
    const api = settings.api || {};
    $('#apiMode').value = api.mode === 'ai' ? 'ai' : 'local';
    $('#apiProtocol').value = api.protocol === 'gemini' ? 'gemini' : 'openai';
    $('#apiBaseUrl').value = api.baseUrl || '';
    $('#apiModel').value = api.model || '';
    $('#apiKey').value = '';
    $('#apiKey').placeholder = api.hasKey ? `已配置 · 尾号 ${api.keyTail || '••••'} · 留空保持` : '留空表示保持；輸入 __CLEAR__ 清除';
    syncProtocolUi();
  }

  async function fetchModels() {
    const btn = $('#fetchModels');
    const box = $('#modelList');
    const status = $('#apiStatus');
    btn.disabled = true;
    status.textContent = '拉取中…';
    status.className = 'sc-status';
    let models = [];
    try {
      if (bridge) {
        models = await bridge.listModels();
      } else if (AI) {
        const api = settings.api || {};
        const gemini = AI.isGemini(api);
        const base = String(api.baseUrl || '').replace(/\/+$/, '');
        if (!base) throw new Error('尚未設定接口地址');
        const headers = {};
        if (api.apiKey) {
          if (gemini) headers['x-goog-api-key'] = api.apiKey;
          else headers.Authorization = `Bearer ${api.apiKey}`;
        }
        const res = await fetch(`${base}/models`, { headers });
        const payload = await res.json();
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const list = Array.isArray(payload.models) ? payload.models : (Array.isArray(payload.data) ? payload.data : []);
        models = list
          .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
          .map((m) => String(m.id || m.name || '').replace(/^models\//, ''))
          .filter(Boolean)
          .sort();
      } else {
        throw new Error('目前環境無法拉取模型列表');
      }
      box.classList.remove('hidden');
      box.innerHTML = models.length
        ? models.map((m) => `<button data-model="${escapeHtml(m)}">${escapeHtml(m)}</button>`).join('')
        : '<span class="ml-empty">未取得可用模型</span>';
      $$('#modelList button').forEach((b) => b.addEventListener('click', () => {
        $('#apiModel').value = b.dataset.model;
        toast(`模型已設為 ${b.dataset.model}`);
        beep(640, 0.05);
      }));
      status.textContent = models.length ? `OK / ${models.length} 個可用模型` : '未取得可用模型';
      status.className = `sc-status ${models.length ? 'ok' : 'err'}`;
    } catch (err) {
      box.classList.add('hidden');
      status.textContent = `ERROR / ${(err && err.message) || err}`;
      status.className = 'sc-status err';
      toast('拉取模型列表失敗，請檢查接口地址與密鑰');
    }
    btn.disabled = false;
  }

  async function applySettings() {
    settings = await store.getSettings();
    if (!PRESETS[settings.preset]) settings.preset = 'standard';
    settings.weights = PRESETS[settings.preset].weights;
    $('#soundToggle').checked = settings.sound !== false;
    $('#motionToggle').checked = settings.reducedMotion === true;
    document.body.classList.toggle('reduced-motion', settings.reducedMotion === true);
    applySettingsToForm();
    renderPresets();
    renderReference();
    renderProviderPresets();
    renderGeminiModels();
    renderPersonas();
    renderMode();
  }

  /* ---------------- 腦波動画 ---------------- */
  const waveState = {};
  function initWaves() {
    $$('canvas.brainwave').forEach((canvas) => {
      const id = canvas.dataset.wave;
      waveState[id] = { level: 0.08, target: 0.08, phase: Math.random() * 10, canvas, ctx: canvas.getContext('2d') };
    });
    requestAnimationFrame(drawWaves);
  }

  function drawWaves(time) {
    const reduced = document.body.classList.contains('reduced-motion');
    Object.entries(waveState).forEach(([id, state]) => {
      state.level += (state.target - state.level) * 0.06;
      const ctx = state.ctx;
      const w = state.canvas.width;
      const h = state.canvas.height;
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(71,126,94,.3)';
      ctx.lineWidth = 1;
      for (let y = 12; y < h; y += 18) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      const color = id === 'MELCHIOR-1' ? '#72ffc5' : (id === 'BALTHASAR-2' ? '#f2ce52' : '#ff7131');
      const speed = reduced ? 0 : (time || 0) / 520;
      for (let layer = 0; layer < 2; layer += 1) {
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.globalAlpha = layer === 0 ? 0.85 : 0.28;
        ctx.lineWidth = layer === 0 ? 1.4 : 1;
        for (let x = 0; x <= w; x += 2) {
          const t = x / w;
          const envelope = 0.35 + 0.65 * Math.sin(Math.PI * t);
          const wave = Math.sin(t * 18 + speed + state.phase + layer * 1.7)
            + 0.38 * Math.sin(t * 41 - speed * 1.6 + state.phase * 2);
          const jitter = state.level > 0.5 ? 0.16 * Math.sin(t * 97 + speed * 5) : 0;
          const y = h / 2 + (wave + jitter) * envelope * state.level * (h * 0.32);
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
    requestAnimationFrame(drawWaves);
  }

  /* ---------------- 事件註冊 ---------------- */
  function bindEvents() {
    $('#bootEnter').addEventListener('click', () => {
      $('#boot').classList.add('hidden');
      $('#app').classList.remove('hidden');
      beep(760, 0.1, 'sine', 0.03);
    });
    $$('.nav-item').forEach((el) => el.addEventListener('click', () => setView(el.dataset.view)));
    $$('#modeSwitch button').forEach((btn) => btn.addEventListener('click', async () => {
      const mode = btn.dataset.mode;
      if ((settings.api.mode === 'ai' ? 'ai' : 'local') === mode) return;
      settings.api.mode = mode;
      try { settings = await store.setSettings(settings); } catch (err) { toast(`設置失敗：${(err && err.message) || err}`); }
      applySettingsToForm();
      renderMode();
      beep(600, 0.05);
    }));
    $$('.win-btn[data-win]').forEach((btn) => btn.addEventListener('click', () => {
      if (bridge) bridge.windowControl(btn.dataset.win);
    }));

    $('#apiProtocol').addEventListener('change', syncProtocolUi);
    $('#saveApiConfig').addEventListener('click', async () => {
      try { await saveApiConfig(); } catch (_) { /* 錯誤已提示 */ }
    });
    $('#testApi').addEventListener('click', testApi);
    $('#fetchModels').addEventListener('click', fetchModels);

    $('#loadExample').addEventListener('click', loadExample);
    $('#clearForm').addEventListener('click', () => {
      $('#question').value = '';
      $('#context').value = '';
      $('#optionsText').value = '';
      $('#formError').classList.add('hidden');
    });
    $('#startBtn').addEventListener('click', deliberate);
    $('#skipBtn').addEventListener('click', () => { skipRequested = true; beep(560, 0.05); });
    $('#backToInput').addEventListener('click', () => {
      runToken += 1;
      skipRequested = true;
      stopThinkingAnimation();
      E.ADVISORS.forEach((a) => setSeat(a.id, 'idle', 'STANDBY', '--'));
      $('#magiNetwork .magi-network').classList.remove('is-scanning');
      setStep('input');
    });
    $('#againBtn').addEventListener('click', () => {
      setStep('input');
      $('#question').focus();
    });
    $('#archiveBtn').addEventListener('click', async () => {
      if (!currentResult) return;
      const record = { ...currentResult, archived: true, archivedAt: new Date().toISOString() };
      try {
        await store.save(record);
        currentResult = record;
        renderVerdict(record);
        $('#archiveBtn').disabled = true;
        toast(`已封存 ${record.id}`);
        beep(880, 0.08);
      } catch (err) { toast(`存档失敗：${err.message}`); }
    });
    $('#exportAll').addEventListener('click', async () => {
      const records = await store.list();
      if (!records.length) { toast('档案爲空'); return; }
      downloadJson(records, `magi-archive-${new Date().toISOString().slice(0, 10)}.json`);
      toast('JSON 已導出');
    });
    $('#modalClose').addEventListener('click', () => $('#modal').classList.add('hidden'));
    $('.modal-backdrop').addEventListener('click', () => $('#modal').classList.add('hidden'));
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') $('#modal').classList.add('hidden');
    });
    $('#soundToggle').addEventListener('change', async (ev) => {
      settings.sound = ev.target.checked;
      settings = await store.setSettings(settings);
      if (settings.sound) beep(720, 0.06);
    });
    $('#motionToggle').addEventListener('change', async (ev) => {
      settings.reducedMotion = ev.target.checked;
      document.body.classList.toggle('reduced-motion', settings.reducedMotion);
      settings = await store.setSettings(settings);
    });
  }

  function startClock() {
    const fmt = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai', hour12: false,
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
    const tick = () => { $('#clock').textContent = `${fmt.format(new Date())} CST`; };
    tick();
    setInterval(tick, 1000);
    setInterval(() => {
      const value = 97.2 + Math.random() * 2.6;
      $('#syncBar').style.width = `${value}%`;
      $('#syncText').textContent = `${value.toFixed(1)}%`;
    }, 4200);
  }

  async function init() {
    bindEvents();
    initWaves();
    startClock();
    if (bridge) {
      try { aiPresets = await bridge.getAIPresets(); } catch (_) { /* 保留兜底預設 */ }
    } else if (AI) {
      aiPresets = { providers: AI.PROVIDER_PRESETS, geminiModels: AI.GEMINI_MODELS, personas: AI.DEFAULT_PERSONAS };
    }
    await applySettings();
    boot();
  }

  init();
})();
