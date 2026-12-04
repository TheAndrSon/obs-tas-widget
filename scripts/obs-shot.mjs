import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';

const sourceName = process.argv[2] ?? 'Donate Timer';
const file = process.argv[3] ?? path.join(process.env.TEMP ?? '.', 'obs-shot.png');
const delay = Number(process.argv[4] ?? 1000);

const configPath = path.join(
  process.env.APPDATA ?? '',
  'obs-studio',
  'plugin_config',
  'obs-websocket',
  'config.json',
);
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));

const socket = new WebSocket(`ws://127.0.0.1:${config.server_port}`);
const pending = new Map();
let nextId = 1;
let started = false;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function request(type, requestData = {}) {
  return new Promise((resolve, reject) => {
    const requestId = String(nextId++);
    pending.set(requestId, { resolve, reject, type });
    socket.send(JSON.stringify({ op: 6, d: { requestType: type, requestId, requestData } }));
    const timer = setTimeout(() => {
      if (pending.delete(requestId)) reject(new Error(`timeout: ${type}`));
    }, 15000);
    timer.unref();
  });
}

async function run() {
  await sleep(delay);
  await request('SaveSourceScreenshot', {
    sourceName,
    imageFormat: 'png',
    imageFilePath: file,
    width: 1920,
    height: 1080,
  });
  console.log(JSON.stringify({ ok: true, sourceName, file }, null, 2));
}

socket.on('message', (raw) => {
  const message = JSON.parse(raw.toString());

  if (message.op === 0) {
    const { authentication } = message.d;
    let auth;
    if (authentication) {
      const secret = crypto
        .createHash('sha256')
        .update(config.server_password + authentication.salt)
        .digest('base64');
      auth = crypto
        .createHash('sha256')
        .update(secret + authentication.challenge)
        .digest('base64');
    }
    socket.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, authentication: auth } }));
    return;
  }

  if (message.op === 2 && !started) {
    started = true;
    run()
      .then(() => socket.close())
      .catch((error) => {
        console.error('ОШИБКА:', error.message);
        socket.close();
        process.exitCode = 1;
      });
    return;
  }

  if (message.op === 7) {
    const { requestId, requestStatus, responseData } = message.d;
    const task = pending.get(requestId);
    if (!task) return;
    pending.delete(requestId);
    if (requestStatus.result) task.resolve(responseData);
    else task.reject(new Error(`${task.type}: ${requestStatus.comment ?? 'failed'}`));
  }
});

socket.on('error', (error) => {
  console.error('WebSocket:', error.message);
  process.exitCode = 1;
});
