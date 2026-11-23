# Feature Specification: Interactive Neural Network Tutorial (Handwritten Digits)

**Feature Branch**: none (work on `master`; spec directory `specs/001-neural-net-tutorial`)

**Created**: 2026-11-23

**Status**: Draft

**Input**: User description: "Create a webpage or webapp, that is a tutorial on how neural networks work. Use the well known hand written number-recognition example for it. Make it very beginner-friendly with options to switch to an advanced view. It should be very detailed and specific on how the weights are updated, the learning process works etc."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Guided beginner walkthrough (Priority: P1)

A curious person with no background beyond basic school arithmetic opens the tutorial. They work
through it chapter by chapter. It starts with the problem of reading handwritten digits and shows
how an image becomes a list of numbers. It then explains what a neuron and its weights are, how
an image flows through the network to a guess, how the network measures how wrong it was, and
how exactly every weight is nudged to make it less wrong next time. Each chapter combines plain
language, everyday analogies and visuals built from real digit images and the real numbers of a
real network. One worked example follows a single digit image all the way through one complete
learning step, with every intermediate value shown.

**Why this priority**: This is the core value of the product. Without the explanatory path there
is no tutorial. On its own it already gives a complete, readable explanation of how a neural
network learns.

**Independent Test**: A test reader with no prior knowledge reads the beginner path start to
finish without using any other feature. Afterwards they can correctly answer questions about what
a weight is, how a prediction is produced and how a weight changes after a wrong prediction.

**Acceptance Scenarios**:

1. **Given** a first-time visitor on the start page, **When** they begin the tutorial, **Then**
   they see a table of contents, their position in it and a clear way to move to the next
   chapter.
2. **Given** a reader on the "images as numbers" chapter, **When** they look at an example digit,
   **Then** they can see the same image as a 28×28 grid of brightness values and identify the
   value of any individual pixel.
3. **Given** a reader on the weight-update chapter, **When** they follow the worked example,
   **Then** they see, for at least one specific weight, its value before the update, how much it
   was "to blame" for the error, the learning rate and its value after the update. The arithmetic
   connecting these values is written out.
4. **Given** a reader who finished the worked example, **When** the same digit is shown to the
   updated network again, **Then** the reader sees that the network's error on that digit
   decreased and that its confidence in the correct digit increased.
5. **Given** a reader who meets an unfamiliar term (e.g. "bias", "activation", "gradient"),
   **When** they select it, **Then** a short plain-language definition appears without leaving
   the current page position.

---

### User Story 2 - Switch between beginner and advanced view (Priority: P2)

A reader with a mathematics or programming background wants the precise version: notation,
formulas, matrix shapes, derivatives and the full chain-rule derivation of every weight update.
At any point they switch to the advanced view. The same chapters now show the formal treatment
alongside or in place of the analogies. Switching back returns them to the plain-language
explanation at the same place.

**Why this priority**: The user explicitly asked for this. It lets one tutorial serve both
audiences and gives beginners a way to go deeper when they are ready.

**Independent Test**: Toggle the view on any chapter and check that the content changes to the
advanced version, that the reader's position in the tutorial is kept and that every chapter has
both versions.

**Acceptance Scenarios**:

1. **Given** a reader in the middle of any chapter in the beginner view, **When** they switch to
   the advanced view, **Then** the advanced version of that chapter is shown at the same position
   and nothing needs to be reloaded or re-entered.
2. **Given** the advanced view of the backpropagation chapter, **When** the reader studies it,
   **Then** they see the mathematical notation defined, the derivative of each step and the
   chain-rule expression for the gradient of a weight in each layer. They also see the dimensions
   of every vector and matrix involved.
3. **Given** the advanced view of the worked example, **When** the reader looks at a weight
   update, **Then** the general formula is shown with the actual numbers substituted, at full
   displayed precision.
4. **Given** a reader who chose a view, **When** they return to the tutorial later on the same
   device, **Then** their last chosen view is applied.

---

### User Story 3 - Inspect a single learning step in detail (Priority: P2)

A learner wants to see exactly what happens during one learning step rather than only read about
it. In the step inspector they pick one training digit and advance phase by phase:

