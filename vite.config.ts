import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';

const MIME_TYPES: Record<string, string> = {
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

function createAssetsMiddleware(assetsRoot: string) {
  const resolvedRoot = path.resolve(assetsRoot);
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const method = (req.method ?? 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      next();
      return;
    }

    const rawUrl = req.url ?? '';
    const pathname = rawUrl.split('?')[0];
    if (!pathname.startsWith('/assets/')) {
      next();
      return;
    }

    let decodedRel: string;
    try {
      decodedRel = decodeURIComponent(pathname.slice('/assets/'.length));
    } catch {
      res.statusCode = 400;
      res.end('Bad Request');
      return;
    }

    if (decodedRel.includes('\0')) {
      res.statusCode = 400;
      res.end('Bad Request');
      return;
    }

    const candidate = path.resolve(resolvedRoot, decodedRel);
    if (
      candidate !== resolvedRoot &&
      !candidate.startsWith(resolvedRoot + path.sep)
    ) {
      res.statusCode = 403;
      res.end('Forbidden');
      return;
    }

    let realRoot: string;
    let realCandidate: string;
    let stat: fs.Stats;
    try {
      realRoot = fs.realpathSync(resolvedRoot);
      realCandidate = fs.realpathSync(candidate);
      stat = fs.statSync(realCandidate);
    } catch {
      next();
      return;
    }

    if (
      realCandidate !== realRoot &&
      !realCandidate.startsWith(realRoot + path.sep)
    ) {
      res.statusCode = 403;
      res.end('Forbidden');
      return;
    }

    if (!stat.isFile()) {
      next();
      return;
    }

    const ext = path.extname(realCandidate).toLowerCase();
    res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Cache-Control', 'no-cache');

    if (method === 'HEAD') {
      res.statusCode = 200;
      res.end();
      return;
    }

    const stream = fs.createReadStream(realCandidate);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end('Internal Server Error');
      } else {
        res.destroy();
      }
    });
    stream.pipe(res);
  };
}

function rootAssetsPlugin(): Plugin {
  let projectRoot = process.cwd();
  let outDir = 'dist';

  return {
    name: 'chess3d-root-assets',
    configResolved(config) {
      projectRoot = config.root;
      outDir = config.build.outDir;
    },
    configureServer(server) {
      const assetsRoot = path.resolve(projectRoot, 'assets');
      server.middlewares.use(createAssetsMiddleware(assetsRoot));
    },
    configurePreviewServer(server) {
      const assetsRoot = path.resolve(projectRoot, 'assets');
      server.middlewares.use(createAssetsMiddleware(assetsRoot));
    },
    writeBundle() {
      const srcAssets = path.resolve(projectRoot, 'assets');
      const destAssets = path.resolve(projectRoot, outDir, 'assets');
      if (fs.existsSync(srcAssets)) {
        fs.mkdirSync(destAssets, { recursive: true });
        fs.cpSync(srcAssets, destAssets, { recursive: true });
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [rootAssetsPlugin()],
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    assetsDir: 'bundle',
    sourcemap: true,
  },
});
