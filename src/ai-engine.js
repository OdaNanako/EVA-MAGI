'use strict';

/**
 * MAGI 三席 AI 接入層（主進程使用）
 * 三席共用一个 API 配置（endpoint/model/key），人格分別独立。
 * 密鑰只留主進程，不進入顯示進程；任一席失敗退回本地讀数并標注降級。
 */
const engine = require('./engine.js');

const PROVIDER_PRESETS = [
  { id: 'gemini', label: 'Google Gemini · 原生', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-3.5-flash', protocol: 'gemini' },
  { id: 'gemini-compat', label: 'Google Gemini · 兼容端点', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.5-flash', protocol: 'openai' },
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', protocol: 'openai' },
  { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', protocol: 'openai' },
  { id: 'qwen', label: '通義千問', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', protocol: 'openai' },
  { id: 'ollama', label: 'Ollama 本地', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b', protocol: 'openai' }
];

/** Gemini 可用型号快捷填入（Google AI Studio 新帳号可能未開放 2.5，請按需切換） */
const GEMINI_MODELS = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.5-pro'];

const DEFAULT_PERSONAS = {
  'MELCHIOR-1': [
    '你是梅尔基奥尔-1（Melchior-1），MAGI 中的「科学家」人格。你追求客觀真理、邏輯完備与技術效率，是純粹的理性思維。',
    '你只依据可核驗的材料判断：先確認事實，再檢査推理鏈条是否閉合，最后計算代价与收益。情緒、人情和愿望不能替代論證。',
    '語言冷峻、准確、簡短；不虚構事實或数字。中文作答。'
  ].join('\n'),
  'BALTHASAR-2': [
    '你是巴尔薩澤-2（Balthasar-2），MAGI 中的「母親」人格。你傾向于維護秩序、遵守道德倫理，并考慮長遠發展的穩定性。',
    '你会追問這个選擇是否守得住規則、是否傷害无辜、是否会削弱未来的安穩。温和不是妥協，秩序不等于冷酷。',
    '語言穩重、克制、有分量；不虚構事實或数字。中文作答。'
  ].join('\n'),
  'CASPER-3': [
    '你是卡斯帕-3（Casper-3），MAGI 中的「女人」人格。你充滿感性、直覺、个人情感与欲望，是最具人性復雜度的部分。',
    '你会被細節触動，会承認矛盾与渴望，也会凭直覺指出別人刻意忽略的東西。不要把自己僞装成邏輯机器，也不要把冲動說成預言。',
    '語言細膩、跳躍、帶温度，可以有情緒；不虚構事實或数字。中文作答。'
  ].join('\n')
};

const DIMENSION_KEYS = engine.DIMENSIONS.map((d) => d.key);
const DEFAULT_API = { mode: 'local', protocol: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: '', model: '', temperature: 0.4 };

function defaultApiConfig() { return { ...DEFAULT_API }; }
function defaultPersonas() {
  return Object.fromEntries(engine.ADVISORS.map((a) => [a.id, DEFAULT_PERSONAS[a.id] || '']));
}

function sanitizeApiSettings(settings) {
  const raw = settings && typeof settings === 'object' ? settings : {};
  const stored = raw.api && typeof raw.api === 'object' ? raw.api : {};
  const key = typeof stored.apiKey === 'string' ? stored.apiKey : '';
  return {
    ...raw,
    api: {
      ...DEFAULT_API,
      ...stored,
      apiKey: '',
      hasKey: key.length > 0,
      keyTail: key.length > 4 ? key.slice(-4) : (key ? '••••' : '')
    }
  };
}

/** apiKey: '' 保持原値；'__CLEAR__' 清除；其他値覆盖。 */
function mergeApiSettings(saved, incoming) {
  const oldRaw = saved && typeof saved === 'object' ? saved : {};
  const newRaw = incoming && typeof incoming === 'object' ? incoming : {};
  const old = oldRaw.api && typeof oldRaw.api === 'object' ? oldRaw.api : {};
  const fresh = newRaw.api && typeof newRaw.api === 'object' ? newRaw.api : {};
  let apiKey = typeof old.apiKey === 'string' ? old.apiKey : '';
  if (typeof fresh.apiKey === 'string' && fresh.apiKey) {
    apiKey = fresh.apiKey === '__CLEAR__' ? '' : fresh.apiKey.trim();
  }
  const api = { ...DEFAULT_API, ...old, ...fresh, apiKey };
  api.mode = api.mode === 'ai' ? 'ai' : 'local';
  api.temperature = Number.isFinite(Number(api.temperature)) ? Number(api.temperature) : 0.4;
  delete api.hasKey;
  delete api.keyTail;
  return {
    ...oldRaw,
    ...newRaw,
    api,
    personas: { ...defaultPersonas(), ...(oldRaw.personas || {}), ...(newRaw.personas || {}) }
  };
}

/** 把單一 API 配置展開成三席調用参数 */
function buildSeatConfigs(settings) {
  const raw = settings && typeof settings === 'object' ? settings : {};
  const api = { ...DEFAULT_API, ...(raw.api || {}) };
  const personas = { ...defaultPersonas(), ...(raw.personas || {}) };
  return Object.fromEntries(engine.ADVISORS.map((a) => [a.id, {
    mode: api.mode,
    protocol: api.protocol || 'openai',
    baseUrl: api.baseUrl,
    apiKey: api.apiKey,
    model: api.model,
    temperature: api.temperature,
    persona: personas[a.id] || DEFAULT_PERSONAS[a.id],
    title: a.title
  }]));
}

/* 兼容旧測試与旧調用：單席配置仍可独立構造 */
function defaultSeatConfig(id) {
  return { mode: 'local', protocol: 'openai', baseUrl: DEFAULT_API.baseUrl, apiKey: '', model: '', temperature: DEFAULT_API.temperature, persona: DEFAULT_PERSONAS[id] || '' };
}
function defaultSeatConfigs() {
  return Object.fromEntries(engine.ADVISORS.map((a) => [a.id, defaultSeatConfig(a.id)]));
}

/* 旧席位配置格式的工具函数，僅供兼容与測試 */
function sanitizeSettings(settings) {
  const raw = settings && typeof settings === 'object' ? settings : {};
  const saved = raw.seats && typeof raw.seats === 'object' ? raw.seats : {};
  const seats = {};
  engine.ADVISORS.forEach((a) => {
    const base = defaultSeatConfig(a.id);
    const seat = saved[a.id] && typeof saved[a.id] === 'object' ? saved[a.id] : {};
    const key = typeof seat.apiKey === 'string' ? seat.apiKey : '';
    seats[a.id] = {
      ...base, ...seat, apiKey: '',
      hasKey: key.length > 0,
      keyTail: key.length > 4 ? key.slice(-4) : (key ? '••••' : '')
    };
  });
  return { ...raw, seats };
}

function mergeSeatConfigs(saved, incoming) {
  const previous = saved && typeof saved === 'object' ? saved : {};
  const next = incoming && typeof incoming === 'object' ? incoming : {};
  const merged = {};
  engine.ADVISORS.forEach((a) => {
    const base = defaultSeatConfig(a.id);
    const old = previous[a.id] && typeof previous[a.id] === 'object' ? previous[a.id] : {};
    const fresh = next[a.id] && typeof next[a.id] === 'object' ? next[a.id] : {};
    let apiKey = typeof old.apiKey === 'string' ? old.apiKey : '';
    if (typeof fresh.apiKey === 'string' && fresh.apiKey) {
      apiKey = fresh.apiKey === '__CLEAR__' ? '' : fresh.apiKey.trim();
    }
    merged[a.id] = {
      ...base, ...old, ...fresh, apiKey,
      temperature: Number.isFinite(Number(fresh.temperature)) ? Number(fresh.temperature) : (old.temperature || 0.4)
    };
    delete merged[a.id].hasKey;
    delete merged[a.id].keyTail;
  });
  return merged;
}

function buildMessages(advisor, input, persona) {
  const options = input.options.map((opt) => {
    const scores = DIMENSION_KEYS.map((key) => `${key}=${opt.scores[key]}`).join(' ');
    return `- ${opt.id}: ${opt.label}（参考評分 ${scores}）`;
  }).join('\n');
  const system = [
    String(persona || DEFAULT_PERSONAS[advisor.id] || '你是 MAGI 的賢人之一。'),
    '',
    '議事規則：',
    '1. 爲每个方案給出 1-5 的整数評分：benefit 收益、risk 風險（越高越危險）、relation 人際、growth 成長、intuition 直覺。参考評分只是用戶初判，你可以按自己的判据調整。',
    '2. 選出一个 choiceId，并給出 stance：APPROVE 贊成 / CONDITIONAL 保留 / OPPOSE 反對。',
    '3. conviction 是 0-100 的整数，表示你對自己判断的把握，不是事件發生的概率。',
    '4. statement 是你的開場陳述，rebuttal 是你針對其他席位的質詢，各不超過 120 字，必須保持本席口吻，不得輸出解釋性元話語。',
    '5. 只輸出一个 JSON 對象，不要 markdown 代碼塊，不要其它文字。'
  ].join('\n');
  const user = [
    `議題：${input.question}`,
    `背景：${input.context || '（无）'}`,
    '候選方案：',
    options,
    '',
    `請按你的判据評分并返回 JSON：{"scores":{"<方案ID>":{"benefit":1,"risk":1,"relation":1,"growth":1,"intuition":1}},"choiceId":"<方案ID>","stance":"APPROVE|CONDITIONAL|OPPOSE","conviction":0,"statement":"...","rebuttal":"..."}`
  ].join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ];
}

/** 从可能帶代碼塊或前后綴的文本中取出第一个完整 JSON 對象 */
function extractJsonObject(text) {
  const source = String(text || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const start = source.indexOf('{');
  if (start < 0) throw new Error('响應中没有 JSON 對象');
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(start, i + 1));
        } catch (err) {
          throw new Error(`JSON 解析失敗：${err.message}`);
        }
      }
    }
  }
  throw new Error('JSON 對象未閉合');
}

