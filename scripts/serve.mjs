/**
 * A small static file server for local development (research R18).
 *
 * Browsers refuse to load ES modules and module workers from `file://` URLs, so the tutorial
 * has to be served over HTTP. This server uses only `node:http` and `node:fs`, so the project
 * needs no extra dependency for it.
 *
 * Usage: `npm run serve` serves `site/` at http://localhost:8080. Set `PORT` to change the port.
 */

import http from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The folder that gets deployed: `<repository>/site`. */
const DEFAULT_ROOT = fileURLToPath(new URL("../site/", import.meta.url));

/** Content-Type for each file extension the site uses. Anything else is sent as plain bytes. */
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".md": "text/markdown; charset=utf-8",
  // The data files are gzip-compressed on purpose and the page decompresses them itself with
  // DecompressionStream. They must arrive as the stored bytes, so they get no Content-Encoding
  // header (which would make the browser decompress them before the page sees them).
  ".gz": "application/octet-stream",
};

/**
 * Maps a request URL to a file inside `root`.
 *
 * Path traversal is blocked: the decoded path is resolved against `root`, and any result that
 * lands outside `root` (for example through `..` or an encoded `%2f`) is refused.
 *
 * @param {string} root      absolute path of the served folder
 * @param {string} requestUrl the raw URL from the request line, e.g. "/js/main.js?x=1"
 * @returns {string | null}  absolute file path inside `root`, or null if the URL is refused
 */
export function resolveRequestPath(root, requestUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(requestUrl, "http://localhost").pathname);
  } catch {
    return null; // malformed percent-encoding
  }
  if (pathname.includes("\0")) return null;
  if (pathname.endsWith("/")) pathname += "index.html";

  const rootPath = path.resolve(root);
  const filePath = path.resolve(rootPath, "." + pathname);
  return filePath.startsWith(rootPath + path.sep) ? filePath : null;
}

/**
 * Answers one HTTP request with a file from `root`, or with 404/405.
 * @param {string} root
 * @param {http.IncomingMessage} request
 * @param {http.ServerResponse} response
 */
async function handleRequest(root, request, response) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD", "Content-Type": "text/plain; charset=utf-8" });
    response.end("Method not allowed\n");
    return;
  }

  const filePath = resolveRequestPath(root, request.url);
  const info = filePath ? await stat(filePath).catch(() => null) : null;
  if (!info || !info.isFile()) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found\n");
    return;
  }

  response.writeHead(200, {
    "Content-Type": MIME_TYPES[path.extname(filePath).toLowerCase()] ?? "application/octet-stream",
    "Content-Length": info.size,
    // Always revalidate, so an edited file shows up on the next reload during development.
    "Cache-Control": "no-cache",
  });
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  createReadStream(filePath)
    .on("error", () => response.destroy())
    .pipe(response);
}

/**
 * Starts the server and returns it. It is already listening, or about to be: wait for the
 * `listening` event before reading `server.address()`.
 *
 * @param {{root?: string, port?: number, host?: string}} [options]
 *   root: folder to serve (default `site/`); port: TCP port, 0 picks a free one (default 8080);
 *   host: interface to listen on (default "localhost", so the server is not reachable from
 *   other machines)
 * @returns {http.Server}
 */
export function startServer({ root = DEFAULT_ROOT, port = 8080, host = "localhost" } = {}) {
  const server = http.createServer((request, response) => {
    handleRequest(root, request, response).catch(() => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
  server.listen(port, host);
  return server;
}

// Start the server only when this file is run directly (`node scripts/serve.mjs`), not when a
// test imports it.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8080);
  const server = startServer({ port });
  server.on("listening", () => {
    console.log(`Serving ${DEFAULT_ROOT} at http://localhost:${port}/ (Ctrl+C to stop)`);
  });
}
