# Economic timing and neutral sensitivity: research acceptance tests

The deployed v0.23 engine remains unchanged. These are research acceptance
tests, currently red for the deployed rule, and two optional direct
mathematical timing experiments. They are not deployment gates until the
decision rule passes them. No questions are seeded in advance.

## Permanent acceptance tests

- `npm run test:decision-rule`: neutral existing and future sensitivity
  (both 1) versus a 5×5 independent factorial sweep across four environments.
  The 48-seed training block selects one complete non-neutral challenger;
  the 96-seed independent block must not show its paired cost advantage
  excluding zero. Incomplete neutral blocks are failures, and incomplete
  challengers are reported, not assigned a cost advantage.
- The same command compares neutral economic timing against previously
  screened progress/time batching on independent 96-seed blocks.
- Existing `npm run test:economics` checks the interior examination optimum.

All use strict release. Neutrality and timing compare delivery plus estimated
remaining corrective building, not full lifecycle cost. The existing frequency
test compares delivery expenditure. None requires exact seed-by-seed winners.

The deployed rule passes the two normal-environment neutrality tests, but fails
the volatile low-complexity (0.25 person-day fixed exam) case: priorities .25/.5 save
2.24 person-days (paired interval 0.95–3.46). In the volatile, more complex
requirements (.65 requirements/.35 code, fixed exam cost 4) case, priorities
1/4 save 43.6 PD (interval 19.9–68.9), relative to neutral 681.8 PD. The first
proposed stress workload (.8/.8 complexity, decay .05) had resource-limit
failures across the sweep; it was replaced by a feasible, asymmetric
complexity benchmark rather than treating incomplete delivery as savings.
The deployed timing test fails in volatile CA: progress batching saves
1.84 PD (interval 0.64–3.02), using the separate 96-seed block.

## Direct analytical policy

The `timingAnalytic` simulation option compares the expected cost of a
discretionary examination now, at a later point in building, or omitting it.
It uses the same expected question occurrence, confidence flow, risk transfer,
fixed/variable acquisition effort, resolution work and invalidation functions
as the engine. A numerical search over possible amounts of additional
building and review durations picks the next action; it is not a scheduled
examination policy. It uses understood scope, not the live run's true scope,
and draws no forecast samples. Approximations: one discretionary examination
before release, independent-channel release plan, aggregated expected code
review, no full recursive projection of rework/response decay or changes
to understood scope.

The second variant (`timingAnalytic:'resolution-aware'`) also estimates when
a discovered question would be resolved under the existing resolution rule.
Sensitivities weight discretionary examination expense only; mandatory release
expense is not sensitivity-weighted. Neither the actual resolution rule nor
underlying costs, confidence decay, or stochastic dynamics have been changed.

## Results

First direct variant, neutral, 24 matched seeds, 200 true units, 10 people,
medium complexity. Mean delivery + audit-estimated corrective building:

| Capability | Decay | Progress | Time | Existing economic | Direct |
|---|---:|---:|---:|---:|---:|
| CA | .025 | 305.7 | 304.5 | 307.9 | 307.7 |
| Senior | .025 | 418.8 | 420.3 | 417.7 | 432.4 |
| CA | .05 | 338.2 | 336.2 | 338.4 | 352.9 |
| Senior | .05 | 514.8 | 513.7 | 524.0 | 526.6 |

The first variant also failed the preliminary neutral sensitivity test in the
asymmetric high-requirements regime: 4/1 priorities saved 22.3 PD on 24
validation seeds. This preliminary version incorrectly weighted mandatory
release expense by sensitivity; that has been corrected in the code.

The resolution-aware variant, neutral, 16 matched seeds, still loses on
expenditure in the same normal/volatile CA and Senior comparison settings:
312.0, 357.6, 434.5, 547.6 PD respectively (existing economic: 312.7,
340.5, 427.6, 530.1 PD). It also increases release panic in the CA cases.

Fresh targeted challenge of the corrected resolution-aware version
(24 independent seeds at 163000 + regime index × 24, prior challengers
selected from the initial screen and deployed rule):

| Fixed exam cost | Decay | Complexity (req/code) | Neutral | Challenger priorities | Challenger mean | Difference interval (challenger−neutral) |
|---:|---:|---|---:|---|---:|---|
| 4 | .025 | .5/.5 | 444.1 | 4/1 | 447.1 | −2.2 to 9.7 |
| 4 | .025 | .5/.5 | 444.1 | 1/.5 | 442.0 | −8.5 to 3.5 |
| .25 | .025 | .5/.5 | 381.9 | .25/.25 | 389.1 | −1.9 to 17.6 |
| .25 | .025 | .5/.5 | 381.9 | .5/1 | 384.1 | −2.3 to 8.0 |
| 4 | .05 | .65/.35 | 594.9 | 4/1 | 615.5 | 7.4 to 36.3 |
| 4 | .05 | .65/.35 | 594.9 | 1/4 | 607.9 | −34.6 to 41.9 |
| .25 | .05 | .2/.2 | 269.9 | .5/.5 | 270.1 | −.9 to 1.6 |
| .25 | .05 | .2/.2 | 269.9 | .25/.5 | 269.9 | −1.6 to 1.8 |

No targeted challenger has a statistically clear advantage, but a full new
factorial sweep with adequate validation samples is required before claiming
neutrality. On the corrected variant's small (8-seed training and independent
holdout) frequency screen, both extremes have higher mean expenditure than
the selected interior candidate at both costs, but two of four subclaims
lack statistical support. The frequency acceptance test is therefore not green.

## Reproduction

```sh
npm run test:decision-rule
CA_TIMING=analytic-resolution npm run test:decision-rule
CA_TIMING=analytic-resolution npm run test:economics
npx tsc
node --test tests/timing-analytic.test.mjs
CA_TIMING=analytic-resolution node scripts/timing-lookahead-experiment.mjs 16 115000 4 /tmp/timing.json
for i in 0 1 2 3; do node scripts/analytic-neutrality-challenge.mjs "$i"; done
```

The full analytical suite is considerably slower than the deployed rule
because it numerically evaluates multiple possible timings on each build
decision. The research-only environment variables CA_NEUTRAL_TRAIN,
CA_NEUTRAL_HOLD, CA_NEUTRAL_REGIME, CA_TIMING_RUNS, CA_TIMING_CASE, and
CA_ECON_N support smaller explicit screening runs, without changing the
default acceptance-test sample sizes.

Do not interpret a preliminary pass or neutral comparison with wide intervals
as proof of optimality. The current candidate is not ready for promotion.
