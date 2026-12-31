# Continuous Alignment

This is an individual's research project, not an enterprise software program. Keep the model understandable and the development process inexpensive.

## Working rules

- Work on `development` for model, UI, and research changes. `main` is the deployment branch. Do not create additional branches or deploy unless explicitly asked.
- This file governs working practices when older documents disagree. Stay within the requested scope. Do not introduce workflows, release gates, build steps, browser runs, new test infrastructure, or expensive experiments without explicit approval.
- Prefer small, focused changes. For a refactor, preserve behavior and public interfaces unless the user agrees to change them. Do not change model assumptions to make results look better.
- Check the affected code first. Use a TypeScript compile and only the relevant, inexpensive checks when needed. A small before/after simulation comparison is sufficient for a behavior-preserving refactor. Do not automatically run full validation, regenerate report evidence, or run browser tests.
- Report what changed, whether behavior was checked, and anything that remains uncertain. Do not claim a deployment, test result, or model result that was not verified.

## TypeScript and architecture

Follow the Google TypeScript Style Guide and these project-specific preferences:

- Use two-space indentation, descriptive names, and `const` unless reassignment is necessary. Keep functions short and focused, with few parameters. Use named properties rather than positional arrays or tuples when the values represent distinct concepts.
- Use a single named object parameter with destructuring for model functions, methods and constructors that accept multiple inputs, and update their contracts and call sites consistently. Destructure the individual data properties a function consumes instead of repeatedly accessing the input object. Keep simple, conventional mathematical operations and established external APIs positional where that is clearer. Destructure local data and return values as well when it improves readability. Keep stateful objects intact when their identity, method receiver, or changing values matter; avoid destructuring mutable values prematurely.
- Keep a supplied immutable configuration object instead of copying its individual values into member variables. Destructure the configuration where its values are used. Store derived values and actual state separately; do not retain configuration that is only used during construction.
- Every `types.ts` file contains only type and interface declarations, constants, and their imports and exports. Never define executable functions or classes there, including functions assigned to constants.
- Organize code around meaningful domain concepts, not generic piles of functions. Classes and functions are both acceptable; do not use static methods. Avoid needless wrappers, generic coordinators, and objects created merely to hide member variables.
- Keep the flat saved configuration at the public boundary. Each domain owns its configuration types; the root configuration imports and assembles them. Only model-wide orchestration and continuation simulations consume the aggregate configuration.
- Encapsulate each concept: expose only what its callers need. Keep implementation details private and export only the public boundary of a directory through its `index.ts`. Do not import another domain's internal files. Put genuinely shared contracts in `model/common/types.ts`; do not create unnecessary files for isolated helpers.
- External UI, research tools and report generators import model functionality only through `model.ts`; tests may import internal modules directly. The public API accepts configuration and plain checkpoint data and returns observations, not live domain objects. Keep internal investment and factory contracts out of public exports. Snapshots contain data only; their owning domains reconstruct objects on resume.
- Model modules may import from their own directory and descendants, or from the shared `model/common/` directory. No other parent-relative imports, including type imports. Parent-level code assembles its child modules using public boundaries. Common contains shared contracts and primitives, never domain implementations.
- Use the model's vocabulary consistently: alignment need, question, implementation, detection channel, detection investment, investment queue, resolution, confidence, uncertainty and expenditure. Use detection rather than examination in new domain code; retain legacy configuration names where compatibility requires it.
- The engine coordinates execution. An investment determines its own economic value and executes its own behavior. The investment queue handles investments, not specific investment types. Keep domain operations and result observations with their natural owners. Each turn is 15 working minutes (1/32 of a person-day); external effort and duration parameters remain in days. The project owns elapsed time and the engine advances it once per cycle. Expenditure accounts for effort, not time. Team size is a positive integer. People retain their assignments until an investment or detection session completes, the work is cancelled, or the project releases; only free people receive new assignments. The queue compares marginal economic value and eligibility, not domain type. Investments must not expose their kind as a property; activity classifications belong to events and participation records. Individual questions, implementation needs and reviews use one person; reviews exclude their implementation author. Each detection session has the configured elapsed duration (at least one simulation interval). Additional participants may join for its remaining duration, paying their own effort and changing effectiveness through a coordination penalty; they do not shorten the session. All assignments precede work, with discoveries and resolution/review consequences settled at interval end. Partial progress, authored work and assignments survive snapshots. Report activity by day independently of the execution interval. Each of the four detection channels is itself a persistent investment. Implementation-discovery weights are configured per channel (currently future-what 1, others 0); do not introduce a separate implementation-discovery investment. Investments notify their attached listeners synchronously; Detection channels observe implementation and resolution events before the project state changes; future channels transfer their confidence deficit directly to their existing counterpart. The project calculates combined confidence from its channels; release economics belongs to the release policy. The queue selects investments and does not expose domain state. Keep project consequences distinct from the investments that reveal them.
- Comment non-obvious model assumptions, units, constants and decisions. Do not invent hardcoded probabilities, priorities or unrelated forecasts to force a desired outcome.

