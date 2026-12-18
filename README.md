# Neural Net for Dummies

An interactive tutorial, on a single web page, that explains how a neural network learns to
read handwritten digits (the classic MNIST example). It starts from "an image is a grid of
numbers" and goes all the way to exactly how every weight is nudged during learning.

- **Beginner view and advanced view**: plain language and analogies, or the full notation,
  matrix shapes and chain-rule derivations. Switch at any time. In the advanced view, the
  "Notation" button in the header lists every symbol, on every page with formulas.
- **Light and dark colors**: the page follows your system setting. The moon button in the
  header switches between light and dark colors, and your browser remembers the choice.
- **Glossary**: every technical term has a dotted underline and opens a short explanation in
  place.
- **Worked example**: one digit followed through one complete learning step, with every number
  shown.
- **Learning-step inspector**: step through a forward pass, the error, the backward pass and the
  update, and inspect any weight.
- **Training lab**: train a network in your browser and watch it learn.
- **Draw your own digit**: see what the network thinks of your handwriting.

Everything runs in the browser with plain JavaScript, HTML and CSS. The site has no runtime
dependencies and no build step, and the neural network is written by hand so you can read it.

## Prerequisites

- [Node.js](https://nodejs.org/) LTS, version 22 or newer, with npm.
- Git.
- A current version of Chrome, Edge, Firefox or Safari.

All commands below work the same on Windows, macOS and Linux.

## Setup

```sh
git clone <repo-url> neural-net-for-dummies
cd neural-net-for-dummies
npm ci                       # installs only the development tools: ESLint, Prettier, Playwright
npx playwright install       # one-time download of the browsers the end-to-end tests run in
```

## Run

```sh
npm run serve                # starts a static server for site/ at http://localhost:8080
```

Open <http://localhost:8080>. Set the `PORT` environment variable to use another port.

## Quality gates (the same as in CI)

```sh
npm run format:check         # Prettier
npm run lint                 # ESLint, 0 errors required
npm test                     # unit tests with Node's built-in test runner
npm run test:e2e             # Playwright: Chromium, Firefox and WebKit
```

All four commands must finish with exit code 0.

## Rebuilding the bundled data

The files in `site/data/` are committed, so you only need this when the data format or the
pretraining settings change.

1. Download the four original MNIST files and put them in `./mnist-raw/` (this folder is ignored
   by Git): `train-images-idx3-ubyte.gz`, `train-labels-idx1-ubyte.gz`,
   `t10k-images-idx3-ubyte.gz` and `t10k-labels-idx1-ubyte.gz`.
2. Run:

   ```sh
   npm run data:prepare -- --input ./mnist-raw    # writes site/data/*.u8.gz and manifest.json
   npm run data:pretrain -- --input ./mnist-raw   # writes site/data/pretrained-784-32-10.f32.gz
   npm test                                       # checksums, class balance and accuracy must pass
   ```

Both scripts use a fixed seed, so running them again gives exactly the same files.

## Project structure

```text
site/                  everything that is deployed (static files, no build step)
  index.html           all 13 chapters and the glossary
  styles/              base.css (layout, colors), views.css (beginner/advanced), tools.css
  js/main.js           startup: router, background data loading, starting tools per chapter
  js/nn/               the neural network: random numbers, activations, loss, network, training
  js/data/             loading and decoding the bundled data, preparing drawings
  js/training/         the background worker that runs the training lab
  js/ui/               chapters' figures and tools (inspector, lab, drawing, diagrams, charts)
                       and the header controls (view switch, notation, color scheme button)
  js/util/             number formatting, MathML builders, stored settings
  data/                MNIST subset, ready-trained weights, manifest.json, LICENSE-DATA.md
scripts/               serve.mjs (development server), prepare-data.mjs, train-pretrained.mjs
tests/unit/            unit tests (node --test)
tests/e2e/             browser tests (Playwright)
specs/                 the specification, plan, contracts and task list
```

The code in `site/js/nn/` is plain JavaScript with comments that state every formula and array
shape, so it can be read alongside the tutorial.

## Deploying to GitHub Pages

The site is the `site/` folder as it is: there is nothing to build.

1. In the repository on GitHub, open **Settings → Pages** and set **Source** to
   **GitHub Actions**.
2. Add a workflow that uploads `site/` with `actions/upload-pages-artifact` (with
   `path: site`) and publishes it with `actions/deploy-pages`.

Any other static host works the same way: publish the contents of `site/`. All paths are
relative, so the site also works from a subfolder such as `https://<user>.github.io/<repo>/`.

## License

- **Code**: the [MIT license](LICENSE).
- **Data**: the MNIST subset and the ready-trained weights in `site/data/` are derived from the
  MNIST database by Yann LeCun, Corinna Cortes and Christopher J.C. Burges, and are under
  [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). See
  [site/data/LICENSE-DATA.md](site/data/LICENSE-DATA.md).