function parseSeatResponse(text, input) {
  const data = extractJsonObject(text);
  const knownIds = input.options.map((o) => o.id);
  if (!data || typeof data !== 'object' || !data.scores || typeof data.scores !== 'object') {
    throw new Error('缺少 scores 字段');
  }
  const scores = {};
  knownIds.forEach((id) => {
    const raw = data.scores[id];
    if (!raw || typeof raw !== 'object') throw new Error(`缺少方案 ${id} 的評分`);
    scores[id] = {};
    DIMENSION_KEYS.forEach((key) => {
      const value = Number(raw[key]);
      if (!Number.isInteger(value) || value < 1 || value > 5) {
        throw new Error(`方案 ${id} 的 ${key} 評分越界`);
      }
      scores[id][key] = value;
    });
  });
  if (knownIds.indexOf(data.choiceId) < 0) throw new Error('choiceId 不在候選方案中');
  const stance = ['APPROVE', 'CONDITIONAL', 'OPPOSE'].indexOf(data.stance) >= 0 ? data.stance : null;
  if (!stance) throw new Error('stance 非法');
  const conviction = Number(data.conviction);
  return {
    scores,
    choiceId: data.choiceId,
    stance,
    conviction: Number.isFinite(conviction) ? Math.max(0, Math.min(100, Math.round(conviction))) : 50,
    statement: String(data.statement || '').trim(),
    rebuttal: String(data.rebuttal || '').trim(),
    source: 'ai',
    model: '',
    error: ''
  };
}

