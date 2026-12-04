'use strict';

/**
 * Electron 启动器：宿主环境可能注入 ELECTRON_RUN_AS_NODE，
 * 这时直接运行 electron.exe 会被当成 Node 解释器，故在此清除后启动。
 * 额外参数会原样传给 Electron，例如 npm start -- --remote-debugging-port=9223
 */
const { spawn } = require('node:child_process');
const path = require('node:path');

const electronPath = require('electron');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.ELECTRON_RUN_AS_NODE_;

const appDir = path.resolve(__dirname, '..');
const args = [appDir, ...process.argv.slice(2)];
const child = spawn(electronPath, args, { env, stdio: 'inherit', windowsHide: false });

child.on('error', (err) => {
  console.error('无法启动 Electron：', err.message);
  process.exitCode = 1;
});
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exitCode = code ?? 0;
});
