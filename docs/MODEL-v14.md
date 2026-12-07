# v0.14 specification — building as uncertainty

This is a delta to `continuous-alignment-model-v13.md`. All unspecified equations, mark distributions, thresholds, review ranking, confidence flows, and QA rules remain as in v0.13.

## Known uncertainty types

- Building uncertainty: nominal useful investment remaining `w`, initial nominal size, gross useful investment produced, actual expenditure incurred. Resolution is building; completion closes the story. Partial investment remains useful, retaining v0.13 behavior.
- Informational uncertainty: the existing mark `(j,c,n,r)`; resolution expenditure `fR+c/kR`, scope change `n`, fractional invalidation `r`. The mark outcome is not used for action selection. Resolution may alter the building queue, but does not directly generate new informational questions in this version.

Both are resource-consuming activities with uncertain consequences, but they retain different economics. This implementation uses a FIFO building queue and a separate informational queue; it is a transitional common conceptual model, not a single generalized transition function.

## Initialization and granularity

New parameter `story_size=s>0`, default 10 nominal building units. Seed the building queue with chunks of size `s`, plus a final remainder, summing to `max(0,T0-I0)`. E.g. 200 units and `s=10` produces 20 building uncertainties. No informational questions are seeded. The scheduler reads `W = sum(w_i)` from the queue. `T` and `I` retain their existing scope/investment semantics and the invariant `W=max(0,T-I)` is checked.

After an informational resolution, the legacy scope and invalidation equations apply, and the queue is resized to the resulting required building investment. Additional work is appended as new chunks; reductions remove outstanding investment from the tail. Rework and favorable scope changes may net against one another, exactly as under the legacy aggregate model. No dependency or specific story identity is inferred. Cancelled stories are not counted as completed.

## Stochastic building expenditure

New parameter `build_variability=v`, `0<=v<1`, default 0 (deterministic compatibility). For each canonical one-unit cell of gross building investment, define an independent latent multiplier `M ~ Uniform(1-v,1+v)` using an isolated seeded stream indexed by cell number. The stream is independent of story size and of discovery and mark streams.

For a productive increment `b` within a cell:

- Useful investment: `Delta I=b`.
- Actual expenditure: `Delta E=b*M/kB`.
- Nominal expected expenditure: `b/kB` before observing that cell's rate.
- Elapsed time: `Delta E/R` under pooled resources.

The story's realized expenditure is the sum of its increments' expenditures. Thus changing story boundaries does not redraw the underlying work. Conditional forecasts retain an already partly observed cell's rate and resample future cells. This is a simple illustration, not a calibrated model of task duration; independent one-unit shocks average out across long stories and are not a model of correlated feasibility uncertainty.

The scheduler still makes decisions at legacy productive increments (up to a canonical unit), not at story boundaries. Incidental learning remains indexed to gross nominal productive units. Confidence decay uses actual elapsed time. Story completion records the actual cost of the story; it does not automatically increase either confidence channel, which still describes undiscovered informational marks. The nominal remaining cost, known informational uncertainty, and dispersion of build costs are distinct quantities. We do not add an aggregate scalar that claims to measure all uncertainty.

## Acceptance and forecasts

All building uncertainties must be completed or cancelled for delivery; strict/permissive rules apply to informational uncertainties as in v0.13. Both confidence thresholds remain mandatory. The QA audit and nominal `qa_build_effort` remain unchanged. The output adds `stories_added` (including initial stories), `stories_completed`, `stories_cancelled`, `building_units` (gross nominal investment produced in this simulation segment), and `story_resolutions` when tracing. Existing `build` continues to mean actual building expenditure, not nominal investment.

Forecasts carry queue state and observed partial-cell costs. Other forecasting assumptions are inherited: the forecaster knows the model's distributions; calibration has not been established. The seed indexing is common-random-number coupling, not identical realized project histories under differing policies.

## Deliberately unchanged

Pooled resources; no per-person assignment or parallel story execution, no story-level setup cost, no dependency graph, no correlated cost process, no explicit splitting of a latent technical uncertainty, no recursion of informational questions. Consequently granularity alone cannot change the economics of a fixed latent workload in this version. This invariance is intentional, not a prediction that granularity has no effect in real organizations. A future test should distinguish bookkeeping decomposition, decomposition of independent technical uncertainties, and the parallelism unlocked by assignment.