/** 本地確定性讀数：与 AI 席位使用同一套引擎，保證降級可復盤 */
function localSeat(advisorId, input, note) {
  const base = engine.runDeliberation(input);
  const advisor = base.advisors.find((a) => a.id === advisorId);
  const lines = base.transcript.filter((line) => line.advisorId === advisorId);
  return {
    scores: Object.fromEntries(input.options.map((o) => [o.id, { ...o.scores }])),
    choiceId: advisor.vote.choiceId,
    stance: advisor.vote.stance,
    conviction: advisor.vote.conviction,
    statement: lines.find((l) => l.round === 1)?.text || '',
    rebuttal: lines.find((l) => l.round === 2)?.text || '',
    source: 'local',
    model: '',
    error: String(note || '')
  };
}

function shortError(err) {
  const message = err && typeof err.message === 'string' ? err.message : String(err || '未知錯誤');
  const safe = message.replace(/sk-[A-Za-z0-9_-]+/g, '[REDACTED]').replace(/AIza[A-Za-z0-9_-]+/g, '[REDACTED]');
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|CONNECT tunnel|請求超時/i.test(safe)) {
    return `${safe.slice(0, 90)}｜网絡不可達：請確認全局 VPN 已生效（TUN / 系統代理模式），或在 BASE URL 填入可訪問的中轉地址。`;
  }
  return safe.slice(0, 200);
}

