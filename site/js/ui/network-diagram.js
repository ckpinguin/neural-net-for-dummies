/**
 * SVG diagrams of the network (research R11).
 *
 * Two layouts:
 * - Full-size networks (784 inputs) are drawn as circles and lines. Only a sample of the input
 *   neurons is drawn, with a "⋮" marker for the rest, because 784 circles would not fit.
 * - The miniature network (16 inputs) can be drawn with every parameter labelled (`labelAll`).
 *   The 16 weights into each hidden neuron are drawn as a 4 × 4 grid next to that neuron, in
 *   the same arrangement as the input image. This keeps all 63 numbers readable, and it is the
 *   same idea as the full-size network's 28 × 28 weight images.
 *
 * Every diagram has an SVG <title> and <desc>, so screen readers get a name and a description.
 */

import { formatNumber } from "../util/format.js";
import { MINI_GRID } from "../data/preprocess.js";
import { svgElement } from "./dom.js";

/** Short label for a number in a diagram: always 3 significant digits, to stay compact. */
function short(value) {
  return formatNumber(value, "beginner").text;
}

/** Grey level for a value in 0–1, as a CSS color (0 = white, 1 = near black). */
function greyFor(value) {
  const level = Math.round(255 - Math.min(1, Math.max(0, value)) * 235);
  return `rgb(${level} ${level} ${level})`;
}

/** Text color that stays readable on greyFor(value). */
function textOnGrey(value) {
  return value > 0.55 ? "#ffffff" : "#111111";
}

/**
 * Attributes that paint a node or cell with the grey of its value. Without a value, the class
 * `is-empty` lets the style sheet pick colors that suit the light or dark color scheme.
 * (Inline styles are used because style-sheet rules override SVG presentation attributes.)
 */
function shade(value, className) {
  return value === null
    ? { class: `${className} is-empty` }
    : { class: className, style: `fill: ${greyFor(value)}` };
}

/** Attributes for text drawn on top of shade(value): readable on any grey. */
function textOn(value, className) {
  return value === null
    ? { class: className }
    : { class: className, style: `fill: ${textOnGrey(value)}` };
}

/** Blue for positive and red for negative weights, stronger for larger magnitudes. */
function weightColor(value, maxAbs) {
  const t = maxAbs === 0 ? 0 : Math.min(1, Math.abs(value) / maxAbs);
  const [r, g, b] = value >= 0 ? [31, 95, 168] : [179, 38, 30];
  return `rgb(${Math.round(255 + (r - 255) * t)} ${Math.round(255 + (g - 255) * t)} ${Math.round(255 + (b - 255) * t)})`;
}

/** Largest |value| in several arrays (used to scale colors). */
function largestMagnitude(...arrays) {
  let largest = 0;
  for (const array of arrays)
    for (const value of array) largest = Math.max(largest, Math.abs(value));
  return largest;
}

/**
 * Draws a network diagram into an <svg> element (its previous content is replaced).
 *
 * @param {SVGSVGElement} svg
 * @param {object} net  a Network
 * @param {object} [options]
 * @param {"input"|"hidden"|"output"|"w1"|"w2"|null} [options.highlightLayer]  layer (nodes) or
 *   weights (w1 = input→hidden, w2 = hidden→output) to emphasise, e.g. the current inspector phase
 * @param {{input?: ArrayLike<number>, hidden?: ArrayLike<number>, output?: ArrayLike<number>}} [options.values]
 *   values to show in the nodes: inputs (0–1), hidden activations a1 and output probabilities p
 * @param {boolean} [options.labelAll]  miniature networks only: label every node and parameter
 * @param {string} [options.title]  accessible name (default describes the shape)
 * @returns {void}
 */
export function renderNetworkDiagram(svg, net, options = {}) {
  const { labelAll = false } = options;
  svg.replaceChildren();
  svg.setAttribute("role", "img");
  svg.classList.add("network-diagram");
  svg.dataset.labelAll = String(labelAll);
  if (labelAll && net.sizes[0] === MINI_GRID * MINI_GRID) drawMiniature(svg, net, options);
  else drawFullSize(svg, net, options);
}

/** Adds <title> and <desc> as the first children and links them for assistive technology. */
function addTextAlternative(svg, title, description) {
  const id = `diagram-${Math.random().toString(36).slice(2, 9)}`;
  svg.prepend(svgElement("desc", { id: `${id}-desc` }, description));
  svg.prepend(svgElement("title", { id: `${id}-title` }, title));
  svg.setAttribute("aria-labelledby", `${id}-title`);
  svg.setAttribute("aria-describedby", `${id}-desc`);
}

