import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseManifest, type WidgetManifest } from '@obs-widgets/core';

export async function loadManifests(widgetsDir: string): Promise<Map<string, WidgetManifest>> {
  const manifests = new Map<string, WidgetManifest>();
  let entries;
  try {
    entries = await readdir(widgetsDir, { withFileTypes: true });
  } catch {
    return manifests;
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === 'shared') continue;
    const file = path.join(widgetsDir, entry.name, 'widget.json');
    try {
      const raw = await readFile(file, 'utf8');
      const manifest = parseManifest(JSON.parse(raw));
      manifests.set(manifest.id, manifest);
    } catch (error) {
      console.warn(`[manifest] пропущен ${file}:`, error instanceof Error ? error.message : error);
    }
  }
  return manifests;
}
