# Continuous Alignment — model parameter specification

**Status:** Agreed model intent; implementation checked against development v0.31.6 (2027-01-02). This is a normative specification for developers and agents reasoning about the model, not a record of whatever the implementation happens to do. Differences between intended and executable behavior are identified explicitly. It is not a calibration report, a set of process presets, or a claim that the simulator predicts real-world project outcomes.

The complete saved configuration is defined in [legacy-config.ts](../model/legacy-config.ts); validation, inheritance and domain settings are assembled in [config.ts](../model/config.ts). The [v0.31.4 mathematical description](MODEL-v31.md) describes an earlier implementation and does not override this specification. For a change to a parameter's meaning, change this document and the implementation together; do not silently infer new intent from the code.

## 1. Conventions and status

- **Configurable:** A scenario input that represents a characteristic of a project, environment, team or process. Defaults are not necessarily optimal or typical.
- **Fixed assumption:** A relationship or constant internal to the model, not an ordinary calibration knob. Changing one changes the model, and requires an explicit decision and rationale.
- **Derived:** Calculated from other inputs and state; not an independent parameter.
- **Compatibility:** A historic input or representation retained for reading old configurations. Do not treat it as an additional independent dimension.
- **Pending correction:** Intended behavior is agreed, but the implementation differs. Do not describe the desired behavior as already implemented.

Unless stated otherwise, defaults below are those of the core model, not a playground, experiment, or methodology preset. The domain column describes the core model's allowed values. A UI or research interface may impose narrower operational limits. A sensitivity range is a useful range for a controlled experiment, **not** an empirically established range of real organizations. There is insufficient evidence to give real-world ranges for most normalized model parameters; the table identifies that limitation rather than inventing precision.

### Units, accounting, and state

One implementation unit is one **nominal person-day of useful implementation work** at unit implementation effectiveness. Actual building expenditure depends on effectiveness, variation, and the amount built, including work later invalidated. Scope is not elapsed duration or the sum of all project expenditure. A 200-unit project requires 200 person-days of useful building at effectiveness 1 and zero variation under perfect understanding; detection, resolution, review, idle time and wasted building are additional expenditure.

Elapsed time is measured in working days; a simulation interval is fixed at 15 working minutes, or 1/32 of an eight-hour working day. Every executed interval charges team size × 1/32 person-days exactly once: productive expenditure plus the unused capacity recorded as idle. A review may be delayed while its would-be reviewer is working on something else; that elapsed delay is not separately charged as review or idle effort. Only time actually unallocated to productive work is paid idle effort. The waiting preference changes selection, never expenditure. A budget stop occurs before an interval that cannot be paid; retain the incomplete result and reason rather than treating it as a release or excluding it from completion statistics. People are indivisible, and are assigned to individual investments until completion, cancellation, or release. Neither parallel work nor a larger team changes the definition of an implementation unit. On resume, cumulative expenditure includes the snapshot expenditure, whereas reported activity expenditure covers only the newly simulated segment. Compare the increase in cumulative expenditure with productive plus idle effort over the increase in elapsed time; do not charge initially accepted work again.

There are four detection subjects: existing what (whether completed work meets the intended outcome), future what (what remains to be achieved), existing how (whether the mechanisms already implemented work correctly) and future how (how the outstanding outcome should be achieved). Feedback from implementation or review is a discovery source within existing how, not a fifth confidence channel.

## 2. Project and starting conditions

| Configurable input | Default | Domain / units | Meaning and direct effect |
| --- | --- | --- | --- |
| `T0` | 200 | ≥0 nominal person-days | Actual project scope: the useful implementation necessary to achieve the customer's intended outcome. Fixed for the lifetime of a fixed-scope project. |
| `R` | 10 | Positive integer people | Available paid team capacity. Affects concurrency, elapsed time and exposure to environmental decay; not underlying environmental volatility. Mandatory independent review requires at least two people. |
| `I0` | 0 | ≥0 implementation units | Already accepted implementation at the beginning of a scenario. It is credited starting state, not expenditure incurred during the modeled period. |
| `initial_understood_scope` | Derived if absent | ≥0 implementation units; at least `I0` if supplied | The team's initial estimate of required work; may be higher or lower than the true scope. Not the initial identified implementation backlog. |
| `CI0`, `CF0` | null (derived) | (0,1] or null | Initial combined existing and future confidence, independently specified when appropriate. The corresponding what/how channels split their initial negative log confidence equally. |

