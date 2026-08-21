'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const STATIC_ROOT = path.resolve(__dirname, 'static');
const DEREDITOR_CORE = require.resolve('@pkistudio/dereditor');
const DEREDITOR_VIEWER = require.resolve('@pkistudio/dereditor/viewer');
const DEREDITOR_ICON = require.resolve('@pkistudio/dereditor/dereditor.ico');
const PKISTUDIO_ICON = require.resolve('@pkistudio/dereditor/pkistudio.ico');
const LOCAL_HOST = '127.0.0.1';

const MIME_TYPES = Object.freeze({
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
});

function createServer() {
  return http.createServer((request, response) => {
    if (!['GET', 'HEAD'].includes(request.method)) {
      sendText(response, 405, 'Method not allowed');
      return;
    }

    let pathname;
    try {
      pathname = new URL(request.url, 'http://127.0.0.1').pathname;
    } catch (_error) {
      sendText(response, 400, 'Bad request');
      return;
    }

    let filePath;
    try {
      filePath = resolvePublicPath(pathname);
    } catch (_error) {
      sendText(response, 400, 'Bad request');
      return;
    }
    if (!filePath) {
      sendText(response, 404, 'Not found');
      return;
    }

    fs.stat(filePath, (error, stats) => {
      if (error || !stats.isFile()) {
        sendText(response, 404, 'Not found');
        return;
      }
      response.writeHead(200, securityHeaders({
        'Content-Type': MIME_TYPES[path.extname(filePath)] || 'application/octet-stream',
        'Content-Length': stats.size,
        'Cache-Control': 'no-store'
      }));
      if (request.method === 'HEAD') response.end();
      else fs.createReadStream(filePath).pipe(response);
    });
  });
}

function resolvePublicPath(pathname) {
  if (pathname === '/vendor/dereditor-core.js') return DEREDITOR_CORE;
  if (pathname === '/vendor/dereditor.js') return DEREDITOR_VIEWER;
  if (pathname === '/vendor/dereditor.ico') return DEREDITOR_ICON;
  if (pathname === '/vendor/pkistudio.ico') return PKISTUDIO_ICON;
  const localName = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const candidate = path.resolve(STATIC_ROOT, localName);
  if (candidate !== STATIC_ROOT && !candidate.startsWith(`${STATIC_ROOT}${path.sep}`)) return null;
  return candidate;
}

function sendText(response, status, text) {
  const body = Buffer.from(text);
  response.writeHead(status, securityHeaders({
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length
  }));
  response.end(body);
}

function securityHeaders(headers) {
  return {
    ...headers,
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY'
  };
}

if (require.main === module) {
  const port = parsePort(process.env.ASN1RESOLVER_PORT || '8080');
  createServer().listen(port, LOCAL_HOST, () => {
    process.stdout.write(`ASN.1 Resolver local viewer: http://${LOCAL_HOST}:${port}/\n`);
  });
}

function parsePort(value) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new RangeError('ASN1RESOLVER_PORT must be an integer from 1 to 65535');
  return port;
}

module.exports = Object.freeze({ createServer, LOCAL_HOST });
