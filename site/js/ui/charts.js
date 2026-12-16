/**
 * Line charts for the training lab (research R11; FR-020, FR-031).
 *
 * - renderLineChart draws one or more lines in an <svg>, with axes, a legend and an accessible
 *   name and description (<title> and <desc>).
 * - renderChartTable writes the same data as a table: the text alternative, shown in an
 *   expandable <details> by the caller.
 *
 * A series is two parallel arrays, `xs` and `ys`. Long series are thinned out to at most 600
 * points by averaging neighbours, so a chart costs the same to draw after 100 or 100,000 steps.
 */

import { element, svgElement, numberSpan } from "./dom.js";

/**
 * Size of the drawing in SVG units. The width follows the SVG's width on the page (one unit per
 * CSS pixel), so the text keeps its size on narrow screens; WIDTH is used while it is hidden.
 */
const WIDTH = 520;
const MIN_WIDTH = 260;
const HEIGHT = 240;
const MARGIN = Object.freeze({ left: 56, right: 14, top: 14, bottom: 42 });
const MAX_POINTS = 600;

/**
 * @typedef {object} Series
 * @property {string} name  shown in the legend and the table
 * @property {ArrayLike<number>} xs
 * @property {ArrayLike<number>} ys  same length as xs
 * @property {string} [className]  extra class for the line, e.g. "chart-line--smooth"
 * @property {boolean} [markers]  draw a dot at every point
 */

/**
 * A "nice" step for about `count` intervals over `span`: 1, 2 or 5 times a power of ten.
 * @param {number} span
 * @param {number} count
 * @returns {number}
 */
function niceStep(span, count) {
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * power;
}

/** The tick values from `min` to `max` in nice steps of at least `minStep`. */
function ticks(min, max, count, minStep = 0) {
  const step = Math.max(minStep, niceStep(max - min || 1, count));
  const values = [];
  for (let value = Math.ceil(min / step) * step; value <= max + step * 1e-9; value += step) {
    values.push(Number(value.toPrecision(12)));
  }
  return values;
}

/**
 * Thins a series out to at most `limit` points by averaging runs of neighbouring points.
 * @param {ArrayLike<number>} xs
 * @param {ArrayLike<number>} ys
 * @param {number} limit
 * @returns {{xs: number[], ys: number[]}}
 */
export function downsample(xs, ys, limit = MAX_POINTS) {
  const count = xs.length;
  if (count <= limit) return { xs: Array.from(xs), ys: Array.from(ys) };
  const size = Math.ceil(count / limit);
  const outX = [];
  const outY = [];
  for (let start = 0; start < count; start += size) {
    const end = Math.min(start + size, count);
    let sumX = 0;
    let sumY = 0;
    for (let i = start; i < end; i++) {
      sumX += xs[i];
      sumY += ys[i];
    }
    outX.push(sumX / (end - start));
    outY.push(sumY / (end - start));
  }
  return { xs: outX, ys: outY };
}

/**
 * Draws a line chart into `svg`, replacing what was there.
 *
 * @param {SVGSVGElement} svg  needs an id (used for the title and description ids)
 * @param {Series[]} series
 * @param {object} options
 * @param {string} options.title  the chart's accessible name
 * @param {string} options.description  a summary of what the chart shows right now
 * @param {string} options.yLabel
 * @param {[number, number]} options.yRange  the y axis; values outside it are drawn at its edge
 * @param {string} [options.xLabel]  default "batches"
 * @param {number} [options.xMax]  end of the x axis; default the largest x, at least 1
 * @param {(value: number) => string} [options.formatTick]  y tick labels; default String
 */