1. The pixels go in.
2. Each layer's weighted sums and activations are computed.
3. The output scores are compared with the correct answer and the error is computed.
4. The blame is passed backward layer by layer as gradients.
5. Every weight and bias is updated.

They can step forward and backward through the phases. They can select any individual weight or
neuron to see its exact numbers. For a miniature version of the network every single weight is
visible at once. For the full-size network the per-pixel weights and gradients of a selected
neuron are shown as an image.

**Why this priority**: The user stressed being "very detailed and specific on how the weights are
updated". The inspector shows this with real, inspectable numbers instead of a description.

**Independent Test**: Open the inspector, choose a digit, step through all phases and check
several displayed weight updates by recomputing them from the displayed inputs. They must match.

**Acceptance Scenarios**:

1. **Given** the inspector with a chosen training digit, **When** the learner advances through
   the phases, **Then** each phase is highlighted in the network diagram and explained in the
   current view's language.
2. **Given** the inspector at the backward phase, **When** the learner selects a specific weight,
   **Then** they see the values that its gradient was computed from, the gradient itself, the
   learning rate and the resulting new weight value.
3. **Given** the inspector after the update phase, **When** the learner runs the same digit
   forward again, **Then** the new output and error are shown next to the old ones.
4. **Given** the miniature network mode, **When** the learner opens it, **Then** every weight,
   bias, activation and gradient of that network is visible and labeled at the same time.
5. **Given** the full-size network mode, **When** the learner selects a hidden neuron, **Then**
   its incoming weights and their gradients are shown as images the size of a digit image, so the
   learner can see which pixels it reacts to and how the update changes that.

---

### User Story 4 - Watch the network learn (training lab) (Priority: P3)

A learner trains a network from random starting weights, right in the page. They choose a few
settings: learning rate, number of hidden neurons, batch size, number of passes over the data and
a random seed. Then they start, pause, advance one batch at a time or reset. While it trains,
they watch the error fall and the accuracy on unseen test digits rise. They see each hidden
neuron's weights evolve from noise into recognisable stroke patterns and see sample test digits
being classified correctly more and more often. If they pick a bad setting, such as a far too
large learning rate, they see training go wrong and get an explanation of why.

**Why this priority**: Watching learning over thousands of examples makes the process tangible.
But the tutorial and the single-step inspector already teach the mechanism without it.

**Independent Test**: Start training with default settings and check that accuracy on the test
digits reaches the target in SC-004. Then repeat with the same seed and settings and check that
the results are identical.

**Acceptance Scenarios**:

1. **Given** the training lab with default settings, **When** the learner starts training,
   **Then** charts of training error and test accuracy update live and the page stays responsive
   to all controls.
2. **Given** a running training session, **When** the learner pauses and then advances one batch,
   **Then** exactly one batch of updates is applied and the charts and weight images update
   accordingly.
3. **Given** a learning rate set to the maximum of its allowed range, **When** training runs,
   **Then** the tutorial detects unstable or diverging error. It shows a plain-language
   explanation and offers to reset.
4. **Given** two training sessions with identical settings and seed, **When** both are run for the
   same number of steps, **Then** they produce identical weights, error values and accuracy
   values.

---

### User Story 5 - Draw a digit and see the network's answer (Priority: P3)

A learner draws a digit with a mouse, finger or pen. They immediately see how the drawing is
converted into the same 28×28 brightness grid the network was trained on, how confident the
network is for each of the ten digits and which neurons light up. They can test the ready-trained
network or the one they trained in the lab. They can also send their drawing, with the label it
should have, into the step inspector to watch the network learn from it.

**Why this priority**: This is a strong motivating hook and connects the theory to the learner's
own input. But it adds no new concept beyond the forward pass.

**Independent Test**: Draw each digit 0–9 clearly and check the network's top answer and the
displayed confidences.

**Acceptance Scenarios**:

1. **Given** the drawing area, **When** the learner draws a digit and finishes the stroke,
   **Then** the normalized 28×28 version and the confidence for each digit 0–9 are shown within
   one second.
