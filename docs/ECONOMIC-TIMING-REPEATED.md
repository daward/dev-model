# v0.24: repeated economic examination

> **Terminology:** The public reports follow the Continuous Alignment essays.
> “Examination” in this technical specification means **detection**; a known,
> unresolved uncertainty or question is one type of **alignment need**; known
> implementation work is another, accounted for separately as building. Parameter
> names and mathematical definitions remain unchanged. See the
> [current vocabulary](../README.md#continuous-alignment-vocabulary).


This amendment builds on the [fixed-scope specification](FIXED-SCOPE.md) and [mathematical core](MODEL-v22.md).

The prior direct rule valued a single examination now versus one later.
This candidate compares immediate examination with advancing building, while
accounting for the possibility of repeated subsequent examinations. It minimizes
expected remaining expenditure (including strict-release examination, resolution
and estimated corrective building). It is a deterministic numerical recursion,
not a Monte Carlo forecast, new uncertainty source, or access to hidden scope.
No changes to the simulated world, actual scope, confidence decay, or release
mechanics. Neutral sensitivity is 1; other values bias discretionary examination
cost, never mandatory release cost.

In v0.24 this is the default for fixed-scope economic examination with the
legacy resolution policy (both release rules). Explicit `timingAnalytic:false`
retains the historical discretionary timing for research comparisons. Other
worlds, scheduled examination, and alternative decision policies are unchanged.

## Approximations

Separate what and how confidence pairs, using observed scope rounded to a story
for a reusable table, 64 progress steps and 33 hazard states per channel, and six
candidate examination durations. The observed live decision is evaluated at
the actual current progress, not restricted to the table grid. Expected
acquisition, resolution, invalidation, build-time decay, risk transfer and
incidental review are included. Cross-pair effects and recursive consequences
of response expense are approximated/omitted. This is not a proof of a global
optimum. The planning objective does not independently minimize release panic.

## Acceptance results

Run `npx tsc`, then:

- `CA_TIMING=repeated node --test tests/economic-neutrality.test.mjs`: all four
  regimes pass; 25 pairs on 48 training seeds, neutral versus screened
  challenger on 96 separate matched seeds. No challenger has a statistically
  demonstrated advantage. Challengers still have slightly lower measured means
  in two regimes.
- `CA_TIMING=repeated node --test tests/economic-timing.test.mjs`: four regimes
  pass, 96 matched validation seeds each. Previously screened batch schedules
  do not demonstrate a cost advantage; one comparison favors economic timing
  significantly.
- `CA_TIMING=repeated node --test tests/examination-economics.test.mjs`: both
  cost regimes pass using 48 training and 48 holdout seeds, with measured
  training minima at neutral priority in both.
- Core/model/research and analytic invariants: 92 tests pass.

200 actual building units, 10 people. Delivery plus estimated corrective
building person-days (not full post-release cost):

| Capability | Decay | Best screened progress | Best screened time | Previous economic | Repeated economic |
|---|---:|---:|---:|---:|---:|
| Senior | .025 | 392.53 | 390.99 | 391.53 | 384.89 |
| CA | .025 | 299.43 | 299.16 | 300.80 | 299.79 |
| Senior | .05 | 492.41 | 482.20 | 490.56 | 488.03 |
| CA | .05 | 322.61 | 325.22 | 324.45 | 323.04 |

Only Senior/.025 progress versus repeated has a 95% paired interval wholly
above zero (7.63 PD, [2.00, 13.32]). All other batch comparisons are uncertain.
The mean release panic increased versus the old economic rule in all four
cases. It must not be claimed that the new timing rule eliminates release
panic. The initial candidate needed an appropriate permissive terminal objective before
making causal strict-versus-permissive comparisons; see the extension below.

## Additional 400-unit validation

96 fresh matched seeds: neutral discretionary timing versus the authentic
cadences, holding resolution settings and capabilities constant. Against
25%-progress Waterfall, adjusted expenditure was 1098.35 versus 1092.80 PD
(batch minus economic: -5.54, 95% interval [-27.89, 17.58]). Against 10-day
Agile, 877.20 versus 905.65 PD (28.45, [10.84, 46.25]). These larger tests are
now part of the timing gate.

A scratch report build using the candidate for strict economic scenarios
showed that the existing report's panic claim needs revision: CA panic was
1.25 and 1.10 days at 400 and 800 units. In the 400-unit audit, economic
Agile had 8.88 days of panic versus 6.26 for scheduled Agile despite lower
total effort. CA had 0.91 days. The Illusion of Progress ordering survives
at 90% and 100%; the Economics of Examination sweep minima are now 1x for
all three fixed examination costs. This scratch build uses the previous
rule in permissive scenarios and is not valid as a controlled comparison
of release rules.

## Release-rule validation

The same repeated policy now supports permissive release as well. Its
expected response expense leaves ineligible questions unresolved and counts
their estimated corrective building instead of charging resolution that
would not occur. Mandatory confidence examination still applies. The strict
calculation is unchanged. The approximation uses mean question consequences,
not hidden scope or a sampled future.

Fresh 400-unit, 96 matched seeds (181000–181095), identical process/capability
and only the release rule changed:

| Preset | Strict effort | Permissive effort | Permissive open questions | Strict panic days | Permissive panic days |
|---|---:|---:|---:|---:|---:|
| Economic Waterfall | 1137.89 | 866.89 | 14.27 | 23.04 | 14.67 |
| Economic Agile | 870.96 | 870.96 | 0 | 9.56 | 9.56 |
| CA | 627.95 | 627.95 | 0 | .61 | .61 |

All delivered, met both confidence thresholds and retained 400 actual
scope units. Both Agile presets already resolve all known uncertainties
in these conditions, so the change in release rule has no effect. This
is not a universal claim about permissive release.

The first full report regression passed Illusion of Progress, Economics of
Examination and Where Waterfall Wins. Release Panic failed the old absolute
one-day bound; its revised claims are comparative, and distinguish the
expenditure objective from minimizing the final panic period. The above experiments preceded promotion to the v0.24 default.

To regenerate and test all reports with the candidate as economic default,
run `node scripts/repeated-report-regression.mjs`. This compiles and runs a
temporary copy, so it cannot alter the normal build or deployable artifacts.
`--compile-only` runs the candidate invariants without full report generation.
The candidate-default core and research suite passed all 86 tests, and the
seven timing-invariant tests also passed.

The complete candidate-default regeneration with both release rules passed
all four revised report-claim tests. The 400/1600/3200-unit release comparison
delivered all 16 seeds for each Agile and CA policy, under either release
rule. Strict Economic Waterfall completed 15/16 at 1600 units and 16/16 at
3200; strict Batched Waterfall completed only 1/16 at 3200. These are
resource-limit failures, not zero-cost projects; report the noncompletion
rather than averaging survivors. All permissive Waterfall controls completed.

