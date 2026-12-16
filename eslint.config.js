// ESLint flat configuration.
//
// Globals are declared inline instead of through the `globals` package, so linting needs no
// extra dependency (constitution Principle I). Each list holds only the names this project uses.

import js from "@eslint/js";

/** Names available in every JavaScript environment we target (browser, worker and Node). */
const commonGlobals = {
  console: "readonly",
  setTimeout: "readonly",
  clearTimeout: "readonly",
  setInterval: "readonly",
  clearInterval: "readonly",
  queueMicrotask: "readonly",
  structuredClone: "readonly",
  performance: "readonly",
  URL: "readonly",
  TextEncoder: "readonly",
  TextDecoder: "readonly",
  fetch: "readonly",
  Response: "readonly",
  DecompressionStream: "readonly",
  AbortController: "readonly",
};

/** Names provided by the browser page (site code and the code inside Playwright's page.evaluate). */
const browserGlobals = {
  ...commonGlobals,
  window: "readonly",
  document: "readonly",
  navigator: "readonly",
  location: "readonly",
  history: "readonly",
  localStorage: "readonly",
  sessionStorage: "readonly",
  matchMedia: "readonly",
  getComputedStyle: "readonly",
  requestAnimationFrame: "readonly",
  cancelAnimationFrame: "readonly",
  devicePixelRatio: "readonly",
  innerWidth: "readonly",
  innerHeight: "readonly",
  scrollX: "readonly",
  scrollY: "readonly",
  scrollTo: "readonly",
  scrollBy: "readonly",
  CSS: "readonly",
  Worker: "readonly",
  Event: "readonly",
  CustomEvent: "readonly",
  KeyboardEvent: "readonly",
  PointerEvent: "readonly",
  HTMLElement: "readonly",
  HTMLButtonElement: "readonly",
  HTMLCanvasElement: "readonly",
  SVGElement: "readonly",
  Element: "readonly",
  Node: "readonly",
  ImageData: "readonly",
  Path2D: "readonly",
  MutationObserver: "readonly",
  ResizeObserver: "readonly",
  IntersectionObserver: "readonly",
};

/** Names provided inside a module Web Worker. */
const workerGlobals = {
  ...commonGlobals,
  self: "readonly",
  postMessage: "readonly",
  addEventListener: "readonly",
};

/** Names provided by Node.js (scripts and tests). */
const nodeGlobals = {
  ...commonGlobals,
  process: "readonly",
  Buffer: "readonly",
  setImmediate: "readonly",
  clearImmediate: "readonly",
  WebSocket: "readonly",
};

export default [
  {
    // ESLint does not read .gitignore, so local folders that are never committed are listed here.
    ignores: [
      "node_modules/",
      "playwright-report/",
      "test-results/",
      "site/data/",
      "mnist-raw/",
      ".scratch/",
    ],
  },
  js.configs.recommended,
  {
    files: ["**/*.js", "**/*.mjs"],
    languageOptions: { ecmaVersion: 2022, sourceType: "module" },
    rules: {
      // Unused function arguments are allowed when their name starts with "_" (e.g. `_event`).
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  {
    files: ["site/js/**/*.js"],
    languageOptions: { globals: browserGlobals },
  },
  {
    files: ["site/js/training/worker.js"],
    languageOptions: { globals: workerGlobals },
  },
  {
    files: ["scripts/**/*.mjs", "tests/**/*.js", "eslint.config.js", "playwright.config.js"],
    languageOptions: { globals: nodeGlobals },
  },
  {
    // End-to-end tests run functions inside the page with page.evaluate, so browser names appear.
    files: ["tests/e2e/**/*.js"],
    languageOptions: { globals: { ...nodeGlobals, ...browserGlobals } },
  },
];