**Fixed-scope mutation contract** (also applies to the historical actual_scope alias):

- Actual scope T0 is invariant after initialization. Neither discovery, resolution, ordinary building, review nor invalidation changes the customer's target.
- Initial understood scope is set once. Thereafter discovery alone does not change understood scope or invalidate completed work. A discovered question records a potential consequence; this can change the simulated world's estimate of valid work/actual remaining work, not the completed-work ledger. Detection may identify implementation within the existing estimate.
- Let U be current understood scope and K the sum of already discovered, unresolved scope corrections. At discovery the undisclosed gap is T0 − U − K. A proposed what-question scope correction of magnitude M is recorded as sign(gap) × min(abs(gap), abs(M)); how questions and review feedback record zero. M comes from the historical distribution scaled by scope_change_magnitude. This reserves the correction against the remaining gap and prevents independent discoveries from repeatedly claiming the same correction.
- On resolution, the stored scope correction changes U (with a floor of zero); the associated invalidation reduces completed work, and may cancel or identify implementation needs. Invalidated or unnecessary work does not reduce or increase T0. The unresolved consequence is removed from the ledger. The initial requirement U ≥ I0 is an initialization constraint only; later scope reductions may leave accepted work greater than U or T0. Accepted work is a ledger of surviving accepted implementation, not a guarantee of useful work. Excess work remains visible as waste; neither it nor I0 is a floor on the team's updated scope estimate. Questions are currently removed only through resolution; implementation-need cancellation is a distinct operation and does not cancel a question. Gross implementation can exceed T0 because paid work is not necessarily useful work.
- The legacy world is a compatibility exception, not an alternative interpretation of fixed scope. Do not infer fixed-scope behavior from legacy scope corrections or audit formulas. A newly introduced customer outcome is not modeled as a change to the actual target in fixed-scope mode. A new project starts with no identified implementation needs; detection and the consequences of discovered questions produce them. A resumed snapshot can contain identified work.

If initial confidence is absent, each channel uses the fixed initial coefficient 0.1 × relevant scope × 0.5 as its deficit. In the fixed-scope model, relevant scope is initially accepted work for existing channels and outstanding actual scope for future channels. Thus initial existing confidence is 1 when nothing has been implemented and no explicit confidence override is supplied. The initial understood scope is estimated using the expected future-what scope correction, unless supplied explicitly. It is not a direct reconciliation to the actual target during execution.

**Rationale and calibration:** 200 units, ten people, zero initial implementation and the coefficient 0.1 are historical baseline choices, not fitted universal values. Project size and team size should be drawn from the scenario being studied; the public research interface currently supports project sizes 10–5,000 and teams 2–30, but those are service bounds, not empirical ranges. Choose explicit initial confidence and scope when the observed starting state warrants them. Initial confidence is independent of question density.

## 3. Confidence, environmental decay and density

Confidence is the modeled likelihood of achieving the intended outcome given the available evidence. The confidence gap describes how much confidence remains to be established; it is **not** a count of uncertainties. Internally a channel has a nonnegative confidence deficit H = −ln(C). Combined existing or future confidence is exp(−(H_what + H_how)). This is a chosen mathematical representation, not a verified statistical calibration of real delivery probabilities.

| Configurable input | Default | Domain / units | Meaning and direct effect |
| --- | --- | --- | --- |
| `confidence_decay` | 0.025 | ≥0 per working day | Environmental rate at which established confidence loses reliability for the ten-person reference team. Changes the confidence deficit through exposure. Zero is an idealized stable environment. |
| `density` | 1 | ≥0 expected questions per unit of H | Population density of unknown unknowns inside the confidence gap; represents complication. Multiplies expected discoveries and latent questions, not the size of the confidence gap. |

