# Continuous Alignment repository instructions

## Task checklists

- CSS reuse: shared components (cards, frame, chart typography, disclosures, controls) have one base rule in the shared stylesheet. Remove superseded rules instead of adding overrides; reserve responsive rules for genuine layout differences. No page-local style blocks for shared components.
- Layout: the shared site width, outer gutter and top offset in `ui/style.css` apply to the header and every main page, including reports. Use one report content gutter in `ui/reports/viewer.css`; never set page-specific widths or height-dependent horizontal padding. Reserve scrollbar space so navigation cannot shift the grid.
- Report changes: familiar graph-free introduction; each slide advances the argument; conclusion introduces nothing new; shared frame and CSS, arrows at opposite ends of the green heading; centered chart title, ascending numeric x-axis, explicit quantity and units on both axes, rotated y-axis label; explicit final "What did we learn?". Approved feedback becomes a permanent cross-report rule unless report-specific. Use saved evidence; never regenerate for copy or layout. See [report design standards](docs/REPORT-DESIGN.md) when editing presentation.
- Model changes: targeted behavior tests, then `validate:fast` against the nearest relevant base; full validation and review of magnitude/completion changes before promoting refreshed evidence. Preserve statistical claims. See [report regression requirements](docs/REPORT-REGRESSIONS.md) for investigation, not routine reading.
- Evidence refresh: committed inputs, matching passing full-validation receipt, `refresh:reports`, review summary and deltas; explicit approval for baseline changes.

## Task routing

Open only the named slice first; search within that path for the function or symbol. Do not load adjacent surfaces or historical specifications by default.

| Task | Read first | Targeted check |
| --- | --- | --- |
| Playground controls/presets | `ui/configuration.ts`, `ui/presets.ts`, relevant section of `ui/main.ts` | Configuration tests / presentation |
| Playground results/charts | Relevant section of `ui/main.ts`; `ui/experiment.ts`, `ui/activity.ts` or `ui/forecast-charts.ts` as needed | Targeted model/UI check |
| One report | Its viewer: `viewer.js` (panic), `progress-viewer.js`, `listening-viewer.js`, `waterfall-viewer.js`, or `batching-viewer.js` in `ui/reports/`; named helper in `comparison-layout.js` or rule in `viewer.css` | Optional targeted check |
| Report experiment | Matching `scripts/*-report.mjs` and named section of `tests/report-claims.test.mjs` | `validate:report -- <name>` |
| Research/MCP | Relevant tool/schema/handler section of `research/tools.mjs` or `research/server.mjs` | Named research test |
| Build/deploy | `scripts/build.mjs`, relevant workflow and bounded CI summary | Saved evidence/presentation |
| Current model specification | `docs/MODEL-v22.md`, applicable fixed-scope/economic-timing amendments and alignment-needs spec | Named model test |

Historical specifications are for explicit archaeology. Search results omit generated evidence; use targeted programmatic queries for needed statistics. Use `npm run experiment -- <script-name.mjs> [args]` for direct exploratory scripts; default output is one bounded status line and file-backed logs. Set `CA_VERBOSE=1` only when detailed live output is needed. Do not invoke noisy legacy script entry points directly in chat.

## Model code map

Read the relevant implementation and targeted tests first; do not load the whole engine by default. `model.ts` is the stable public entry point, not the implementation.

| Task | Implementation | Tests |
| --- | --- | --- |
| Inputs/defaults | `model/config.ts`, validation in `model/engine.ts` | `tests/model-configuration.test.mjs`, `tests/research.test.mjs` |
| Confidence, decay, detection and resolution costs | `model/economics.ts` | `tests/model-confidence.test.mjs`, `tests/model.test.mjs`, `tests/examination-economics.test.mjs` |
| RNG, priors, discovery draws | `model/random.ts` | `tests/model.test.mjs` (determinism, scope) |
| Implementation needs and review | `model/build-queue.ts`, review transitions in `model/engine.ts` | `tests/model-review.test.mjs` |
| Economic timing | `model/timing.ts` | `tests/timing-analytic.test.mjs`, `tests/economic-timing.test.mjs` |
| Release acceptance | `model/acceptance.ts` | `tests/model.test.mjs` (release) |
| Forecast branches | `model/forecast.ts`, `model/types.ts` | `tests/model-forecast.test.mjs` |
| Audit and accounting | `model/result.ts` | `tests/model.test.mjs` (accounting, release) |
| Main state transitions and scheduled detection | `model/engine.ts` | `tests/model-scheduling.test.mjs`, `tests/model-confidence.test.mjs` |
| Saved evidence and packaging | `scripts/engine-provenance.mjs`, `scripts/build.mjs`, `research/package.mjs` | `tests/saved-results.test.mjs`, `tests/report-claims.test.mjs` |

Use Node's `--test-name-pattern` to target a named behavior while iterating. Run all relevant suites and the qualitative report claims for model changes. Do not create seeded-output snapshots or characterization tests.

## Branch management

Keep `main` as the validated deployment branch and `development` as the single integration branch for model, UI, and research work. Avoid additional long-lived branches; temporary branches are exceptional and must be removed after their work is integrated or explicitly superseded. Do not add deployment gates without explicit user approval.

## Report data and execution budget

Follow [Validation workflow](docs/VALIDATION.md). For ordinary model changes, use `npm run validate:fast -- --base <ref>` with the nearest relevant base. For a specific report use `npm run validate:report -- <name>`; full report validation is an evidence-refresh gate, not an exploratory command. Deployment is a separate build from checked-in evidence, with a hard two-minute job timeout. Never add simulation, holdout, or browser-suite runs to the deployment workflow; run optional targeted checks independently. This rule takes precedence over earlier deploy-gate guidance.

- Never load raw report JSON, whole per-seed arrays, telemetry, long simulation logs, generated HTML, or raw evidence diffs into conversation context. Read only `.validation/summary.md` and specific named failure excerpts. Use `git diff --stat` or `--numstat` for evidence.
- Optional targeted checks may use saved evidence without simulations.
- Use `validate:full` once for changed model or experiment inputs. It checkpoints reports and records a passing receipt only if all claim checks pass. Use `refresh:reports` to promote that validated cache after committing inputs; do not regenerate to save evidence.
- Do not supervise unattended validation by polling continuously. Keep detailed logs in files, consult the bounded summary when needed, and do not repeat experiments merely to recover output.
- Store only chart statistics, completion counts, configurations and per-seed outcomes needed by claim checks. Baseline updates require explicit review and approval. Never shrink approved full sample sizes or weaken a claim to make validation pass. Model evidence refresh retains its existing validation requirements.

Report language: use everyday questions tied to chart variables; say days of work for review setup in narrative, keep precise units on axes, and explain technical details in methodology. Omit redundant hero figures and single-series legends unless needed to interpret the chart. Takeaways must offer insight beyond restating the graph.

## Build and deployment scope

Do not add CI workflows, build steps, deployment gates, mandatory audits or permanent validation requirements without explicit user approval. Editorial and cosmetic changes require no full regression or browser suite. Use only targeted independent checks when useful; do not investigate unrelated failures unless asked. Preserve existing model regression tests and saved evidence.
