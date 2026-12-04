'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('./engine.js');

const option = (id, label, benefit, risk, relation, growth, intuition) => ({
  id,
  label,
  scores: { benefit, risk, relation, growth, intuition }
});

function makeInput(options, question = '測試議題') {
  return { question, context: '', options };
}

test('validateInput 拒絶缺項、越界評分与重復編号', () => {
  assert.equal(engine.validateInput({ question: '', options: [] }).ok, false);
  const bad = makeInput([
    option('A', '甲', 9, 1, 1, 1, 1),
    option('A', '乙', 1, 1, 1, 1, 1)
  ]);
  const result = engine.validateInput(bad);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('收益')));
  assert.ok(result.errors.some((e) => e.includes('重復')));
});

test('三賢人按各自权重給出不同排序', () => {
  const input = makeInput([
    option('A', '收益型', 5, 2, 1, 3, 1),
    option('B', '關系型', 2, 2, 5, 3, 2),
    option('C', '直覺型', 2, 2, 2, 5, 5)
  ]);
  const result = engine.runDeliberation(input);
  assert.deepEqual(result.advisors.map((a) => a.vote.choiceId), ['A', 'B', 'C']);
  assert.equal(result.verdict.code, 'DEBATE');
  assert.equal(result.verdict.consensus, 0);
});

test('兩名以上席位放行同一方案時形成多数决議', () => {
  const input = makeInput([
    option('A', '穩妥', 5, 1, 5, 3, 1),
    option('B', '激進', 2, 3, 2, 5, 5)
  ]);
  const result = engine.runDeliberation(input);
  assert.equal(result.verdict.code, 'EXECUTE');
  assert.equal(result.verdict.chosenId, 'A');
  assert.equal(result.verdict.consensus, 2);
  assert.equal(result.transcript.length, 6);
});

test('全部席位反對時議題暫緩', () => {
  const input = makeInput([
    option('A', '下策', 1, 5, 1, 1, 1),
    option('B', '同樣糟', 1, 5, 1, 1, 2)
  ]);
  const result = engine.runDeliberation(input);
  assert.equal(result.verdict.code, 'SUSPEND');
  assert.ok(result.verdict.conditions.some((c) => c.includes('不足以支持行動')));
});

test('風險項對得分單向懲罰', () => {
  const melchior = engine.ADVISORS[0];
  const lowRisk = engine.scoreOption(melchior, { benefit: 3, risk: 1, relation: 3, growth: 3, intuition: 3 });
  const highRisk = engine.scoreOption(melchior, { benefit: 3, risk: 5, relation: 3, growth: 3, intuition: 3 });
  assert.ok(lowRisk > highRisk, `${lowRisk} 應大于 ${highRisk}`);
  assert.equal(engine.scoreOption(melchior, { benefit: 3, risk: 3, relation: 3, growth: 3, intuition: 3 }), 50);
});

test('权重覆盖会改變評分結果', () => {
  const input = makeInput([
    option('A', '直覺項高', 2, 2, 2, 5, 5),
    option('B', '收益項高', 5, 2, 2, 3, 1)
  ]);
  const base = engine.runDeliberation(input);
  const override = {
    'CASPER-3': { benefit: 0.45, relation: 0.1, growth: 0.35, intuition: 0.1, riskWeight: 0.8 }
  };
  const changed = engine.runDeliberation(input, override);
  assert.notEqual(
    base.advisors[2].scores.A,
    changed.advisors[2].scores.A,
    '覆盖后 CASPER 對 A 的評分應改變'
  );
  assert.equal(changed.advisors[2].scores.A, changed.advisors[0].scores.A);
});

test('用戶只給議題和背景也能議事：候選方案与五維讀数自動生成', () => {
  const input = { question: '是否接下項目負責人角色？', context: '資源有限，涉及團隊關系与長期成長，也有風險。', optionsText: '' };
  assert.equal(engine.validateTopicInput(input).ok, true);
  const result = engine.runHeuristicDeliberation(input);
  assert.equal(result.agendaSource, 'placeholder');
  assert.equal(result.options.length, 2);
  assert.equal(result.mode, 'local');
  assert.ok(result.options[0].scores.risk >= 1 && result.options[0].scores.risk <= 5);
  assert.match(result.verdict.disclaimer, /啓發式/);

  const withOptions = { ...input, optionsText: '接下并談邊界\n婉拒，保留精力' };
  const second = engine.runHeuristicDeliberation(withOptions);
  assert.equal(second.agendaSource, 'user');
  assert.deepEqual(second.options.map((o) => o.label), ['接下并談邊界', '婉拒，保留精力']);
  assert.equal(second.options.length, 2);
});

test('同一輸入核心結果穩定可復盤', () => {
  const input = makeInput([
    option('A', '甲', 4, 2, 3, 4, 2),
    option('B', '乙', 3, 3, 5, 2, 4)
  ], '穩定性測試');
  const one = engine.runDeliberation(input);
  const two = engine.runDeliberation(input);
  assert.equal(one.id, two.id);
  assert.deepEqual(one.verdict, two.verdict);
  assert.deepEqual(one.transcript, two.transcript);
  assert.deepEqual(one.advisors, two.advisors);
});

test('动态文本统一转成字体包内确实存在的字形', () => {
  assert.equal(engine.toFontGlyphs('创意园'), '創意園');
  assert.equal(engine.toFontGlyphs('是否接下二次元活动的策划主责'), '是否接下二次元活動的策劃主責');
  assert.equal(engine.toFontGlyphs('她吗'), '她吗', '字体里没有对应字形者保持原样，不臆造');
  assert.equal(engine.toFontGlyphs(null), '');
});

test('使用者輸入保持原樣，內容層用思源宋體渲染', () => {
  const result = engine.runHeuristicDeliberation({
    question: '是否接下创意园二次元活动的策划主责？',
    context: '公司仍在停业期，资源有限。',
    optionsText: '接下并谈清边界\n婉拒保留精力'
  });
  assert.equal(result.question, '是否接下创意园二次元活动的策划主责？', '用户输入不被改写');
  assert.equal(result.options[0].label, '接下并谈清边界');
  assert.equal(result.verdict.chosenLabel, result.options.find((o) => o.id === result.verdict.chosenId).label);
});

test('AI 发言中的简体字在进入议事记录前完成转换', async () => {
  const seats = {};
  engine.ADVISORS.forEach((a, i) => {
    seats[a.id] = {
      source: 'ai', model: 'm', choiceId: 'O1', stance: 'APPROVE', conviction: 70,
      scores: {
        O1: { benefit: 4, risk: 2, relation: 3, growth: 4, intuition: 3 },
        O2: { benefit: 2, risk: 3, relation: 2, growth: 2, intuition: 2 }
      },
      statement: '资源有限条件下，主责会让资源消耗失控。',
      rebuttal: '建议设定交付边界，避免拖累团队。'
    };
  });
  const input = {
    question: '是否接下创意园活动？',
    context: '资源有限',
    options: [
      { id: 'O1', label: '接下', scores: { benefit: 4, risk: 3, relation: 3, growth: 3, intuition: 3 } },
      { id: 'O2', label: '婉拒', scores: { benefit: 2, risk: 2, relation: 2, growth: 2, intuition: 2 } }
    ]
  };
  const result = engine.runDeliberationWithAI(input, seats);
  assert.match(result.transcript[0].text, /資源有限/);
  assert.match(result.transcript[0].text, /資源消耗失控/);
  assert.ok(
    result.transcript.some((l) => l.text.includes('建議設定交付邊界')),
    '質詢發言已轉換成字體包內字形'
  );
});
