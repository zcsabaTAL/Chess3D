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
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
};

function parseByteRange(
  rangeHeader: string,
  fileSize: number,
): { start: number; end: number } | 'unsatisfiable' | null {
  if (!rangeHeader.startsWith('bytes=')) {
    return null;
  }
  if (fileSize <= 0) {
    return 'unsatisfiable';
  }

  const firstSpec = rangeHeader.slice('bytes='.length).split(',')[0]?.trim() ?? '';
  const match = /^(\d*)-(\d*)$/.exec(firstSpec);
  if (!match) {
    return 'unsatisfiable';
  }

  const [, startStr, endStr] = match;
  if (startStr === '' && endStr === '') {
    return 'unsatisfiable';
  }

  let start: number;
  let end: number;

  if (startStr === '') {
    const suffixLength = Number(endStr);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
      return 'unsatisfiable';
    }
    start = Math.max(0, fileSize - suffixLength);
    end = fileSize - 1;
  } else {
    start = Number(startStr);
    end = endStr === '' ? fileSize - 1 : Math.min(Number(endStr), fileSize - 1);
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      start >= fileSize ||
      end < start
    ) {
      return 'unsatisfiable';
    }
  }

  return { start, end };
}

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
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-cache');

    const rawRange = req.headers.range;
    const rangeHeader = Array.isArray(rawRange) ? rawRange[0] : rawRange;
    const parsedRange =
      typeof rangeHeader === 'string' && rangeHeader.length > 0
        ? parseByteRange(rangeHeader, stat.size)
        : null;

    if (parsedRange === 'unsatisfiable') {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${stat.size}`);
      res.end();
      return;
    }

    let streamOptions: { start: number; end: number } | undefined;
    if (parsedRange) {
      const chunkLength = parsedRange.end - parsedRange.start + 1;
      res.statusCode = 206;
      res.setHeader(
        'Content-Range',
        `bytes ${parsedRange.start}-${parsedRange.end}/${stat.size}`,
      );
      res.setHeader('Content-Length', String(chunkLength));
      streamOptions = parsedRange;
    } else {
      res.statusCode = 200;
      res.setHeader('Content-Length', String(stat.size));
    }

    if (method === 'HEAD') {
      res.end();
      return;
    }

    const stream = streamOptions
      ? fs.createReadStream(realCandidate, streamOptions)
      : fs.createReadStream(realCandidate);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end('Internal Server Error');
      } else {
        res.destroy();
      }
    });
    res.on('close', () => {
      if (!stream.destroyed) {
        stream.destroy();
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
      const excludedTopLevelDirs = new Set([
        'models_raw',
        'models_procedural_backup',
      ]);
      const excludedSubPaths = new Set(['concepts/clean']);

      if (fs.existsSync(srcAssets)) {
        fs.mkdirSync(destAssets, { recursive: true });
        fs.cpSync(srcAssets, destAssets, {
          recursive: true,
          filter(src) {
            if (path.basename(src) === '.DS_Store') {
              return false;
            }
            const rel = path.relative(srcAssets, src);
            if (!rel) {
              return true;
            }
            const posixRel = rel.split(path.sep).join('/');
            const topDir = posixRel.split('/')[0];
            if (excludedTopLevelDirs.has(topDir)) {
              return false;
            }
            if (excludedSubPaths.has(posixRel)) {
              return false;
            }
            if (
              (topDir === 'textures' || topDir === 'concepts') &&
              path.extname(posixRel).toLowerCase() === '.png'
            ) {
              return false;
            }
            return true;
          },
        });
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
    sourcemap: false,
  },
});
