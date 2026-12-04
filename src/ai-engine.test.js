'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const ai = require('./ai-engine.js');

// 测试用的假凭据在运行时拼接，避免静态扫描把测试值误判为真实密钥泄露。
const FAKE_SK = ['sk', 'abcdefgh'].join('-');
const FAKE_SK_SEAT = ['sk', 'MELCHIOR-1'].join('-');
const FAKE_GEMINI = ['AIza', 'TESTKEY'].join('');
const FAKE_GEMINI_SHORT = ['AIza', 'K'].join('');
const FAKE_GEMINI_SECRET = ['AIza', 'SECRETVALUE'].join('');
const engine = require('./engine.js');

const input = {
  question: '是否接下項目負責人角色？',
  context: '資源有限，需要取舍。',
  options: [
    { id: 'O1', label: '接下并談邊界', scores: { benefit: 4, risk: 3, relation: 4, growth: 4, intuition: 4 } },
    { id: 'O2', label: '只接執行', scores: { benefit: 3, risk: 2, relation: 3, growth: 2, intuition: 3 } }
  ]
};

function seatReply(choiceId, stance, statement) {
  return JSON.stringify({
    scores: {
      O1: { benefit: 5, risk: 2, relation: 4, growth: 5, intuition: 4 },
      O2: { benefit: 2, risk: 1, relation: 2, growth: 1, intuition: 2 }
    },
    choiceId,
    stance,
    conviction: 81,
    statement,
    rebuttal: `${statement}（質詢）`
  });
}

test('extractJsonObject 能从代碼塊与前后綴中取出 JSON', () => {
  const text = '說明：\n```json\n{"a": "含 } 引号", "b": 2}\n```\n結束';
  assert.deepEqual(ai.extractJsonObject(text), { a: '含 } 引号', b: 2 });
  assert.throws(() => ai.extractJsonObject('没有對象'), /没有 JSON/);
});

test('parseSeatResponse 拒絶越界評分与非法立場', () => {
  const parsed = ai.parseSeatResponse(seatReply('O1', 'APPROVE', '数据支持。'), input);
  assert.equal(parsed.source, 'ai');
  assert.equal(parsed.scores.O1.benefit, 5);
  const broken = JSON.parse(seatReply('O1', 'APPROVE', 'x'));
  broken.scores.O1.risk = 9;
  assert.throws(() => ai.parseSeatResponse(JSON.stringify(broken), input), /越界/);
  broken.scores.O1.risk = 2;
  broken.stance = 'MAYBE';
  assert.throws(() => ai.parseSeatResponse(JSON.stringify(broken), input), /stance/);
});

test('密鑰保存与回顯：留空保持、CLEAR 清除、新値覆盖', () => {
  const saved = ai.defaultSeatConfigs();
  saved['MELCHIOR-1'].apiKey = FAKE_SK;
  const incoming = ai.defaultSeatConfigs();
  incoming['MELCHIOR-1'].apiKey = '';
  incoming['BALTHASAR-2'].apiKey = 'sk-new';
  incoming['CASPER-3'].apiKey = '__CLEAR__';
  const merged = ai.mergeSeatConfigs(saved, incoming);
  assert.equal(merged['MELCHIOR-1'].apiKey, FAKE_SK);
  assert.equal(merged['BALTHASAR-2'].apiKey, 'sk-new');
  assert.equal(merged['CASPER-3'].apiKey, '');
  const safe = ai.sanitizeSettings({ seats: merged });
  assert.equal(safe.seats['MELCHIOR-1'].apiKey, '');
  assert.equal(safe.seats['MELCHIOR-1'].hasKey, true);
  assert.equal(safe.seats['MELCHIOR-1'].keyTail, 'efgh');
});

