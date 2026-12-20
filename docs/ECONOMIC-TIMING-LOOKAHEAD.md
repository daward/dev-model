# Economic examination: now versus later (research prototype)

The existing economic trigger asks whether deliberate examination is worth its
cost. This experimental option compares examining now with scheduling a later
opportunity, using expected delivery expenditure plus audit-estimated remaining
corrective building. It is not deployed or the default.

## Decision

When the current heuristic identifies a candidate examination, construct a
forecast from the observed state: understood scope, investment, confidence,
known question channels and resolution effort, queue, pending reviews and
expenditure. Estimate the forecast target from understood scope and the
existing signed scope-correction prior applied to unresolved what hazards and
known what counts. Do not reveal the run's true scope to the decision maker.
Draw fresh forecast marks for already-known questions as ordinary forecast
branches do; do not generate or store actual latent questions in the live run.

Compare the candidate examination now against postponement for one story,
two stories, or the remaining understood scope. For each alternative, use
identical forecast seeds and the same continuation policy (the existing
economic rule). Pick the lowest mean remaining cost. A delay in the live
simulation commits to its chosen building interval; after that interval the
next eligible examination is allowed without repeatedly deferring. Code
review and known-question resolution remain available throughout. Strict release
remains unchanged. Forecasts never use the actual future random stream.

The lookahead is deliberately limited: it screens actions using the old
candidate heuristic, compares a finite set of delays, estimates scope from the
prior, uses finite stochastic samples, and assumes the old policy after the
initial action. Its computational cost is not charged as team expenditure.
It is a genuine timing comparison but not a globally optimized timing policy.

## Reproduce

`npx tsc`
`node --test tests/timing-lookahead.test.mjs`
`node scripts/timing-lookahead-experiment.mjs 16 115000 4 /tmp/timing.json`
`node scripts/timing-lookahead-experiment.mjs 12 116000 16 /tmp/timing-holdout.json 0`

Matched scenarios use 200 true units, 10 people, strict release, median
complexity and the previously screened batching schedules. The first screen
uses 16 matched seeds and four forecast samples per timing choice.
All simulations completed. Mean delivery + estimated corrective building
(person-days):

| Capability | Decay | Progress | Time | Existing economic | Lookahead |
|---|---:|---:|---:|---:|---:|
| CA | .025 | 308.8 | 309.6 | 312.7 | 321.3 |
| Senior | .025 | 426.6 | 429.5 | 427.6 | 430.1 |
| CA | .05 | 341.2 | 341.7 | 340.5 | 356.0 |
| Senior | .05 | 525.9 | 525.8 | 530.1 | 524.3 |

The CA lookahead losses relative to existing economic examination exclude zero
in paired bootstrap intervals for this small screen. The volatile Senior
improvement is unclear. A fresh 12-seed CA normal check with 16 forecast
samples per decision yields progress 291.9, time 292.3, existing economic
289.6, lookahead 293.6. Increasing forecast precision does not establish an
advantage. The first uncommitted rolling version was worse in all four
settings; it could postpone the same decision repeatedly and was abandoned.
The committed version improves some results but still cannot justify a new
report claim. No production model, MCP, or report has been changed.
