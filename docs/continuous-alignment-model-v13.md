# Continuous Alignment — two-confidence model v0.13

v0.12 replaces the prevention-only valuation proxy with total investment at stake, removes unconditional resolution at release, and adds a read-only terminal quality audit. No new economic parameters. Historical baseline: v0.10 promotes the alternative acceptance-review planner tested in the boundary study into the standalone reference engine `ca_model_v10.py`. All economic inputs and discretionary decision rules are unchanged. Prior v0.9 experiment results remain historical, not v0.10 results. This is an uncalibrated candidate model, not empirical validation.

## v0.13 amendment (takes precedence over historical text below)

The canonical engine is `ca_model_v13.py`. New categorical experimental controls: `valuation_basis` is `T` (default) or `W`; `release_rule` is `permissive` (default) or `strict`. The valuation proxy in section 7 uses E[r] times the selected stake plus E[abs(n)], divided by kB, for both detection and resolution. Strict release forces all known questions to be resolved, irrespective of sensitivity; permissive release retains v0.12 eligibility. Both retain the acceptance confidence planner. The strict control uses v0.12 release ranking; it is not guaranteed to reproduce v0.11 bit-for-bit. No economic coefficients changed.

Discovery randomness uses independent unit-rate Poisson clocks in cumulative discovery intensity for each channel. A seed selects exponential interarrival thresholds and a separate sequence of consequence marks per channel. This gives common random numbers across treatments with the same mark distributions, invariant to partitioning intensity across reviews. Building incidental-detection trials have a separate stream indexed by gross building unit; QA uses a separate seed-derived stream. Calendar timing, number of discoveries, realized losses and total scope can diverge endogenously. Decay remains deterministic. This is a coupling of underlying stochastic innovations, not identical pre-generated projects. Forecast branches independently restart clocks (exponential memorylessness) and redraw hidden answers; checkpoint triggering uses E rather than I, at first action boundary crossing. The combined expenditure-plus-repair output is removed; actual expenditure and corrective work are separate.

Run `python ca_model_v13.py --test` and `python ca_study_v13.py --runs 24 --forecast-runs 12 --branches 16` to reproduce the accompanying results. See the v0.13 report for limitations. Historical sections below are retained for provenance, subject to this amendment.

## 1. Purpose and agreed changes

Distinguish two confidence channels concerning the same project: questions about what must be built, and questions about whether the investment will be sound. They are mathematically symmetric. Neither is restricted to a particular development stage. Both use the same total currently understood required investment T as exposure, and both must meet CG at delivery. Each can be examined with the same resource capacity, decay and acquisition mechanics. Each has its own economic sensitivity. Future examination preferentially reveals changes to required work; existing examination preferentially reveals rework. Either can reveal both. Waterfall-like behavior means a strong preference to earn future confidence before building; Agile-like behavior means a relatively strong preference to examine completed work. These labels are illustrative policies, not full definitions of methodologies.

## 2. Inputs

| Input | Meaning | Default |
|---|---|---|
| T0 | Initial understood required investment | 200 |
| I0 | Initial useful investment | 0 |
| R | People, person-time capacity per unit time | 10 |
| tG | Optional reference deadline; not an enforced stop | 30 |
| CI0 | Optional initial existing confidence; absent derives from density and total scope | derived |
| CF0 | Optional initial future confidence; absent derives from density and total scope | derived |
| CG | Confidence required in both channels at delivery | .90 |
| kB | Building effectiveness | 1 |
| kD | Detection effectiveness, both channels | 50 |
| kR | Resolution effectiveness | 1 |
| betaB | Incidental examination probability per gross physical building unit | .05 |
| fD | Deliberate examination transaction cost | 4 |
| fR | Atomic resolution transaction cost | .25 |
| lambda_e,I | Existing external decay per time | .015 |
| lambda_i,I | Existing internal decay per time per person | .001 |
| lambda_e,F | Future external decay per time | .015 |
| lambda_i,F | Future internal decay per time per person | .001 |
| thetaI | Existing confidence economic threshold | 1 |
| thetaF | Future confidence economic threshold | 1 |
| thetaR | Known question resolution threshold | .25 |
| density (mu) | Expected potential questions per unit of total scope | .025 |
| P(nI), P(rI) | Existing-channel signed scope and rework distributions | below |
| P(nF), P(rF) | Future-channel signed scope and rework distributions | below |
| P(c) | Intrinsic resolution effort | uniform [.5,1.5] |

