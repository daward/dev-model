# Reports as high-level model tests

Every report must also follow the [permanent report presentation standards](REPORT-DESIGN.md). Verify desktop and mobile presentation before release.

The current command and cache contract is [Validation workflow](VALIDATION.md); it supersedes older command sequences below. Reports are executable experiments as well as explanations. For each proposed
model change:

1. Run the unit and research tests and the independent economics regression.
2. Retain the preceding committed report evidence. Commit changed simulation
   inputs, then validate once with `npm run validate:full`; promote the
   passing candidate with `npm run refresh:reports`. Both the
   current engine provenance and independent holdouts are required.
   Use `npm run test:reports` for exploratory runs that should not be saved.
3. Compare magnitudes, completion counts, and any changed directions with the
   previous reports. A passing test does not obviate this review: a changed
   magnitude or narrower conclusion may still warrant a report edit.
4. If a claim fails, investigate. Do not tune the model to the desired story,
   move the test's goalposts, or silently rewrite the conclusion. Record why
   a mechanism is broken or why the evidence no longer supports a claim.
   Retain a useful prior result as a historical observation if needed.
5. Commit the reviewed `report-results/` and report changes before deploying.
   Do not regenerate the same experiments again solely to save the results.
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

## Combined-confidence acceptance allocation (development)
Release still requires the configured aggregate existing and future confidence,
with the existing strict/permissive known-question rule. Within each confidence
pair, the release detection calculation now considers leaving either channel
untouched or allocating the remaining hazard to equalize marginal investigation
effort above the decay floors. Candidate orders account for subsequent decay;
the engine recomputes after discoveries. The incremental fallback evaluates
the reduction of the combined confidence deficits per unit of detection effort.
There is no independent half-hazard target imposed at actual release. The
historical analytical timing projection remains unchanged in this patch;
the change is confined to release acceptance.

### Evaluation on identical experiment inputs (2026-12-26)

- All 114 model, research and timing tests pass, including three new
  acceptance tests. No new policy parameter or preset change.
- Release panic at 400 units, 16/16 per preset: Waterfall 35.10 -> 34.52
  elapsed days, Agile 7.82 -> 7.40, CA 0.62 -> 0.73.
- Illusion of progress at 90% known implementation, median remaining
  person-days: 390.34/120.20/46.41 -> 386.29/112.76/46.13
  (Waterfall/Agile/CA, 80/80 per preset).
- Detection economics: the same 560/576 runs complete. All 16 resource-limit
  failures have exactly the same recorded partial expenditures before and
  after this change; five did not reach first implementation completion.
  The remaining failures also consume overwhelmingly detection effort.
  The combined acceptance fix does not account for this regression.
- Independent economics: cost 4, priority 5 still completes 37/48;
  cost 1 passes both endpoint comparisons. Three of four neutrality
  regimes pass. At cost 4, decay .025, requirements/code complexity .5,
  the training-selected challenger (existing sensitivity 1, future .5)
  now saves 4.90 person-days on the 96-seed holdout against neutral
  (400.56 vs 405.46, paired interval 0.94 to 8.61). This is a new
  failed neutrality assertion, not grounds to tune sensitivities or
  weaken the acceptance criteria. The original analytical timing
  projection still uses the previous partition approximation, which
  should be considered independently when evaluating this result.
- Waterfall: the expensive/stable 200- and 400-unit benchmark means are
  unchanged (366.68 vs 361.60, and 734.22 vs 780.56 respectively, 16/16).
  The 96-seed 200-unit holdout paired difference is exactly unchanged
  (+3.8074, interval -0.0165 to +7.6130). The claim fails as before.
  The number of credible scheduled Waterfall wins in the 25-cell grid
  rises from three to four.
- Batching: the expensive setting's selected progress/time/on-demand
  means are now 371.97/372.77/366.96 person-days (64/64 each);
  scheduled minus on-demand paired intervals are -3.94 to 13.40 and
  -3.70 to 14.94, restoring the high-cost no-clear-advantage result.
  Selected intervals are 25% and 10 days. At the cheapest and most
  effective setting, means are 329.07/326.71/306.60, with both
  paired intervals positive (14.32 to 30.89 and 12.06 to 28.38).
  Mean building between economically triggered detection sessions
  falls from 73.88 to 3.08 units across the stages. All original
  batching claim assertions pass.

