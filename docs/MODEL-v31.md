# Model v0.31.4 — development specification

> Historical implementation description. See [the normative parameter specification](PARAMETERS.md) for current intent. In v0.31.5, question density was separated from confidence deficit; the discovery and latent-question expectations below describe the earlier mechanics.

The canonical implementation is [model.ts](../model.ts) and its domain modules. This describes the development model, not the version underlying previously published reports. Earlier mathematical foundations are documented in [v0.22](MODEL-v22.md), [fixed scope](FIXED-SCOPE.md), and [v0.26](MODEL-v26.md); where their mechanisms differ, the implementation and this specification take precedence.

## Confidence and detection

A channel's confidence is exp(−deficit). Environmental decay increases the confidence deficit, not the number of actual uncertainties. The default environmental decay is 0.025 per working day, with team exposure scaling as sqrt(team size / 10). See [confidence decay](CONFIDENCE-DECAY.md) for assumptions and calibration limits.

Detection is a fixed-duration session. One person's effectiveness is the fraction of the confidence deficit removed in a full session at reference scope and complexity, excluding decay. For n participants, effective staffing is n / (1 + (n−1)² / 15), peaking at four. Scope and complexity scale the restoration rate; they do not change the configured duration. Forecasts use the configured session duration to establish the rate and the remaining duration to compute the benefit and cost of additional participation. Discovery counts are stochastic and use the deficit as a Poisson expectation; the deficit is not a count of actual uncertainties.

The four channels identify alignment needs independently. Future-what also identifies implementation. Detection compares expected avoided rework and release-detection effort against weighted detection cost. At release it compares immediate release-detection savings against cost. These are approximations of the benefits of investment, not a globally optimal decision policy.

## Questions and release

A new project has no identified implementation needs. Detection discovers questions and implementation; resolving questions may create corrective implementation. Understood scope changes through resolution, not through direct reconciliation to the true fixed scope.

A question's research work is sampled independently of its hidden severity using observable scope and complexity. Before resolution, the decision maker estimates research cost and consequences from population statistics rather than the individual hidden severity or scope change. Actual severity and scope correction are used to execute resolution and audit outcomes. Under work scarcity, urgency can reduce research effort; omitted research adds to the relevant confidence deficit. This is a provisional-decision heuristic rather than calibrated behavior.

Overlapping mandatory research with implementation can save paid capacity. The estimate is bounded by the individual question's remaining expected research cost and an estimate of remaining implementation elapsed time. Builder count is inferred from open implementation needs and alternative work; this is not exact concurrent-work accounting.

Strict release requires all known questions to be resolved; permissive release requires resolution when expected consequence expenditure exceeds priority-weighted expected resolution cost. Both require accepted understood implementation and the combined existing and future confidence thresholds. Existing detection assignments need not finish before release.

## Assignment policy

The queue assigns only free people. Existing commitments are not preempted. All comparable investments are ranked by net person-days saved per proposed person-day of effort; additional participants compete using their marginal value and remaining assignment duration.

The precedence classes, in order, are:

1. Immediate work (e.g. mandatory ready code reviews).
2. Finite release obligations when at release.
3. Currently required work, such as detection needed to identify implementation or meet release confidence. At release, positive marginal detection joins this class.
4. Due scheduled detection.
5. Profitable optional work, including positive marginal assignments outside release.
6. Fallback implementation.
7. Nonpositive optional work acceptable against waiting.

A required or scheduled session needs an initial assignee; it does not require additional staffing merely because it has precedence. After its start, additional participants compete on marginal economics. A time or progress schedule is a process preference, not an invented economic benefit or a prohibition on ordinary work. Each channel services its own milestone.

Every elapsed interval charges paid capacity, even when idle. A person may eventually accept negative-net optional work when its value exceeds the negative of consecutive unassigned effort. This is an explicit sunk-waiting behavioral preference, not an additional economic benefit or paid cost. Waiting never takes precedence over profitable ordinary or marginal work, and it resets upon assignment.

## Comparator defaults and evidence

The process, environment, codebase and capability presets are independent. The [preset definitions](../ui/presets.ts) and [saved configuration mapping](../ui/configuration.ts) govern reproducible inputs. Scheduled Waterfall uses 25% progress milestones; scheduled Agile uses ten-day milestones and by default Senior (short detection), with half the ordinary Senior session duration and effectiveness (two days and 0.2). Economic Agile and Economic Waterfall use economic timing. TSP and Agile process references are illustrative, empirically informed settings, not universal descriptions of those methodologies.

These choices and the question distribution, overlap, waiting and staffing rules are assumptions to investigate or calibrate separately from arithmetic correctness. Historical evidence is not evidence for v0.31.4. Before promoting new report claims, regenerate the relevant comparator experiments and record their model source revision, version, resolved configurations, seeds and generation command. A change in a report's conclusion is a research result to investigate, not grounds for silently changing calibration.
