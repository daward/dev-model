# Continuous Alignment development model

## Continuous Alignment vocabulary

The public interface follows the essay terminology: **detect drift → record an
alignment need → assign an actor → create a resolution → re-align.** Detection
is deliberate effort to discover unknown unknowns; an alignment need is an
identified need to reconcile two pieces of knowledge or to create something
that does not yet exist. It includes questions, contradictory requirements,
design changes, new implementation and bug fixes.
In the model, resolution answers known unknowns and determines what must change;
implementation of known requirements is also resolution of an alignment need,
but is counted as building. Confidence
is the estimated probability of no further undiscovered problems in the
relevant work. Building effort required by a resolution is accounted for
separately.

Existing model identifiers and JSON keys such as `examination_trigger`,
`examination_interval`, `examinations` and `questions` retain their established
spelling for reproducibility and API compatibility. In prior specifications,
“examination” means **detection** and “known uncertainty” means a **known question**, one type of alignment need. Uncertainty about future outcomes and the density of latent risk
remain distinct from known questions and implementation work.


A stochastic what-if model of software development and knowledge acquisition. The model is a mechanism demonstrator, not an empirically calibrated prediction of organizational savings.

## Playground

The browser UI compares Waterfall-like, Agile-like and CA economics using matched seeds. It runs the canonical TypeScript engine in a Web Worker, with no server, database or simulation infrastructure.

```sh
npm install
npm test
npm run build
python -m http.server 8080 --directory dist
```

Open http://localhost:8080. Python is only an optional static file server in this example, not a model dependency. Any static server works.

The shared environment contains release confidence, initial conditions, uncertainty density and distributions, variability, decay and delivery/valuation conventions. The initial scope estimate is not an enumerated implementation backlog. Implementation needs become explicit when selected for building or when discoveries create additional work; mandatory code review follows completion of each need. Each scenario independently selects its decision strategy and capabilities. The CA capability preset changes only detection and resolution economics. Legacy shared URLs use the first scenario's environment. The UI exposes economic controls, scenario comparison, forecast error, interval coverage, quality audit, confidence trajectories, shareable configurations and per-run CSV export. Means exclude non-completions, which are reported separately. Forecast coverage is not calibrated.

## Model

Start with the [model parameter specification](docs/PARAMETERS.md) for intended meanings, defaults, units, fixed assumptions and calibration limits. The [development model v0.31.4 specification](docs/MODEL-v31.md) documents the earlier executable mechanics. Published reports may still use earlier revisions identified in their evidence manifest. The following documents describe earlier mathematical foundations and amendments.

- [v0.24 economic timing amendment](docs/ECONOMIC-TIMING-REPEATED.md), [v0.23 fixed-scope amendment](docs/FIXED-SCOPE.md) and [v0.22 mathematical core](docs/MODEL-v22.md)

- [v0.17 requirements and code complexity](docs/MODEL-v17.md)
- [v0.16 confidence acquisition scaling](docs/MODEL-v16.md)

- [v0.14 changes](docs/MODEL-v14.md)
- [v0.13 base specification](docs/continuous-alignment-model-v13.md)
- [Historical mathematical core (v0.13)](docs/ca_mathematical_core.md)
- [Validation](docs/REPORT-v14.md)
- [v0.13 experimental evidence](docs/ca_report_v13.md)

TypeScript is the sole canonical implementation. The UI does not change the engine.

## Hosting

Build output in `dist/` is static. The AWS deployment uses GitHub OIDC and the dedicated `dev-model-dward` bucket in us-east-1. Direct S3 website hosting is HTTP only.

### Scheduled detection (v0.25)

The Waterfall process preset requires one deliberate detection session at the start and each 25% progress milestone; Agile requires one at the start and every ten elapsed days. The economic rule cannot skip those checkpoints. Detection priority/sensitivity does not affect the scheduled detection; its channel and amount are selected using the neutral expected-value score. The separately named Economic Waterfall and Economic Agile retain on-demand detection. The default CA comparison uses Economic Agile with Continuously aligned capabilities. Existing shared configurations retain their explicit trigger; all progress/time triggers now use mandatory detection. Code review, alignment need resolution, and release checks are distinct from the scheduled detection. Reports are regenerated on the revised engine.

### Confidence decay (v0.20)
One environmental parameter, `confidence_decay`, specifies the combined loss of confidence per elapsed day for a ten-person reference team. The effective rate is confidence_decay × sqrt(people / 10). Both aggregate existing and future confidence decay as exp(-effective rate × days) absent acquisition; each what/how dimension uses half that rate. The default .025 preserves ten-person behavior. Team size scales exposure to decay sublinearly; no new configurable parameter is introduced. Older playground links discard retired decay settings and use the new default unless a unified rate is present; older research requests must be updated. Previous calibrations may need revisiting.