## Model invariants

- An alignment need is either an implementation need or a question to resolve. Detection discovers alignment needs; resolving questions can create implementation needs.
- At discovery, sample research work uniformly from zero to the complexity-adjusted affected area, independently of severity; hypothetical questions use half that maximum. Persist the sampled research work, not a new difficulty parameter. Severity still influences how much research is forgone under urgency.
- Questions can be resolved provisionally under work scarcity. Urgency is `max(0, 1 - outstanding needs / team size)` using open implementation, questions and pending reviews, recalculated on each investment update during resolution and preserved in snapshots. When urgency changes, the required research effort changes; the assigned person remains committed until the question completes. The skipped fraction of research is urgency × (1 − severity); retain setup effort and at least one work interval where the full cost permits. Research forgone is based on actual effort spent, not the latest planned cost. The affected unresearched work adds density × 0.5 × that work to the subject channel's confidence deficit, independent of environmental decay. Future questions allocate the portion built since discovery to their existing counterpart; review feedback maps to existing-how. This is a provisional-resolution heuristic, not a calibrated decision optimizer or a model of the correctness of a particular guessed answer. The question owns the decision. The queue does not inspect needs.
- For live questions required at release, economic value includes an estimate of the capacity saved by overlapping research with implementation rather than postponing it. The bound is the lesser of outstanding implementation effort and remaining resolution duration × potential idle people, where other open questions and pending reviews count as alternative work. This is an optimistic overlap estimate, not a critical-path forecast; detection alternatives are not estimated. Hypothetical detection discovery estimates are unchanged; overlap value does not change the required resolution duration.
- The project owns references to identified implementation needs and the shared gross work-unit clock. Question resolution obtains excess identified implementation from the project; each affected need reduces itself and submits its own surviving work for review if cancelled. The queue is not a source of domain state.
- A new project starts with no identified implementation to build. Work becomes available through detection or consequences of a discovered question. A resumed snapshot may already contain identified work.
- Actual scope is fixed in the fixed-scope model. The project establishes initial understood scope using the estimated undiscovered scope correction from the detection channels. After initialization, only question resolution may change understood scope. Detection must not reconcile scope directly against the actual target, even when the confidence deficit approaches zero. Rework expenditure does not increase actual scope. Detection duration is fixed by configuration, not scope or staffing. Effectiveness (default 0.4) is the fraction of the confidence deficit removed by one person in a full session at the reference scope and complexity; smaller or larger actual scope changes effectiveness, not duration. Additional participants contribute opportunities but coordination reduces group effectiveness. At reference scope, n full-session participants with individual effectiveness E restore a fraction 1-(1-E)^m of the deficit, excluding confidence decay, where m=n/(1+(n-1)^2/15). Effectiveness peaks at four participants and then declines; staffing remains an economic decision, not a hard limit. Never dynamically rescale session duration.
- **Confidence and uncertainty are distinct.** The passage of time increases the confidence gap through confidence decay; it does not establish that new uncertainty exists. Never describe confidence decay as increasing uncertainty. Detection restores confidence and may discover uncertainty; resolution addresses discovered uncertainty. Apply this distinction in code, comments, reports, and model discussions.
- **Confidence decay is an environmental constant, independent of the project.** The baseline value of 0.025 per working day is foundational; team-size exposure scales as `Math.sqrt(R / 10)` (unchanged at ten people); changing it is a last resort requiring explicit discussion, not a routine calibration lever or a way to rescue stalled simulations. Do not disguise a change to the constant with an arbitrary exposure multiplier. Explicit environmental sensitivity experiments are distinct from changing the baseline. See `docs/CONFIDENCE-DECAY.md` for the research basis and limits of calibration. Never say decay stops, slows, or changes as work progresses or exposure diminishes. Its effect on the project's confidence gap depends on exposure to environmental change; zero exposure means zero additional impact, not zero decay. Existing channels are exposed through built work; future channels through unbuilt work. An exposure-based implementation was attempted previously and failed; evaluate the approach experimentally rather than presuming it correct.
- The current model represents confidence as exp(-confidenceDeficit), where the nonnegative deficit is negative log confidence, not a count of actual alignment needs. The existing mathematics also uses it as a Poisson expectation for discoveries and latent-need estimates. That is a modeling assumption, not an identity between confidence and uncertainty. Retain the legacy snapshot field hiddenNeeds for compatibility only. Do not change these equations incidentally.
- The four detection channels are existing what, existing how, future what and future how. Each submitted code review is a finite investment; the project owns acceptance and pending-work facts, not a second review queue. An implementation need owns its unsubmitted review work and feedback opportunities; multiple implementation needs can be active. Code review and incidental implementation feedback discover existing-how questions using separate feedback provenance and the historical feedback random streams. Feedback is not a confidence channel (legacy serialized discovery source 2 is retained). Incidental feedback does not require a review investment. Use the same economic principles for comparable detection channels.
- Detection values both avoided rework and avoided future detection expenditure. Release is allowed when its implementation, review, resolution and confidence obligations are satisfied; unfinished detection does not block it. Required release detection goes through the investment queue; do not introduce a separate release-order optimizer. The current release-effort estimate uses observed scope and a no-further-decay bound for the combined confidence targets, with decay included during candidate detection. Required detection currently ranks by estimated release effort saved per effort spent. These are decision-model approximations, not validated economic assumptions.
- Progress and time schedules are channel-owned valuation preferences, not execution gates. Progress-based existing detection starts at the first nonzero milestone; future detection and time-based schedules start at zero. At a due milestone, a channel adds estimated project building effort directly to the value of initiating a session, independent of expected discoveries. Additional participants use ordinary marginal economic value. Its own completed detection advances its milestone past the current position. Ordinary priorities still apply and release scoring is unchanged. Existing commitments are never interrupted, and scheduling does not prohibit implementation or detection.
- Paid team capacity is charged each interval, including idle effort. Optional investments with nonpositive net value can use otherwise idle capacity. A person compares their value against the proposed assignment effort plus their consecutive unassigned time, resetting the latter on assignment. This is a waiting preference, not additional paid expenditure; existing productive priorities and release scoring remain unchanged.
- Detection effectiveness is bounded between zero and one. Do not add arbitrary tuning rules or change existing assumptions without discussing why.

