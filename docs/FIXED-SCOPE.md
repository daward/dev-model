# Model v0.23: fixed true scope

> **Terminology:** The public reports follow the Continuous Alignment essays.
> “Examination” in this technical specification means **detection**; a known,
> unresolved uncertainty or question is one type of **alignment need**; known
> implementation work is another, accounted for separately as building. Parameter
> names and mathematical definitions remain unchanged. See the
> [current vocabulary](../README.md#continuous-alignment-vocabulary).


This is the normative amendment to the [v0.22 mathematical specification](MODEL-v22.md). It replaces the scope semantics in §1–2 of that specification for runs using
`world_model: 'fixed_scope'`. `legacy` and `actual_scope` remain available for
reproducing historical experiments. No questions are generated in advance.

- `T0` is the true required building work and is constant throughout a run.
- `T` is the team's currently understood scope. It can be smaller or larger
  than `T0`. The initial estimate may be supplied as `initial_understood_scope`;
  otherwise it is `max(I0, T0 - H_future_what / q_future_what * mean_scope_correction)`.
  This uses the existing scope-consequence distribution, not a new random draw.
  It is an explicit assumption of the default initial estimate, not a claim
  that confidence measures missing scope. Perfect initial what-confidence
  requires an accurate initial estimate.
- A stochastic what-examination discovery can reveal part of the difference
  between true and understood scope. Its correction is bounded by the remaining
  difference, accounting for corrections already discovered but not resolved.
  Resolution updates `T`, not `T0`. How discoveries do not change scope.
  Full what-confidence reconciles any remaining unrecognized difference.
- Additional understood work does not add undiscovered-risk stock a second time.
  Initial default hazard scales with existing and remaining true work, and
  existing hazard does not accrue before there is any existing work (unless
  an explicit initial existing-confidence assumption was supplied).
- Rework invalidates existing investment as before. Unneeded investment can
  remain when the understood scope is too large. A release audit estimates
  latent invalidation and compares valid investment with `T0`, not a newly
  sampled project size. During a run the scalar remaining-work measure accounts
  for known invalidation only; undiscovered defects are not pre-generated.

With no initial investment, at delivery the accounting identity is

    gross building units + audit-estimated remaining required building units
      = T0 + total building waste units

where waste equals invalidated building units plus audit-estimated unnecessary
investment. Therefore a perfectly understood, decay-free project with constant
building effectiveness of one can build exactly `T0` units. A project may
release with a smaller understood scope even under strict release: strict
release meets configured confidence thresholds and resolves all *known*
questions, but does not guarantee perfect understanding.

`actual_scope` is exact in fixed-scope runs. `actual_useful_work`,
`actual_remaining_work`, `actual_unnecessary_work`, and
`actual_completion_fraction` at delivery are audit estimates; they are not a
second deterministic hidden world. `delivery_plus_remaining_build_effort` adds
estimated corrective building cost, not the cost of discovering and resolving
remaining questions or any customer impact.

The reports were regenerated and reviewed under the corrected default; see [report regression analysis](REPORT-REGRESSIONS.md). Historical world configurations remain explicit in their reproduction links.

