// Local stand-in for Vercel: serves the site and runs api/parse.js.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import * as parse from './api/parse.js';

const port = Number(process.env.PORT) || 5178;
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

async function handle(req) {
  const url = new URL(req.url, `http://localhost:${port}`);
  if (url.pathname === '/api/parse') {
    const method = parse[req.method];
    if (!method) return new Response('Method not allowed', { status: 405 });
    const body = req.method === 'POST' ? Buffer.concat(await req.toArray()) : undefined;
    return method(new Request(url, { method: req.method, headers: req.headers, body }));
  }
  // Only plain site files in this folder, so .env and node_modules are never served.
  const file = url.pathname === '/' ? '/index.html' : url.pathname;
  if (!/^\/(fonts\/)?[\w-]+\.(html|css|js|svg|woff2)$/.test(file)) return new Response('Not found', { status: 404 });
  const content = await readFile(new URL(`.${file}`, import.meta.url)).catch(() => null);
  if (!content) return new Response('Not found', { status: 404 });
  return new Response(content, {
    headers: { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' },
  });
}

createServer(async (req, res) => {
  const response = await handle(req).catch((error) => {
    console.error(error);
    return new Response('Server error', { status: 500 });
  });
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, '127.0.0.1', () => console.log(`Call sheet on http://localhost:${port}`));
