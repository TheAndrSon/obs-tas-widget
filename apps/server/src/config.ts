import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const SERVER_ROOT = path.resolve(here, '..');
export const REPO_ROOT = path.resolve(here, '../../..');
export const PUBLIC_DIR = path.join(SERVER_ROOT, 'public');
export const PANEL_DIST = path.join(REPO_ROOT, 'apps/panel/dist');
export const WIDGETS_DIR = path.join(REPO_ROOT, 'widgets');
export const DATA_DIR = process.env.DATA_DIR ?? path.join(REPO_ROOT, 'data');
export const MEDIA_DIR = path.join(DATA_DIR, 'media');

export const PORT = Number(process.env.PORT ?? 4780);
export const HOST = process.env.HOST ?? '127.0.0.1';
export const BASE_URL = process.env.BASE_URL ?? `http://127.0.0.1:${PORT}`;
export const LOCAL_USER_ID = 'local';