Relative to v0.6, C0 is split, thetaD is split, and the two severity marginals are split. Relative to v0.7, external and internal decay are independently configurable for each channel; defaults are equal. Relative to v0.8, both channels share total exposure, initialization rules, value estimators, and acceptance rules. No extra parameters are introduced. Detection effectiveness remains shared. Seed, physical unit, simulation cap, checkpoint choices and candidate search grid are implementation conventions. v0.9 is a new experimental engine, not a drop-in replacement for the v0.6 API; the rank-coupling option, independent-project strategy driver, and time-weighted forecast/coverage outputs are not ported. tG is retained as metadata only. Post-delivery customer-feedback/decay remains deferred: the current execution stops at delivery; a read-only terminal audit measures quality. Config.decision_policy is the categorical option defined in the historical v0.11 amendment below.

## 3. State and probability semantics

I is useful completed investment, T is currently understood total required building, W=max(0,T-I), E is total expenditure, t=E/R. Both exposure scales are S_I=S_F=T. For j in {I,F}, q_j=P(n_j!=0 or r_j>0), computed with independent marks. M_j is expected potential undiscovered questions and H_j=q_j M_j. Confidence C_j=exp(-H_j). G_j=T(1-C_j). These gaps are exposure indices, not expected monetary loss or literal quantities of unexamined work. Known questions are stored once with a channel, c,n,r; n and r are hidden from the policy. Known uncertainty U=1-product(1-q_j) across open questions is exported at release. Confidence and U refer to potential consequential marks (including helpful scope reductions), not a probability of requiring additional work or a probability of defect-free delivery. A rework mark can have zero realized impact if no investment exists. Independence is an assumption. Both channels decay throughout the project, including when I=0 or W=0. Both can be examined at any stage. Initial confidence in either channel defaults to exp(-q_j mu T), approximately .025 at T0=200 with the default marks. Explicit initial confidence overrides are optional in both channels; exact zero is excluded because it implies infinite hazard. Neither channel is set to 1 by convention at completion. The two channels use one implementation; configured initial values, decay coefficients, sensitivity thresholds, and mark distributions can differ, but all use the same rules. Default initial values, decay and detection effectiveness are equal.

## 4. Decay, examination, discovery

For channel j, effective decay lambda_j=lambda_e,j+lambda_i,j R. During resource expenditure x, time advances by x/R. Each channel receives hazard drift a_j=lambda_j/R per resource unit (a below refers to the selected channel). A deliberate examination targets one channel j, pays fD before productive work x, and uses b=kD/S_j. The other channel decays during both overhead and productive work. For fixed S_j>0:

```
H_start = H_j + a*fD
H_end = H_start*exp(-b*x) + (a/b)*(1-exp(-b*x))
removed = H_start+a*x-H_end
J ~ Poisson(removed/q_j)
```

Instantiate J questions at the end, sampling channel-specific marks; no predestined list. The integrated hazard removal and final hazard compose over subdivisions without repeated overhead. Simultaneous decay and acquisition retained. At each completed gross physical building unit (including rebuilding) a Bernoulli trial with betaB can trigger one free examination of scope 1/kB, targeting the larger current gap. It has no extra elapsed time, no extra overhead; both channels do not receive a full free examination. This target selection is provisional.

## 5. Building (no exposure transfer or channel-specific rule)

Building b=kB*x consumes resources and increases I. Both channels decay independently during the action, and incidental detection may acquire confidence through the shared examination mechanism. Building alone does not change either channel's hazard beyond elapsed-time decay, nor does it transfer exposure or automatically earn confidence. This is a modelling decision to preserve symmetry, rather than claim completed work can literally be inspected before it exists. The existing channel can reveal rework-oriented questions even before implementation (e.g. by examining intended design); actual rework remains zero if I=0. A separate discoverability frontier is not implemented for either channel. No latent questions are instantiated, transferred or reclassified. A question is sampled only upon discovery and retains its original channel and marks until resolution. Both gaps can grow or shrink; known remaining work is not their exposure base.

