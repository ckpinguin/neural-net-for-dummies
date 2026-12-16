/**
 * The training worker (contracts/worker-messages.md): a module worker, created by the page with
 * `new Worker(url, { type: "module" })`, that trains the lab's network away from the page's main
 * thread, so the page stays responsive while training runs (FR-023).
 *
 * All the logic is in worker-core.js. This file only connects it to the worker's messages:
 * commands arrive as `message` events, and events go back with `postMessage`, transferring
 * the buffers of weight images and exported networks instead of copying them.
 */

import { createWorkerCore } from "./worker-core.js";

const core = createWorkerCore((message, transfer = []) => self.postMessage(message, transfer));

self.addEventListener("message", (event) => core.handle(event.data));
