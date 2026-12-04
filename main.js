'use strict';

const { app, BrowserWindow, ipcMain, Menu, shell, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const engine = require('./src/engine.js');
const ai = require('./src/ai-engine.js');

const DATA_DIR = path.join(app.getPath('userData'), 'magi');
const ARCHIVE_FILE = path.join(DATA_DIR, 'archive.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

// 打包后 productName 变化会让 userData 路径漂移，导致已配置的 API 密钥「消失」。
// 这里固定为与开发版一致的目录，打包版直接沿用既有配置。
app.setPath('userData', path.join(app.getPath('appData'), 'magi-decision-system'));

function appIconPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'src', 'renderer', 'assets', 'app-icon.ico')
    : path.join(__dirname, 'src', 'renderer', 'assets', 'app-icon.ico');
}

let mainWindow = null;

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function readJson(file, fallback) {
  try {
    const raw = await fs.readFile(file, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch (err) {
    if (err && err.code === 'ENOENT') return fallback;
    throw err;
  }
}

async function writeJson(file, value) {
  await ensureDataDir();
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8');
  await fs.rename(tmp, file);
}

/**
 * 主進程請求走 Chromium 网絡棧（Electron net），会遵循系統代理 / 全局 VPN。
 * Node 内置 fetch(undici) 不会自動讀系統代理，国内直連 Google 会直接失敗。
 * 返回与 fetch Response 兼容的最小接口，供 ai-engine.js 作爲 fetchImpl 注入。
 */
function desktopFetch(url, options = {}) {
  return new Promise((resolve, reject) => {
    let request;
    try {
      request = net.request({ method: options.method || 'GET', url });
    } catch (err) {
      reject(err);
      return;
    }
    Object.entries(options.headers || {}).forEach(([key, value]) => {
      try { request.setHeader(key, String(value)); } catch (_) { /* 忽略非法頭 */ }
    });
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { request.abort(); } catch (_) { /* 已結束 */ }
      reject(new Error('請求超時（60 秒）'));
    }, 60000);
    const once = (fn) => (...args) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(...args);
    };
    request.on('response', (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      response.on('end', once(() => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          ok: response.statusCode >= 200 && response.statusCode < 300,
          status: response.statusCode,
          statusText: response.statusMessage || '',
          json: async () => JSON.parse(text),
          text: async () => text
        });
      }));
      response.on('error', once(reject));
    });
    request.on('error', once(reject));
    if (options.body != null) request.write(typeof options.body === 'string' ? options.body : String(options.body));
    request.end();
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 700,
    frame: false,
    backgroundColor: '#020303',
    icon: appIconPath(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'src', 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => {
    if (mainWindow) mainWindow.show();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('magi:archive:list', async () => {
  const data = await readJson(ARCHIVE_FILE, { records: [] });
  return Array.isArray(data.records) ? data.records : [];
});

ipcMain.handle('magi:archive:save', async (_event, record) => {
  if (!record || typeof record !== 'object' || typeof record.id !== 'string') {
    throw new Error('无效的决策档案');
  }
  const data = await readJson(ARCHIVE_FILE, { records: [] });
  const records = Array.isArray(data.records) ? data.records : [];
  const index = records.findIndex((item) => item && item.id === record.id);
  if (index >= 0) records[index] = record;
  else records.unshift(record);
  await writeJson(ARCHIVE_FILE, { records });
  return record;
});

ipcMain.handle('magi:archive:delete', async (_event, id) => {
  const data = await readJson(ARCHIVE_FILE, { records: [] });
  const records = Array.isArray(data.records) ? data.records : [];
  const next = records.filter((item) => item && item.id !== id);
  await writeJson(ARCHIVE_FILE, { records: next });
  return next.length !== records.length;
});

const DEFAULT_SETTINGS = {
  sound: true,
  reducedMotion: false,
  preset: 'standard',
  api: ai.defaultApiConfig(),
  personas: ai.defaultPersonas()
};

/** 旧版默認人格（科学官/母性官/直覺官）自動遷移爲用戶指定的新人格。 */
function migratePersonas(savedPersonas, legacySeats) {
  const legacyWords = /科学官|母性官|直覺官/;
  const existing = savedPersonas && typeof savedPersonas === 'object' ? savedPersonas : null;
  if (!existing) {
    return Object.fromEntries(engine.ADVISORS.map((a) => [
      a.id, (legacySeats[a.id] && legacySeats[a.id].persona) || ai.DEFAULT_PERSONAS[a.id]
    ]));
  }
  const hasLegacy = engine.ADVISORS.some((a) => legacyWords.test(String(existing[a.id] || '')));
  return hasLegacy ? ai.defaultPersonas() : existing;
}

async function loadSettings() {
  const saved = await readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  // 遷移旧版本：三个席位各自的配置收斂爲一套共用 API。
  const legacy = saved.seats && typeof saved.seats === 'object' ? saved.seats : {};
  const first = legacy['MELCHIOR-1'] && typeof legacy['MELCHIOR-1'] === 'object' ? legacy['MELCHIOR-1'] : {};
  const mergedSaved = {
    ...saved,
    api: saved.api || {
      mode: first.mode === 'ai' ? 'ai' : 'local',
      protocol: first.protocol || 'openai',
      baseUrl: first.baseUrl || DEFAULT_SETTINGS.api.baseUrl,
      apiKey: first.apiKey || '',
      model: first.model || '',
      temperature: first.temperature || 0.4
    },
    personas: migratePersonas(saved.personas, legacy)
  };
  return ai.mergeApiSettings(DEFAULT_SETTINGS, mergedSaved);
}

ipcMain.handle('magi:settings:get', async () => ai.sanitizeApiSettings(await loadSettings()));

ipcMain.handle('magi:settings:save', async (_event, settings) => {
  if (!settings || typeof settings !== 'object') throw new Error('无效的設置');
  const previous = await loadSettings();
  const next = ai.mergeApiSettings(previous, settings);
  await writeJson(SETTINGS_FILE, next);
  return ai.sanitizeApiSettings(next);
});

ipcMain.handle('magi:ai:presets', () => ({
  providers: ai.PROVIDER_PRESETS,
  geminiModels: ai.GEMINI_MODELS,
  personas: ai.DEFAULT_PERSONAS
}));

ipcMain.handle('magi:ai:test', async (_event, seatId) => {
  const advisor = engine.ADVISORS.find((a) => a.id === seatId);
  if (!advisor) throw new Error('未知席位');
  const settings = await loadSettings();
  const probe = {
    question: '連通性測試：是否維持現有方案？',
    context: '這是一次接口測試，不涉及真實决策。只驗證該席位能否按格式返回結果。',
    options: [
      { id: 'O1', label: '維持現有方案', scores: { benefit: 3, risk: 3, relation: 3, growth: 3, intuition: 3 } },
      { id: 'O2', label: '調整方案', scores: { benefit: 3, risk: 3, relation: 3, growth: 3, intuition: 3 } }
    ]
  };
  const config = ai.buildSeatConfigs(settings)[seatId];
  const seat = await ai.callSeat(config, probe, advisor, desktopFetch);
  return {
    source: seat.source,
    model: seat.model,
    error: seat.error,
    ok: seat.source === 'ai'
  };
});

ipcMain.handle('magi:ai:models', async () => {
  const settings = await loadSettings();
  const api = settings.api || {};
  if (!api.baseUrl) throw new Error('未設定接口地址');
  const base = String(api.baseUrl).replace(/\/+$/, '');
  const gemini = ai.isGemini({ protocol: api.protocol, baseUrl: api.baseUrl });
  const headers = { 'Content-Type': 'application/json' };
  if (api.apiKey) {
    if (gemini) headers['x-goog-api-key'] = api.apiKey;
    else headers.Authorization = `Bearer ${api.apiKey}`;
  }
  const response = await desktopFetch(`${base}/models`, { method: 'GET', headers });
  const payload = await response.json();
  if (!response.ok) {
    const detail = (payload && payload.error && (payload.error.message || payload.error.status)) || '';
    throw new Error(`HTTP ${response.status} ${String(detail).slice(0, 140)}`);
  }
  const list = Array.isArray(payload.models) ? payload.models : (Array.isArray(payload.data) ? payload.data : []);
  return list
    .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => String(m.id || m.name || '').replace(/^models\//, ''))
    .filter(Boolean)
    .sort();
});

ipcMain.handle('magi:ai:deliberate', async (_event, input) => {
  const check = engine.validateTopicInput(input);
  if (!check.ok) throw new Error(check.errors.join('；'));
  const settings = await loadSettings();
  const seatConfigs = ai.buildSeatConfigs(settings);
  const agenda = await ai.extractAgenda(seatConfigs, input, desktopFetch);
  const prepared = {
    question: String(input.question).trim(),
    context: String(input.context || '').trim(),
    options: agenda.options.map((opt) => ({
      ...opt,
      scores: engine.heuristicScores(`${input.question || ''} ${input.context || ''} ${opt.label}`)
    }))
  };
  const { seats, degraded } = await ai.runAIDeliberation(seatConfigs, prepared, desktopFetch);
  const result = engine.runDeliberationWithAI(prepared, seats);
  result.agendaSource = agenda.source;
  result.agendaError = agenda.error;
  return { ...result, degraded: degraded || agenda.source === 'placeholder' };
});

ipcMain.handle('window:control', (event, action) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return false;
  if (action === 'minimize') win.minimize();
  else if (action === 'maximize') win.isMaximized() ? win.unmaximize() : win.maximize();
  else if (action === 'close') win.close();
  else return false;
  return true;
});

ipcMain.handle('shell:openExternal', async (_event, url) => {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return false;
  await shell.openExternal(url);
  return true;
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
