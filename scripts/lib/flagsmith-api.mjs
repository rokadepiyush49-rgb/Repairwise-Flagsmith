// Small helper around the Flagsmith Admin (management) API of the local
// self-hosted instance. Used by bootstrap.mjs and experiment.mjs.
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const FLAGSMITH_URL = process.env.FLAGSMITH_URL ?? 'http://localhost:8000';
export const API = `${FLAGSMITH_URL}/api/v1`;

export function readEnvFile(path) {
  const full = resolve(ROOT, path);
  if (!existsSync(full)) return {};
  return Object.fromEntries(
    readFileSync(full, 'utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && l.includes('='))
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
  );
}

export function writeEnvFile(path, values, header = '') {
  const body = Object.entries(values)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  writeFileSync(resolve(ROOT, path), `${header}${body}\n`, { mode: 0o600 });
}

export function loadState() {
  const path = resolve(ROOT, 'flagsmith/.state.json');
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
}

export function saveState(state) {
  writeFileSync(resolve(ROOT, 'flagsmith/.state.json'), JSON.stringify(state, null, 2) + '\n', {
    mode: 0o600,
  });
}

let token;

export async function login() {
  const { FLAGSMITH_ADMIN_EMAIL: email, FLAGSMITH_ADMIN_PASSWORD: password } =
    readEnvFile('flagsmith/.admin.env');
  if (!email || !password) {
    throw new Error('flagsmith/.admin.env is missing FLAGSMITH_ADMIN_EMAIL / FLAGSMITH_ADMIN_PASSWORD');
  }
  const res = await fetch(`${API}/auth/login/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`Login failed: ${res.status} ${await res.text()}`);
  token = (await res.json()).key;
  return token;
}

export async function api(method, path, body) {
  if (!token) await login();
  // Paths are relative to /api/v1 unless they name another API root (e.g. /api/__future__/...).
  const url = path.startsWith('/api/') ? `${FLAGSMITH_URL}${path}` : `${API}${path}`;
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? safeJson(text) : null;
  if (!res.ok) {
    const err = new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 500)}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export const results = (data) => (Array.isArray(data) ? data : (data?.results ?? []));