The environmental decay baseline is the best current estimate of a normal environment; smaller values model comparatively stable environments, larger values model more volatile environments. Loss of confidence does not establish new uncertainty. Changes in team size or exposure alter its effect, not the underlying environmental rate. The model's effective full-pair rate is δ × sqrt(R/10), split equally between what and how when exposed. Decay acts over elapsed time, including waiting. Existing exposure and future exposure concern built and unbuilt work respectively. Existing channels with no built work and no explicit initial confidence override are not exposed in the fixed-scope model. Future channels transfer their deficit proportionally to the matching existing channel when work is built; the transfer conserves that deficit, independently of decay. The configured action-dependent decay mechanism can additionally reduce existing-what confidence during building and resolution when future-what confidence is low.

**Deficit accounting invariant.** For each what/how pair with existing deficit H_E and future deficit H_F, a build of u units transfers x = H_F × f, with f = min(1, u / actual remaining work) before the build in fixed scope (f = 1 if remaining work is zero). When risk transfer is enabled, H_E becomes H_E + x and H_F becomes H_F − x. Thus H_E + H_F and the product of the two channel confidences are conserved by the transfer alone. With the switch disabled, x = 0. This is a transfer, not creation, discovery or restoration of uncertainty; it does not transfer already identified questions.

In each elapsed interval, ordinary environmental decay adds (δ/2) × sqrt(R/10) × elapsed days to each exposed channel. Separately, when action-dependent decay is enabled, each qualifying building or resolution effort e adds max(0, a + C_FW × (exp(−a) − 1)) to existing what, where a = (δ/2) × sqrt(R/10) × e/R and C_FW is the current future-what channel confidence before that work's transfer. Ordinary decay is charged once per elapsed interval; the extra term is the separate modeled effect, not another ordinary decay charge. The existing-what listener sees the pre-transfer future confidence. At interval end, deferred discoveries/resolutions are settled and ordinary elapsed-time decay is applied through the queue update.

For the sum of all four deficits, the net change is ordinary decay + action-dependent decay + unresearched-work additions + legacy-only scope additions − gross deliberate/feedback restoration. Transfer contributes zero to that sum; density contributes zero directly. In fixed scope, legacy scope additions are zero. No mechanism may count the same restoration twice or use the discovered question count as a second deficit reduction. A zero-decay build with no other deficit-changing action conserves total deficit whether transfer is enabled or disabled.

Question density is fundamentally different from confidence, complexity and individual severity. In two otherwise identical projects at the same confidence, a more complicated problem contains more potential questions in the gap. For gross restored deficit G, expected discoveries are density × G. For remaining deficit H, expected latent questions are density × H. Realized counts are stochastic (Poisson), and can be zero even when confidence is restored. The same population expectation is used for detection, incidental/review feedback, investment valuation, scope estimates, continuation forecasts and the release audit. Density does not directly alter initial confidence, environmental decay, confidence restoration, confidence loss from unresearched work, or individual consequences. Density may affect later confidence indirectly through discoveries and ensuing work or decisions. A density of zero means no modeled undiscovered questions, not perfect confidence; implementation needs can still be discovered.

**Rationale and calibration:** See [confidence decay evidence](CONFIDENCE-DECAY.md) for the sources, mechanisms and limitations of the 0.025 estimate. The literature supports the existence of decay, not that exact aggregate rate or the square-root exposure relationship. The baseline is foundational; environmental sensitivity experiments are permitted, but do not change it merely to produce a desired outcome. Useful exploratory decay values are zero, half baseline, baseline and twice baseline (0, 0.0125, 0.025, 0.05/day), not validated environmental classes. Density 1 preserves the pre-correction baseline discovery rate; it is not an empirical estimate. Exploratory comparisons such as 0, 0.5, 1 and 2 isolate the density effect. In v0.31.5 density ceased to control starting confidence. Older configs explicitly supplying density (particularly the former default 0.1) are not semantically interchangeable with current configs.

## 4. Complexity and consequences

| Configurable input | Default | Domain / units | Meaning and direct effect |
| --- | --- | --- | --- |
| `requirements_complexity` | 0.4 | [0,1] | Interdependence of the desired outcomes (what). Governs how broadly a requirement question matters and how difficult the relevant area is to examine and research. |
| `code_complexity` | 0.4 | [0,1] | Interdependence of the mechanism that achieves the outcomes (how). Same concept for implementation, independent of whether the modeled work is software. |
| `scope_change_magnitude` | 1 | ≥0 multiplier | Scales the size of discovered scope discrepancies. Zero disables this type of scope correction without disabling invalidation, detection, or resolution. |

