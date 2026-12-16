# Contract: Neural Network Core Module

**Location**: `site/js/nn/` (ES modules)

**Used by**:

- the inspector, the worked example, the drawing tool and the training worker in the browser;
- `scripts/train-pretrained.mjs` and the unit tests in Node.

## Constraints

- The module never touches the page, the browser window or the network, and has no side effects
  outside the objects it is given. The same code runs in the browser, in workers and in Node.
- Every function that can be called from outside has a JSDoc comment. The comment states the
  inputs and outputs, including array shapes, and the formula the function implements
  (Principle III).
- All arrays are `Float64Array`. Matrices are stored row-major, with their shapes as in
  [data-model.md](../data-model.md#network).

## `random.js`

```js
/** Creates a seeded random number generator (mulberry32). Returns numbers in [0, 1). */
export function createRng(seed /* uint32 */) /* : () => number */;

/** Shuffles an array in place (Fisher–Yates) using the given generator. */
export function shuffleInPlace(array, rng) /* : void */;
```

## `activations.js` and `loss.js`

```js
export function sigmoid(z) /* : number */;
export function sigmoidDerivativeFromActivation(a) /* = a·(1−a) */;
export function softmax(z /* Float64Array(K) */) /* : Float64Array(K) */;  // subtracts max(z) for numerical stability
export function crossEntropy(p /* Float64Array(K) */, targetIndex) /* : number */;  // −ln(max(p[t], 1e-12))
```

## `network.js`

```js
/**
 * Creates a network with Xavier-uniform weights and zero biases.
 * @param {{sizes:[number,number,number], seed:number, classLabels?:number[]}} options
 */
export function createNetwork(options) /* : Network */;

/** Rebuilds a network from stored parameters (pretrained file or worker snapshot). */
export function networkFromParameters({ sizes, W1, b1, W2, b2, classLabels, origin }) /* : Network */;

/** Returns a deep copy of a network. */
export function cloneNetwork(net) /* : Network */;

/** Runs one input forward and returns every intermediate value. */
export function forward(net, x /* Float64Array(N) */)
  /* : { z1, a1, z2, p } */;

/** Runs one example forward and backward and returns all gradients (nothing is changed). */
export function backward(net, x, targetIndex, forwardResult = forward(net, x))
  /* : { loss, delta2, dW2, db2, delta1, dW1, db1 } */;

/** Applies θ ← θ − η·g to every parameter, in place. */
export function applyGradients(net, grads, learningRate) /* : void */;

/** Full record of one learning step on one example. The given network is not changed. */
export function learningStep(net, x, targetIndex, learningRate)
  /* : LearningStep  (see data-model.md) */;

/**
 * Runs one mini-batch step: averages the gradients over the batch and applies them once.
 * The network is changed in place.
 * @returns {{ loss: number }}  the mean loss over the batch, before the update
 */
export function trainBatch(net, images /* Float64Array(B·N) */, targets /* Int32Array(B) */, learningRate);

/** Returns the most likely class index and the probability of every class. */
export function predict(net, x) /* : { classIndex, digit, p } */;

/** Returns the fraction of examples whose predicted class matches the label. */
export function accuracy(net, images, labels) /* : number in [0,1] */;
```

## `gradient-check.js`

```js
/**
 * Estimates ∂loss/∂θ for one parameter with central differences
 * (L(θ+ε) − L(θ−ε)) / 2ε and compares the estimate with the analytic gradient.
 * The network is restored afterwards.
 */
export function checkGradient(net, x, targetIndex, { layer /* 1|2 */, kind /* "W"|"b" */, row, col = 0, epsilon = 1e-5 })
  /* : { analytic, numeric, relativeError } */;
```

## `training.js` (session logic used by the worker)

```js
/** Creates the session state for the given settings. Validates ranges and throws a RangeError on invalid input. */
export function createSession(settings, dataset) /* : Session */;

/** Checks settings against data-model.md and fills in the defaults. Throws a RangeError on invalid input. */
export function validateSettings(settings) /* : Settings */;

/** Runs the next batch (shuffling at the start of each epoch). Returns the snapshot data for that batch. */
export function stepSession(session) /* : { step, epoch, batchInEpoch, trainLoss, testAccuracy?, state: "ongoing" | "finished" | "diverged" } */;

/**
 * Divergence rule from research R15. A pure function of the loss history. `batchSize` sets how
 * many of the latest batches make up the most recent 32 digits: ⌈32 / batchSize⌉ (exported as
 * `recentBatchCount(batchSize)`).
 */
export function detectDivergence(lossHistory, learningRate, batchSize) /* : null | { reason, suggestion } */;
```

## Guarantees (each is checked by a unit test)

1. **Gradients are correct**: for random small networks and inputs, `relativeError < 1e-6` for
   every parameter that is checked.
2. **Updates are exact**: `learningStep(...).after` equals `before − η·grad` element by element,
   exactly.
3. **Training is reproducible**: the same `seed` and settings give bit-identical parameters after
   any number of steps.
4. **Probabilities are valid**: `forward(...).p` sums to 1 ± 1e-12, and every probability is in
   (0, 1).
5. **Loss and gradients behave on known cases**: the loss is about 0 when `p[target]` is about 1.
   With `z2 = 0`, the output gradient is `p − y`, with `p = 1/K`.
6. **The softmax shortcut is correct**: `delta2` equals the product of the full softmax
   Jacobian and the cross-entropy gradient (this confirms the simplification the advanced view
   teaches).
7. **Batches average correctly**: a batch of B identical examples produces the same update as one
   example.
