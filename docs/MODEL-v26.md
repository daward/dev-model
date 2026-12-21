# Continuous Alignment — mathematical specification (v0.26.0)

The normative implementation is [model.ts](../model.ts). This specification describes the implemented stochastic mechanism, not a calibrated prediction of organizational savings. [Configuration](../ui/configuration.ts) and [presets](../ui/presets.ts) compose engine parameters. The [v0.20 specification](MODEL-v20.md) is retained for historical reference. Earlier [v0.17 notes](MODEL-v17.md) and [v0.13 derivations](ca_mathematical_core.md) remain historical references. Analytical properties below are conditional on the model's assumptions; the decision policy is a heuristic, not a global optimum.

## 1. State and accounting

| Symbol | Meaning | Units |
|---|---|---|
| $T_0,T$ | Fixed true scope and understood scope | Building units |
| $I,P$ | Accepted and pending-review investment | Building units |
| $A=I+P$ | Exposed investment | Building units |
| $W=\max(0,T-A)$ | Known unbuilt work | Building units |
| $E,t$ | Expenditure and elapsed time | Person-days; days |
| $R$ | Pooled team capacity | People |
| $H_j$ | Undiscovered-consequence hazard (negative log confidence) | Dimensionless |
| $K$ | Known unresolved questions | Marks |
| $k_B$ | Building effectiveness | Building units/person-day |

An action costing $x$ advances expenditure by $x$ and time by $x/R$. Waiting advances time without expenditure. The model pools workers rather than simulating individual schedules. The build queue partitions $W$ into nominal stories, appends newly discovered work and trims the tail for scope reductions; it is not a dependency graph. At delivery, with no initial pending investment,

$$
E=B+D_I+D_F+Z+J,\quad I=I_0+U-L,\quad T=T_{initial}+N.
$$

Here $B$ is building expenditure, $D_I,D_F$ deliberate examination, $Z$ resolution, $J$ mandatory code review, $U$ gross building units, $L$ invalidated units and $N$ signed net scope change. These identities are engine assertions; resumed runs account from the snapshot. Scope reductions can leave surplus investment.

## 2. Uncertainty and confidence

| Index | Channel | Relevant work $s_j$ | Complexity $c_j$ |
|---:|---|---|---|
| 0 | Existing what | $A$ | Requirements $c_r$ |
| 1 | Future what | $W$ | Requirements $c_r$ |
| 3 | Existing how | $A$ | Code $c_c$ |
| 4 | Future how | $W$ | Code $c_c$ |
| 2 | Incidental/review discoveries | $A$ | Code $c_c$ |

Index 2 has no independent uncertainty stock. The four deliberate channels have confidence $C_j=e^{-H_j}$, with aggregate confidences

$$C_I=e^{-(H_0+H_3)},\qquad C_F=e^{-(H_1+H_4)}.$$

For historical world modes, with question density $\rho$ and consequence probability $q_j$ (§4), initial uncertainty defaults to $H_j=\frac12 q_j\rho T_0$ for each deliberate channel, even when accepted investment is zero. If initial aggregate confidence is supplied, its two channels each start at $-\frac12\log C$. Index 2 starts at zero. Confidence is a model-derived quantity, not a measured probability of real-world delivery.

In the default fixed-scope world, initial hazard is allocated using initial existing and remaining true work, respectively. Explicit initial confidence overrides the respective pair. Without an explicit existing confidence, zero investment starts with zero existing hazard and does not accrue existing hazard until there is exposed work. The true scope is constant; the initial understood estimate is either explicitly configured or max(I0, T0 − H1/q1 × mean signed future scope correction). The estimate may be too high or low. Perfect initial what-confidence requires the true estimate.

Known unresolved questions are explicit marks, distinct from the four hazard stocks. The latter represent undiscovered consequences; confidence is the probability in this model that there are no such consequential unknowns in the relevant channel. A known open question does not itself reduce that confidence value.

### Decay

The configured rate $\delta$ refers to a ten-person team. Effective aggregate decay is $\lambda=\delta R/10$ per elapsed day. Each deliberate channel accrues $d_j=\lambda/2$ per day, or $a_j=d_j/R=\delta/20$ per active person-day. Without acquisition or new scope,