export function renderLineChart(svg, series, options) {
  const { title, description, yLabel, yRange, xLabel = "batches", formatTick = String } = options;
  const measured = Math.round(svg.getBoundingClientRect().width);
  const width = measured > 0 ? Math.max(MIN_WIDTH, measured) : WIDTH;
  const lastX = Math.max(
    1,
    ...series.map((line) => (line.xs.length ? line.xs[line.xs.length - 1] : 0)),
  );
  const xMax = Math.max(options.xMax ?? lastX, 1);
  const [yMin, yMax] = yRange;
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const toX = (x) => MARGIN.left + (x / xMax) * plotWidth;
  const toY = (y) => {
    const clamped = Math.min(yMax, Math.max(yMin, y));
    return MARGIN.top + (1 - (clamped - yMin) / (yMax - yMin || 1)) * plotHeight;
  };
  const round = (value) => Math.round(value * 10) / 10;

  const titleId = `${svg.id}-title`;
  const descriptionId = `${svg.id}-description`;
  svg.setAttribute("viewBox", `0 0 ${width} ${HEIGHT}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-labelledby", titleId);
  svg.setAttribute("aria-describedby", descriptionId);
  svg.classList.add("line-chart");

  const nodes = [
    svgElement("title", { id: titleId }, title),
    svgElement("desc", { id: descriptionId }, description),
  ];

  // Grid lines and tick labels.
  for (const value of ticks(yMin, yMax, 4)) {
    const y = round(toY(value));
    nodes.push(
      svgElement("line", {
        x1: MARGIN.left,
        x2: width - MARGIN.right,
        y1: y,
        y2: y,
        class: "chart-grid",
      }),
    );
    nodes.push(
      svgElement(
        "text",
        { x: MARGIN.left - 6, y: y + 4, "text-anchor": "end", class: "chart-tick" },
        formatTick(value),
      ),
    );
  }
  for (const value of ticks(0, xMax, 5, 1)) {
    const x = round(toX(value));
    nodes.push(
      svgElement("line", {
        x1: x,
        x2: x,
        y1: HEIGHT - MARGIN.bottom,
        y2: HEIGHT - MARGIN.bottom + 4,
        class: "chart-axis",
      }),
    );
    // The label at the right end is right-aligned, so it stays inside the drawing.
    const anchor = x > width - MARGIN.right - 20 ? "end" : "middle";
    nodes.push(
      svgElement(
        "text",
        { x, y: HEIGHT - MARGIN.bottom + 17, "text-anchor": anchor, class: "chart-tick" },
        value.toLocaleString("en"),
      ),
    );
  }
  nodes.push(
    svgElement("line", {
      x1: MARGIN.left,
      x2: MARGIN.left,
      y1: MARGIN.top,
      y2: HEIGHT - MARGIN.bottom,
      class: "chart-axis",
    }),
    svgElement("line", {
      x1: MARGIN.left,
      x2: width - MARGIN.right,
      y1: HEIGHT - MARGIN.bottom,
      y2: HEIGHT - MARGIN.bottom,
      class: "chart-axis",
    }),
    svgElement(
      "text",
      {
        x: MARGIN.left + plotWidth / 2,
        y: HEIGHT - 6,
        "text-anchor": "middle",
        class: "chart-label",
      },
      xLabel,
    ),
    svgElement(
      "text",
      {
        x: 14,
        y: MARGIN.top + plotHeight / 2,
        "text-anchor": "middle",
        class: "chart-label",
        transform: `rotate(-90 14 ${MARGIN.top + plotHeight / 2})`,
      },
      yLabel,
    ),
  );

  // The lines, and a legend when there is more than one.
  series.forEach((line, n) => {
    const { xs, ys } = downsample(line.xs, line.ys);
    const className = `chart-line chart-line--${n + 1} ${line.className ?? ""}`.trim();
    if (xs.length > 0) {
      const points = xs.map((x, i) => `${round(toX(x))},${round(toY(ys[i]))}`).join(" ");
      nodes.push(svgElement("polyline", { points, class: className, fill: "none" }));
      if (line.markers) {
        for (let i = 0; i < xs.length; i++) {
          nodes.push(
            svgElement("circle", {
              cx: round(toX(xs[i])),
              cy: round(toY(ys[i])),
              r: 2.5,
              class: `chart-marker chart-marker--${n + 1}`,
            }),
          );
        }
      }
    }
    if (series.length > 1) {
      const y = MARGIN.top + 10 + n * 16;
      const x = width - MARGIN.right - 150;
      nodes.push(
        svgElement("line", { x1: x, x2: x + 22, y1: y, y2: y, class: className }),
        svgElement("text", { x: x + 28, y: y + 4, class: "chart-legend" }, line.name),
      );
    }
  });

  svg.replaceChildren(...nodes);
}

/**
 * Writes chart data as a table (the chart's text alternative). With many points, evenly spaced
 * rows are shown, always including the last.
 *
 * @param {HTMLElement} container  receives the table
 * @param {object} table
 * @param {string} table.caption
 * @param {string[]} table.columns  header of each column
 * @param {Array<Array<number|string>>} table.rows  numbers are formatted for the current view
 * @param {number} [table.maxRows]  default 25
 */
export function renderChartTable(container, { caption, columns, rows, maxRows = 25 }) {
  let shown = rows;
  if (rows.length > maxRows) {
    const every = Math.ceil(rows.length / maxRows);
    shown = rows.filter((_, i) => i % every === 0 || i === rows.length - 1);
  }
  const cell = (value, n) =>
    n === 0
      ? element("th", { scope: "row", text: String(value) })
      : element("td", {}, typeof value === "number" ? numberSpan(value) : String(value));
  container.replaceChildren(
    shown.length === 0
      ? element("p", { text: "No data yet." })
      : element(
          "table",
          { class: "data-table" },
          element("caption", { text: caption }),
          element(
            "thead",
            {},
            element("tr", {}, ...columns.map((text) => element("th", { scope: "col", text }))),
          ),
          element("tbody", {}, ...shown.map((row) => element("tr", {}, ...row.map(cell)))),
        ),
  );
}