/** Which node indices to draw for a layer of `count` neurons (null marks the "⋮" gap). */
function sampleIndices(count, maxShown) {
  if (count <= maxShown) return Array.from({ length: count }, (_, i) => i);
  const head = Math.ceil((maxShown - 1) / 2);
  const tail = maxShown - 1 - head;
  return [
    ...Array.from({ length: head }, (_, i) => i),
    null,
    ...Array.from({ length: tail }, (_, i) => count - tail + i),
  ];
}

/** The circle-and-line layout used for full-size networks. */
function drawFullSize(svg, net, { highlightLayer = null, values = {}, title }) {
  const [N, H, K] = net.sizes;
  const width = 640;
  const height = 440;
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const columns = [
    { key: "input", x: 90, indices: sampleIndices(N, 9), label: `Input layer: ${N} pixels` },
    { key: "hidden", x: 320, indices: sampleIndices(H, 13), label: `Hidden layer: ${H} neurons` },
    { key: "output", x: 550, indices: sampleIndices(K, 10), label: `Output layer: ${K} digits` },
  ];
  const top = 70;
  const bottom = height - 30;
  for (const column of columns) {
    const step = (bottom - top) / Math.max(1, column.indices.length - 1);
    column.positions = column.indices.map((index, slot) => ({ index, y: top + slot * step }));
  }

  // Lines first, so the circles are drawn on top of them.
  const lines = svgElement("g", { class: "diagram-edges" });
  const pairs = [
    [columns[0], columns[1], "w1"],
    [columns[1], columns[2], "w2"],
  ];
  for (const [from, to, key] of pairs) {
    const group = svgElement("g", { class: `diagram-edges__${key}` });
    if (highlightLayer === key) group.classList.add("is-highlighted");
    for (const a of from.positions) {
      if (a.index === null) continue;
      for (const b of to.positions) {
        if (b.index === null) continue;
        group.append(svgElement("line", { x1: from.x + 12, y1: a.y, x2: to.x - 12, y2: b.y }));
      }
    }
    lines.append(group);
  }
  svg.append(lines);

  for (const column of columns) {
    const group = svgElement("g", { class: `diagram-layer diagram-layer--${column.key}` });
    if (highlightLayer === column.key) group.classList.add("is-highlighted");
    group.append(
      svgElement(
        "text",
        { x: column.x, y: 28, "text-anchor": "middle", class: "diagram-heading" },
        column.label,
      ),
    );
    const layerValues = values[column.key];
    for (const { index, y } of column.positions) {
      if (index === null) {
        group.append(
          svgElement(
            "text",
            { x: column.x, y: y + 6, "text-anchor": "middle", class: "diagram-gap" },
            "⋮",
          ),
        );
        continue;
      }
      const value = layerValues ? layerValues[index] : null;
      group.append(
        svgElement("circle", { cx: column.x, cy: y, r: 11, ...shade(value, "diagram-node") }),
      );
      if (column.key === "output") {
        const digit = net.classLabels[index];
        group.append(
          svgElement(
            "text",
            {
              x: column.x,
              y: y + 4,
              "text-anchor": "middle",
              ...textOn(value, "diagram-node-label"),
            },
            String(digit),
          ),
        );
        if (value !== null) {
          group.append(
            svgElement(
              "text",
              { x: column.x + 20, y: y + 4, class: "diagram-value" },
              `${short(100 * value)}%`,
            ),
          );
        }
      }
    }
    svg.append(group);
  }

  const description =
    `Every one of the ${N} inputs is connected to every one of the ${H} hidden neurons, and every ` +
    `hidden neuron to every one of the ${K} outputs. Only some of the neurons are drawn.` +
    (values.output
      ? ` The output probabilities are: ${Array.from(values.output, (p, k) => `${net.classLabels[k]}: ${short(100 * p)}%`).join(", ")}.`
      : "");
  addTextAlternative(
    svg,
    title ?? `Network diagram: ${N} inputs, ${H} hidden neurons, ${K} outputs`,
    description,
  );
}

/**
 * The fully labelled layout for the miniature network: input grid, one weight grid per hidden
 * neuron, hidden neurons with biases, labelled hidden→output connections, outputs with biases.
 */
