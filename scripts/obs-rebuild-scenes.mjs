import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';

const args = process.argv.slice(2);
const confirmed = args.includes('--confirm');
const urls = args.filter((arg) => arg !== '--confirm');

if (!confirmed || urls.length !== 7) {
  console.error(
    'usage: node scripts/obs-rebuild-scenes.mjs --confirm <timer-url> <price-url> <goal-url> <prize-url> <prize-roulette-url> <queue-url> <auction-wheel-url>',
  );
  process.exit(1);
}

const [timerUrl, priceUrl, goalUrl, prizeBarUrl, prizeRouletteUrl, queueUrl, auctionWheelUrl] = urls;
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

function request(type, requestData = {}) {
  return new Promise((resolve, reject) => {
    const requestId = String(nextId++);
    pending.set(requestId, { resolve, reject, type });
    socket.send(JSON.stringify({ op: 6, d: { requestType: type, requestId, requestData } }));
    const timer = setTimeout(() => {
      if (pending.delete(requestId)) reject(new Error(`timeout: ${type}`));
    }, 20_000);
    timer.unref();
  });
}

function withQuery(value, values) {
  const url = new URL(value);
  for (const [key, entry] of Object.entries(values)) url.searchParams.set(key, entry);
  return url.toString();
}

async function saveSceneBackup(collectionName, sceneList, inputList) {
  const scenes = [];
  const referenced = new Set();
  for (const scene of sceneList.scenes) {
    const result = await request('GetSceneItemList', { sceneName: scene.sceneName });
    for (const item of result.sceneItems) referenced.add(item.sourceName);
    scenes.push({
      sceneName: scene.sceneName,
      sceneUuid: scene.sceneUuid,
      items: result.sceneItems,
    });
  }

  const inputs = [];
  for (const input of inputList.inputs) {
    if (!referenced.has(input.inputName)) continue;
    try {
      const settings = await request('GetInputSettings', { inputName: input.inputName });
      inputs.push({
        ...input,
        inputKind: settings.inputKind,
        inputSettings: settings.inputSettings,
      });
    } catch (error) {
      inputs.push({ ...input, backupError: error instanceof Error ? error.message : String(error) });
    }
  }

  const backup = {
    savedAt: new Date().toISOString(),
    sceneCollection: collectionName,
    currentProgramSceneName: sceneList.currentProgramSceneName,
    currentPreviewSceneName: sceneList.currentPreviewSceneName,
    scenes,
    inputs,
  };
  const directory = path.join(process.env.TEMP ?? '.', 'opencode');
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, `obs-scenes-before-rebuild-${Date.now()}.json`);
  fs.writeFileSync(file, JSON.stringify(backup, null, 2), 'utf8');
  return { file, backup };
}

async function ensureSource(sceneName, sourceName, url, width, height, x, y) {
  const inputSettings = { url, width, height, shutdown: false, reroute_audio: false };
  const inputs = await request('GetInputList');
  const existing = inputs.inputs.find((input) => input.inputName === sourceName);
  if (existing) {
    if (existing.inputKind !== 'browser_source') {
      throw new Error(`Источник «${sourceName}» уже существует, но это не Browser Source.`);
    }
    await request('SetInputSettings', { inputName: sourceName, inputSettings, overlay: true });
  } else {
    await request('CreateInput', {
      sceneName,
      inputName: sourceName,
      inputKind: 'browser_source',
      inputSettings,
      sceneItemEnabled: true,
    });
  }

  let sceneItemId;
  try {
    ({ sceneItemId } = await request('GetSceneItemId', { sceneName, sourceName }));
  } catch {
    ({ sceneItemId } = await request('CreateSceneItem', {
      sceneName,
      sourceName,
      sceneItemEnabled: true,
    }));
  }
  await request('SetSceneItemTransform', {
    sceneName,
    sceneItemId,
    sceneItemTransform: { positionX: x, positionY: y, alignment: 5 },
  });
}

async function createSceneSources(sceneName, sources) {
  await request('CreateScene', { sceneName });
  for (const source of sources) {
    await ensureSource(sceneName, ...source);
  }
}

async function rebuild() {
  const [collectionList, originalScenes, originalInputs] = await Promise.all([
    request('GetSceneCollectionList'),
    request('GetSceneList'),
    request('GetInputList'),
  ]);
  const { file: backupFile } = await saveSceneBackup(
    collectionList.currentSceneCollectionName,
    originalScenes,
    originalInputs,
  );
  console.log(`Scene backup: ${backupFile}`);
  console.log(`Active collection: ${collectionList.currentSceneCollectionName}`);

  const stagingScene = `__OBS_REBUILD_${Date.now()}__`;
  await request('CreateScene', { sceneName: stagingScene });
  await request('SetCurrentProgramScene', { sceneName: stagingScene });

  for (const scene of originalScenes.scenes) {
    const items = await request('GetSceneItemList', { sceneName: scene.sceneName });
    for (const item of items.sceneItems) {
      await request('RemoveSceneItem', {
        sceneName: scene.sceneName,
        sceneItemId: item.sceneItemId,
      });
    }
  }
  for (const scene of originalScenes.scenes) {
    await request('RemoveScene', { sceneName: scene.sceneName });
  }

  const version = String(Date.now());
  await createSceneSources('OBS Widgets Final', [
    ['Timer', timerUrl, 1920, 1080, 0, 0],
    ['Price', priceUrl, 640, 220, 80, 80],
    ['Goal', goalUrl, 960, 260, 480, 780],
  ]);
  await createSceneSources('OBS Prize', [
    ['Prize Bar', prizeBarUrl, 960, 220, 480, 820],
    ['Prize Roulette', withQuery(prizeRouletteUrl, { always: '1', v: version }), 800, 800, 560, 80],
    ['Prize Queue', queueUrl, 600, 266, 80, 100],
  ]);
  await createSceneSources('OBS Auction', [
    ['Auction Wheel', withQuery(auctionWheelUrl, { always: '1', v: version }), 800, 800, 560, 80],
  ]);

  await request('SetCurrentProgramScene', { sceneName: 'OBS Auction' });
  await request('RemoveScene', { sceneName: stagingScene });

  const sceneList = await request('GetSceneList');
  const finalScenes = sceneList.scenes.filter((scene) => scene.sceneName !== stagingScene);
  const summary = [];
  for (const scene of finalScenes) {
    const items = await request('GetSceneItemList', { sceneName: scene.sceneName });
    summary.push({ name: scene.sceneName, sources: items.sceneItems.map((item) => item.sourceName) });
  }
  console.log(JSON.stringify({ current: sceneList.currentProgramSceneName, scenes: summary }, null, 2));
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
    rebuild()
      .then(() => socket.close())
      .catch((error) => {
        console.error('OBS rebuild failed:', error instanceof Error ? error.message : error);
        console.error('The pre-rebuild scene backup was retained in the temp folder.');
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