2. **Given** a drawing, **When** the learner clears it, **Then** the drawing area, the normalized
   image and the predictions are reset.
3. **Given** a drawing that is not a digit (or an empty area), **When** the prediction is shown,
   **Then** the tutorial explains that the network always picks one of the ten digits and that low
   confidence across all of them signals uncertainty.
4. **Given** a drawing and a label chosen by the learner, **When** they send it to the step
   inspector, **Then** the inspector opens with that drawing as its input and that label as the
   correct answer.

---

### Edge Cases

- **Diverging training**: the error grows or becomes undefined, for example because of an extreme
  learning rate. Training stops automatically, the issue is explained, and reset is offered.
  Charts never show broken or undefined values.
- **Empty or non-digit drawing**: a prediction is still shown, together with the uncertainty
  explanation (US5 scenario 3).
- **Drawing on a touch device**: drawing does not scroll or zoom the page.
- **Switching view during an animation or a running training session**: the animation and
  training continue, and only the explanatory content changes.
- **Leaving the training lab while training runs**: training pauses. Coming back resumes from the
  same state within the same visit.
- **Reloading the page**: training progress may be lost and the lab returns to its initial state,
  but the chosen view and the reader's last chapter are kept.
- **Slow or low-power device**: training runs more slowly but the page stays responsive.
  Step-by-step mode always works regardless of device speed.
- **Reduced-motion preference set in the operating system**: animations are replaced by
  instant state changes. No information is conveyed only through motion.
- **Very small screens (phone width)**: all chapters are readable without horizontal scrolling.
  Large diagrams can be panned or are simplified, and the full-size network's details stay
  reachable.
- **Numbers too long to display**: values are rounded consistently for display (fewer digits in
  the beginner view). The advanced view and the inspector always state the precision shown.
- **Interactive features unavailable in the browser**: all explanatory text and static figures
  remain readable, with a notice that the interactive parts need a current browser.

## Requirements *(mandatory)*

### Functional Requirements

**Tutorial content and navigation**

- **FR-001**: The tutorial MUST present an ordered sequence of chapters covering at least these
  topics:
  1. The digit recognition problem.
  2. Images as numbers.
  3. The single neuron (weights, bias, activation).
  4. Layers and network structure.
  5. The forward pass.
  6. Measuring error (loss).
  7. Gradient descent and the learning rate.
  8. Backpropagation.
  9. The weight update.
  10. The training loop (examples, batches, epochs, shuffling).
  11. Evaluation on unseen digits, including overfitting.
  12. Trying your own digit.
  13. Where to go next.
- **FR-002**: The tutorial MUST provide a table of contents, previous/next navigation, a progress
  indicator, and a stable link to each chapter that opens that chapter directly.
- **FR-003**: The tutorial MUST include at least one fully worked example. It follows one specific
  digit image through a forward pass, the error calculation, the backward pass and the update of
  every weight and bias, and shows every intermediate value used.
- **FR-004**: Every number shown in figures, worked examples and interactive tools MUST come from
  the actual computation of the network shown. Illustrative values that do not match the real
  computation are prohibited.
- **FR-005**: The tutorial MUST provide a glossary. Every technical term in the text MUST link to
  its glossary definition, which can be viewed without losing the reading position.
- **FR-006**: The beginner path MUST NOT require any mathematics beyond basic arithmetic
  (addition, multiplication, comparing numbers). Concepts like slopes or derivatives MUST be
  introduced through analogies and visuals before any symbol is used.

**Beginner and advanced views**

- **FR-007**: Users MUST be able to switch between a beginner view and an advanced view from
  every chapter and every interactive tool, at any time.
- **FR-008**: Switching views MUST keep the reader at the same chapter and section and MUST NOT
  reset any interactive tool or training session.
- **FR-009**: Every chapter MUST have content for both views.
- **FR-010**: The beginner view MUST use plain language, everyday analogies, color-coded visuals
  and rounded numbers.