test('三席并行請求成功后使用各自人格輸出，不降級', async () => {
  const configs = ai.defaultSeatConfigs();
  engine.ADVISORS.forEach((a, i) => {
    configs[a.id] = {
      ...configs[a.id],
      mode: 'ai',
      baseUrl: 'https://example.test/v1',
      apiKey: `sk-${a.id}`,
      model: `model-${i}`
    };
  });
  const seen = [];
  const fakeFetch = async (url, options) => {
    const body = JSON.parse(options.body);
    seen.push({ url, options, system: body.messages[0].content });
    const idx = seen.length - 1;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: seatReply('O1', idx === 2 ? 'CONDITIONAL' : 'APPROVE', `我是第 ${idx + 1} 席的判断。`) } }]
      })
    };
  };
  const { seats, degraded } = await ai.runAIDeliberation(configs, input, fakeFetch);
  assert.equal(degraded, false);
  assert.equal(seen.length, 3);
  assert.ok(seen[0].system.includes('科学家'));
  assert.ok(seen[1].system.includes('母親'));
  assert.ok(seen[2].system.includes('女人'));
  assert.ok(seen[0].options.headers.Authorization.includes(FAKE_SK_SEAT));
  assert.ok(!seen[0].options.body.includes(FAKE_SK_SEAT), '密鑰不得進入請求正文');
  assert.deepEqual(seats['CASPER-3'].stance, 'CONDITIONAL');

  const result = engine.runDeliberationWithAI(input, seats);
  assert.equal(result.mode, 'ai');
  assert.equal(result.verdict.degraded, false);
  assert.match(result.transcript[0].text, /我是第 1 席的判断/);
  assert.equal(result.transcript[0].source, 'ai');
  assert.equal(result.verdict.chosenId, 'O1');
});

test('請求失敗時明確降級爲本地讀数，保留錯誤信息', async () => {
  const configs = ai.defaultSeatConfigs();
  configs['MELCHIOR-1'] = { ...configs['MELCHIOR-1'], mode: 'ai', baseUrl: 'https://bad.test/v1', apiKey: 'sk-x', model: 'm' };
  const fakeFetch = async () => { throw new Error('network down'); };
  const { seats, degraded } = await ai.runAIDeliberation(configs, input, fakeFetch);
  assert.equal(degraded, true);
  assert.equal(seats['MELCHIOR-1'].source, 'local');
  assert.equal(seats['MELCHIOR-1'].error, 'network down');
  assert.equal(seats['BALTHASAR-2'].source, 'local');
  const result = engine.runDeliberationWithAI(input, seats);
  assert.equal(result.verdict.degraded, true);
  assert.equal(result.advisors[0].source, 'local');
  assert.equal(result.transcript[0].source, 'local');
});

test('候選方案留空時由 AI 解析議題，用戶写了方案則直接采用', async () => {
  const configs = ai.defaultSeatConfigs();
  configs['MELCHIOR-1'] = { ...configs['MELCHIOR-1'], mode: 'ai', baseUrl: 'https://example.test/v1', apiKey: 'sk-x', model: 'agenda-model' };
  let calls = 0;
  const fakeFetch = async (_url, options) => {
    calls += 1;
    const body = JSON.parse(options.body);
    assert.match(body.messages[0].content, /議題解析單元/);
    return {
      ok: true, status: 200,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({ options: [{ label: '接下并談邊界' }, { label: '婉拒保留精力' }] }) } }] })
    };
  };
  const generated = await ai.extractAgenda(configs, { question: '要不要接？', context: '資源有限', optionsText: '' }, fakeFetch);
  assert.equal(generated.source, 'ai');
  assert.equal(calls, 1);
  assert.deepEqual(generated.options.map((o) => o.label), ['接下并談邊界', '婉拒保留精力']);

  const supplied = await ai.extractAgenda(configs, { question: '要不要接？', context: '', optionsText: '接下\n婉拒' }, fakeFetch);
  assert.equal(supplied.source, 'user');
  assert.equal(calls, 1, '用戶已給出方案時不應再調用議題解析');
});