$$H_j(t+\Delta t)=H_j(t)+d_j\Delta t,\qquad C_I(t+\Delta t)=C_I(t)e^{-\lambda\Delta t}.$$

The same holds for future confidence. Idle time also causes decay. Changing the understood scope adds no hazard in fixed-scope mode; historical variable-scope modes add hazard on positive additions. Equal pooled active effort incurs equal ordinary decay for any team size; equal elapsed idle time incurs hazard proportional to team size. Team-size scaling is an assumption, not an empirically established law.

### Action-dependent decay and risk transfer (v0.21)

During building or resolution, the existing-what channel accrues additional hazard at the ordinary channel decay rate times one minus future-what confidence. If $a=d_1x/R$ denotes the ordinary future-what drift over the action, and $H_1$ is its value before the action, the extra existing-what hazard is $a+e^{-H_1}(e^{-a}-1)$. Examination and idle time do not incur this extra term.

Building $u$ units transfers fraction $f=\min(1,u/W_{actual})$ of each future hazard to the matching existing channel (fraction one if no actual remaining work). The transfer follows ordinary decay and conserves the sum of each pair. Known questions are not transferred. These are mechanism hypotheses, not calibrated rates.

## 3. Complexity and acquisition

For $c\in[0,1]$, define

$$S_c(s)=\max(10^{-8},s)^c,\qquad M_c(s)=\min(\max(0,s),S_c(s)).$$

The first is examination scale, the second is potentially affected work. In the default fixed-scope world, actual remaining work is max(0, T0 − valid exposed investment), where valid investment applies already-known invalidation severities sequentially. Actual scope never changes. Known scope can change as discovered corrections are resolved.

Future examination and stored future resolution work use actual remaining work for physical cost; decisions continue to use known unbuilt work. For a chosen variable examination effort based on known work, actual effort is multiplied by $S_c(W_{actual})/S_c(W)$. The physical acquisition equation uses the actual examination scale. The fixed overhead does not scale. Existing channel scale uses exposed investment, as before. Legacy known-scope and disabled extra-decay/transfer flags remain available for controlled comparisons. At $c=0$ at most one unit is affected; at $c=1$ all relevant nonnegative work can be affected. Intermediate exponents are sublinear for sizes above one. These are locality abstractions, not measured coupling.

An examination of channel $j$ pays fixed overhead $f_j$ first, during which uncertainty drifts. Let $H^*=H+a_j f_j$ and $b_j=k_j/S_{c_j}(s_j)$, with acquisition effectiveness $k_j$. Over $x$ variable person-days,

$$
\frac{dH}{dx}=a_j-b_j H,\qquad
H_{\rm after}=H^*e^{-b_jx}+\frac{a_j}{b_j}(1-e^{-b_jx}).
$$

Total cost is $f_j+x$. Other channels accrue drift over the whole action. Gross acquisition is $G_j=\max(0,H^*+a_jx-H_{\rm after})$. This differs from net reduction $H-H_{\rm after}$; the former drives discoveries, the latter drives economic selection.

### Derived properties

The examination equilibrium at fixed state is $H_\infty=a_j/b_j$. For $H^*>g>H_\infty$, reaching target $g$ requires

$$x=\frac1{b_j}\log\frac{H^*-H_\infty}{g-H_\infty}.$$

Starting above the equilibrium, a target at or below it is unreachable in finite active examination. When decay is zero, target cost is $f_j+b_j^{-1}\log(H/g)$ for $H>g>0$. Marginal acquisition falls exponentially, $b_jH e^{-b_jx}$. Cheap overhead therefore changes the economics of repeated acquisition, but does not prove a particular cadence optimal.

Implementation: examinationSize, affectedWork, flow, spend, examine and accept.

## 4. Discovery and stochastic consequences

A mark $(j,c,n,r)$ contains channel, stored resolution work, signed scope correction and invalidation severity. Scope-change magnitude $m$ multiplies each fixed baseline outcome:

| Channel | Outcome: probability |
|---|---|
| Existing deliberate | 0: .75; −2: .05; +2: .15; +10: .04; +40: .01 |
| Future deliberate | 0: .35; −2: .10; +2: .40; +10: .12; +40: .03 |
| Incidental | 0: .98; +1: .02 |

