# The economics of batching (v0.24)

This report investigates whether the economically chosen amount of building
between deliberate examinations shrinks without imposing an examination cadence.

## Reproduce

Run `npm run build` (or `npx tsc && node scripts/economics-of-batching-report.mjs`
for only this experiment). The generated JSON includes every configuration,
seed, completion flag, gross building gap and expenditure. All calculations
use the unchanged v0.24 engine, fixed true scope, strict release, neutral
existing/future sensitivity and matched Agile/CA capability settings.

Batch size is the mean of a project's positive gross building gaps between
deliberate examinations, including the final building segment. Adjacent
examination actions without building are one interruption. Incidental learning
and code review are excluded. Average these project means over delivered
projects. The sum of gaps is checked against the gross building total.
The experiment has zero build variability, so the build-event expenditure
increment times build effectiveness is the gross building increment.

- 200-unit projects: 96 matched seeds (209000–209095), two confidence
  decay rates (.025 and .05), six overhead levels (4, 1, .25, .0625, .015625, 0 PD).
- 400-unit projects: 48 seeds (211000–211047), four overhead levels.
- Scheduled comparison: each overhead independently screens nine time and
  seven progress intervals on 12 training seeds (202000–202011). Each
  family's lowest measured complete mean on training is tested against
  economic timing on 48 independent matched seeds (203000–203047).
  Scheduled rules retain their existing in-period decision rule; this
  is a comparison of complete production policies, not timing alone.
- Effectiveness: 48 matched seeds (214000–214047) at rates 50, 100 and
  200 for each of two overhead levels.

3,840 simulations attempted. All headline and selected validation
configurations delivered. There is no fitting to external team data.

## Results and limits

For the normal 200-unit project, average batch size falls from 142.7
to 71.0, 15.3, 8.4, 4.3 and 0.9 gross building units with decreasing
overhead. In the volatile environment each corresponding batch is smaller.
At the three lowest tested costs the 200- and 400-unit projects have
similar batch sizes. Zero fixed overhead retains variable examination
effort; the finite decision granularity matters at the lower limit.

Adjusted cost is delivery expenditure plus estimated remaining corrective
building effort, not a complete lifecycle cost. Paired intervals are
bootstrap estimates of Monte Carlo variation; multiple comparisons are
exploratory. We cannot establish that economic timing always outperforms
optimized fixed schedules. The screening grid and training sample are
finite. Rate changes at the two tested costs also reduce the observed
mean batch size and expenditure; these findings do not identify a universal
optimal examination rate, batch size or general scaling law.