Complexity is about interconnectedness, not the number of potential questions. A problem can have few but highly consequential interdependent questions, or many independent ones. At a given relevant area s, the current model uses a complexity-adjusted area of approximately s^c for detection and maximum research size (bounded by available work for research). Complexity also scales the amount of exposed implementation invalidated by a resolution. It does not directly multiply the cost of building useful implementation once the work is known, nor does it determine the sampled individual severity or scope correction distribution.

Severity is the realized extent of an individual question's invalidating consequence. The current model samples it independently of research difficulty and density. Invalidated implementation = exposed implementation × complexity × severity. Scope correction magnitude concerns the size of discrepancies in the team's estimate of the intended outcome, not how densely those discrepancies occur or how interdependent they are. The fixed-scope world limits corrections to revealing the actual target; how questions and review feedback do not correct understood customer scope in fixed-scope mode.

**Rationale and calibration:** Complexity endpoints are conceptual anchors: 0 is maximally local, 1 is potentially project-wide. The default 0.4 and the precise consequence equations are modeling assumptions rather than empirically fitted coupling coefficients. Use the full normalized range for sensitivity analysis; no defensible real-world conversion to complexity has been established. The scope correction distribution is historical and illustrative; 1 retains that distribution, 0 removes scope corrections, and values such as 0.5 or 2 examine smaller/larger discrepancies. These multipliers are not calibrated requirements-volatility rates. Do not use scope correction to simulate customer changes inside fixed scope.

## 5. Implementation and resolution

| Configurable input | Default | Domain / units | Meaning and direct effect |
| --- | --- | --- | --- |
| `kB` | 1 | >0 implementation units/person-day | Implementation effectiveness: how quickly a person produces a known unit of work. Does not change required scope. |
| `build_variability` | 0 | [0,1) fractional spread | Random variation in the cost of building a unit. Zero yields deterministic unit cost; a nonzero value samples a multiplier uniformly from [1−v, 1+v] at gross unit boundaries. |
| `kR` | 1 | >0 research work units/person-day | Resolution effectiveness: faster research, not a higher-quality answer to a fully researched question. |
| `fR` | 0.25 | ≥0 person-days/question | Fixed effort to address a question independent of its variable research requirement. |

Building effort equals gross work / kB, adjusted by the sampled cost multiplier. Rework consumes building capacity without increasing actual scope. Resolution research work is distinct from scope and from a question's hidden severity. With full research, resolution cost is fR + research work / kR. Research work is sampled uniformly from zero to the complexity-adjusted affected area and retained at discovery. Its hypothetical expected value is half that maximum. A fully researched question is correctly resolved in the ordinary mechanics regardless of kR; the model has no separate solver accuracy parameter.

A provisional decision can omit research when work is scarce; this is a time-dependent economic heuristic, not a statement that the correct answer is known. The omitted research adds a residual confidence deficit independently of density and environmental decay. Requirement and implementation complexity influence the variable research burden, not the fixed resolution setup cost. Resolution of an identified question can create or invalidate implementation needs.

**Rationale and calibration:** Unit productivity is a normalization, not a measured programmer speed. Zero variability is a control scenario; variability may be estimated from observed effort distributions, holding scope units constant. Half and twice the default rates or costs are useful relative sensitivity cases, not established productivity bands. The default quarter-day resolution setup is illustrative. The [empirical Agile process reference](agile-calibration.md) uses a different setup cost and reports its fitting limitations; it does not establish a general resolution rate. Prior calibration results must not be presumed valid under revised model assumptions.

## 6. Deliberate detection