## 6. Resolution

Same existing atomic mechanism: K_R=fR+c/kR; L=rI; I'=I-L; T'=T+max(-T,n). Delta(T-I)=effective n+L. Rework is counted once when replacing invalidated building. If total scope increases through resolution, add mu times the positive increment to M_j in both channels. If scope shrinks or existing work is invalidated, retain both hazards: neither event by itself establishes confidence. This is a provisional symmetric rule. Rework changes I but does not change total exposure T unless required scope also changes.

Illustrative channel distributions (not calibrated):

| n | P(nI) | P(nF) |
|---:|---:|---:|
| -2 | .05 | .10 |
| 0 | .75 | .35 |
| 2 | .15 | .40 |
| 10 | .04 | .12 |
| 40 | .01 | .03 |

P(rI): .65 nonzero, then uniform [0,.10], otherwise zero. P(rF): .25 nonzero, same magnitude distribution. P(c) uniform [.5,1.5] in both. Mean signed scope changes 1 and 3 respectively; mean r .0325 and .0125. Compute from marginals: qI=1-.75*.35=.7375; qF=1-.35*.75=.7375. Equal consequence probabilities are a useful controlled choice, not a measured fact. Mean absolute scope changes are 1.2 and 3.4. Marks independent within a question and across questions; v0.6 optional rank coupling is not ported. These distributions replace the previous single distribution, so absolute v0.6/v0.9 costs are not a controlled comparison.

## 7. Economic policy (provisional)

For a question in channel j, candidate decision value in resource-equivalent units:

```
V_j = (E[r_j]*(W+min(I,T)) + E[abs(n_j)])/kB
    = (E[r_j]*T + E[abs(n_j)])/kB
```

First term proxies the stake in protecting future work and assessing/correcting existing work. With nonnegative I,T, W+min(I,T)=T. Excess useful investment above currently required scope is excluded from the value proxy. This is a decision-value proxy, NOT expected avoidable rework or financial savings: correction of an already implemented defect may itself consume resources. Second term is an information-value proxy for signed scope changes, including favorable ones. Both examination and resolution use this value. No extra coefficient or claim of optimal economic utility. Both channels use the same valuation rule; any difference in estimated benefit arises from the mark distributions. Sensitivity controls willingness to pay for information, not a calibrated utility function. No added valuation coefficient. Before understood building completes, the legacy policy considers the cheapest known question and resolves it if V_j>thetaR*K_R. The other five policies enumerate eligible questions and reviews as described in the historical v0.11 amendment. Choosing the cheapest first is a heuristic; it can postpone other worthwhile questions. At release all known questions are checked for eligibility, with no forced resolution; see section 8. For each channel try productive durations x=(S_j/kD)*factor for factors .125,.25,.5,1,2,4. Compare net value = max(0,H_j-H_end)/q_j * V_j - theta_j*(fD+x). Choose the best positive candidate across channels, otherwise build. This uses net hazard reduction rather than rewarding hazard created during examination. It is not optimal control, does not subtract all resolution expense in the discretionary review calculation, and unlike the v0.6 policy does not credit deferred acceptance examination savings. Those are explicit policy changes, not agreed laws. Selection does not access hidden n,r. All activities serialize against shared capacity. No prescribed upfront period or gates.

## 8. Acceptance and forecasts

