# The economics of batching (v0.24)

This revised report follows the experimental progression: establish the
economic limits of scheduled progress gates and time cycles; make examination
cheaper; make examination more effective; then remove the schedule. It asks
whether the on-demand policy beats the best screened scheduled controls
at identical capabilities, not merely whether batches get smaller. The
earlier batch-size, project-size, and volatility study is preserved in
the prior report revision (commit 8e6a617df88a3c9c0a6f3547b4ef2f044ddf7b0c).

## Reproduction and controls

Run `npm run build` (or `npx tsc && node scripts/economics-of-batching-report.mjs`
for only this experiment). The generated JSON records every configuration,
training and validation outcome, gross building gap, and expenditure.

- 200 true building units, 10 people, fixed scope, strict release,
  normal environment (.025 confidence decay), medium complexity, neutral
  existing/future sensitivity; same Agile story size, Senior building,
  code review and resolution capabilities throughout. These comparisons isolate
  examination policy; they are not comparisons of complete named process presets.
- Progress gates: 100%, 50%, 25%, 10%, 5%, 2.5%, 1%.
  Time cycles: 40, 20, 10, 5, 2, 1, .5, .25, .1 days.
- Five capability stages: (fixed overhead in PD, rate) (4,50), (1,50),
  (.25,50), (.25,100), (.015625,100). Same cost/rate in all examination channels.
- Select each family's lowest complete mean on 24 training seeds (222000–222023);
  plot every candidate on a separate 64-seed block (223000–223063).
  Compare the selected candidates to economic timing on those same validation
  seeds. Selection does not use the validation block. This is a finite screen,
  not a global optimizer; selected intervals need not have the lowest validation
  mean by chance. Scheduled policies retain their internal decision rule;
  economic timing uses the v0.24 on-demand rule, so comparison is of policies,
  not pure timing alone. Gates are examination opportunities, not compulsory reviews.
- 7,360 attempted runs; all completed. All costs are person-days; hour/minute
  labels assume an eight-hour workday and represent effort, not elapsed time.

## Results

Mean delivery expenditure plus estimated remaining corrective building
(person-days; not full lifecycle cost):

| Overhead / rate | Selected progress | Selected time | Economic |
|---|---:|---:|---:|
| 4 / 50 | 386.4 (1%) | 386.3 (.25 d) | 395.6 |
| 1 / 50 | 366.3 (2.5%) | 367.3 (.25 d) | 355.6 |
| .25 / 50 | 355.8 (50%) | 355.8 (20 d) | 341.2 |
| .25 / 100 | 351.8 (1%) | 351.2 (.5 d) | 336.0 |
| .015625 / 100 | 344.5 (2.5%) | 343.3 (2 d) | 329.2 |

At expensive examination, the full held-out progress/time curves vary by
less than 2 PD; on demand is worse than both selected controls. Lower
overhead shifts both curves downward, increased effectiveness improves the
selected schedules, and on demand beats both selected controls at each of
the four subsequent settings (paired 95% bootstrap intervals exclude zero).
This outcome is conditional on the tested workload and capabilities. The
small training block limits optimization precision; all validation curves
are displayed so the reader can assess the complete tested range. These
intervals represent Monte Carlo uncertainty, not calibration to real teams.

The mean gross building gap under on-demand examination drops from 70.6 to
25.9, 11.3, 10.1 and 3.0 units. Batch size is the per-project mean positive
gross building gap between deliberate examinations, including the final
building segment. Adjacent examination actions without building are counted
as one interruption. Incidental learning and code review are excluded.
Every simulated gross gap sum is checked against total gross building units.
