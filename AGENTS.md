# Continuous Alignment

This is an individual's research project, not an enterprise software program. Keep the model understandable and the development process inexpensive.

## Working rules

- Work on `development` for model, UI, and research changes. `main` is the deployment branch. Do not create additional branches or deploy unless explicitly asked.
- Stay within the requested scope. Do not introduce workflows, release gates, build steps, browser runs, new test infrastructure, or expensive experiments without explicit approval.
- Prefer small, focused changes. For a refactor, preserve behavior and public interfaces unless the user agrees to change them. Do not change model assumptions to make results look better.
- Check the affected code first. Use a TypeScript compile and only the relevant, inexpensive checks when needed. A small before/after simulation comparison is sufficient for a behavior-preserving refactor. Do not automatically run full validation, regenerate report evidence, or run browser tests.
- Report what changed, whether behavior was checked, and anything that remains uncertain. Do not claim a deployment, test result, or model result that was not verified.

## TypeScript and architecture

Follow the Google TypeScript Style Guide and these project-specific preferences:

- Use two-space indentation, descriptive names, and `const` unless reassignment is necessary. Keep functions short and focused, with few parameters. Use named properties rather than positional arrays or tuples when the values represent distinct concepts.
- Organize code around meaningful domain concepts, not generic piles of functions. Classes and functions are both acceptable; do not use static methods. Avoid needless wrappers, generic coordinators, and objects created merely to hide member variables.
- Keep the flat saved configuration at the public boundary. Each domain owns its configuration types; the root configuration imports and assembles them. Only model-wide orchestration and continuation simulations consume the aggregate configuration.
- Encapsulate each concept: expose only what its callers need. Keep implementation details private and export only the public boundary of a directory through its `index.ts`. Do not import another domain's internal files. Put genuinely shared contracts in `model/types.ts`; do not create unnecessary files for isolated helpers.
- Use the model's vocabulary consistently: alignment need, question, implementation, detection channel, detection investment, investment queue, resolution, confidence, uncertainty and expenditure. Use detection rather than examination in new domain code; retain legacy configuration names where compatibility requires it.
- The engine coordinates execution. An investment determines its own economic value and executes its own behavior. The investment queue handles investments, not specific investment types. Keep domain operations and result observations with their natural owners.
- Comment non-obvious model assumptions, units, constants and decisions. Do not invent hardcoded probabilities, priorities or unrelated forecasts to force a desired outcome.

## Model invariants

- An alignment need is either an implementation need or a question to resolve. Detection discovers alignment needs; resolving questions can create implementation needs.
- A new project starts with no identified implementation to build. Work becomes available through detection or consequences of a discovered question. A resumed snapshot may already contain identified work.
- Actual scope is fixed in the fixed-scope model. Understood scope and completed work may change; rework expenditure does not increase the actual scope.
- Confidence is the probability that no hidden alignment needs remain. Detection discovers needs; resolution addresses known uncertainty. Do not conflate the two.
- The four detection channels are existing what, existing how, future what and future how. Code review is a separate feedback investment. Use the same economic principles for comparable detection channels.
- Detection effectiveness is bounded between zero and one. Do not add arbitrary tuning rules or change existing assumptions without discussing why.

## Model code map

`model.ts` is the stable public entry point. Read the relevant owner first, not the entire engine. Historical specifications are background, not a substitute for the current code.

| Concept | Owner |
| --- | --- |
| Saved configuration and conversion | `model/config/legacy.ts`, `resolve.ts` |
| Domain configuration types | Owning modules: `model/project.ts`, `model/alignment-needs/types.ts`, `model/detection/types.ts`, `model/release/index.ts` |
| Shared contracts | `model/types.ts` |
| Project scope and completed work | `model/project.ts` |
| Effort, budget and elapsed time | `model/expenditure.ts` |
| Investment selection | `model/investment-queue.ts` |
| Simulation orchestration | `model/engine.ts` |
| Checkpoint observation | `model/checkpoint-recorder.ts` |
| Question economics, execution and creation | `model/alignment-needs/question.ts`, `question-distribution.ts` |
| Discovered questions, scope reconciliation and audit | `model/alignment-needs/question-collection.ts`, `audit.ts` |
| Implementation economics, sizing and progress | `model/alignment-needs/implementation.ts`, `implementation-work.ts` |
| Public need factory and summaries | `model/alignment-needs/factory.ts`, `report.ts` |
| Individual detection channels and investments | `model/detection/channel.ts`, `detection.ts`, `projection.ts` |
| Shared confidence, decay and risk transfer | `model/detection/confidence.ts` |
| Detection investment creation and timing policy | `model/detection/factory.ts`, `policy.ts` |
| Code review and work acceptance | `model/detection/code-review.ts` |
| Confidence and detection expenditure reporting | `model/detection/report.ts` |
| Release requirements and detection planning | `model/release/index.ts`, `model/detection/acceptance.ts` |
| Release completion and panic reporting | `model/release/report.ts` |
| Forecasts and continuation simulations | `model/forecast/` |
| Random streams | `model/random.ts` |
| Common helpers | `model/common.ts` |

Existing focused tests live in `tests/`. Use the tests relevant to the requested behavior if needed (for example, `model-review.test.mjs`, `model-confidence.test.mjs`, `model-detection-loop.test.mjs`, or `model-forecast.test.mjs`). Do not add routine test or validation obligations to the build.

## Website and reports

- Preserve shared styling: one base rule for shared components, consistent site width and gutters, no page-local overrides for shared components. Keep responsive layout changes meaningful.
- Reports should begin with a familiar question, advance the argument on each slide, and end with what was learned. Use clear chart titles, labeled axes and units, consistent colors, and honest comparable scales. Omit redundant hero figures, legends and text.
- Make report evidence reproducible: distinguish baseline and supplemental runs, label model version and source, and keep downloads and reproduction paths aligned with the evidence actually shown. Do not regenerate evidence for copy or layout changes. Do not alter baselines or weaken claims to pass a check.
- For report edits, start with the relevant viewer in `ui/reports/` and shared `viewer.css`; for charts and experiments, use the corresponding report script and saved evidence. See `docs/REPORT-DESIGN.md` for presentation guidance.
- For playground controls start with `ui/configuration.ts`, `ui/presets.ts` or the relevant section of `ui/main.ts`. For research tools start with `research/tools.mjs` or `research/server.mjs`.
- Keep logs and evidence reads bounded. Read the relevant summary, not raw per-seed arrays or large generated files. Do not run costly validation, browser checks, or evidence regeneration unless explicitly requested.

## Build and deployment

The build packages the checked-in model, website and saved report evidence. Do not add simulations, report validation, browser tests, or other verification steps to the build or deployment workflow. Deploy only on explicit instruction. Existing validation scripts are optional tools for specific investigations, not mandatory gates.