## Task routing

Open only the named slice first. Search within that file or directory for the relevant symbol, then follow only the dependencies necessary to answer the question. Do not read the whole engine, unrelated UI or research code, historical specs, or generated evidence by default. `model.ts` is the stable public entry point, not the implementation.

| Task | Read first | Optional focused check |
| --- | --- | --- |
| Model refactor or behavior | Relevant owner in the model table below; inspect its callers only as needed | Compile; small paired simulation or named behavior test |
| Playground controls and presets | `ui/configuration.ts`, `ui/presets.ts`, relevant section of `ui/main.ts` | `tests/model-configuration.test.mjs` |
| Playground results and charts | Relevant section of `ui/main.ts`; `ui/experiment.ts`, `ui/activity.ts`, `ui/forecast-charts.ts` as needed | Named activity or forecast test |
| One report (copy, layout, charts) | Named viewer in the report table; `ui/reports/viewer.css` or `comparison-layout.js` only for shared changes | Saved evidence; targeted presentation check if needed |
| Report experiment or claim | Named generator and claim in the report table; inspect only the relevant saved data fields | Named claim on saved evidence, or authorized report experiment |
| Research/MCP | Relevant tool/schema/handler in `research/tools.mjs` or `research/server.mjs` | Named test in `tests/research.test.mjs` or `remote.test.mjs` |
| Build or deployment | `scripts/build.mjs`, relevant workflow; bounded CI error or status | No extra tests or simulations |

## Model code map

Paths in the check column are relative to `tests/`. These are starting points, not required suites. Historical specifications are for explicit archaeology; actual code is authoritative.