| Configurable input | Default | Domain / units | Meaning and direct effect |
| --- | --- | --- | --- |
| `fD` | 4 | >0 elapsed working days | Duration of a detection session; a lower value is a shorter opportunity to examine the subject. Effective execution duration is at least one tick. |
| `kD` | 0.4 | (0,1) fractional confidence-deficit restoration | Fraction of H removed by one participant during a complete session at reference relevant scope 200 and complexity 0.5, excluding decay. |
| `fDI`, `fDF` | Inherit fD | Same as fD | Existing/future duration overrides. |
| `kDI`, `kDF` | Inherit kD | Same as kD | Existing/future effectiveness overrides. |
| `channels[i].cost`, `channels[i].rate` | Inherit | Same as fD, kD respectively | Per-channel duration and effectiveness overrides. Saved array order: existing what, future what, existing how, future how. |

Duration and effectiveness are independent inputs. Shortening a session while retaining its effectiveness improves detection capability; shortening a session with lower effectiveness models a different trade-off. The model imposes no intrinsic coupling between the two. The saved names cost and rate are historical; cost here is elapsed duration, not total person-days (each participating person incurs their own effort).

At reference scope, n people participating for a full session restore fraction 1−(1−kD)^m of H, excluding environmental decay, where m = n/(1+(n−1)^2/15). The effective rate peaks at four participants and declines with additional participants; four is not a staffing cap. Actual relevant area and complexity scale the restoration rate rather than session duration. Additional participants may join and pay for the remaining duration without shortening the session. Repeated detection has diminishing absolute returns as H falls; net restoration in a volatile environment is gross restoration minus concurrent decay.

Detection restores confidence even when no question is discovered. It can directly discover implementation needs (currently future what only), separately from unknown-question discovery. Examination priority affects willingness to spend, not physical restoration or duration.

**Rationale and calibration:** Four days and effectiveness 0.4 are current illustrative baseline capabilities, not measured universal values. A minimum tick, half-day, multiple-day and week-scale session are plausible experiment settings; no empirical typical duration for the generalized activity has been established. Probe fractional effectiveness across its valid range, including near-zero and near-one values. The staffing curve and reference normalization are fixed, uncalibrated model assumptions; do not silently alter them for improved fit.

## 7. Implementation feedback and review

| Configurable input | Default | Domain / units | Meaning and direct effect |
| --- | --- | --- | --- |
| `betaB` | 0.05 | [0,1] probability per gross implementation unit | Likelihood that implementing work creates a feedback opportunity. Not the probability of a defect or an automatic question. |
| `kDB` | 0.2978115 (resolved formal-review fallback; absent in raw defaults) | [0,1) fraction | Fraction of existing-how deficit restored by one feedback opportunity at reference scope 200, complexity 0.5 and kB = 1. Shared by formal review and incidental feedback when explicit. |
| `reviewRequired` | false (core); true in default playground capabilities | Boolean | Whether independent review is a prerequisite for acceptance of completed implementation. |
| `fDB` | 0.25 (resolved fallback) | Person-days; >0 for mandatory review | Minimum reviewer effort for a submitted need, scaled by its size and complexity. |
| `tDB` | 0 (resolved fallback) | ≥0 elapsed working days | Minimum delay from submission until a reviewer can act. Capacity constraints can add actual waiting. |

Feedback opportunities can be realized informally or through formal review. The intent is to avoid introducing distinct feedback-probability and effectiveness dimensions for the two routes. Keep the shared opportunity stream and current mechanics: when formal review is required, opportunities are accumulated in a submission and realized at review; otherwise incidental feedback occurs during implementation. A review is performed by someone other than the author; it is independent work with its own effort, latency and available-person requirement. Mandatory review does not guarantee correctness or eliminate every question. Both routes restore existing-how confidence and use density to determine the expected questions discovered.

**Fractional scale and precedence (v0.31.6).** Write E = kDB and Sref = sqrt(200). The derived internal acquisition coefficient is r = −ln(1−E) × Sref; the fraction restored by o opportunities at complexity-adjusted relevant area S is 1−exp(−r × o / (kB × S)). This is the same normalized scale as deliberate detection, per feedback opportunity rather than per full detection session. Zero restores nothing; exact unity is excluded because it implies an infinite coefficient.