Independently, severity $r$ is uniform on $[0,1]$ with probability $p_j=.65$ for existing deliberate questions and $.25$ otherwise, and zero otherwise. Define

$$q_j=1-(1-\Pr(n\ne0))(1-p_j),\quad \mu_j=\mathbb E[|n|],\quad \bar r_j=p_j/2.$$

At $m=1$, $\mu_j$ is 1.2, 3.4 and .02 units respectively. Setting $m=0$ removes scope changes, not invalidation. The acquisition of $G_j$ produces Poisson discoveries of mean $G_j/q_j$. Channel-specific exponential clocks and independent mark streams make discoveries reproducible. Matched seeds do not guarantee identical discoveries across policies.

In fixed-scope mode, any discovery (requirements, technical, or incidental) can correct the understood estimate. The magnitude of a nonzero draw is capped at the absolute remaining gap after reserving all already-known corrections, and its sign is directed toward the true scope. Resolution applies that correction to T. Complete what-confidence reconciles any remaining unrecognized gap. This changes estimates, never true scope, and uses the same discovery prior as before.

Resolution work $c=M_{c_j}(s_j)$ is assigned at discovery and retained thereafter, using actual remaining work for future channels in the default fixed-scope world. These distributions and discovery intensities are assumptions, not fitted event rates.

## 5. Resolution

Resolution costs $C_R=f_R+c/k_R$, where $k_R$ is resolution effectiveness. The decision surrogate for expected benefit in person-days is

$$V_j=\frac{M_{c_j}(s_j)\bar r_j+\mu_j}{k_B}.$$

This uses current exposed work for existing questions and current unbuilt work for future questions. It values absolute scope change rather than signed change and uses expected severity, not the hidden actual mark. It is not a full valuation of customer outcomes or future learning.

Resolving a mark actually invalidates $\ell=M_{c_j}(A)r$, even for future questions. It removes that amount proportionally from accepted and pending investment, changes scope by $\Delta T=\max(-T,n)$, removes the question and resizes the build queue. Under fixed scope, correcting the estimate adds no uncertainty stock; historical worlds add hazard for positive changes. Resolution spends effort and causes drift but does not directly remove uncertainty again: discovery arose from acquisition. Rework is invalidated investment, not necessarily corrected expenditure.

## 6. Building and mandatory review

Building $u$ units costs $u/k_B$ times a seeded variability multiplier, uniform on $[1-v,1+v]$ for each gross unit trial. Partial pieces of a trial share its multiplier. Building itself incurs drift, with a Bernoulli learning opportunity of probability $\beta_B$ at each completed gross unit trial.

Without mandatory review, an opportunity immediately removes existing-how uncertainty

$$G_B=H_3(1-e^{-k_{DB}/(k_B S_{c_c}(A))}).$$

If independent review effectiveness $k_{DB}$ is absent, the incidental acquisition rate falls back to existing-how examination effectiveness times incidental scale. There is no additional expenditure for this incidental action. Discoveries have mean $G_B/q_2$.

With mandatory review, newly built work enters pending investment. A batch is submitted at story size or when unbuilt work runs out. It becomes available at submission time plus review latency $t_{DB}$. Ready batches are processed FIFO before ordinary decisions. A batch of size $u$ costs

$$C_{DB}=f_{DB}\min(24.5,1+u(1+c_r+c_c)/k_B).$$

The cap is based on a historical review-session relative range; the formula is not a validated predictor of real review effort. After this expenditure and drift, a batch with $o$ learning opportunities removes

$$G_{DB}=H_3(1-e^{-k_{DB}o/(k_B S_{c_c}(A))}).$$

Incidental discoveries have mean $G_{DB}/q_2$; the batch transfers from pending to accepted investment. If no preferred action or building is available and pending review is not ready, waiting incurs time and drift, not expenditure. Review effectiveness is acquisition effectiveness, not reviewer throughput.

## 7. Decision policy

User-facing priorities are reciprocals of sensitivities $\theta_I,\theta_F,\theta_R$. Higher priority lowers the cost hurdle; it does not prescribe a fraction of team time.