Complete when W=0, BOTH CI>=CG and CF>=CG simultaneously, and no known question satisfies V_j>thetaR*K_R. Open but ineligible questions may remain. When W=0, select from all eligible resolutions first (legacy: cheapest cost; efficiency/resolution-first: highest adjusted net/cost; consequence-first: highest value then adjusted net/cost; net-value/exposure: highest adjusted net). The unchanged confidence planner governs mandatory examination when either confidence is insufficient. If a resolution makes W positive, resume ordinary discretionary decisions. If W=0 and either confidence is insufficient, search both orders of sequential reviews using candidate first-review productive expenditures of zero or 2^(i/4) T/kD for integer i from -20 through 24. Include fixed review cost and decay during both reviews; solve for the second review's required expenditure and retain only plans satisfying both confidence thresholds at the end. Select the cheapest feasible candidate. If the first review discovers any new questions, replan rather than execute the stale second review; only eligible questions are resolved. Previously known ineligible questions do not prevent executing the second review. If no two-review plan is found, examine the highest-hazard channel with a productive duration selected from 2^(i/4) T/kD for i from -24 through 12, minimizing a conservative equal-rate alternating-review peak hazard proxy based on the greater decay rate; shorten this duration if a single review can complete acceptance. Reassess after each review. All reviews consume ordinary resources and can discover questions. This remains a finite numerical heuristic, not proof of optimality or infeasibility; exact ties use deterministic channel order. Both channels have individual sustainable ceilings exp(-lambda_j T/(R kD)) under full-time examination, but satisfying them simultaneously can be more difficult. A run fails at the resource cap (default 10*T0/kB) or computational cap. No additional customer-delivery decay behavior implemented. The terminal audit below is a measurement, not an executed activity. Budget is not a deadline. Invariants assert resource, scope and investment accounting at completion. Actual achieved confidence is reported in both channels.


Forecasts: independent conditional continuations at first crossing of I=0,50,100,150 in the default experiment, with visible state cloned and hidden answers redrawn from channel priors. Forecast computations do not consume simulated resources or mutate outer random streams. Prediction intervals use empirical 10th and 90th percentiles; failed continuations are right censored (upper bound infinite if needed), point forecast is capped mean. Export mean relative width among finite intervals and absolute relative forecast error across completed outer runs. Schedule error is proportional to expenditure error because R is fixed. Checkpoint 0 is before any planning, not immediately before first building; that distinction matters for testing early predictability. The engine logs initial planning duration and CF at first build, but not a forecast at that exact time. Exposure averages use approximate trapezoidal integration per physical action, rather than v0.6 exact integrals; not suitable for precise comparison of exposure integrals across engine versions.


### 8a. Terminal quality audit (v0.12)

At release, freeze I, T, H_I, H_F and the known queue. Read the already sampled hidden marks of remaining known questions. Independently sample a Poisson(H_j/q_j) number of residual undiscovered potential questions for each channel and draw their marks from the ordinary channel priors. This follows the model's Poisson interpretation of residual hazard; it is an additional audit assumption, not evidence about field defect counts. Use an independent audit RNG derived from the simulation seed; it cannot alter execution, forecast branching or action choice. No audit output is visible to decision policies during execution.

For an ordered list of terminal questions, start valid investment A=I and corrected scope S=T. For each mark (j,c,n,r):

```
loss = r*A
A = A - loss
S = S + max(-S,n)
```

Count a defect if n>0 or loss>0, and a consequential change if n!=0 or loss>0. Report invalidated investment I-A, positive scope additions, magnitude of negative scope changes, corrective building max(0,S-A), and surplus valid investment max(0,A-S). Thus two rework fractions compound rather than double-count overlapping invalidation; a scope reduction alone is not a defect. A defect is one consequential question, not a calibrated software bug count. Scope reductions can offset positive corrective work in the net building measure; gross additions and invalidation remain visible.

Run the audit separately for the known queue, the latent queue, and the concatenation (known first, latent in channel order). Combined corrective work is not the sum of the two isolated audits because rework compounds and signed scope changes offset. The ordering is a provisional bookkeeping choice, not actual post-delivery discovery or repair order. Audit does not add new scope hazard, simulate downstream failures, customer harm, repair-time decay or subsequent discovery. It does not simulate resolving the questions or rebuilding the software. The quality outputs are `open_questions`, `known_U`, `latent_questions`, and `known_*`, `latent_*`, `qa_*` metrics (`bugs`, `changes`, `invalidated`, `scope_added`, `scope_removed`, `repair`, `surplus`). `qa_build_effort` = combined corrective building / kB. `effort_plus_qa_build` = actual E + qa_build_effort: a diagnostic, NOT fully repaired lifecycle expenditure; resolution, detection, operational and delay costs are excluded. Actual E, rework, time and acceptance confidence remain unchanged by audit. A zero-defect audit is one random draw, not a quality guarantee.