1. Explicit fractional kDB, including zero, takes precedence for both formal and incidental feedback. The resolved coefficient is derived from that fraction.
2. If absent, formal review uses E = 1−exp(−5/Sref) ≈ 0.2978115. Incidental feedback retains its historical fallback: r = −ln(1−existing-how detection effectiveness) × Sref × incidentalScale. These omitted-value fallbacks remain different to preserve prior behavior; they are not additional capabilities.
3. A historical coefficient r_old can be converted using E = 1−exp(−r_old/Sref). The executable helper legacyFeedbackEffectiveness performs that conversion, capped at 1 − Number.EPSILON at floating-point saturation (extreme coefficients cannot be represented exactly and may map to the same fraction). The same conversion helper is used for saved links, v1 capability presets, and the MCP legacy alias; this is a shared numerical limitation, not route-dependent behavior. In v0.31.6, new saved scenarios carry feedbackEffectivenessScale = fraction as serialization metadata, not a model parameter. Unmarked old scenario links and v1 custom capability presets convert their explicit old kDB values once. New marked values must not be converted again. Direct model callers must pass fractional kDB; explicitly convert older raw configs before use. The deprecated MCP review_rate input/axis retains coefficient units and converts; code_review_effectiveness uses fractional units. Conflicting simultaneous inputs are rejected after conversion. Historical evidence is not overwritten.

Review effort is currently minimum effort times min(24.5, 1 + submitted work × (1 + need requirements complexity + need implementation complexity) / kB). The complexities used here are the submitted need's own complexity allocations. Feedback opportunity sampling is separate from paid review effort, and the number of opportunities determines its restoration potential. The 24.5 cap is an empirically informed ratio from historical review-session effort data (P90/P10), not a calibrated law for every team.

**Rationale and calibration:** Default opportunity probability and feedback effectiveness are illustrative. Zero opportunities eliminates modeled feedback acquisition; review can still be mandatory. Review latency should be measured from submission/availability where such data exist; zero is an idealized no-minimum-wait case, not a claim that review is instantaneous. The [Agile process calibration notes](agile-calibration.md) document review effort candidates 0.052 and 0.11 person-days and their limitations. Those values inform alternative minimum effort settings, not a general population range or proof of predictive validity for this model version.

## 8. Economic preferences and release

| Configurable input | Default | Domain / units | Meaning and direct effect |
| --- | --- | --- | --- |
| `thetaI`, `thetaF` | 1, 1 | >0, inverse priority | Cost sensitivity for existing/future detection. Higher user-facing priority means lower theta. |
| `thetaIW`, `thetaFW`, `thetaIH`, `thetaFH` | Inherit existing/future | >0, inverse priority | Independently configurable channel preferences; override the corresponding aggregate setting. |
| `thetaR` | 1 | >0, inverse priority | Cost sensitivity for question resolution; neutral default. Historical v0.31.5 core default was 0.25. Explicit process preferences remain independent of the default. |
| `CG` | 0.9 | (0,1) confidence | Identical minimum combined existing and future confidence required for release. |
| `release_rule` | strict | strict / permissive | Whether all known questions must be resolved or whether economically nonrequired questions may remain open. |
| `tG` | 30 | Positive elapsed working days or null | Target delivery time for evaluation only. No deadline-driven assignment or risk-taking behavior is specified. |

For each detection channel, an explicit channel-specific theta takes precedence over its corresponding existing/future theta, which defaults to 1. Resolution theta independently defaults to 1. Presets and explicit scenario overrides may set non-neutral preferences; do not conflate those with an unbiased capability comparison.

An economic priority is not a work allocation, quota, capability or physical cost. Neutral priority is 1 (theta = 1), meaning an expenditure is judged against the estimated benefit without preference bias. It is the rational reference under the model's valuation assumptions and is expected to be broadly optimal; it is not a proof of global optimality or a guarantee about each realization. Non-neutral values model organizational preferences or biases, and should not become tuning levers chosen to make a methodology win. A systematic neutral-priority disadvantage is a reason to investigate valuation assumptions and lookahead, not automatically change the neutral point. Compare at least neutral configurations before drawing claims about the economic effects of capabilities.

The model compares avoided expenditure, not total value of the customer's outcome. It estimates anticipated benefits using the expected consequences of questions rather than their hidden realized scope or severity. The queue compares net person-days saved per proposed person-day, subject to eligibility and precedence. Required work has precedence independent of discretionary priorities; optional investment can compete against waiting but cannot interrupt existing commitments. Required release detection is valued by immediate release-effort savings, not by discretionary priority. Permissive release applies resolution priority to its question threshold. The actual scope, useful work and quality audit are independent of the release decision.

