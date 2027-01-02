# Model v0.26.0 — historical mathematical specification

This document records v0.26 behavior, not the current development model. See [Model v0.31](MODEL-v31.md) for the current development specification. Links to implementation paths below describe the historical version and may no longer exist in later revisions.

| Subject | Governing specification |
| --- | --- |
| Confidence, latent risk, acquisition, resolution, accounting and release thresholds | [Mathematical core (v0.22)](MODEL-v22.md) |
| Fixed true scope and correction of understood scope | [Fixed scope (v0.23)](FIXED-SCOPE.md) |
| Repeated economic timing | [Economic timing (v0.24)](ECONOMIC-TIMING-REPEATED.md), with the default described below |
| Identified alignment needs, implementation and mandatory review | [Alignment needs (v0.26)](ALIGNMENT-NEEDS.md) — the mechanism, not the historical development experiments |

## When detection occurs

For fixed-scope simulations using the legacy decision policy, the default on-demand rule is **repeated economic timing** (`timingAnalytic: 'repeated'`). It compares expected remaining expenditure when detecting now versus advancing implementation, allowing for repeated future detection. The numerical approximation works with the team's estimates, not hidden true scope or actual undiscovered problems. It is not a globally optimal policy or a release-panic minimizer. Explicit timing options may select alternative research policies. See [the timing implementation](../model/timing.ts).

Scheduled progress and elapsed-time policies require a detection session at their checkpoints. They do not apply the on-demand timing test to decide whether to detect; the economic allocation selects a channel and amount of investigation. Code review and release requirements are separate from discretionary detection.

## Alignment needs and release

New projects start with zero identified alignment needs. Known questions are opened by detection and closed through resolution; implementation needs are identified as work is selected or created by corrective discoveries. Each implementation need uses a fixed randomized size convention and assigned proportional requirements and code complexity. Review follows completion of an implementation need. Unknown problems are not counted as identified needs. True project scope is fixed; understood scope can change without changing that true scope. The [alignment-needs specification](ALIGNMENT-NEEDS.md) details these mechanics.

Strict release measures the work required to meet both confidence thresholds and resolve known questions. Permissive release can accept unresolved known questions. The terminal corrective-building estimate is not a full lifecycle cost. The model describes mechanisms under assumed economics, not calibrated predictions for real teams.

## Known limitation

On-demand timing is not inherently superior. At Senior capabilities and decay 0.05, the independent 96-seed 200-unit benchmark found a screened progress-based schedule cheaper than current neutral on-demand timing by 25.67 person-days (95% paired interval 8.41–43.28). The [regression record](REPORT-REGRESSIONS.md) documents this accepted v0.26 limitation. No universal dominance claim follows from the reports.