The complete canonical regeneration finished, and its claim suite passed
three of five checks (Release Panic, Illusion of Progress, Batching);
Detection Economics and When Waterfall Wins still fail. Independent
economics/neutrality checks pass six of eight including nested tests.
The new neutrality failure prevents treating this patch as a fully
validated replacement. Neither prior saved evidence nor report claims
have been edited; no deployment. The acceptance correction is separate
from the behavior-preserving refactor and can be reviewed independently.

### Detection timing: omitted cross-pair decay (2026-12-26)

The repeating high-priority economic detection loop was reproduced with
cost 4, priority 5, decay .025, seed 95011. Building stops at 192 of
192.5 understood units, and the review sequence alternates four channels
through essentially identical combined-confidence states until expenditure
reaches 4000 person-days. Each isolated timing table still predicts a
positive saving. The live timing decision omitted the decay and resulting
expected expenditure in the other pair during the proposed session.

Score each proposed detection session across both existing timing tables:
its own pair's projected acquisition and response cost plus the other
pair's projected loss of confidence during the session's setup and
investigation effort, compared with proceeding to the next build step.
No threshold, artificial detection limit, new parameter, or change to
the live stochastic world/decay model is required. The timing tables
remain a separable approximation; this is not a globally optimal joint
four-channel planner.

Targeted reruns at the same report settings and 4000-person-day budget:
cost 4 priority 5 decay .025 (48/48 vs 37/48 in the original independent
training block); priority 10 decay .025 (16/16 vs 10/16); priority 2 decay
.05 (16/16 vs 10/16). Mean expenditures are 464.80, 443.69 and 516.06
person-days, respectively; maximum across these 80 runs is 813.37.
Three regression cases pin formerly noncompleting seeds. All 27 targeted
model/acceptance/analytic timing tests pass. Full report regeneration
and independent neutrality/endpoint comparisons remain pending; the
earlier report results are not evidence for this new timing change.

### Saved report evidence

Report caches retain exact chart aggregates, reproduction configurations,
seed-level outcomes needed for statistical checks, and completion counts.
Do not check in unused event telemetry, repeated validation rows, or full
building-gap sequences when their exact count, sum and minimum suffice.
The compact storage format removes repeated configurations and record keys;
the presentation build decodes it into normal named-field JSON without
running the model. `npm run compact:reports` migrates checked-in evidence
without simulation and preserves its generating version and revision.
`npm run test:report-storage` checks the cache and codec. Regeneration and
claim tests still use the full experiment output before compaction.

### Efficient report work

Treat report data as machine-readable evidence, not model-context input.
Use `npm run report:summary` for a bounded inventory and query only the
specific statistics needed for the current question. Do not print raw JSON,
per-seed arrays, traces, entire generated HTML, or full simulation logs into
an assistant's context. Redirect large logs to files; report concise test
results and failure locations. Tests comparing large objects should identify
the failed file or assertion, not dump the entire payload.

For presentation changes, run storage and presentation checks against saved
results; do not invoke the model. For changed model behavior, generate the
experiments once at the approved sample sizes. After `npm run refresh:reports`,
use `npm run test:report-claims` to test the already generated result (including
the independent holdout simulations), rather than `npm run test:reports` again.
The latter is for cases where fresh experiments are actually needed.
Do not reduce sample sizes, alter seeds or weaken claims simply to save time.

Individual outcomes are not retained when no consumer needs them: keep
aggregate statistics, completion counts, reproducible configuration and
seed ranges, plus the specific seed-level measurements needed for current
claim checks. Discard unused prediction observations after fitting and unused
paired outcomes after computing the intervals. Raw experiments remain
reproducible at their recorded generating revision.

### v0.26 release validation (2026-12-26)

After correcting the detection loop, the complete model/research/analytic
timing suite passes (111 tests). The two inexpensive/expensive endpoint
experiments pass (6 tests); the four neutral-sensitivity regimes pass,
using the original training and independent holdout sizes and seeds. In
the previously failing cost-4 normal-decay regime, the neutral holdout
mean is 413.15 person-days and the training-selected challenger is
412.94 (paired difference -0.21; interval -5.62 to +5.06).