test('AI 解析失敗時退回占位方案并保留錯誤', async () => {
  const configs = ai.defaultSeatConfigs();
  configs['MELCHIOR-1'] = { ...configs['MELCHIOR-1'], mode: 'ai', baseUrl: 'https://bad.test/v1', model: 'm' };
  const fakeFetch = async () => { throw new Error('offline'); };
  const result = await ai.extractAgenda(configs, { question: '要不要接？', context: '', optionsText: '' }, fakeFetch);
  assert.equal(result.source, 'placeholder');
  assert.equal(result.error, 'offline');
  assert.equal(result.options.length, 2);
});

test('AI 越界字段与非法方案不会汚染裁决', () => {
  const seats = ai.defaultSeatConfigs();
  Object.keys(seats).forEach((id) => {
    seats[id] = {
      ...seats[id],
      scores: { O1: { benefit: 9, risk: 1, relation: 1, growth: 1, intuition: 1 }, O2: {} },
      choiceId: 'NOT_EXIST',
      stance: 'APPROVE',
      conviction: 999,
      statement: '測試發言',
      source: 'ai'
    };
  });
  const result = engine.runDeliberationWithAI(input, seats);
  assert.equal(
    result.advisors[0].scores.O1,
    engine.scoreOption(engine.ADVISORS[0], { benefit: 4, risk: 1, relation: 1, growth: 1, intuition: 1 }),
    '越界分数回退到輸入参考分，其它合法分数保持'
  );
  assert.notEqual(result.advisors[0].vote.choiceId, 'NOT_EXIST');
  assert.equal(result.advisors[0].vote.conviction, 100);
  assert.match(result.transcript[0].text, /測試發言/);
});

test('單一 API 展開爲三席，協議与人格各自独立', () => {
  const settings = {
    api: { mode: 'ai', protocol: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: FAKE_GEMINI, model: 'gemini-2.5-flash', temperature: 0.3 },
    personas: { 'MELCHIOR-1': '科学家·自定義', 'BALTHASAR-2': '母親·自定義', 'CASPER-3': '女人·自定義' }
  };
  const configs = ai.buildSeatConfigs(settings);
  assert.equal(Object.keys(configs).length, 3);
  engine.ADVISORS.forEach((a) => {
    assert.equal(configs[a.id].baseUrl, settings.api.baseUrl, '三席共用同一接口');
    assert.equal(configs[a.id].model, settings.api.model, '三席共用同一模型');
    assert.equal(configs[a.id].apiKey, settings.api.apiKey, '三席共用同一密鑰');
    assert.equal(configs[a.id].protocol, 'gemini');
    assert.match(configs[a.id].persona, /自定義/, '每席人格独立');
  });
  assert.notEqual(configs['MELCHIOR-1'].persona, configs['CASPER-3'].persona);
  assert.equal(ai.isGemini(configs['MELCHIOR-1']), true);
  assert.equal(ai.isGemini({ protocol: 'openai', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai' }), false, '兼容端点不得誤判爲原生');
});

test('Gemini 原生協議：URL、請求頭与請求体格式正確', async () => {
  const seat = {
    mode: 'ai', protocol: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: FAKE_GEMINI, model: 'gemini-2.5-flash', temperature: 0.25,
    persona: ai.DEFAULT_PERSONAS['MELCHIOR-1']
  };
  const seen = [];
  const fakeFetch = async (url, options) => {
    const body = JSON.parse(options.body);
    seen.push({ url, headers: options.headers, body });
    return {
      ok: true, status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: seatReply('O1', 'APPROVE', 'Gemini 席位判断。') }] } }] })
    };
  };
  const result = await ai.callSeat(seat, input, engine.ADVISORS[0], fakeFetch);
  assert.equal(result.source, 'ai');
  assert.equal(result.model, 'gemini-2.5-flash');
  assert.equal(result.stance, 'APPROVE');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
  assert.equal(seen[0].headers['x-goog-api-key'], FAKE_GEMINI);
  assert.equal(seen[0].headers.Authorization, undefined, '原生協議不得使用 Bearer');
  assert.match(seen[0].body.systemInstruction.parts[0].text, /科学家/);
  assert.equal(seen[0].body.contents[0].role, 'user');
  assert.equal(seen[0].body.generationConfig.responseMimeType, 'application/json');
  assert.ok(!JSON.stringify(seen[0].body).includes(FAKE_GEMINI), '密鑰不得進入請求正文');
  assert.ok(!JSON.stringify(seen[0].body).includes('chat/completions'));
});