function drawMiniature(svg, net, { highlightLayer = null, values = {}, title }) {
  const [N, H, K] = net.sizes;
  const cell = 50;
  const gridSize = cell * MINI_GRID; // 200
  const rowGap = 30;
  const top = 50;
  const rowHeight = gridSize + rowGap;
  const height = top + H * rowHeight - rowGap + 20;
  const width = 980;
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);

  const xInput = 10;
  const xWeights = 270;
  const xHidden = 560;
  const xOutput = 900;
  const maxWeight1 = largestMagnitude(net.W1);
  const maxWeight2 = largestMagnitude(net.W2);

  // Column headings.
  const headings = [
    [xInput + gridSize / 2, "Input (4 × 4)"],
    [xWeights + gridSize / 2, "Weights into each hidden neuron"],
    [xHidden, "Hidden neurons"],
    [xOutput, "Outputs"],
  ];
  for (const [x, text] of headings) {
    svg.append(
      svgElement("text", { x, y: 24, "text-anchor": "middle", class: "diagram-heading" }, text),
    );
  }

  // Input grid, vertically centred.
  const inputTop = top + (H * rowHeight - rowGap - gridSize) / 2;
  const inputGroup = svgElement("g", { class: "diagram-layer diagram-layer--input" });
  if (highlightLayer === "input") inputGroup.classList.add("is-highlighted");
  for (let i = 0; i < N; i++) {
    const x = xInput + (i % MINI_GRID) * cell;
    const y = inputTop + Math.floor(i / MINI_GRID) * cell;
    const value = values.input ? values.input[i] : null;
    inputGroup.append(
      svgElement("rect", { x, y, width: cell, height: cell, ...shade(value, "diagram-cell") }),
    );
    inputGroup.append(
      svgElement(
        "text",
        {
          x: x + cell / 2,
          y: y + cell / 2 + 4,
          "text-anchor": "middle",
          ...textOn(value, "diagram-cell-label"),
        },
        value === null ? `x${i + 1}` : short(value),
      ),
    );
  }
  svg.append(inputGroup);

  // Bracket lines from the input grid to each weight grid ("the whole input goes to every neuron").
  const fan = svgElement("g", { class: "diagram-edges diagram-edges__w1" });
  if (highlightLayer === "w1") fan.classList.add("is-highlighted");
  for (let j = 0; j < H; j++) {
    const rowTop = top + j * rowHeight;
    fan.append(
      svgElement("line", {
        x1: xInput + gridSize + 4,
        y1: inputTop + gridSize / 2,
        x2: xWeights - 6,
        y2: rowTop + gridSize / 2,
      }),
    );
  }
  svg.append(fan);

  // One weight grid, hidden node and bias per hidden neuron.
  const hiddenPositions = [];
  const weightGroup = svgElement("g", { class: "diagram-weights diagram-weights--w1" });
  if (highlightLayer === "w1") weightGroup.classList.add("is-highlighted");
  const hiddenGroup = svgElement("g", { class: "diagram-layer diagram-layer--hidden" });
  if (highlightLayer === "hidden") hiddenGroup.classList.add("is-highlighted");
  for (let j = 0; j < H; j++) {
    const rowTop = top + j * rowHeight;
    for (let i = 0; i < N; i++) {
      const weight = net.W1[j * N + i];
      const x = xWeights + (i % MINI_GRID) * cell;
      const y = rowTop + Math.floor(i / MINI_GRID) * cell;
      const strong = Math.abs(weight) > 0.6 * maxWeight1;
      weightGroup.append(
        svgElement("rect", {
          x,
          y,
          width: cell,
          height: cell,
          class: "diagram-cell",
          style: `fill: ${weightColor(weight, maxWeight1)}`,
        }),
      );
      if (weight < 0) {
        // Hatch negative weights, so the sign does not depend on color alone.
        weightGroup.append(
          svgElement("line", {
            x1: x + 3,
            y1: y + 3,
            x2: x + 11,
            y2: y + 11,
            class: "diagram-hatch",
            style: `stroke: ${strong ? "#ffffff" : "#111111"}`,
          }),
        );
      }
      weightGroup.append(
        svgElement(
          "text",
          {
            x: x + cell / 2,
            y: y + cell / 2 + 4,
            "text-anchor": "middle",
            class: "diagram-cell-label",
            style: `fill: ${strong ? "#ffffff" : "#111111"}`,
            "data-parameter": `W1-${j}-${i}`,
          },
          short(weight),
        ),
      );
    }
    const cy = rowTop + gridSize / 2;
    hiddenPositions.push(cy);
    // Line from the weight grid to the neuron.
    weightGroup.append(
      svgElement("line", {
        x1: xWeights + gridSize + 2,
        y1: cy,
        x2: xHidden - 28,
        y2: cy,
        class: "diagram-connector",
      }),
    );

    const value = values.hidden ? values.hidden[j] : null;
    hiddenGroup.append(
      svgElement("circle", { cx: xHidden, cy, r: 26, ...shade(value, "diagram-node") }),
    );
    hiddenGroup.append(
      svgElement(
        "text",
        {
          x: xHidden,
          y: cy + (value === null ? 5 : -2),
          "text-anchor": "middle",
          ...textOn(value, "diagram-node-label"),
        },
        `h${j + 1}`,
      ),
    );
    if (value !== null) {
      hiddenGroup.append(
        svgElement(
          "text",
          {
            x: xHidden,
            y: cy + 13,
            "text-anchor": "middle",
            ...textOn(value, "diagram-cell-label"),
          },
          short(value),
        ),
      );
    }
    hiddenGroup.append(
      svgElement(
        "text",
        {
          x: xHidden,
          y: cy + 44,
          "text-anchor": "middle",
          class: "diagram-bias",
          "data-parameter": `b1-${j}-0`,
        },
        `bias ${short(net.b1[j])}`,
      ),
    );
  }
  svg.append(weightGroup);

  // Outputs, centred on the hidden column.
  const outputSpacing = 110;
  const middle = (hiddenPositions[0] + hiddenPositions[H - 1]) / 2;
  const outputPositions = Array.from(
    { length: K },
    (_, k) => middle + (k - (K - 1) / 2) * outputSpacing,
  );

  // Hidden → output connections, each labelled with its weight near the output end.
  const edgeGroup = svgElement("g", { class: "diagram-edges diagram-edges__w2" });
  if (highlightLayer === "w2") edgeGroup.classList.add("is-highlighted");
  for (let k = 0; k < K; k++) {
    for (let j = 0; j < H; j++) {
      const weight = net.W2[k * H + j];
      const x1 = xHidden + 26;
      const y1 = hiddenPositions[j];
      const x2 = xOutput - 26;
      const y2 = outputPositions[k];
      edgeGroup.append(
        svgElement("line", {
          x1,
          y1,
          x2,
          y2,
          style: `stroke: ${weightColor(weight, maxWeight2)}; stroke-width: ${1 + 3 * Math.min(1, Math.abs(weight) / (maxWeight2 || 1))}`,
          "stroke-dasharray": weight < 0 ? "6 3" : "none",
          class: "diagram-weighted-edge",
        }),
      );
      // Labels of connections to different outputs sit at different distances along the
      // lines, so they never cover each other.
      const t = (k + 1) / (K + 1);
      const lx = x1 + t * (x2 - x1);
      const ly = y1 + t * (y2 - y1);
      edgeGroup.append(
        svgElement("rect", {
          x: lx - 24,
          y: ly - 9,
          width: 48,
          height: 16,
          rx: 3,
          class: "diagram-label-bg",
        }),
      );
      edgeGroup.append(
        svgElement(
          "text",
          {
            x: lx,
            y: ly + 3,
            "text-anchor": "middle",
            class: "diagram-cell-label",
            "data-parameter": `W2-${k}-${j}`,
          },
          short(weight),
        ),
      );
    }
  }
  svg.append(edgeGroup);
  svg.append(hiddenGroup);

  const outputGroup = svgElement("g", { class: "diagram-layer diagram-layer--output" });
  if (highlightLayer === "output") outputGroup.classList.add("is-highlighted");
  for (let k = 0; k < K; k++) {
    const cy = outputPositions[k];
    const value = values.output ? values.output[k] : null;
    outputGroup.append(
      svgElement("circle", { cx: xOutput, cy, r: 26, ...shade(value, "diagram-node") }),
    );
    outputGroup.append(
      svgElement(
        "text",
        {
          x: xOutput,
          y: cy + (value === null ? 5 : -2),
          "text-anchor": "middle",
          ...textOn(value, "diagram-node-label"),
        },
        `“${net.classLabels[k]}”`,
      ),
    );
    if (value !== null) {
      outputGroup.append(
        svgElement(
          "text",
          {
            x: xOutput,
            y: cy + 13,
            "text-anchor": "middle",
            ...textOn(value, "diagram-cell-label"),
          },
          short(value),
        ),
      );
    }
    outputGroup.append(
      svgElement(
        "text",
        {
          x: xOutput,
          y: cy + 44,
          "text-anchor": "middle",
          class: "diagram-bias",
          "data-parameter": `b2-${k}-0`,
        },
        `bias ${short(net.b2[k])}`,
      ),
    );
  }
  svg.append(outputGroup);

  const description =
    `The ${N} input values (a 4 by 4 grid) go to each of the ${H} hidden neurons. Each hidden ` +
    `neuron has its own 16 weights, drawn as a 4 by 4 grid in blue for positive and red with a ` +
    `hatch mark for negative weights, and a bias. Each hidden neuron connects to each of the ${K} ` +
    `outputs (digits ${net.classLabels.join(", ")}) with a labelled weight; dashed lines are negative.` +
    (values.output
      ? ` The output probabilities are ${Array.from(values.output, (p, k) => `${net.classLabels[k]}: ${short(p)}`).join(", ")}.`
      : "");
  addTextAlternative(
    svg,
    title ??
      `Miniature network: ${N} inputs, ${H} hidden neurons, ${K} outputs, all ${net.W1.length + net.b1.length + net.W2.length + net.b2.length} parameters labelled`,
    description,
  );
}

/**
 * Creates an empty <svg> element for a diagram.
 * @returns {SVGSVGElement}
 */
export function createDiagramSvg() {
  return svgElement("svg");
}
