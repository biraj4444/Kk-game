import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const STUDIO_VIRTUAL_ID = 'virtual:studio-snapshot';
const RESOLVED_STUDIO_VIRTUAL_ID = '\0' + STUDIO_VIRTUAL_ID;
const STUDIO_ALLOWED_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.json', '.css', '.md', '.txt']);
const STUDIO_MAX_BYTES = 512 * 1024;
const STUDIO_PROTECTED = new Set(['src/main.tsx', 'src/App.tsx', 'src/index.css']);

function collectStudioSnapshot(dirAbs: string, projectRoot: string, out: Record<string, { content: string; size: number; folder: string; name: string; ext: string; protectedDelete: boolean }>) {
  if (!fs.existsSync(dirAbs)) return;
  for (const ent of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    if (ent.name.startsWith('.')) continue;
    const full = path.join(dirAbs, ent.name);
    if (ent.isDirectory()) {
      collectStudioSnapshot(full, projectRoot, out);
      continue;
    }
    const ext = path.extname(ent.name).toLowerCase();
    if (!STUDIO_ALLOWED_EXT.has(ext)) continue;
    const stat = fs.statSync(full);
    if (stat.size > STUDIO_MAX_BYTES) continue;
    const rel = path.relative(projectRoot, full).replace(/\\/g, '/');
    out[rel] = {
      content: fs.readFileSync(full, 'utf8'),
      size: stat.size,
      folder: path.dirname(rel).replace(/\\/g, '/'),
      name: ent.name,
      ext,
      protectedDelete: STUDIO_PROTECTED.has(rel),
    };
  }
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'studio-snapshot-fallback',
        resolveId(id: string) {
          if (id === STUDIO_VIRTUAL_ID) return RESOLVED_STUDIO_VIRTUAL_ID;
          return null;
        },
        load(id: string) {
          if (id !== RESOLVED_STUDIO_VIRTUAL_ID) return null;
          const srcRoot = path.resolve(__dirname, 'src');
          const snapshot: Record<string, { content: string; size: number; folder: string; name: string; ext: string; protectedDelete: boolean }> = {};
          collectStudioSnapshot(srcRoot, __dirname, snapshot);
          return `export const STUDIO_SNAPSHOT = ${JSON.stringify(snapshot)};`;
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