Release requires completed and accepted understood implementation, any outstanding required reviews/resolutions, and both combined confidences meeting CG. Strict release closes known questions; it does not guarantee zero undiscovered questions. Permissive release may omit nonrequired questions; their consequences remain in delivery-quality accounting. In-progress detection does not by itself block release. Greater release confidence is a stronger evidence requirement, not a guarantee of actual quality or feasibility. A stalled project may be informative when restoration cannot outpace decay. The deadline does not adjust release requirements, selection priorities, or behavior. The legacy core field tG is retained and validated; evaluation interfaces also use their own deadline input.

**Rationale and calibration:** The default target of 90% is a chosen quality threshold, not a measured industry release criterion. Priorities 0.5, 1, 2 or stronger reciprocal deviations are useful sensitivity cases, not fitted preferences. All core economic priorities default to 1. Historical non-neutral process presets and deliberate preference experiments remain valid as explicit inputs, not implied neutral baselines. The priority and release rule assumptions in historical process fits were held inputs, not independently calibrated. Deadlines are low-priority evaluation settings, not mechanisms.

## 9. Other configuration and fixed assumptions

### Compatibility and process settings

These are not new economic dimensions and no particular named preset is specified here.

| Input | Default | Intended status |
| --- | --- | --- |
| `examination_trigger`, `examination_interval` | economic; interval absent | Configurable process policy. Time intervals are elapsed working days; progress intervals are percentage points of understood implementation. Due sessions receive precedence, not fictitious economic benefit or exclusive execution gates. For non-economic modes the interval is ≥0.01 (progress ≤100). |
| `decision_policy` | legacy | Compatibility/process selection governing the order of required release resolutions. legacy prefers lower cost; net_value uses economic consequence minus priority-weighted cost. Ordinary investment selection uses net value. |
| `world_model` | fixed_scope | Historical compatibility switch. actual_scope aliases fixed_scope; legacy allows scope to change. Current normative scope semantics are fixed_scope. |
| `action_dependent_decay` | true | Experimental mechanism switch, not an extra environmental rate. Controls additional existing-what decay from future-what uncertainty during building/resolution. |
| `risk_transfer_on_build` | true | Experimental mechanism switch. Controls proportional transfer of future deficit to matching existing channel as work is built. |
| `incidentalMode` | Absent | Retained historical input; accepted values either/existing, currently no effect in configuration resolution. Feedback is existing-how. |
| `incidentalScale` | 1 (resolved) | Legacy compatibility multiplier used if incidental feedback has no explicit kDB. Not a proposed independent capability dimension. |
| `story_size` | Retired | Removed from saved configurations; implementation-need sizing is an internal assumption. |

The above switches are useful for comparing mechanisms or interpreting old runs. Do not use them casually to rescue individual outcomes, and do not introduce new preset-specific model physics.

### Fixed internal assumptions (not ordinary scenario knobs)