| Concept | Owner (read first) | Optional focused check |
| --- | --- | --- |
| Saved configuration, defaults and validation | `model/legacy-config.ts`, `model/config.ts` | `model-configuration.test.mjs`, named configuration test in `research.test.mjs` |
| Domain configuration types | `model/project.ts`, `model/alignment-needs/types.ts`, `model/detection/types.ts`, `model/release/index.ts` | Compile |
| Shared contracts | `model/common/types.ts` | Compile |
| Project scope, identified and completed work | `model/project.ts` | `model.test.mjs` (scope, accounting) |
| Effort, budget, time and expenditure summary | `model/expenditure.ts` | `model.test.mjs` (accounting, budget) |
| Participant assignment and investment selection | `model/investment-queue.ts` | `model-participation.test.mjs`, `economic-neutrality.test.mjs` (if investigating economics) |
| Simulation orchestration | `model/engine.ts` (specific method) | `model-participation.test.mjs`, named behavior in `model.test.mjs` |
| Checkpoint observation | `model/checkpoint-recorder.ts` | `model-forecast.test.mjs` (checkpoint/observation) |
| Question economics, execution and creation | `model/alignment-needs/question.ts`, `question-distribution.ts` | `model.test.mjs` (resolution, complexity) |
| Unresolved project consequences and scope corrections | `model/project.ts`, `model/alignment-needs/question.ts` | `model.test.mjs` (scope, accounting) |
| Implementation economics, sizing and progress | `model/alignment-needs/implementation.ts`, `model/project.ts` (gross build-unit progress and identified implementation), `question.ts` (scope corrections) | `model-review.test.mjs` (need ledger, sizing), `model.test.mjs` (scope) |
| Need factory and implementation history | `model/alignment-needs/factory.ts`, `report.ts` | `model.test.mjs` (accounting), `model-review.test.mjs` (need ledger) |
| Detection channels and investments | `model/detection/channel.ts` | `model-detection-loop.test.mjs`, `examination-economics.test.mjs` (only relevant case) |
| Confidence, decay and risk transfer | `model/detection/channel.ts` (decay and transfer), `model/project.ts` (combined confidence) | `model-confidence.test.mjs` |
| Detection investment availability and schedule valuation | `model/detection/channel.ts` | `model-scheduling.test.mjs`; `economic-timing.test.mjs` only for timing economics |
| Code review and work acceptance | `model/detection/code-review.ts` (individual review), `model/project.ts` (acceptance), `model/alignment-needs/implementation.ts` (submission and incidental feedback) | `model-review.test.mjs` |
| Confidence, discovery and review reporting | `model/detection/report.ts` | `model-confidence.test.mjs`, named accounting case in `model.test.mjs` |
| Release requirements and detection valuation | `model/release/index.ts`, `model/detection/channel.ts` | `model-acceptance.test.mjs`, `economic-release.test.mjs` |
| Release completion and panic reporting | `model/release/report.ts` | `model.test.mjs` (release panic) |
| Estimated delivery quality | `model/release/audit.ts` | `model.test.mjs` (fixed-scope delivery accounting) |
| Forecasts and continuation simulations | `model/forecast.ts` | `model-forecast.test.mjs` |
| Random streams | `model/common/random.ts` | `model.test.mjs` (repeatable seeded trajectory) |
| Common helpers | `model/common/utils.ts`, `model/common/channels.ts` | Affected caller's test |

## Website and reports

- Preserve shared styling: one base rule for shared components, consistent site width and gutters, no page-local overrides for shared components. Keep responsive layout changes meaningful.
- Reports should begin with a familiar question, advance the argument on each slide, and end with what was learned. Use clear chart titles, labeled axes and units, consistent colors, and honest comparable scales. Omit redundant hero figures, legends and text.
- New report experiments inherit current model defaults for every parameter not deliberately varied or selected as a named scenario under comparison. Derive baseline detection effectiveness, baseline decay and complexity from defaults rather than hard-coding their former values. Keep old evidence and reproduction inputs unchanged until a report is regenerated.
- Make report evidence reproducible: distinguish baseline and supplemental runs, label model version and source, and keep downloads and reproduction paths aligned with the evidence actually shown. Do not regenerate evidence for copy or layout changes. Do not alter baselines or weaken claims to pass a check.
- Read the relevant section of `docs/REPORT-DESIGN.md` for presentation guidance; approved cross-report guidance should remain consistent. Do not interpret older documentation as authorization to run mandatory validation, browser audits, or deploy.

