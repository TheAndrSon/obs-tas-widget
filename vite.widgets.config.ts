import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const widgetsRoot = `${root}widgets`;

const input = Object.fromEntries(
  readdirSync(widgetsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(`${widgetsRoot}/${entry.name}/index.html`))
    .map((entry) => [entry.name, `${widgetsRoot}/${entry.name}/index.html`]),
);

export default defineConfig({
  root: widgetsRoot,
  base: '/widgets/',
  build: {
    outDir: `${root}apps/server/public/widgets`,
    emptyOutDir: true,
    rollupOptions: { input },
  },
});