The independent expensive/stable size comparison (96 matched seeds per
policy and size) estimates Waterfall minus Agile as +3.81 person-days
at 200 units (interval -0.02 to +7.61), and -47.64 at 400 units
(interval -52.49 to -42.85). The small-project outcome is inconclusive.
The qualitative report test now checks that the relative cost of
Waterfall decreases with size, while retaining the original requirement
that Waterfall win the 400-unit holdout. It no longer requires a
statistically clear Agile win at 200 units.

Five of six independent economic timing comparisons pass. The Senior
high-decay case (decay .05, 200 units, 96 seeds) is an important
remaining limitation: on-demand neutral adjusted expenditure 504.35,
mandatory progress-based detection every 10% 478.69, paired difference
(scheduled minus economic) -25.67, interval -43.28 to -8.41.
The progress-based result is identical with neutral and screened
sensitivities. Mean detection effort is 51.85 versus 68.66 person-days,
respectively: the economic policy investigates too little in this
case. Doubling economic sensitivity improves the holdout to 492.51
but does not close the gap. This is a diagnostic, not a basis for
retuning the default or hiding the failing benchmark.

The economic policy is a separable approximation, not a proof of
global optimality. This benchmark remains a failed validation check.
Do not promote to main until the limitation has been addressed or
explicitly accepted as a release exception.

### Unattended validation

Use `npm run validate:reports` as the normal release report check. It builds
from the saved cache (no experiment regeneration), runs the claim checks
including their independent holdouts, and checks storage and presentation.
Use `npm run validate:reports -- --refresh` only when a fresh experiment
set is necessary, or `--built` to check results already built in the same
checkout. Full logs are file-backed under `.validation/reports/`; the only
console output is a bounded pass/fail summary and short failure messages.
The command exits nonzero on any failed check.

GitHub's Report conclusions workflow runs the same command using checked-in
evidence; a manually dispatched refresh explicitly generates new results.
Its job summary provides the findings and its artifact retains results
and complete logs. Do not supervise the workflow in the conversation:
start it once, let it finish independently, and consult the summary when
a decision is needed. Do not repeat validation merely to retrieve results.

The completed v0.26 report refresh has 576/576 detection economics
completions. Three of five qualitative claims pass: Illusion of Progress,
Economics of Detection and When Waterfall Wins. Release Panic's adjusted
cost advantage for economic Agile over scheduled Agile is inconclusive
(mean 4.57, paired interval -13.00 to 22.33 person-days). The lower-cost
on-demand versus separately selected progress schedule in Batching is
also inconclusive for one tested capability (mean 7.57, interval -0.83
to 15.53 person-days). Storage and presentation checks pass 11/11.
The new evidence is for development review only, not authorization to
deploy; the two report failures and independent high-decay benchmark
remain open.

### v0.26 claim review (approved)

On-demand detection alone at unchanged Senior capabilities increased release panic by 4.03 elapsed days (96 matched seeds; paired interval 2.54 to 5.55). The total-work advantage was inconclusive. Release Panic now asserts the late-work result and retains the improved-capabilities comparison. Batching establishes on-demand cost advantage at two person-hours and the two cheaper/more effective settings; one person-day is inconclusive, not a required win. Original sample sizes and results are unchanged. Saved claims pass 5/5, storage/rendering and swipe checks pass 6/6. The independent high-decay timing benchmark remains unresolved; no deployment authorization follows from the report checks alone.

### v0.26 accepted economic timing limitation

The independent 96-seed Senior benchmark (200 units, confidence decay 0.05) found the screened 10% progress schedule cheaper than current neutral on-demand timing by 25.67 person-days (95% paired interval 8.41–43.28). The time-based comparator did not show this failure. This single progress comparator remains an executable TODO for v0.26 with explicit release approval; all other timing checks remain blocking. No model parameters or statistical thresholds were changed to make this comparison pass. On-demand detection is not inherently superior without improved capabilities.