| Assumption | Current value or rule | Status / evidence |
| --- | --- | --- |
| Working interval | 1/32 day (15 minutes) | Fixed numerical resolution, not a productivity or capacity parameter. |
| What/how allocation | 0.5 each | Structural simplifying assumption for initial deficit and decay within a pair; no independently fitted allocation. |
| Initial default deficit | 0.1 per relevant work unit before allocation | Historical baseline, uncalibrated; independent of density. |
| Unresearched-work deficit addition | 0.1 per unresearched unit before allocation | Preserves historical default; distinct from environmental decay, uncalibrated. Legacy scope addition uses the initial coefficient. |
| Team exposure | sqrt(R/10) | Ten-person normalization; sublinear scaling is uncalibrated. |
| Detection reference | 200 relevant work units, complexity 0.5 | Definition of the effectiveness scale, not a mandated project size or default complexity. |
| Coordination curve | n/(1+(n−1)^2/15), peak 4 | Illustrative coordination assumption; no fixed staffing limit. |
| Implementation discovery weights | Future what 1; other channels 0 | Current structural assumption, not extra user inputs. |
| Implementation need size | Approximately uniform 1.5–4.5 units (mean 3), truncated to available work | Illustrative granularity; not a calibrated ticket-size parameter. |
| Invalidation severity | With probability 0.45 for deliberate questions or 0.25 for feedback, uniform [0,1]; otherwise zero | Historical uncalibrated consequence priors. Same deliberate population for existing/future because building transfers the same deficit. |
| Scope correction examples | Deliberate: 0 (55%), −2 (7.5%), +2 (27.5%), +10 (8%), +40 (2%); feedback: 0 (98%), +1 (2%) | Historical distribution before scaling or clipping; fixed scope permits what corrections only. Not empirical probabilities. |
| Research difficulty | Uniform 0 to complexity-adjusted affected area; hypothetical midpoint | Independent of realized severity and hidden scope correction; no independent difficulty knob. |
| Review effort cap | 24.5 × minimum | Ratio based on historical review-session data; scaling relationship not independently calibrated. |
| Provisional research | Urgency max(0, 1−outstanding needs/team size); skipped fraction urgency × (1−severity) | Current heuristic, not a calibrated model of decision correctness. Retains setup and at least one tick where full cost permits. |
| Mandatory-research overlap savings | Bounded by remaining estimated research and remaining implementation elapsed time, zero if other work fills potentially idle capacity | Optimistic approximation, not a critical-path optimizer. |
| Waiting preference | Compare nonpositive optional value against negative consecutive idle time | Behavioral approximation; paid idle effort is already accounted for, do not double-charge it. |

### Derived quantities and execution controls

Actual and understood scope are separate; identified implementation, completed/pending/accepted work, gross building and invalidated work are observed state, not independent tunable measures. Confidence deficits, aggregate confidences, exposure-adjusted decay, expected discoveries, estimated consequences, economic value and expenditure are likewise derived. Snapshot fields preserve observed state and may initialize continuation experiments; the historical field `hiddenNeeds` stores negative log confidence, not actual hidden-question counts. Do not infer actual questions from that field.

Seeds, run count, checkpoint thresholds, forecasts/branches, trace and execution budgets are experiment controls. They do not characterize a team, project or environment. The default simulation expenditure limit is 10 × actual scope / building effectiveness (or an explicitly supplied budget); a budget stop represents a censored outcome, not proof of impossibility or delivery. Finite budgets and the uncalibrated implementation-need size and provisional research heuristics can influence tails, so distinguish censored runs from structural infeasibility and compare completion counts as well as costs. Forecasts are conditional on the model and observed state, not calibrated confidence intervals for real organizations.

## 10. Interpretation, calibration and remaining work

- Preserve causal separation: scope is required work; density is complication; complexity is interdependence; severity describes consequences of an individual question; confidence is the modeled evidence-based likelihood of the intended outcome; capabilities change cost or restoration; priorities change willingness to invest; release criteria change obligations. Realized outcomes may interact, but these distinctions must remain explicit.
- Do not interpret the absence of questions as complete confidence, the loss of confidence as newly created uncertainty, building expenditure as useful scope, or detection effectiveness as a probability of finding a defect.
- Report defaults, the actual resolved configuration, model version, seeds and evidence provenance for comparisons. Historical CESAW/TSP or Moodle/TAWOS fits are evidence from earlier model versions; they are not automatic calibration of current parameter defaults, nor does fitting aggregate effort uniquely identify each parameter. Use targeted calibration or empirical evidence when available and record the source, observed quantities, fitted values and limitations.
- **Implemented in v0.31.6:** Fractional review/feedback effectiveness and neutral core resolution priority. Old explicitly supplied non-neutral priorities and coefficient-based feedback values require the documented interpretation or migration; published evidence remains versioned.
- **Known calibration gaps:** Most defaults, internal probability distributions, confidence thresholds, restoration and exposure equations are assumptions, not empirically identified constants. The environmental decay research and empirical Agile process reference are the available documented rationale, not universal validation. Recalibration and evidence regeneration are separate work and must be authorized independently.

The specification does not require a report to demonstrate a predetermined finding. If a result contradicts a previously held belief, investigate the assumptions, implementation and experimental design; do not silently modify the parameter meanings to obtain the desired conclusion.
