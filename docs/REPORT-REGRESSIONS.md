# Reports as high-level model tests

Every report must also follow the [permanent report presentation standards](REPORT-DESIGN.md). Verify desktop and mobile presentation before release.

Reports are executable experiments as well as explanations. For each proposed
model change:

1. Run the unit and research tests and the independent economics regression.
2. Retain the preceding report JSON and regenerate every report using
   `npm run test:reports`. This runs the full report experiments and checks
   their qualitative conclusions against the actual generated data. It
   requires current engine provenance, not previously generated JSON.
3. Compare magnitudes, completion counts, and any changed directions with the
   previous reports. A passing test does not obviate this review: a changed
   magnitude or narrower conclusion may still warrant a report edit.
4. If a claim fails, investigate. Do not tune the model to the desired story,
   move the test's goalposts, or silently rewrite the conclusion. Record why
   a mechanism is broken or why the evidence no longer supports a claim.
   Retain a useful prior result as a historical observation if needed.
5. Commit the model/experiment input changes, run `npm run refresh:reports`,
   review the new results, and commit `report-results/` before deploying.
   CI checks conclusions on model-related PRs and changes.

## Saved evidence and inexpensive presentation builds

The seven JSON files under `report-results/` are the reviewed experiment
outputs, including the playground preview. The manifest records their exact
hashes, model version, compiled engine hash and generating commit. A normal
`npm run build` copies these files without running simulations or changing
report provenance. It rejects stale results if the model or experiment inputs
changed since generation. Use a Git checkout with the generating commit available
(CI fetches full history). `npm run test:reports` explicitly recomputes experiments
in `dist/` and checks conclusions without altering the committed evidence.
`npm run refresh:reports` explicitly recomputes and saves the evidence; commit
changed simulation inputs first. UI-only deployments run presentation and browser
smoke checks, not model suites or holdout simulations. Superseded deployment runs
are cancelled automatically.

The four high-level checks test the claims represented in the reports, not
immutable numerical snapshots. Matched seeds and fixed experimental settings
aid comparison. The independent examination-economics test uses a separate
holdout block. Report intervals describe Monte Carlo variation within the
model, not real-world certainty.

## Fixed-scope evaluation (development)

Comparison of the previous actual-scope report data against the fixed-scope
report data at the same configurations and seeds. Both use strict release
unless explicitly permissive.

- **Release panic:** 400-unit scale (16 seeds), Waterfall 26.34 -> 18.34 days,
  Agile 7.69 -> 7.86, CA 0.11 -> 0.04. 800-unit Waterfall 310.86 -> 190.68 days.
  On the 96-seed audit, cyclical Agile 7.52 -> 6.26, economic Agile 4.89 ->
  4.63, CA 0.078 -> 0.084. Main claim holds.
- **Illusion of progress:** at first 100% understood implementation (80 per
  preset), median remaining expenditure Waterfall 249.5 -> 152.4, Agile
  45.6 -> 57.6, CA 0.4 -> 0.4 person-days. At 90%, the Agile middle-80%
  range is 82.6–241.4 vs 49.1–76.7 for CA. Main claim holds.
- **Economics of examination:** at fixed cost 4, lowest tested expenditure
  moves from 523.4 at 2x to 387.3 at 1x. At costs 1 and 0.25 the minima
  also occur at 1x (356.4, 348.0). Thus the prior shift from 2x to 0.25x
  as examination became cheaper is not supported. All three tested
  curves retain interior minima. Normal-environment priority-strategy
  spreads change from 96.7 vs 19.7 to 55.6 vs 15.8 person-days (expensive
  vs inexpensive); savings from cheaper examination remain larger at
  higher decay (14.6 stable vs 102.3 volatile). Exact optimum is not
  established by six priority settings or 16 seeds.
- **When Waterfall wins:** 4 of 25 scheduled cost/decay grid settings have
  a credible Waterfall advantage versus 6 before. At cost 16, zero
  decay, medium complexity, 200 units, delivery plus estimated remaining
  corrective building is 348.2 vs 433.0 person-days; previous 531.5 vs
  553.7 (unclear). An independent 96-seed rerun gives 347.5 vs 421.0,
  a Waterfall saving of 73.4 PD (paired bootstrap interval 60.2–87.5).
  Economic-only wins also appear (3 vs none previously). The primary
  claim holds, and the expensive stable example is stronger. Under
  permissive release at 3200 units, batched Waterfall is cheaper than
  CA (6391.5 vs 7737.4) but leaves 119.7 known uncertainties open on
  average. Strict batched Waterfall completed 1/16, vs 0/16 previously;
  its effort remains unreported due to noncompletion.

The audit adjustment accounts for estimated remaining building, not the
full cost of discovering and resolving remaining issues or customer impact.
Do not infer equivalent quality from that metric.


## v0.26 development: module extraction review (2026-12-26)

The refactor is based on development commit `b9d29fe` (alignment-need
accounting and fixed randomized implementation extents), not deployed
v0.25. No economic rule, parameter, random draw, or report claim was changed
in the extraction. The public entry point remains compatible. Browser
assets, research packaging and evidence provenance include the new modules.

Full `test:reports` regenerated all five experiments and the preview.
The v0.26 before/after release-panic data, release audit, listening data,
Waterfall data, batching data and preview rows agree exactly (excluding
generation provenance). The 240-run Illusion of Progress experiment reproduces
the prior development probe (80/80 delivered per process; mean expenditure
1050.40 / 872.13 / 603.51 person-days for Waterfall / Agile / CA).
The tiny floating-point roundoff in three perfect-understanding assertions
reproduced on the unchanged development engine; the assertions now use the
existing numerical tolerance convention. Model, timing and research tests
otherwise passed; the expensive-examination holdout expected 48 completions
but sees 37 at priority 5, on both versions.

Two report-claim checks pass (Release Panic and Illusion of Progress); three
fail on existing v0.26 behavior:

- **Economics of detection:** 12/16 complete at fixed cost 4, priority 5,
  normal decay; 10/16 at priority 10; 10/16 at cost 4, priority 2, decay .05.
  Cost comparisons conditional on completion cannot establish the full
  original claim for these settings.
- **When Waterfall wins:** the expensive/stable 400-unit counterexample
  remains supported. The 200-unit independent holdout (96/96 per process)
  gives 364.22 vs 360.42 person-days (Waterfall vs Agile);
  paired difference +3.81, interval -0.02 to +7.61. The previous clear Agile
  advantage at this size no longer meets the specified criterion. The
  untouched development engine gives exactly the same holdout results.
- **Batching:** fixed setup cost 4, 64/64 per policy: selected progress
  schedule 374.55, selected time schedule 380.43, on-demand 370.05
  person-days. The paired selected time minus on-demand difference is
  +10.38 (interval +1.05 to +19.70); selected progress minus on-demand is
  +4.51 (interval -4.84 to +13.26). The previous no-clear-advantage claim
  no longer holds for both comparators. At the cheapest/most effective
  setting the selected progress/time/on-demand costs are 329.07/326.71/307.07,
  respectively. All these numbers precede the refactor.

No report thresholds, preset values, report arguments or saved evidence
were changed to hide these regressions. Stop before additional behavioral
changes or refreshing committed evidence; decide how to handle the
existing v0.26 findings explicitly.
