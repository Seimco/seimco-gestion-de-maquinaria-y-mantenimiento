// Builds the Vercel Build Output API structure (.vercel/output):
//  - static/            -> Vite frontend (dist/)
//  - functions/api.func -> Express API (server.ts) bundled with esbuild
// Run after `vite build`.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, '.vercel', 'output');
const funcDir = path.join(out, 'functions', 'api.func');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(funcDir, { recursive: true });

// 1. Static frontend
fs.cpSync(path.join(root, 'dist'), path.join(out, 'static'), { recursive: true });

// 2. Serverless API function
await build({
  entryPoints: [path.join(root, 'server.ts')],
  outfile: path.join(funcDir, 'index.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  // vite is only used in local dev; pg-native is an optional pg dependency.
  external: ['vite', 'pg-native'],
  define: { 'process.env.NODE_ENV': '"production"' },
  banner: {
    js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);",
  },
  logLevel: 'info',
});

fs.writeFileSync(
  path.join(funcDir, '.vc-config.json'),
  JSON.stringify(
    {
      runtime: 'nodejs22.x',
      handler: 'index.mjs',
      launcherType: 'Nodejs',
      shouldAddHelpers: false,
      maxDuration: 30,
      // Run next to the Supabase database (ap-southeast-2, Sydney): each query stays local
      regions: ['syd1'],
    },
    null,
    2,
  ),
);
fs.writeFileSync(path.join(funcDir, 'package.json'), JSON.stringify({ type: 'module' }));

// 3. Routing: /api/* -> function, static files, SPA fallback
fs.writeFileSync(
  path.join(out, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '^/api/(.*)$', dest: '/api' },
        // Hashed build files never change: let browsers keep them for a year
        {
          src: '^/assets/(.*)$',
          headers: { 'cache-control': 'public, max-age=31536000, immutable' },
          continue: true,
        },
        { handle: 'filesystem' },
        // A build file that no longer exists is a 404, never the app's HTML page
        { src: '^/assets/(.*)$', status: 404 },
        { src: '/(.*)', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
);

console.log('Vercel output ready at .vercel/output');