The playground offers four independent preset categories per scenario: Environment (decay and scope change magnitude), Codebase (complexities and question density), Process (priorities, delivery and review policy), and Capabilities (building, detection and resolution economics). Project size, people, deadline and starting state remain project-wide. Custom presets are saved in browser storage; shared experiment URLs include actual scenario values. The new preset defaults are illustrative. The existing research API strategy presets retain their historical mappings; the playground separates detection and resolution economics into capabilities, so selecting Agile or TSP there does not reproduce the full historical calibrated profile by itself.

In v0.19 the only environment preset controls are confidence decay and scope change magnitude. The latter scales the signed sizes of discoveries using fixed baseline stochastic distributions; 1 preserves the previous default simulation, 0 disables scope changes (not invalidation), and 2 doubles their magnitude. Stable/Normal/Chaotic use .5/1/2 respectively. Legacy distribution overrides are discarded rather than silently approximated; old custom environment presets default to magnitude 1. Research requests using retired distribution keys are rejected.

Advanced experiment controls include maximum expenditure (1–50 times the initial build effort, default 10). This is a simulation cutoff, not the project deadline. Forecast branches inherit the same cutoff; noncompletion at the cutoff is not proof of mathematical impossibility.

### Model v0.21

The default engine now uses actual remaining scope for future detection and
resolution sizing, action-dependent existing-what confidence decay during
building/resolution, and proportional transfer of undiscovered-problem risk
from future to existing what/how during building. No questions are pre-seeded.
The new Process detection policy is economic, progress-based (percent of
understood scope), or time-based (elapsed model workdays). Scheduled periods
begin at zero and subsequent milestones, end when economic sensitivities no
longer justify detection, and do not alter required code reviews, resolution
or release checks. Built-in process variants include 25% progress and a ten-day
cycle; custom intervals can be saved in the Process drawer.

Existing research options can explicitly request v0.20 compatibility
(`world_model: "legacy"`, `action_dependent_decay: false`,
`risk_transfer_on_build: false`). The reports have been regenerated on v0.22, with the model switches
explicitly recorded in their reproduction links. The main report experiments
retain economic detection for comparison with the previous edition; the
release panic audit also compares scheduled detection policies. Previous
report editions remain reproducible from their source commits. Older
unversioned shared configurations adopt the new defaults unless they specify
legacy switches. Re-run calibration before comparing v0.20 and v0.21 results.


### Detection economics regression

Run `npm run test:economics` to exercise the current model defaults on the
Economics of Listening workload. On a 200-unit project, medium complexity,
normal confidence decay and fixed detection costs of 1 and 4 person-days,
the test varies combined existing/future detection priority from 0.001×
to 20×. It selects an interior candidate using 48 matched seeds and tests
both extremes against that candidate using 48 independent matched seeds.
Both extremes must have a positive lower bound on paired delivery-effort
difference (95% bootstrap interval); high priority must also incur greater
detection effort. It reports estimated audit repair separately because that
is not a full lifecycle-cost measure. It rejects incomplete seed blocks.
This is a benchmark of economically nontrivial workloads, not an assumption
that every possible project or environment should exhibit an interior optimum.

The dedicated **Detection economics** CI check runs automatically on
both maintained branches and pull requests. The v0.21 permissive default failed
the low-priority test. With strict release as the v0.22 default the benchmark
passes both extremes on independent seeds. The original test and its assertions
are unchanged. The economics check is separate from ordinary engine and
deployment smoke tests. Do not promote new model mathematics without reviewing
this check.


### Model v0.22: strict release by default

Delivery requires all known questions to be resolved, all known
scope built and both confidence thresholds met. This changes the stopping
policy, not the discovery, uncertainty, confidence, or effort equations.
Explicit `release_rule: "permissive"` remains supported for studies of
quality trade-offs and historical reproduction. Existing configurations
with an explicit delivery rule retain it; unspecified rules now default
to strict. The built-in process presets and MCP defaults are aligned.
All reports use strict release as the primary delivery condition;
a permissive control is retained in the release-panic mechanism data.
Strict release is not proof of identical delivered quality: undiscovered
problems may remain. In high-complexity or high-decay regimes, simulations
can exhaust their expenditure limit under either policy.

### Report-level model regression checks

All reports follow the [permanent report presentation standards](docs/REPORT-DESIGN.md). See [the validation workflow](docs/VALIDATION.md) for targeted tests, independent report validation, direct saved-evidence checks, full validation, and zero-simulation evidence refresh. Ordinary builds use checked-in results. A model or experiment change requires passing full report validation and review of claim and magnitude changes before release; do not tune assertions to preserve a desired result. See [report regressions](docs/REPORT-REGRESSIONS.md) and [fixed-scope semantics](docs/FIXED-SCOPE.md).


