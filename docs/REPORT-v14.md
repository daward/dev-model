# v0.14 validation report

## Purpose

Introduce building uncertainties without breaking the existing model. Verify the TypeScript implementation against Python. Test that splitting a fixed latent workload into smaller stories does not mechanically generate a benefit.

## Results

- Inherited Python engine tests: passed.
- TypeScript strict compilation: passed (TypeScript 5.8.3, ES2020, CommonJS).
- 144 deterministic v0.13-to-v0.14 regression cases: passed (six policies, two economic configurations, two valuation bases, two release rules, three seeds). Compared complete event sequences and existing scalar outcomes within 1e-7.
- 48 Python/TypeScript comparisons: passed (six policies, two economic configurations, two variability levels, two seeds). Compared complete results including traces, story-resolution outcomes, terminal QA and four forecast branches at the 100-expenditure checkpoint, within 1e-6 absolute tolerance. This is an implementation parity check, not proof of correctness for every input.
- 288 granularity study runs: completed (two economic configurations, two variability settings, three story sizes, 24 seeds per cell). Matched expenditure, rework, corrective work, final confidence and gross building units across all three story sizes within 1e-7, as intended by construction.

## Illustrative smoke study

200-unit project, Agile-like sensitivities (thetaI=0.25, thetaF=1), legacy ranking, T valuation, permissive delivery. Traditional economics unchanged; CA sets fD=0.25, fR=0.05, kD=100, kR=2. Seeds 92000–92023, 24 runs per cell. Values below are for story size 10; economic measures are invariant to the tested story sizes 5 and 40.

| Economics | Build variability | Mean effort | Mean rework | Mean QA repair | Mean stories completed | Mean build expenditure |
|---|---:|---:|---:|---:|---:|---:|
| Traditional | 0 | 349.757 | 8.380 | 1.110 | 26.667 | 236.963 |
| Traditional | 0.3 | 349.192 | 8.376 | 1.110 | 26.667 | 236.640 |
| CA | 0 | 293.780 | 5.670 | 1.110 | 26.333 | 234.003 |
| CA | 0.3 | 293.206 | 5.692 | 1.110 | 26.333 | 233.670 |

The small differences between zero and nonzero variability are not a substantive economic finding: the multiplier has mean one, the sample is small, and cost shocks are independent at the one-unit level. Story count changes with granularity, but economic outcomes do not. The study deliberately holds underlying uncertainty constant; it does not test true uncertainty decomposition or resource scheduling. This avoids creating a spurious diversification benefit simply by changing story size.

## Decisions and limitations

Default variability remains zero to permit exact regression; use 0.3 to enable the illustrative stochastic mechanism. Story size defaults to 10. FIFO order, tail cancellation, partial useful investment and independent unit cost shocks are implementation assumptions. The work queue is not a dependency graph. The two confidence states and known informational U do not yet quantify intrinsic building cost variance. A fully generalized uncertainty transition, explicit uncertainty correlations, person-level assignment, and recursive informational questions are deliberately deferred. No full v0.13 experiment suite or new forecast calibration study was run; the validation targets structural compatibility and cross-language parity.