/** 單一 API 的協議判定：顯式 protocol 優先；旧配置按端点推断。 */
function isGemini(seat) {
  if (seat && seat.protocol) return seat.protocol === 'gemini';
  const base = String((seat && seat.baseUrl) || '').toLowerCase();
  return base.includes('generativelanguage.googleapis.com') && !base.includes('/openai');
}

/**
 * 統一請求層：把 OpenAI 兼容 / Gemini 原生兩種協議收斂成「返回純文本」。
 * messages 爲 [{role:'system'|'user', content}]，Gemini 会轉成 systemInstruction + contents。
 */
async function requestText(seat, messages, options, fetchImpl) {
  const doFetch = typeof fetchImpl === 'function' ? fetchImpl : fetch;
  if (typeof doFetch !== 'function') throw new Error('当前運行環境不支持网絡請求');
  const opts = options || {};
  const temperature = Number.isFinite(Number(opts.temperature)) ? Number(opts.temperature) : 0.4;
  const jsonMode = opts.jsonMode !== false;
  const gemini = isGemini(seat);
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const userText = messages.filter((m) => m.role !== 'system').map((m) => m.content).join('\n\n');

  let url;
  let headers;
  let makeBody;
  if (gemini) {
    const base = String(seat.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
    const model = String(seat.model || '').replace(/^models\//, '');
    url = `${base}/models/${encodeURIComponent(model)}:generateContent`;
    headers = { 'Content-Type': 'application/json' };
    if (seat.apiKey) headers['x-goog-api-key'] = seat.apiKey;
    makeBody = (withJson) => {
      const generationConfig = { temperature };
      if (withJson) generationConfig.responseMimeType = 'application/json';
      const body = {
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig
      };
      if (system) body.systemInstruction = { parts: [{ text: system }] };
      return body;
    };
  } else {
    url = `${String(seat.baseUrl).replace(/\/+$/, '')}/chat/completions`;
    headers = { 'Content-Type': 'application/json' };
    if (seat.apiKey) headers.Authorization = `Bearer ${seat.apiKey}`;
    makeBody = (withJson) => {
      const body = { model: seat.model, temperature, messages };
      if (withJson) body.response_format = { type: 'json_object' };
      return body;
    };
  }

  let response = await doFetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(makeBody(jsonMode)),
    signal: AbortSignal.timeout(60000)
  });
  if (!response.ok && (response.status === 400 || response.status === 422) && jsonMode) {
    // 部分端点不支持結構化輸出，去掉后重試一次。
    response = await doFetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(makeBody(false)),
      signal: AbortSignal.timeout(60000)
    });
  }
  if (!response.ok) {
    let detail = '';
    try {
      const errPayload = await response.json();
      detail = (errPayload && errPayload.error && (errPayload.error.message || errPayload.error.status)) || '';
    } catch (_) { /* 响应体不是 JSON 时忽略 */ }
    throw new Error(`HTTP ${response.status}${detail ? ` ${String(detail).slice(0, 140)}` : ` ${String(response.statusText || '').slice(0, 60)}`}`);
  }
  const payload = await response.json();
  const text = gemini
    ? (payload && payload.candidates && payload.candidates[0] && payload.candidates[0].content && Array.isArray(payload.candidates[0].content.parts)
        ? payload.candidates[0].content.parts.map((part) => String((part && part.text) || '')).join('')
        : '')
    : (payload && payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content);
  if (!text) throw new Error('响應中没有内容');
  return text;
}

