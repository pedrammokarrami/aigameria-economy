import http from 'node:http';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEconomy } from './economy.js';
import { complete } from './agents/llm.js';

/**
 * AIGAMERIA Economy — its own server.
 *
 * Zero dependencies. Serves the economy page from site/economy/ at /economy/ and
 * its event-sourced ledger API under /api/economy/ on the same origin.
 *
 * Environment:
 *   PORT                  listen port (default 8080, on 0.0.0.0)
 *   DATA_DIR              durable data folder (default ./data)
 *   ECONOMY_USERS_API     users API that verifies an account session
 *   ECONOMY_SERVICE_KEY   service key for verified earning routes
 *   ECONOMY_WALLET_URL    watch-only wallet/prices service (optional)
 *   ECONOMY_MODEL_BASE_URL + ECONOMY_MODEL (+ ECONOMY_MODEL_API_KEY)
 *                         an OpenAI-compatible model provider (optional)
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(here, '..');
const economyDir = path.join(appRoot, 'site', 'economy');
const port = Number(process.env.PORT || 8080);
const dataDir = path.resolve(process.env.DATA_DIR || path.join(appRoot, 'data'));

const modelBaseUrl = String(process.env.ECONOMY_MODEL_BASE_URL || '').trim();
const modelName = String(process.env.ECONOMY_MODEL || '').trim();
const modelProvider = modelBaseUrl && modelName
  ? () => ({ baseUrl: modelBaseUrl, model: modelName, apiKey: String(process.env.ECONOMY_MODEL_API_KEY || '') })
  : null;

const economy = createEconomy({
  dataDir,
  usersApi: process.env.ECONOMY_USERS_API || 'http://127.0.0.1:8090',
  serviceKey: process.env.ECONOMY_SERVICE_KEY || '',
  walletUrl: process.env.ECONOMY_WALLET_URL || '',
  provider: modelProvider,
  aiComplete: complete,
});

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function safeJoin(dir, relative) {
  const target = path.resolve(dir, relative);
  if (target !== dir && !target.startsWith(`${dir}${path.sep}`)) return null;
  return target;
}

async function sendStaticFile(res, target) {
  const body = await fsp.readFile(target);
  res.writeHead(200, {
    'content-type': MIME[path.extname(target)] || 'application/octet-stream',
    'cache-control': 'no-cache',
  });
  res.end(body);
}

function send(res, status, body) {
  if (body === undefined || body === null) {
    res.writeHead(status);
    res.end();
    return;
  }
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'cache-control': 'no-store',
  });
  res.end(text);
}

function readBody(req, limit = 1_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('The request body is too large.'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        reject(Object.assign(new Error('The request body is not JSON.'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

async function servePage(res, pathname) {
  const relative = pathname.replace(/^\/+/, '').replace(/^economy\/?/, '') || 'index.html';
  const target = safeJoin(economyDir, relative);
  try {
    if (!target) throw new Error('forbidden');
    await sendStaticFile(res, target);
  } catch {
    await sendStaticFile(res, path.join(economyDir, 'index.html'));
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const method = req.method || 'GET';
  const pathname = url.pathname;
  try {
    if (pathname === '/api/health') {
      send(res, 200, {
        status: 'ok',
        service: 'aigameria-economy',
        uptimeSeconds: Math.round(process.uptime()),
        storage: 'append-only hash-chained JSONL with a durable state per identity',
      });
      return;
    }
    if (pathname.startsWith('/api/economy/')) {
      const body = method === 'GET' || method === 'DELETE' ? {} : await readBody(req);
      const answer = await economy.handle(method, pathname, url.searchParams, body, req.headers);
      send(res, answer.status, answer.body);
      return;
    }
    if (pathname === '/' || pathname === '') {
      res.writeHead(302, { location: '/economy/' });
      res.end();
      return;
    }
    if (pathname === '/economy' || pathname.startsWith('/economy/')) {
      await servePage(res, pathname);
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  } catch (error) {
    if (res.headersSent) {
      res.end();
      return;
    }
    if (String(error && error.message).includes('JSON')) {
      send(res, error.status || 400, { error: error.message });
      return;
    }
    send(res, error.status || 500, { error: (error && error.message) || 'Server error' });
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log(`AIGAMERIA Economy listening on http://0.0.0.0:${port}/economy/`);
  console.log(`Data directory: ${dataDir}`);
});
