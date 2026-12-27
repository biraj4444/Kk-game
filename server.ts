import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const PROJECT_ROOT = path.resolve(__dirname, fs.existsSync(path.join(__dirname, 'src')) ? '.' : '..');
const SRC_ROOT = path.resolve(PROJECT_ROOT, 'src');
const ALLOWED_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.json', '.css', '.md', '.txt']);
const PROTECTED_DELETE = new Set(['src/main.tsx', 'src/App.tsx', 'src/index.css']);
const MAX_FILE_BYTES = 512 * 1024;

interface FileEntry {
  path: string;
  name: string;
  folder: string;
  size: number;
  ext: string;
  protectedDelete: boolean;
}

function normalizeAndConfine(relPath: string): { abs: string; rel: string } | null {
  if (typeof relPath !== 'string' || !relPath.trim()) return null;
  if (relPath.includes('\0') || relPath.startsWith('/') || relPath.startsWith('\\')) return null;

  const cleaned = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned.startsWith('src/')) return null;
  if (cleaned.split('/').some((seg) => seg === '..' || seg === '' || seg.startsWith('.'))) {
    return null;
  }

  const abs = path.resolve(PROJECT_ROOT, cleaned);
  if (!abs.startsWith(SRC_ROOT + path.sep)) return null;

  const ext = path.extname(abs).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) return null;

  return { abs, rel: cleaned };
}

function collectFiles(dirAbs: string, out: FileEntry[]) {
  if (!fs.existsSync(dirAbs)) return;
  const entries = fs.readdirSync(dirAbs, { withFileTypes: true });
  for (const ent of entries) {
    if (ent.name.startsWith('.')) continue;
    const full = path.join(dirAbs, ent.name);
    if (ent.isDirectory()) {
      collectFiles(full, out);
      continue;
    }
    const ext = path.extname(ent.name).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) continue;
    const stat = fs.statSync(full);
    const rel = path.relative(PROJECT_ROOT, full).replace(/\\/g, '/');
    const folder = path.dirname(rel).replace(/\\/g, '/');
    out.push({
      path: rel,
      name: ent.name,
      folder,
      size: stat.size,
      ext,
      protectedDelete: PROTECTED_DELETE.has(rel),
    });
  }
}

function checkSameOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // non-CORS local fetch
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (!host) return true;
  try {
    const parsed = new URL(origin);
    return parsed.host === host;
  } catch {
    return false;
  }
}

async function start() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Studio Workspace File API — strictly confined to src/ editable code structure
  app.get('/api/studio/tree', (_req: Request, res: Response) => {
    try {
      const files: FileEntry[] = [];
      collectFiles(SRC_ROOT, files);
      files.sort((a, b) => a.path.localeCompare(b.path));
      res.json({ ok: true, files, root: 'src/' });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to list files.' });
    }
  });

  app.get('/api/studio/file', (req: Request, res: Response) => {
    const relPath = String(req.query.path ?? '');
    const target = normalizeAndConfine(relPath);
    if (!target) {
      res.status(400).json({ ok: false, error: 'Invalid or disallowed file path (must stay inside src/).' });
      return;
    }
    try {
      if (!fs.existsSync(target.abs) || !fs.statSync(target.abs).isFile()) {
        res.status(404).json({ ok: false, error: 'File not found.' });
        return;
      }
      const stat = fs.statSync(target.abs);
      if (stat.size > MAX_FILE_BYTES) {
        res.status(413).json({ ok: false, error: 'File exceeds 512 KB editor limit.' });
        return;
      }
      const content = fs.readFileSync(target.abs, 'utf8');
      res.json({ ok: true, path: target.rel, content, size: stat.size });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to read file.' });
    }
  });

  app.put('/api/studio/file', (req: Request, res: Response) => {
    if (!checkSameOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin file write rejected.' });
      return;
    }
    const { path: relPath, content } = (req.body ?? {}) as { path?: string; content?: unknown };
    if (typeof relPath !== 'string' || typeof content !== 'string') {
      res.status(400).json({ ok: false, error: 'Expected string path and content.' });
      return;
    }
    if (Buffer.byteLength(content, 'utf8') > MAX_FILE_BYTES) {
      res.status(413).json({ ok: false, error: 'Content exceeds 512 KB editor limit.' });
      return;
    }
    const target = normalizeAndConfine(relPath);
    if (!target) {
      res.status(400).json({ ok: false, error: 'Disallowed file path (only safe code files inside src/ are editable).' });
      return;
    }
    try {
      const parentDir = path.dirname(target.abs);
      if (!parentDir.startsWith(SRC_ROOT)) {
        res.status(400).json({ ok: false, error: 'Invalid directory target.' });
        return;
      }
      fs.mkdirSync(parentDir, { recursive: true });
      fs.writeFileSync(target.abs, content, 'utf8');
      res.json({ ok: true, path: target.rel, size: Buffer.byteLength(content, 'utf8') });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Filesystem is read-only or write failed.',
      });
    }
  });

  app.delete('/api/studio/file', (req: Request, res: Response) => {
    if (!checkSameOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin delete rejected.' });
      return;
    }
    const relPath = String(req.query.path ?? '');
    const target = normalizeAndConfine(relPath);
    if (!target) {
      res.status(400).json({ ok: false, error: 'Invalid or disallowed file path.' });
      return;
    }
    if (PROTECTED_DELETE.has(target.rel)) {
      res.status(403).json({ ok: false, error: 'Core bootstrap file cannot be deleted (you can still edit it).' });
      return;
    }
    try {
      if (!fs.existsSync(target.abs)) {
        res.status(404).json({ ok: false, error: 'File not found.' });
        return;
      }
      fs.unlinkSync(target.abs);
      res.json({ ok: true, path: target.rel });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Delete failed.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(PROJECT_ROOT, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hidden Underworld server running on http://0.0.0.0:${PORT}`);
  });
}

void start();