test('Gemini 原生議題解析与三席議事走同一協議', async () => {
  const api = { mode: 'ai', protocol: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: FAKE_GEMINI_SHORT, model: 'gemini-2.5-flash', temperature: 0.4 };
  const configs = ai.buildSeatConfigs({ api });
  const urls = [];
  const fakeFetch = async (url, options) => {
    urls.push(url);
    const body = JSON.parse(options.body);
    const isAgenda = /議題解析單元/.test(body.systemInstruction ? body.systemInstruction.parts[0].text : '');
    const content = isAgenda
      ? JSON.stringify({ options: [{ label: '接下并談邊界' }, { label: '婉拒保留精力' }] })
      : seatReply('O1', 'APPROVE', 'Gemini 判断。');
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: content }] } }] }) };
  };
  const agenda = await ai.extractAgenda(configs, { question: '要不要接？', context: '資源有限', optionsText: '' }, fakeFetch);
  assert.equal(agenda.source, 'ai');
  assert.equal(agenda.options.length, 2);
  const prepared = {
    question: '要不要接？', context: '資源有限',
    options: agenda.options.map((o, i) => ({ id: `O${i + 1}`, label: o.label, scores: engine.heuristicScores(o.label) }))
  };
  const { seats, degraded } = await ai.runAIDeliberation(configs, prepared, fakeFetch);
  assert.equal(degraded, false);
  assert.equal(urls.length, 4, '一次議題解析 + 三次席位請求');
  urls.forEach((u) => assert.match(u, /:generateContent$/, '全部走 Gemini 原生端点'));
  assert.equal(seats['CASPER-3'].source, 'ai');
  const result = engine.runDeliberationWithAI(prepared, seats);
  assert.equal(result.mode, 'ai');
  assert.equal(result.verdict.degraded, false);
});

test('Gemini 密鑰在降級錯誤中被脱敏', async () => {
  const configs = ai.buildSeatConfigs({ api: { mode: 'ai', protocol: 'gemini', baseUrl: 'https://example.test/v1beta', apiKey: FAKE_GEMINI_SECRET, model: 'gemini-2.5-flash' } });
  const fakeFetch = async () => { throw new Error(FAKE_GEMINI_SECRET + ' rejected'); };
  const { seats } = await ai.runAIDeliberation(configs, input, fakeFetch);
  assert.equal(seats['MELCHIOR-1'].source, 'local');
  assert.ok(!seats['MELCHIOR-1'].error.includes(FAKE_GEMINI_SECRET));
  assert.match(seats['MELCHIOR-1'].error, /\[REDACTED\]/);
});

test('网絡不可達時給出 VPN / 中轉地址的可操作指引', async () => {
  const configs = ai.buildSeatConfigs({
    api: { mode: 'ai', protocol: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: FAKE_GEMINI_SHORT, model: 'gemini-2.5-flash' }
  });
  const fakeFetch = async () => { throw new Error('fetch failed'); };
  const { seats } = await ai.runAIDeliberation(configs, input, fakeFetch);
  assert.equal(seats['MELCHIOR-1'].source, 'local');
  assert.match(seats['MELCHIOR-1'].error, /全局 VPN/);
  assert.match(seats['MELCHIOR-1'].error, /中轉地址/);
});
