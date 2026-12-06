import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';

const args = process.argv.slice(2);
const confirmed = args.includes('--confirm');
const urls = args.filter((arg) => arg !== '--confirm');
const sceneName = args.find((arg) => arg.startsWith('--scene='))?.slice('--scene='.length) ?? 'OBS TEST';
const urlsOnly = urls.filter((arg) => !arg.startsWith('--scene='));

if (!confirmed || urlsOnly.length !== 7) {
  console.error(
    'usage: node scripts/obs-test-scene.mjs --confirm <timer-url> <price-url> <goal-url> <prize-bar-url> <prize-roulette-url> <queue-url> <auction-wheel-url> [--scene=OBS TEST]',
  );
  process.exit(1);
}

const [timerUrl, priceUrl, goalUrl, prizeBarUrl, prizeRouletteUrl, queueUrl, auctionWheelUrl] = urlsOnly;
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

async function saveBackup(collection, sceneList, inputList) {
  const scenes = [];
  for (const scene of sceneList.scenes) {
    const items = await request('GetSceneItemList', { sceneName: scene.sceneName });
    scenes.push({ sceneName: scene.sceneName, sceneUuid: scene.sceneUuid, items: items.sceneItems });
  }
  const inputs = [];
  for (const input of inputList.inputs) {
    try {
      const info = await request('GetInputSettings', { inputName: input.inputName });
      inputs.push({ ...input, inputKind: info.inputKind, inputSettings: info.inputSettings });
    } catch (error) {
      inputs.push({ ...input, backupError: error instanceof Error ? error.message : String(error) });
    }
  }
  const directory = path.join(process.env.TEMP ?? '.', 'opencode');
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, `obs-scenes-before-test-scene-${Date.now()}.json`);
  fs.writeFileSync(
    file,
    JSON.stringify(
      {
        savedAt: new Date().toISOString(),
        sceneCollection: collection,
        currentProgramSceneName: sceneList.currentProgramSceneName,
        scenes,
        inputs,
      },
      null,
      2,
    ),
    'utf8',
  );
  return file;
}

async function ensureSource(scene, sourceName, url, width, height, x, y, scale = 1) {
  const settings = { url, width, height, shutdown: false, reroute_audio: false };
  const inputs = await request('GetInputList');
  const existing = inputs.inputs.find((input) => input.inputName === sourceName);
  if (existing) {
    if (existing.inputKind !== 'browser_source') {
      throw new Error(`Источник «${sourceName}» уже существует и не является Browser Source.`);
    }
    await request('SetInputSettings', { inputName: sourceName, inputSettings: settings, overlay: true });
  } else {
    await request('CreateInput', {
      sceneName: scene,
      inputName: sourceName,
      inputKind: 'browser_source',
      inputSettings: settings,
      sceneItemEnabled: true,
    });
  }

  let sceneItemId;
  try {
    ({ sceneItemId } = await request('GetSceneItemId', { sceneName: scene, sourceName }));
  } catch {
    ({ sceneItemId } = await request('CreateSceneItem', {
      sceneName: scene,
      sourceName,
      sceneItemEnabled: true,
    }));
  }
  await request('SetSceneItemTransform', {
    sceneName: scene,
    sceneItemId,
    sceneItemTransform: {
      positionX: x,
      positionY: y,
      alignment: 5,
      scaleX: scale,
      scaleY: scale,
    },
  });
}

async function run() {
  const [collections, scenes, inputs] = await Promise.all([
    request('GetSceneCollectionList'),
    request('GetSceneList'),
    request('GetInputList'),
  ]);
  const backup = await saveBackup(collections.currentSceneCollectionName, scenes, inputs);
  console.log(`Backup saved: ${backup}`);
  console.log(`Collection: ${collections.currentSceneCollectionName}`);
  console.log(`Removing ${scenes.scenes.length} scenes: ${scenes.scenes.map((scene) => scene.sceneName).join(', ')}`);

  const staging = `__OBS_TEST_REBUILD_${Date.now()}__`;
  await request('CreateScene', { sceneName: staging });
  await request('SetCurrentProgramScene', { sceneName: staging });

  for (const scene of scenes.scenes) {
    const items = await request('GetSceneItemList', { sceneName: scene.sceneName });
    for (const item of items.sceneItems) {
      await request('RemoveSceneItem', { sceneName: scene.sceneName, sceneItemId: item.sceneItemId });
    }
  }
  for (const scene of scenes.scenes) {
    await request('RemoveScene', { sceneName: scene.sceneName });
  }

  await request('CreateScene', { sceneName });
  const version = String(Date.now());
  const sources = [
    ['Test Timer', withQuery(timerUrl, { v: version }), 1920, 1080, 0, 0, 0.5],
    ['Test Price', withQuery(priceUrl, { v: version }), 640, 220, 0, 570, 1],
    ['Test Goal', withQuery(goalUrl, { v: version }), 960, 260, 0, 810, 1],
    ['Test Prize Bar', withQuery(prizeBarUrl, { v: version }), 960, 220, 960, 0, 1],
    ['Test Prize Roulette', withQuery(prizeRouletteUrl, { always: '1', v: version }), 800, 800, 960, 240, 0.5],
    ['Test Queue', withQuery(queueUrl, { v: version }), 600, 266, 1400, 240, 0.5],
    ['Test Auction Wheel', withQuery(auctionWheelUrl, { always: '1', v: version }), 800, 800, 1400, 560, 0.5],
  ];

  for (const source of sources) {
    await ensureSource(sceneName, ...source);
  }

  await request('SetCurrentProgramScene', { sceneName });
  await request('RemoveScene', { sceneName: staging });

  // Give OBS a moment to apply source URLs and transforms, then capture the test scene.
  await new Promise((resolve) => setTimeout(resolve, 6000));
  let screenshot = null;
  try {
    screenshot = path.join(process.env.TEMP ?? '.', 'opencode', 'obs-test-scene.png');
    await request('SaveSourceScreenshot', {
      sourceName: sceneName,
      imageFormat: 'png',
      imageFilePath: screenshot,
      width: 1920,
      height: 1080,
    });
  } catch (error) {
    screenshot = `skip: ${error instanceof Error ? error.message : String(error)}`;
  }

  const finalList = await request('GetSceneList');
  const finalScenes = finalList.scenes.filter((scene) => scene.sceneName !== staging);
  const summary = [];
  for (const scene of finalScenes) {
    const items = await request('GetSceneItemList', { sceneName: scene.sceneName });
    summary.push({
      name: scene.sceneName,
      sources: items.sceneItems.map((item) => item.sourceName),
    });
  }
  console.log(JSON.stringify({ current: finalList.currentProgramSceneName, scenes: summary, screenshot }, null, 2));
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
        console.error('OBS test scene failed:', error instanceof Error ? error.message : error);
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