## Report claim routing

Report filenames retain historical names; use the exact IDs below. Viewers are in `ui/reports/`, generators in `scripts/`, and saved evidence in `report-results/<id>.json`. In `tests/report-claims.test.mjs`, search for `reportTest('<id>'` and read only that claim.

| Report ID | Viewer | Generator / additional evidence |
| --- | --- | --- |
| `release-panic` | `viewer.js` | `release-panic-report.mjs`, `release-panic-audit.mjs`; `release-panic-audit.json` |
| `illusion-of-progress` | `progress-viewer.js` | `illusion-of-progress-report.mjs` |
| `economics-of-listening` | `listening-viewer.js` | `economics-of-listening-report.mjs`; `detection-effectiveness-report.mjs` for supplemental effectiveness |
| `when-waterfall-wins` | `waterfall-viewer.js` | `when-waterfall-wins-report.mjs` |
| `economics-of-batching` | `batching-viewer.js` | `economics-of-batching-report.mjs` |

The playground preview uses `default-experiment.json`, not a report claim. Shared experiment configuration lives in `scripts/report-configuration.mjs`. Read `docs/REPORT-REGRESSIONS.md` only for the relevant scientific claim or historical comparison; its workflow rules are superseded by this file.

## Execution and context budget

- For a structural refactor, first use `npx tsc --noEmit` as needed, then a small matched-seed comparison if runtime behavior could change. For a test requiring compiled JS, compile once with `npx tsc`; run `node --test --test-name-pattern '<name>' tests/<file>.test.mjs` to isolate the behavior. Do not change assertions to hide failures.
- Never print raw report JSON, whole per-seed arrays, telemetry, long simulation logs, generated HTML, build output or evidence diffs into context. Use `report-results/manifest.json` or `npm run report:summary` for provenance and counts; programmatically extract just the named fields for a chart or comparison. Use `git diff --stat` or `--numstat` for evidence changes.
- Existing experiments can be run with `npm run experiment -- <script-name.mjs> [args]` when an experiment is requested. It writes detailed output to a file and returns one status line. Use `CA_VERBOSE=1` only when necessary. Do not repeatedly poll unattended jobs, or repeat an experiment merely to recover its output.
- For validation already run, read `.validation/summary.md` first (`.validation/summary.json` for specific fields). Open only the named failure or delta from the indicated log file. Compare completion counts and relevant magnitudes, not just pass/fail.
- Optional commands below are tools, not gates. Do not run broad validation or regenerate evidence just because a file changed. Ask before expensive work; use the narrowest method that answers the question.

| Optional command | Purpose / cost |
| --- | --- |
| `CA_REPORT_EVIDENCE_ONLY=1 CA_REPORT_NAME=<id> node --test tests/report-claims.test.mjs` | Selected saved claim, no simulations; requires current evidence provenance. Add `CA_REPORT_HISTORICAL=1` only for explicitly historical evidence; not proof of current behavior. |
| `npm run validate:evidence` | Saved claims and provenance, no simulations by default. Do not add holdouts unless requested. |
| `npm run validate:presentation` | Builds from saved evidence and runs presentation checks, no simulations; not a routine requirement. |
| `npm run validate:fast -- --base <ref>` | Behavior tests and sentinel simulations. The current path router still references old model files and falls back to all suites/sentinels for new modules; prefer the named checks above. |
| `npm run validate:report -- <id>` | Regenerates one report (panic includes audit), checks claims; can be expensive. Only when requested. |
| `npm run validate:full` / `npm run refresh:reports` | Full experiment/holdout validation and promotion of a passing cached candidate respectively. Explicit authorization only; refresh does not run new simulations. |

For authorized evidence regeneration, preserve prior evidence, retain finding provenance and matched seeds, reuse completed report checkpoints, and review completion and claim changes. Never silently alter baselines, shrink approved samples, or weaken claims to make validation pass. `docs/VALIDATION.md` documents the existing command mechanics, not automatic obligations.

## Build and deployment

The build packages the checked-in model, website and saved report evidence. Do not add simulations, report validation, browser tests, or other verification steps to the build or deployment workflow. Deploy only on explicit instruction. Existing validation scripts are optional tools for specific investigations, not mandatory gates.