Before acceptance, deliberate examination candidates have variable effort

$$x\in\{1/8,1/4,1/2,1,2,4\}/b_j.$$

Their estimated benefit and net score are

$$U_D=\frac{\max(0,H-H_{\rm after})}{q_j}V_j,\qquad N_D=U_D-\theta_j(f_j+x).$$

Only positive net scores are eligible. Channels with negligible total scope or zero uncertainty are skipped. Resolution has score $N_R=V_j-\theta_R C_R$. The default legacy policy tests the smallest stored resolution-work question first, potentially deferring another eligible question if that one fails the hurdle.

| Policy | Before acceptance |
|---|---|
| legacy | Resolve smallest-work known question if eligible; otherwise examine with greatest positive net score |
| efficiency | Maximize net score / cost |
| net_value | Maximize net score |
| exposure | Lexicographically maximize $T(1-e^{-H_j})$ for examination (zero for resolution), then net score |
| resolution_first | Prefer eligible resolutions, then net score / cost |
| consequence_first | Prefer eligible resolutions, then benefit, then net score / cost |

Non-legacy policies select from the combined eligible action set. Ties retain the first enumerated candidate. If none is selected, build up to the next unit-trial, queue or batch boundary, or wait for review if necessary.

### Continuous-effort analytical reference

With zero drift and fixed state, $U_D=HV_j(1-e^{-b_jx})/q_j$. If effort were continuous, an interior stationary maximum of net score would satisfy

$$x^*=\frac1{b_j}\log\frac{b_j H V_j}{q_j\theta_j}.$$

This requires a positive logarithm; the score must still exceed zero after overhead. Otherwise no positive-effort optimum is attractive. The executable model uses the discrete candidates above, with drift. It does not solve a stochastic dynamic optimization problem.

### Examination policies

Economic examination uses the configured decision policy and priority sensitivities. For fixed-scope economic runs with the legacy decision policy, the named `economic_timing` configuration is either:

- `myopic`: evaluate immediate expected benefits versus cost, using the discrete actions above.
- `repeated` (default): compare examination now with building and later examination. The deterministic approximate dynamic program includes expected acquisition, resolution, invalidation, decay, transfer, incidental learning and terminal acceptance costs. Its two what/how tables each model an existing/future pair, and coordinate using five feasible allocations of the combined terminal hazard targets (rate-weighted and asymmetric corner allocations); each immediate examination or building action is scored against the minimum combined continuation value across all allocations, including collateral drift in the other pair. This approximates cross-pair effects, not a fully joint global optimum. It does not see hidden true scope or realized marks. Discretization uses 64 progress steps, 33 hazard states per channel and six candidate durations. Historical explicit research timing options can override this named configuration and are not production presets.

Scheduled progress and time checkpoints instead require one examination, **regardless of economic attractiveness**. The neutral expected-value score allocates the mandatory examination to a channel and duration; priority sensitivities do not change that scheduled examination. Passed checkpoints are consumed; progress is exposed investment divided by understood scope and checkpoints below 100% are separate from release checks. Required code review and known-question resolution are not gated. Scheduled triggers ignore economic_timing. Process and capability presets are illustrative, not historical calibrations.


## 8. Acceptance and delivery

Acceptance requires zero known unbuilt work and zero pending review, then both aggregate confidences at least $C_G$. Put $g=-\log C_G$. Strict release (the v0.22 default) makes every known question eligible; permissive release requires $V_j>\theta_R C_R$. Eligible questions are resolved before delivery. Legacy release ordering minimizes resolution cost; efficiency and resolution_first use net score/cost; consequence_first uses benefit then net score/cost; other policies use net score.

If no eligible questions remain, delivery occurs when

$$H_0+H_3\le g,\qquad H_1+H_4\le g.$$