- **FR-011**: The advanced view MUST add:
  - formal notation with every symbol defined;
  - vector and matrix formulations with their dimensions;
  - the derivative of every activation and loss function used;
  - the full chain-rule derivation of the gradient for weights and biases in every layer;
  - how gradients are averaged over a batch;
  - how weights are initialized and why;
  - the general update formula with the actual numbers substituted;
  - a demonstration that the computed gradients agree with a numerical (finite-difference)
    estimate.
- **FR-012**: The chosen view MUST be remembered on the user's device between visits.

**Single learning step inspector**

- **FR-013**: The inspector MUST let the user choose an input from the bundled training digits or
  from their own drawing. It MUST let the user set the correct label.
- **FR-014**: The inspector MUST divide one learning step into discrete phases: input, forward
  pass per layer, output and error, backward pass per layer, and update. Users MUST be able to
  step forward and backward through them.
- **FR-015**: For any selected weight or bias, the inspector MUST show:
  - the value before the update;
  - the quantities its gradient was computed from;
  - the gradient;
  - the learning rate;
  - the value after the update;
  - the arithmetic connecting them.
- **FR-016**: The inspector MUST offer a miniature network mode, small enough that every weight,
  bias, activation and gradient is visible and labeled at the same time. It MUST also offer a
  full-size network mode in which a selected neuron's incoming weights and gradients are shown as
  digit-sized images.
- **FR-017**: After the update phase, the inspector MUST let the user re-run the same input and
  compare the new output and error with the previous ones.

**Training lab**

- **FR-018**: Users MUST be able to start, pause, advance by exactly one batch, and reset a
  training session.
- **FR-019**: Users MUST be able to set, within bounded and labeled ranges: the learning rate, the
  number of hidden neurons, the batch size, the number of passes over the training data (epochs)
  and the random seed. Defaults MUST be chosen so that training succeeds (see SC-004).
- **FR-020**: During training, the lab MUST show live:
  - training error over time;
  - accuracy on held-out test digits over time;
  - each hidden neuron's incoming weights as an image;
  - a sample of test digits with the network's current answers, marked correct or incorrect.
- **FR-021**: The lab MUST detect unstable or diverging training, stop it, explain the likely
  cause in the current view's language and offer to reset.
- **FR-022**: Training with the same settings and seed MUST produce identical results.
- **FR-023**: Controls and navigation MUST stay responsive while training runs.

**Drawing your own digit**

- **FR-024**: Users MUST be able to draw a digit with mouse, touch or pen input, and clear the
  drawing.
- **FR-025**: The drawing MUST be converted to the same format as the training images, normalized
  in size and position to resemble them. The tutorial MUST show the converted version and explain
  why the conversion is needed.
- **FR-026**: The network's confidence for each of the ten digits MUST be shown for the current
  drawing, along with the activations of the network's neurons.
- **FR-027**: Users MUST be able to choose between a ready-trained network (available immediately,
  without any training by the user) and the network from their own training lab session, if they
  have one.

**Data, privacy and platform**

- **FR-028**: The tutorial MUST use a well-known public dataset of labeled handwritten digit
  images (28×28 grayscale, digits 0–9). Its source and license MUST be credited visibly.
- **FR-029**: The training digits, the test digits and the ready-trained network MUST ship with
  the tutorial. After the page has loaded, no feature may require an account, sign-up, server-side
  processing or further network access.
- **FR-030**: User drawings and training sessions MUST stay on the user's device. They MUST NOT be
  uploaded or collected, and the tutorial MUST NOT include any tracking.
- **FR-031**: All content and controls MUST be operable with a keyboard. Every visual MUST have a
  text alternative that conveys the same information. Color MUST never be the only way
  information is conveyed.
- **FR-032**: The tutorial MUST respect the user's reduced-motion preference.
- **FR-033**: The tutorial MUST be usable from phone width up to large desktop screens.

### Key Entities *(include if feature involves data)*

- **Chapter**: One unit of the tutorial. It has a title, a position in the sequence, beginner
  content, advanced content, the figures and tools it embeds, and glossary terms it uses.
- **Glossary Term**: A technical word with a plain-language definition and an optional advanced
  definition. It is linked from every chapter that uses it.
- **Digit Example**: One handwritten digit. It is a 28×28 grid of brightness values plus its
  correct label (0–9), and it belongs to the training set or the test set.
