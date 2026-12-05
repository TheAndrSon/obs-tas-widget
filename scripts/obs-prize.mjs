import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';

const prizeUrl = process.argv[2];
const rouletteUrl = process.argv[3];
const queueUrl = process.argv[4];
const sceneName = process.argv[5] ?? 'OBS Prize';

if (!prizeUrl || !rouletteUrl || !queueUrl) {
  console.error('usage: node scripts/obs-prize.mjs <prize-url> <roulette-url> <queue-url> [scene]');
  process.exit(1);
}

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

async function ensureSource(name, url, width, height, x, y) {
  const settings = { url, width, height, shutdown: false, reroute_audio: false };
  const inputs = await request('GetInputList');
  const exists = inputs.inputs.some((input) => input.inputName === name);
  if (exists) {
    await request('SetInputSettings', { inputName: name, inputSettings: settings, overlay: true });
  } else {
    await request('CreateInput', {
      sceneName,
      inputName: name,
      inputKind: 'browser_source',
      inputSettings: settings,
      sceneItemEnabled: true,
    });
  }
  const { sceneItemId } = await request('GetSceneItemId', { sceneName, sourceName: name });
  await request('SetSceneItemTransform', {
    sceneName,
    sceneItemId,
    sceneItemTransform: { positionX: x, positionY: y, alignment: 5 },
  });
}

async function run() {
  const sceneList = await request('GetSceneList');
  if (!sceneList.scenes.some((scene) => scene.sceneName === sceneName)) {
    await request('CreateScene', { sceneName });
  }

  await ensureSource('Prize Bar', prizeUrl, 960, 220, 480, 820);
  await ensureSource('Prize Roulette', rouletteUrl, 800, 800, 560, 80);
  await ensureSource('Prize Queue', queueUrl, 600, 266, 80, 100);

  await request('SetCurrentProgramScene', { sceneName });
  await sleep(7000);

  const shots = {
    PrizeBar: path.join(process.env.TEMP ?? '.', 'obs-prize-bar.png'),
    Queue: path.join(process.env.TEMP ?? '.', 'obs-prize-queue.png'),
  };
  await request('SaveSourceScreenshot', {
    sourceName: 'Prize Bar',
    imageFormat: 'png',
    imageFilePath: shots.PrizeBar,
    width: 960,
    height: 220,
  });
  await request('SaveSourceScreenshot', {
    sourceName: 'Prize Queue',
    imageFormat: 'png',
    imageFilePath: shots.Queue,
    width: 600,
    height: 266,
  });

  console.log(JSON.stringify({ ok: true, sceneName, shots }, null, 2));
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