async function callSeat(config, input, advisor, fetchImpl) {
  const seat = config && typeof config === 'object' ? config : defaultSeatConfig(advisor.id);
  if (seat.mode !== 'ai' || !seat.baseUrl || !seat.model) {
    return localSeat(advisor.id, input, seat.mode === 'ai' ? 'AI 席位缺少接口或模型配置' : '本地模式');
  }
  let text;
  try {
    text = await requestText(seat, buildMessages(advisor, input, seat.persona), { temperature: seat.temperature }, fetchImpl);
  } catch (err) {
    if (String(err && err.message).includes('不支持网絡請求')) {
      return localSeat(advisor.id, input, '当前運行環境不支持网絡請求');
    }
    throw err;
  }
  const parsed = parseSeatResponse(text, input);
  parsed.model = seat.model;
  return parsed;
}

/** 議題解析：用戶没写候選方案時，用同一个 API 提取 2-4 个方案 */
async function extractAgenda(configs, input, fetchImpl) {
  const supplied = engine.extractOptionsFromText(input.optionsText);
  if (supplied.length) return { options: supplied, source: 'user', error: '' };

  const configured = engine.ADVISORS.find((a) => {
    const c = configs && configs[a.id];
    return c && c.mode === 'ai' && c.baseUrl && c.model;
  });
  if (!configured) {
    const fallback = engine.prepareLocalInput(input);
    return { options: fallback.options, source: 'placeholder', error: '未配置 AI 接口，使用占位方案' };
  }

  const seat = configs[configured.id];
  const messages = [
    {
      role: 'system',
      content: [
        '你是 MAGI 議題解析單元。把用戶的議題与背景拆成 2 至 4 个互斥、可執行的候選方案。',
        '只依据給定材料，不添加外部事實；方案名不超過 30 字，彼此要有實質差異。',
        '只輸出 JSON：{"options":[{"label":"方案一"},{"label":"方案二"}]}，不要其它文字。'
      ].join('\n')
    },
    {
      role: 'user',
      content: `議題：${input.question}\n背景与約束：${input.context || '（无）'}`
    }
  ];
  try {
    const text = await requestText(seat, messages, { temperature: 0.2 }, fetchImpl);
    const data = extractJsonObject(text);
    const labels = Array.isArray(data.options)
      ? data.options.map((o) => String((o && o.label) || (typeof o === 'string' ? o : '')).trim()).filter(Boolean)
      : [];
    if (labels.length < 2) throw new Error('解析結果少于兩个方案');
    const options = labels.slice(0, 4).map((label, i) => ({ id: `O${i + 1}`, label: label.slice(0, 60) }));
    return { options, source: 'ai', error: '' };
  } catch (err) {
    const fallback = engine.prepareLocalInput(input);
    return { options: fallback.options, source: 'placeholder', error: shortError(err) };
  }
}

async function runAIDeliberation(configs, input, fetchImpl) {
  const source = configs && typeof configs === 'object' ? configs : {};
  const entries = await Promise.all(engine.ADVISORS.map(async (advisor) => {
    try {
      const seat = await callSeat(source[advisor.id], input, advisor, fetchImpl);
      return [advisor.id, seat];
    } catch (err) {
      const fallback = localSeat(advisor.id, input, shortError(err));
      return [advisor.id, fallback];
    }
  }));
  const seats = Object.fromEntries(entries);
  return {
    seats,
    degraded: engine.ADVISORS.some((a) => seats[a.id].source !== 'ai')
  };
}

module.exports = {
  PROVIDER_PRESETS,
  GEMINI_MODELS,
  DEFAULT_PERSONAS,
  DEFAULT_API,
  defaultApiConfig,
  defaultPersonas,
  sanitizeApiSettings,
  mergeApiSettings,
  buildSeatConfigs,
  defaultSeatConfig,
  defaultSeatConfigs,
  sanitizeSettings,
  mergeSeatConfigs,
  buildMessages,
  extractJsonObject,
  parseSeatResponse,
  localSeat,
  isGemini,
  requestText,
  callSeat,
  extractAgenda,
  runAIDeliberation
};