Otherwise the release gate requires continued examination. It does not introduce a sequence planner. The organization evaluates a single examination at a time using the ordinary candidate duration grid (plus the duration that would reach a pair's combined threshold in one examination, if feasible). Each option pays the same examination overhead, uses the same acquisition dynamics and causes decay across all channels. If one action is predicted to satisfy both aggregate thresholds, select the cheapest such action. Otherwise select the greatest predicted reduction of total hazard per person-day, without truncating improvement at the release threshold. This allows extra confidence to absorb subsequent decay. After executing one examination, reassess; discoveries can require resolution or further building. No independent what/how targets, search over orders, or multi-action optimization is imposed. Discretionary examination before release retains its configured economic value and sensitivity; mandatory release examination is driven by the unmet release constraint rather than the discretionary value hurdle.

The historical analytic timing experiments approximate terminal expense by extrapolating this local action rule for at most 32 predicted actions, not by optimizing a sequence. The repeated timing method's terminal hazard allocations are a separate numerical value approximation and not the live acceptance rule.

The local rule does not prove optimality or eventual delivery. Strict release does not remove undiscovered questions. The deadline is an evaluation criterion, not a scheduling constraint or action-selection input. Expenditure and 100,000-loop limits can terminate simulations; non-delivery at a cutoff is not proof of impossibility.

## 9. Release audit

An independent seeded audit samples latent marks for each deliberate channel with Poisson mean $H_j/q_j$. It sequentially applies known marks and then sampled latent marks to final investment and scope, using the same invalidation and scope rules without feeding the audit back into development.

With resulting valid investment $I_v$ and scope $T_a$ (equal to T0 throughout fixed-scope runs),

$$Q=\max(0,T_a-I_v),\qquad Q_E=Q/k_B.$$

Known-only, latent-only and combined audits are reported. Combined repair need not equal the sum because invalidation scales with remaining valid investment. $Q_E$ is a lower-bound estimate of remaining corrective building, excluding diagnosis, coordination, resolution, testing, deployment and customer impact. $E+Q_E$ is a repair-adjusted comparison, not equal-quality or full lifecycle cost. Known uncertainty indicator $1-\prod_{m\in K}(1-q_{j(m)})$ is separate from aggregate confidence.

## 10. Forecasting

At the first action boundary reaching a requested expenditure checkpoint, the engine snapshots observable state (investment, scope, undiscovered-consequence hazard, known question types and stored resolution work, elapsed time, queue and pending batches). Each continuation resamples hidden marks for known questions while retaining their types and stored resolution work, uses independent future discovery streams and a separate forecast expenditure cap (current expenditure plus 50 times forecast scope divided by building effectiveness by default; the live run defaults to 10 times true scope divided by building effectiveness). An in-progress building trial retains its multiplier. The forecast is conditional on model state and assumptions, not on the real-world validity of those assumptions.

With $n$ branches, final expenditure samples $e_i$ and non-delivery encoded as infinity, the engine's expenditure mean is $\frac1n\sum_i\min(e_i,E_{\max})$. Its P10 and P90 are order statistics at indices $\max(0,\lceil .1n\rceil-1)$ and $\lceil .9n\rceil-1$ in zero-based sorted arrays. The engine's elapsed-day mean is infinite if any branch fails; elapsed-day quantiles retain non-deliveries as infinity. The playground separately summarizes finish-time distributions, displaying means conditional on delivery and unconditional percentiles.

Deadline probability is the fraction of all simulated outcomes delivering by the deadline; failures remain in the denominator. The default result-card forecast error is **expenditure**, not elapsed-day forecast error: $|E_{\rm actual}-\hat E|$ at the selected checkpoint, in person-days. Interval width is likewise person-days; coverage is the fraction of eligible actual expenditures inside the simulated P10–P90 interval. The worker excludes failed actual runs and forecasts without finite interval endpoints from error/width/coverage summaries. A nominal 80% interval is not guaranteed calibrated. See [worker.ts](../ui/worker.ts) and [forecast-charts.ts](../ui/forecast-charts.ts).

## 11. Progress, release panic and evidence

Known implementation progress is $(I+P)/T$ for positive scope; it is not delivery confidence or progress against an immutable baseline. Additional scope or invalidation can reduce it. Report 02 measures the first crossing of a milestone, not the last.

Let $(E_*,t_*)$ be the first loop boundary with zero unbuilt work, including work still pending review. For a delivered run,

$$E_{\rm panic}=E_{\rm delivery}-E_*,\quad t_{\rm panic}=t_{\rm delivery}-t_*,\quad \mathrm{panic\%}=100E_{\rm panic}/(T_0/k_B).$$

Time and expenditure are different: waiting can increase elapsed panic without equivalent effort. Moving acquisition earlier can reduce this metric without reducing total effort. The metric does not prove equal delivered quality. Failed runs must be distinguished from completed runs; the engine may expose partial metrics.

Report means are generally conditional on delivery and must be accompanied by completion/censoring counts. Matched seeds mean common initial seeds, not identical realized question lists; they support paired comparisons; Report 04 uses percentile bootstrap intervals for paired differences. These intervals describe simulation variability, not uncertainty about the model's validity, and are not adjusted for multiple comparisons. Reproduction requires the exact engine revision, configuration, seeds and cutoff.

## 12. Default parameters and scenario composition

Engine defaults and playground defaults are distinct. The playground composes four independent categories from its preset library.

| Parameter | Default or preset value |
|---|---|
| Engine initial scope / people | 200 / 10 |
| Density / confidence decay / scope magnitude | .025 / .025 / 1 |
| Requirements and code complexity | .5 each |
| Building effectiveness / variability | 1 / 0 |
| Learning opportunity probability | .05 |
| Release confidence / rule | .9 / strict (permissive available) |
| World model / extra decay / risk transfer | fixed scope / enabled / enabled |
| Examination trigger | economic (progress or time optional) |
| Economic timing | repeated (myopic optional; applies to fixed-scope economic legacy decisions) |
| Engine story size | 10 |
| Agile process story size / minimum review expense | 2.7 / .081 person-days |
| Senior examination overhead / effectiveness | 4 / 50 in all four channels |
| Continuously aligned examination overhead / effectiveness | .25 / 100 in all four channels |
| Senior resolution overhead / effectiveness | .25 / 1 |
| Continuously aligned resolution overhead / effectiveness | .05 / 2 |
| Waterfall priorities (existing, future, resolution) | 1, 10, 4 |
| Agile priorities (existing, future, resolution) | 1, 1, 10 |

The default playground compares Waterfall/Senior, Agile/Senior and CA/Continuously aligned. Waterfall examines at 25% progress milestones, Agile every 10 days, and CA on demand. Process and examination/resolution capabilities both change; building productivity is held constant. The historical research API preset composition differs from the independent playground preset library; use resolved configurations for reproducibility.

## 13. Limitations and maintenance

The model assumes pooled capacity, fixed consequence distributions, immediate availability of all deliberate examination channels, simplified locality, greedy decision-making and an abstract confidence gate. It does not explicitly represent external feedback availability, deployment constraints, dependencies among questions, individual schedules or customer value. It cannot establish universal economic boundaries or real-world effect sizes. Prior calibration results do not automatically transfer to changed mechanisms.

Reports are generated from the compiled engine and stamped with model version, generating commit, engine fingerprint, date and simulation count. Check out the recorded commit, install dependencies and run npm run build to reproduce. The [historical mathematical core](ca_mathematical_core.md) is not a proof of the current engine. Update this specification when changing the engine's mathematical behavior, and preserve earlier versions for historical results.


### Additional validation limitations

The consequence probabilities, 50/50 what/how drift split, shared locality exponent and capped review effort are retained modeling conventions, not independent empirical measurements. Sensitivity analysis is needed before drawing quantitative conclusions from them. The decision rule uses model-defined expected consequences; evidence that uncertainty exists and is worth resolving must come from outside the simulation. The local release action rule and repeated timing approximation need not be globally optimal. Tests pin budget conservation, fixed scope, release constraints, timing configuration and ordinary decay scaling; the report claims are additional high-level checks. Historical specifications remain in the repository for reproducing older model revisions.

**Observed timing limitation.** In the independently screened Senior, 200-unit, 0.05 decay benchmark (`CA_TIMING_CASE=2`, 96 validation seeds), the 10% progress schedule cost 21.14 fewer person-days than neutral repeated economic timing on delivery plus estimated corrective building (paired 95% interval: 4.73–38.50 fewer). The screened time schedule cost 20.80 more (4.54–36.93 more). This is a counterexample to universal dominance, not evidence that release acceptance should optimize a sequence. The decision-rule research benchmark retains the failed assertion so this limitation is visible.
