/**
 * Browser loader for the bundled data (contracts/data-formats.md "Loader API").
 *
 * Downloads the gzip files, decompresses them with the browser's built-in DecompressionStream
 * and hands the bytes to the shared decoders in decode.js. Every failure becomes an Error with a
 * message a reader can understand.
 */

import { decodeDataset, decodePretrained } from "./decode.js";

/** One shared manifest request per base URL, so the dataset and the weights reuse it. */
const manifestRequests = new Map();
/** One shared load per base URL: every caller gets the same dataset and the same network. */
const datasetLoads = new Map();
const pretrainedLoads = new Map();

/**
 * Runs `load` once per base URL and shares its promise; a failed load is forgotten, so a later
 * call can try again.
 * @param {Map<string, Promise<any>>} loads
 * @param {string} baseUrl
 * @param {() => Promise<any>} load
 * @returns {Promise<any>}
 */
function loadOnce(loads, baseUrl, load) {
  if (!loads.has(baseUrl)) {
    const request = load();
    request.catch(() => loads.delete(baseUrl));
    loads.set(baseUrl, request);
  }
  return loads.get(baseUrl);
}

/**
 * Downloads one file.
 * @param {string} url
 * @returns {Promise<Response>}
 */
async function download(url) {
  let response;
  try {
    response = await fetch(url);
  } catch {
    throw new Error(
      `Could not download ${url}. Check your internet connection and reload the page.`,
    );
  }
  if (!response.ok) throw new Error(`Could not download ${url} (HTTP status ${response.status}).`);
  return response;
}

/**
 * Downloads a gzip file and returns its decompressed bytes.
 * @param {string} url
 * @returns {Promise<Uint8Array>}
 */
async function downloadGzip(url) {
  const response = await download(url);
  try {
    const decompressed = response.body.pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(decompressed).arrayBuffer());
  } catch {
    throw new Error(`The file ${url} is damaged and could not be decompressed. Reload the page.`);
  }
}

/**
 * Downloads and parses manifest.json (once per base URL).
 * @param {string} baseUrl
 * @returns {Promise<object>}
 */
function loadManifest(baseUrl) {
  if (!manifestRequests.has(baseUrl)) {
    const request = download(`${baseUrl}manifest.json`).then((response) => response.json());
    // Forget a failed request, so a later call can try again.
    request.catch(() => manifestRequests.delete(baseUrl));
    manifestRequests.set(baseUrl, request);
  }
  return manifestRequests.get(baseUrl);
}

/**
 * Fetches and decompresses the bundled MNIST subset, once per base URL: later calls return the
 * same Dataset object, which the whole page shares.
 * @param {string} [baseUrl]  folder of the data files, ending in "/"
 * @returns {Promise<object>}  a Dataset (see decode.js decodeDataset)
 */
export function loadDataset(baseUrl = "data/") {
  return loadOnce(datasetLoads, baseUrl, () => fetchDataset(baseUrl));
}

/**
 * Fetches and decompresses the ready-trained network, once per base URL: later calls return the
 * same Network object, which no tool may change (tools that train work on a copy).
 * @param {string} [baseUrl]  folder of the data files, ending in "/"
 * @returns {Promise<object>}  a Network with origin "pretrained"
 */
export function loadPretrained(baseUrl = "data/") {
  return loadOnce(pretrainedLoads, baseUrl, () => fetchPretrained(baseUrl));
}

/** Downloads and decodes the dataset files. */
async function fetchDataset(baseUrl) {
  const manifest = await loadManifest(baseUrl);
  const [trainImages, trainLabels, testImages, testLabels] = await Promise.all([
    downloadGzip(baseUrl + manifest.train.images),
    downloadGzip(baseUrl + manifest.train.labels),
    downloadGzip(baseUrl + manifest.test.images),
    downloadGzip(baseUrl + manifest.test.labels),
  ]);
  return decodeDataset(manifest, { trainImages, trainLabels, testImages, testLabels });
}

/** Downloads and decodes the pretrained weights. */
async function fetchPretrained(baseUrl) {
  const manifest = await loadManifest(baseUrl);
  const bytes = await downloadGzip(baseUrl + manifest.pretrained.file);
  return decodePretrained(manifest, bytes);
}
