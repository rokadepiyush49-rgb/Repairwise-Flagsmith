#!/usr/bin/env node
// RepairWise web server: serves the role-play app and forwards only the
// Flagsmith SDK endpoints (flags, identities, events) to the self-hosted
// Flagsmith. One origin means one URL to share with participants, and the
// Flagsmith admin API is never reachable through it.
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { ROOT, readEnvFile } from './scripts/lib/flagsmith-api.mjs';

const fileEnv = readEnvFile('.env');
const setting = (key, fallback) => process.env[key] ?? fileEnv[key] ?? fallback;

const FLAGSMITH_URL = setting('FLAGSMITH_URL', 'http://localhost:8000').replace(/\/$/, '');
const ENVIRONMENT_KEY = setting('FLAGSMITH_ENVIRONMENT_KEY');
const PORT = Number(setting('PORT', 3000));
const HOST = setting('HOST', '127.0.0.1');
if (!ENVIRONMENT_KEY) {
  console.error('FLAGSMITH_ENVIRONMENT_KEY is not set. Run `npm run setup` first.');
  process.exit(1);
}

const PUBLIC = resolve(ROOT, 'public');
const STATIC = {
  // The SDK's ESM build has no imports, so the browser can load it as-is.
  '/vendor/flagsmith.mjs': resolve(ROOT, 'node_modules/@flagsmith/flagsmith/index.mjs'),
};
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

// SDK traffic only: flag evaluation, identity evaluation, experiment events.
const PROXY = /^\/api\/v1\/(flags\/|identities\/|events\/?$)/;
const FORWARD_HEADERS = ['content-type', 'accept', 'x-environment-key', 'flagsmith-sdk-user-agent'];
const MAX_BODY = 2 * 1024 * 1024;

const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, ...securityHeaders });
  res.end(body);
}

async function proxy(req, res, url) {
  if (!['GET', 'POST'].includes(req.method)) return send(res, 405, 'Method not allowed');
  const headers = {};
  for (const h of FORWARD_HEADERS) if (req.headers[h]) headers[h] = req.headers[h];

  let body;
  if (req.method === 'POST') {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) return send(res, 413, 'Request body too large');
      chunks.push(chunk);
    }
    body = Buffer.concat(chunks);
  }

  try {
    const upstream = await fetch(`${FLAGSMITH_URL}${url.pathname}${url.search}`, {
      method: req.method,
      headers,
      body,
    });
    res.writeHead(upstream.status, {
      'Content-Type': upstream.headers.get('content-type') ?? 'application/json',
      'Cache-Control': 'no-store',
      ...securityHeaders,
    });
    if (upstream.body) Readable.fromWeb(upstream.body).pipe(res);
    else res.end();
  } catch (err) {
    console.error(`Flagsmith unreachable at ${FLAGSMITH_URL}: ${err.message}`);
    send(res, 502, JSON.stringify({ error: 'Flagsmith is unreachable' }), TYPES['.json']);
  }
}

async function serveFile(res, file) {
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': 'no-cache',
      ...securityHeaders,
    });
    createReadStream(file).pipe(res);
  } catch {
    send(res, 404, 'Not found');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (PROXY.test(url.pathname)) return proxy(req, res, url);
  if (url.pathname.startsWith('/api/')) return send(res, 404, 'Not found');
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');

  // Runtime config for the browser: only the public, client-side environment key.
  if (url.pathname === '/app-config.json') {
    return send(res, 200, JSON.stringify({ environmentID: ENVIRONMENT_KEY }), TYPES['.json']);
  }
  if (STATIC[url.pathname]) return serveFile(res, STATIC[url.pathname]);

  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = normalize(join(PUBLIC, decodeURIComponent(path)));
  if (!file.startsWith(PUBLIC + sep)) return send(res, 403, 'Forbidden');
  return serveFile(res, file);
});

server.listen(PORT, HOST, () => {
  console.log(`RepairWise on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(`Flagsmith SDK calls forwarded to ${FLAGSMITH_URL}`);
});
