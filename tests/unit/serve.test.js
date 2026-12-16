// Unit tests for the development server in scripts/serve.mjs (tasks T006/T007, research R18).
//
// The server is started on a free port with a temporary site folder. A file placed *next to*
// that folder plays the role of a private file (like package.json) that must never be served.

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import http from "node:http";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { startServer } from "../../scripts/serve.mjs";

/** Text stored outside the served folder. It must never appear in a response. */
const SECRET = "secret-outside-the-site-folder";

/** Gzip magic bytes followed by arbitrary content; the server must send them unchanged. */
const GZIP_BYTES = Buffer.from([0x1f, 0x8b, 0x08, 0x00, 1, 2, 3, 4, 5]);

let workDir;
let server;

before(async () => {
  workDir = await mkdtemp(path.join(tmpdir(), "nnfd-serve-test-"));
  const root = path.join(workDir, "site");
  await mkdir(path.join(root, "js"), { recursive: true });
  await mkdir(path.join(root, "styles"), { recursive: true });
  await mkdir(path.join(root, "data"), { recursive: true });
  await writeFile(path.join(root, "index.html"), "<!doctype html><title>Test page</title>");
  await writeFile(path.join(root, "js", "main.js"), "export const answer = 42;");
  await writeFile(path.join(root, "styles", "base.css"), "body { margin: 0; }");
  await writeFile(path.join(root, "data", "manifest.json"), '{"formatVersion":1}');
  await writeFile(path.join(root, "data", "train-labels.u8.gz"), GZIP_BYTES);
  await writeFile(path.join(root, "data", "LICENSE-DATA.md"), "# Data license");
  await writeFile(path.join(root, "icon.svg"), "<svg xmlns='http://www.w3.org/2000/svg'/>");
  await writeFile(path.join(workDir, "package.json"), SECRET);

  server = startServer({ root, port: 0 });
  if (!server.listening) await once(server, "listening");
});

after(async () => {
  server.close();
  await rm(workDir, { recursive: true, force: true });
});

/**
 * Sends a GET request with the path exactly as given. Node's http client does not normalize
 * the path, so "/../x" really reaches the server (fetch() would rewrite it to "/x").
 * @param {string} rawPath
 * @returns {Promise<{status: number, headers: object, body: Buffer}>}
 */
function get(rawPath) {
  const { address, port } = server.address();
  return new Promise((resolve, reject) => {
    const request = http.request(
      { host: address, port, path: rawPath, method: "GET", agent: false },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () =>
          resolve({
            status: response.statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks),
          }),
        );
      },
    );
    request.on("error", reject);
    request.end();
  });
}

test("GET / returns index.html as text/html", async () => {
  const response = await get("/");
  assert.equal(response.status, 200);
  assert.match(response.headers["content-type"], /^text\/html\b/);
  assert.equal(response.body.toString(), "<!doctype html><title>Test page</title>");
});

test("each file type gets the correct MIME type", async () => {
  const expected = {
    "/index.html": /^text\/html\b/,
    "/js/main.js": /^text\/javascript\b/,
    "/styles/base.css": /^text\/css\b/,
    "/data/manifest.json": /^application\/json\b/,
    "/data/train-labels.u8.gz": /^application\/octet-stream$/,
    "/data/LICENSE-DATA.md": /^text\/markdown\b/,
    "/icon.svg": /^image\/svg\+xml\b/,
  };
  for (const [requestPath, mimePattern] of Object.entries(expected)) {
    const response = await get(requestPath);
    assert.equal(response.status, 200, `status for ${requestPath}`);
    assert.match(response.headers["content-type"], mimePattern, `MIME type for ${requestPath}`);
  }
});

test(".gz files are sent as raw bytes without a Content-Encoding header", async () => {
  // The page decompresses the data itself with DecompressionStream. A Content-Encoding header
  // would make the browser decompress it first, and the page would then fail to decompress it.
  const response = await get("/data/train-labels.u8.gz");
  assert.equal(response.status, 200);
  assert.equal(response.headers["content-encoding"], undefined);
  assert.deepEqual(response.body, GZIP_BYTES);
});

test("a missing file returns 404", async () => {
  const response = await get("/does-not-exist.html");
  assert.equal(response.status, 404);
});

test("path traversal never returns a file from outside the site folder", async () => {
  const attempts = [
    "/../package.json",
    "/%2e%2e/package.json",
    "/..%2fpackage.json",
    "/%2e%2e%2fpackage.json",
    "/js/../../package.json",
    "/js/..%2f..%2fpackage.json",
    "/..%5cpackage.json",
    "/%00/../package.json",
  ];
  for (const attempt of attempts) {
    const response = await get(attempt);
    assert.notEqual(response.status, 200, `status for ${attempt}`);
    assert.ok(!response.body.toString().includes(SECRET), `body for ${attempt}`);
  }
});
