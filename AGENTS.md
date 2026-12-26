# Continuous Alignment repository instructions

When creating or revising a report, follow [the permanent report presentation standards](docs/REPORT-DESIGN.md) as requirements, not suggestions.

- Treat approved report feedback as a permanent cross-report requirement unless explicitly report-specific. Update the specification and applicable tests in the same change.
- Every report begins with a dedicated, graph-free introduction: a familiar problem, a question, then the experimental setup. Every report ends with what was learned. Every intermediate slide must advance the argument; remove redundant comparisons. Conclusions synthesize only concepts and evidence established earlier in that report.
- Use the shared report frame and stylesheet; previous/next controls belong at opposite outer edges of the dark green headline with the title between them, never beside charts or in the white toolbar.
- Audit all five rendered reports at mobile and desktop widths before deployment; editorial quality requires human-readable review as well as automated checks.
- Presentation-only changes use checked-in simulation results; do not regenerate them or run model sweeps.
- Give each chart a clear, descriptive title.
- Put the y-axis quantity and units beside the vertical axis, rotated 90 degrees.
- Numerical x axes increase left to right; keep the ticks and data aligned.
- Put the x-axis quantity and units directly beneath the tick labels.
- End every report with an explicit "What did we learn?" slide.
- Check chart labels and layout on mobile and desktop; use existing data for fast presentation-only checks, and do not weaken report claims to make tests pass.

For changes to model behavior, also follow [report regression requirements](docs/REPORT-REGRESSIONS.md).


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

Keep `main` as the validated deployment branch and `development` as the single integration branch for model, UI, and research work. Avoid additional long-lived branches; temporary branches are exceptional and must be removed after their work is integrated or explicitly superseded. Do not deploy unvalidated development changes.

## Report data and execution budget

- Never load raw report JSON, whole per-seed result arrays, telemetry, entire generated HTML, or long simulation logs into the conversation context. Use `npm run report:summary` and targeted queries that return only needed statistics and concise failures.
- Store only chart statistics, completion counts, reproducibility inputs, and individual outcomes required by current claim checks. Do not check in unused raw observations or redundant derived data.
- Do not repeat simulations for presentation work. For model changes, generate once at the approved sample sizes; after `npm run refresh:reports`, run `npm run test:report-claims` against the existing output rather than regenerating it. Independent holdouts are still required. Never shrink sample sizes or weaken claims just to make a run faster.
- Keep output bounded: redirect verbose logs to files and inspect specific failures rather than streaming all results. Run `npm run test:report-storage` for cache and rendering changes.

- Use `npm run validate:reports` for the bounded report validation summary; pass `-- --refresh` only for explicitly needed fresh evidence. Prefer the unattended GitHub Report conclusions workflow for full report validation. Never sit in a long-running conversation polling or streaming validation output. Start once, retain logs/results, and review the bounded summary once the job finishes. A failed report claim remains a release blocker unless explicitly resolved or accepted.