## 9. Historical experiments and validation (v0.9–v0.11)

100 seeds per policy, seven configurations (700 completed outer runs); equal channel decay defaults. Policies and costs are unchanged from v0.8, but the revised exposure and initialization are structural changes, so absolute costs cannot be attributed solely to the acceptance correction. `ca_economics_v9.csv` records outcomes. Forecast columns are empty/NaN because nested forecasts were not rerun. Tests cover accounting, reproducibility, joint acceptance, independent forecast streams, severity ordering, simultaneous flow composition, equal channel decay during ordinary building, identical acceptance costs under identical inputs, and acceptance-cost symmetry under swapped decay coefficients. No transfer or reclassification is implemented. The economic decision proxy remains provisional and is not an estimate of actual savings. Future work includes forecast comparisons and sensitivity to symmetric exposure and discovery rules.

```
python ca_model_v9.py --test
python ca_model_v9.py --runs 100
python ca_model_v9.py --runs 24 --branches 32
```


## v0.10 verification

The existing v0.9 automated tests pass. Added a controlled regression with 800 units of fixed investment, both confidence levels initially 10%, ordinary decay and transaction costs, and discoveries disabled solely for the test: both channels reach 90% within 300 resource units. No changes to sensitivity, discovery, resolution, decay, acceptance thresholds or discretionary review decisions. The mathematical sustainability boundary remains an explanatory diagnostic, not a new model objective or input. Previous economic and forecasting sweeps have not been rerun in full.

## Historical v0.11 amendment: configurable decision policy

The world model, acceptance planner, incidental detection target, eligibility thresholds, and six review sizes are unchanged. Config.decision_policy is categorical, defaults to legacy, and is inherited by conditional forecast continuations. The original discretionary policy first considers the cheapest known question and then chooses the review with greatest positive threshold-adjusted net value. Other policies enumerate every eligible known question and review. For each candidate, estimated benefit V uses the existing estimator (no hidden n or r); adjusted net N=V-theta*K, where K is cost. Eligibility is N>0. If no candidate qualifies, build.

| Policy | Ranking among eligible actions |
|---|---|
| legacy | Original algorithm |
| efficiency | Maximum N/K |
| net_value | Maximum N |
| exposure | Reviews first, largest current gap, then N; otherwise highest N resolution |
| resolution_first | Resolutions first, then maximum N/K within action type |
| consequence_first | Resolutions first, then maximum V, then N/K within action type |

Ties use enumeration order. Consequence estimates for known questions depend on channel prior and remaining work, not the sampled hidden outcome; equal-channel questions cannot be ranked by severity. In v0.11 at acceptance all policies used the original v0.10 forced resolution and review planner; v0.12 supersedes forced resolution as specified in section 8. These ranking conventions are provisional, not new economic coefficients. No claim of optimality.

Experiment: `python ca_policy_study.py --runs 30` compares all six policies at sizes 100, 200, 400 under Agile sensitivities and matched traditional/CA economics (kD 50/100, kR 1/2, fD 4/.25, fR .25/.05). Same initial seeds, not identical latent question realizations. 1,080 runs; all completed. Reports means conditional on completion, no forecast comparisons or confidence intervals. Original engine tests and exact legacy trajectory comparisons on 10 default seeds passed. Exposure policy explicitly prefers reviews over eligible resolution and is a deliberate stress test. Efficiency and resolution-first nearly coincide at the default resolution sensitivity; this limits diversity.

## v0.12 verification and focused release study

Run `python ca_model_v12.py --test` for inherited accounting, deterministic execution, forecast noninterference and confidence tests, plus controlled tests for unresolved quality debt, affordable resolution, favorable scope shrink, compounded rework and release eligibility across all six policies. Run `python ca_delivery_study_v12.py --runs 50` (requires the unchanged v0.11 baseline module alongside v0.12) for the 1,200-run release-sensitivity comparison. See `ca_delivery_report_v12.md` and CSVs. Both detection and resolution valuation and acceptance changed together, so the version comparison does not identify their separate effects. Earlier experiments are historical results, not v0.12 results. Predictability and the full policy sweep have not been rerun.