- **Network**: A layered arrangement of neurons with weights and biases between layers. Its
  configuration includes the number of hidden neurons and the activation and loss functions. The
  variants are miniature (inspector), full-size ready-trained and full-size user-trained (lab).
- **Learning Step**: One input passing through the network and one update. It records the input,
  every layer's weighted sums and activations, the output, the target, the error, every gradient,
  and every weight and bias before and after the update.
- **Training Session**: A sequence of learning steps grouped into batches and epochs. It is defined
  by its settings (learning rate, hidden neurons, batch size, epochs, seed) and records its error
  and accuracy history.
- **User Drawing**: The raw strokes the user drew, their normalized 28×28 version and, optionally,
  the label the user assigned.
- **View Preference**: The user's chosen view (beginner or advanced) and last visited chapter,
  stored only on their device.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A first-time reader with only basic arithmetic skills can complete the full beginner
  path, including the worked example, in under 60 minutes.
- **SC-002**: In a test with at least 5 beginner readers, at least 80% correctly answer at least 4
  of 5 comprehension questions after the beginner path. The questions are: what a weight is, how a
  prediction is made, what the error measures, in which direction a weight changes after an error,
  and what the learning rate controls.
- **SC-003**: Switching between beginner and advanced view takes effect in under 1 second and
  keeps the reader at the same section in 100% of tested chapters.
- **SC-004**: With default settings, the training lab reaches at least 90% accuracy on the
  held-out test digits within 5 minutes on a typical mid-range laptop. The ready-trained network
  reaches at least 95%.
- **SC-005**: For 100% of a sample of at least 20 weight and bias updates shown in the worked
  example and the inspector, recomputing the update by hand from the displayed values gives the
  displayed result, within the stated display precision.
- **SC-006**: When each digit 0–9 is drawn clearly and centered, the ready-trained network's top
  answer is correct for at least 8 of the 10 digits, and the answer appears within 1 second after
  the stroke ends.
- **SC-007**: The tutorial becomes readable within 3 seconds of opening it on a standard broadband
  connection. Once the page shows that it has finished loading, every feature works with the
  network connection switched off.
- **SC-008**: All chapters and tools can be completed using only a keyboard. All text meets common
  web accessibility contrast standards (WCAG 2.1 level AA).
- **SC-009**: The tutorial works on the current and previous major versions of the four most
  widely used browsers, on desktop and mobile.

## Assumptions

- **Language**: Tutorial content is written in English for this version. Translations are out of
  scope.
- **Audiences**: Beginner readers are curious adults or students with school-level arithmetic.
  Advanced readers are comfortable with derivatives, vectors and matrices (late high school or
  early university level).
- **Dataset**: The dataset is the classic MNIST handwritten digit dataset, published under a
  Creative Commons attribution license. A representative subset, large enough to meet SC-004, is
  bundled. The exact size is decided during planning, keeping the download small. The
  ready-trained network may be trained on the full dataset ahead of time.
- **Network type**: The network is a fully connected network with one hidden layer (784 inputs,
  a configurable number of hidden neurons, 10 outputs). The specific activation and loss functions
  are chosen during planning. The advanced view explains the choice and names common
  alternatives. Convolutional and other architectures are out of scope and mentioned only in
  "Where to go next".
- **Miniature network**: The inspector's miniature network uses a heavily downscaled input and
  only a few neurons, so every value fits on screen. It applies exactly the same learning rules as
  the full-size network.
- **Platform**: The tutorial is a static website that runs entirely in the user's browser, has no
  accounts or user management, and needs no server beyond static file hosting.
- **Persistence**: Only the view preference and last visited chapter are remembered, on the
  user's device. Training sessions are not saved between visits.
- **Out of scope**: Quizzes with scoring, saving or sharing trained networks, user-uploaded
  datasets and digit recognition from photos.
- **Project constitution**: Minimal dependencies, standard tooling, reproducible seeded randomness
  and the test-verified correctness of the mathematics (including numerical gradient checks)
  apply. They constrain the plan but not this specification's scope.
