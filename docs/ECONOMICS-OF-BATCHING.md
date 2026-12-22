# The economics of batching (v0.25)

> **Terminology:** The public reports follow the Continuous Alignment essays.
> “Examination” in this technical specification means **detection**; a known,
> unresolved uncertainty or question is one type of **alignment need**; known
> implementation work is another, accounted for separately as building. Parameter
> names and mathematical definitions remain unchanged. See the
> [current vocabulary](../README.md#continuous-alignment-vocabulary).


The earlier report incorrectly varied *opportunities* to examine: expensive
examinations were skipped at most checkpoints, making the initial curves
almost flat. Version 0.25 fixes the actual scheduled policies, not only
the report: progress and time triggers require one deliberate examination
at every checkpoint. The neutral expected-value score chooses the channel
and investigation effort; it cannot veto the examination. Existing/future
examination priorities are ignored on scheduled policies. The unchanged
release checks and code reviews are separate. On-demand examination uses
the v0.24 economic timing policy.

## Reproduce

Run `npm run build`, or `npx tsc && node scripts/economics-of-batching-report.mjs`.
The generated JSON contains all parameters and individual runs.

- Fixed true scope of 200 building units, 10 people, normal environment,
  medium complexity, strict release. Identical Agile work-item size, Senior
  building, code-review and resolution capabilities. Waterfall and Agile in
  this report refer to the examination trigger only, not complete process
  presets.
- Progress checkpoints: 100%, 50%, 25%, 10%, 5%, 2.5%, 1%.
  Time checkpoints: 40, 20, 10, 5, 2, 1, .5 days. Time and progress gates
  include the start; final release is independently examined. Missed
  checkpoints during a review are consumed, not backlogged.
- Fixed overhead in person-days / effectiveness: (4,50), (1,50), (.25,50),
  (.25,100), (.015625,100). Only cost or effectiveness changes in a step.
  An eight-hour person-day is used for overhead conversions.
- Select each schedule on 24 trial runs (226000–226023); evaluate each
  candidate and the on-demand policy on 64 fresh matched runs (227000–227063).
  Matched means the same random starting sequences, not identical outcomes.
  Selected candidates are not claimed to be global optima.
- 6,480 simulations, all completed. Each mandatory examination period is
  checked to contain exactly one deliberate examination. The gross building
  gaps sum to total gross building including rebuilding.

## Results

Mean delivery expenditure + estimated remaining corrective building
(person-days, not full lifecycle expenditure):

| Overhead / rate | Selected progress | Selected time | On demand |
|---|---:|---:|---:|
| 4 / 50 | 394.7 (25%) | 397.6 (10 days) | 393.2 |
| 1 / 50 | 367.3 (10%) | 364.5 (5 days) | 353.3 |
| .25 / 50 | 357.5 (5%) | 360.5 (1 day) | 340.0 |
| .25 / 100 | 358.9 (2.5%) | 355.3 (1 day) | 334.1 |
| .015625 / 100 | 347.5 (1%) | 346.8 (.5 day) | 327.9 |

At high examination cost the curve has an interior minimum: progress batches
at 100%, 25%, 1% cost 440.3, 394.7, 804.6 PD; time cycles of 40, 10, .5
days cost 440.2, 397.6, 1075.6 PD. Cheaper examination lowers costs and
shifts the attractive interval smaller. Doubling effectiveness at equal
overhead lowers the lowest observed scheduled costs, though the independently
selected progress candidate has a slightly higher validation mean due to
sampling/selection variability.

The high-cost on-demand comparison is inconclusive. At all four lower-cost
settings, paired 95% bootstrap ranges favor on demand over both selected
schedules, conditional on this workload and the tested set of intervals.
These ranges describe Monte Carlo variation, not empirically estimated
real-world uncertainty. The on-demand building gap shrinks from 70.7 to
3.0 gross building units. The experiment shows a mechanism, not a universal
advantage or an empirical calibration.

Previous report revisions remain in repository history.

