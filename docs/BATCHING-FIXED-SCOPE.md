# Batching versus economic examination, v0.23

Exploratory study after correcting true project scope. No production model
parameter was changed by this experiment.

## Reproduction

Run `npx tsc`, then
`node scripts/batching-comparison.mjs /tmp/batching-comparison.json` and
`node scripts/batching-fixed-priority.mjs /tmp/batching-fixed-priority.json`.
Results include per-seed data for the training and validation sweeps.

The study uses fixed true scope, 10 people, strict release, median complexity
(.5/.5), Agile story size, same code review, and 50× initial building-effort
limit. Within a capability bundle only the examination timing rule and the
existing/future priority are varied. A scheduled examination period still uses
the same economic decision threshold once open. It is not forced examination.
We vary 9 progress intervals (1–100%), 11 time intervals (.25–30 days), and 8
priority pairs, including asymmetry. For every family, a 16-seed training
block selects the lowest mean delivery plus audit-estimated remaining building
effort; an independent 96-seed block validates the selected candidate.
These are best screened candidates, not global optima. No validation results
are used to tune the candidate. All selected candidates completed 96/96.

## Validation results

Mean delivery expenditure + estimated remaining corrective building,
person-days (rounded). Strict release alone does not guarantee equivalent
quality; the adjustment is not full post-release/lifecycle cost.

| Scope | Daily confidence decay | Capability | Progress | Time | Economic |
|---:|---:|---|---:|---:|---:|
| 200 | .025 | Senior | 396.5 | 395.8 | 394.9 |
| 200 | .025 | CA | 299.2 | 299.8 | 302.2 |
| 200 | .05 | Senior | 503.8 | 493.9 | 509.4 |
| 200 | .05 | CA | 328.7 | 331.8 | 332.9 |
| 400 | .025 | Senior | 905.3 | 908.4 | 908.6 |
| 400 | .025 | CA | 650.5 | 646.9 | 648.4 |

Economic examination did not show a significant cost advantage over either
optimized batching family in these six cases. In three cases a scheduled
candidate had a paired bootstrap interval excluding zero in its favor
(normal 200 CA progress, volatile 200 Senior time, volatile 200 CA progress).
The normal 200 CA progress advantage was 3.0 PD (95% interval 1.2–5.3).
Economic examination often reduces release panic, but that is not the same
as minimizing effort.

## Progressive batching with priority 1

Normal environment, 200 units, same 96 validation seeds. Mean adjusted
effort (person-days), and mean CA panic days.

| Progress interval | Senior | CA | CA panic |
|---|---:|---:|---:|
| 100% | 397.1 | 302.2 | 1.50 |
| 50% | 397.1 | 299.8 | .89 |
| 25% | 397.1 | 298.2 | .48 |
| 10% | 397.2 | 299.4 | .37 |
| 5% | 396.0 | 300.2 | .29 |
| 1% | 394.5 | 301.3 | .13 |
| Economic | 394.9 | 302.2 | .04 |

CA capabilities, even with batching, make a substantially larger difference
than removing the schedule. Removing the schedule at its current trigger
reduces release panic but does not break through the expenditure floor.

## Remaining issue

The examination heuristic compares expected avoided work with the present
cost. That is not a comparison of examining now versus waiting until the
next economically sensible opportunity. It also uses an absolute expected
scope correction in the benefit calculation, even for newly understood
required work and for how channels that no longer alter scope. A scratch
experiment removing that scope benefit (except expected scope reductions
for what) did not eliminate the advantage of batching with CA capabilities.
It was not deployed. The next research question is the marginal economic
cost of postponing examination, including fixed examination overhead,
confidence decay and avoidable incorrect work during the delay. No report
claim or permanent assertion of victory should be added until the improved
timing policy is tested against equally optimized scheduled controls.
