import { serve } from '@hono/node-server';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
const isProd = process.env.NODE_ENV === 'production';

// In production build, dist/server/server/index.js -> dist/client
const staticDir = isProd ? path.resolve(__dirname, '../../client') : undefined;

const { app, libraryManager } = createApp({ staticDir });

// Optionally open a CLI-provided library path, else auto-open last opened library if present
const cliLibPath = process.argv[2];
if (cliLibPath) {
  try {
    libraryManager.openLibrary(cliLibPath, { createIfMissing: true, seedSample: true });
  } catch (err) {
    console.error(`Failed to open library ${cliLibPath}:`, err);
  }
} else {
  libraryManager.autoOpenLast();
}

const server = serve(
  {
    fetch: app.fetch,
    port,
    hostname: host,
  },
  (info) => {
    const active = libraryManager.getActiveInfo();
    console.log(`Sheaf server listening at http://${info.address}:${info.port}`);
    if (active.isOpen) {
      console.log(`Active library: ${active.name} (${active.path})`);
    } else {
      console.log('No library currently open. Open or create a .sheaf SQLite library in the UI.');
    }
  }
);

function shutdown() {
  libraryManager.closeAll();
  server.close();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
