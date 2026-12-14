# v0.17 — Requirements and code complexity

Requirements complexity applies to existing-what and future-what questions; code complexity applies to existing-how, future-how and incidental/code-review questions. Both are project characteristics in [0,1]. The former logical coupling parameter is removed.

For available work S and complexity c, examination uses the existing scale max(1e-8,S)^c. The maximum affected work is min(S,max(1e-8,S)^c), for S >= 0. At c=0, no more than one unit can be affected; at c=1, all available work can be affected. Zero available work implies zero loss.

The former configurable invalidation probabilities and ranges are removed. For continuity with the previous occurrence convention, a question has a fixed nonzero-severity probability of .65 for existing deliberate questions and .25 for future or incidental questions. Conditional severity is uniform on [0,1]. These are fixed model assumptions, not empirically derived constants. Actual invalidation is severity times affected work, applied proportionally to accepted and pending investment. The same rule applies to release audit. Expected consequence uses expected severity times affected work. Existing questions are valued against exposed work and future questions against remaining work, retaining the former split decision convention without a configurable alternative. Actual rework always comes from work already invested. Scope-change distributions and direct resolution expenditure remain separate; they describe changes in required work and the effort to resolve a question rather than independently configurable fragility.

Old shared playground URLs map logical coupling to both complexities and discard retired invalidation and valuation settings, with a migration notice. Old results cannot be reproduced by this engine; use v0.16 for reproducibility. Research requests using removed fields are rejected. Snapshot severity now refers to affected work rather than the entire invested fraction; do not resume v0.16 snapshots in v0.17.

Project, team, process, environment, model settings and experiment controls are identified in the shared parameter definitions and exposed in research discovery. Existing shared/scenario storage is retained to avoid breaking unrelated controls and presets. Balanced priorities remain a research constraint, not a new engine default.

This is a mathematical simplification, not empirical calibration. No CESAW data was used to select the new severity distribution.

## v0.17.1 — Equal uncertainty weights

The configurable howShare allocation is removed. The fixed weight 0.5 applies to each what/how channel for initial uncertainty, new scope, decay and release-planning targets, preserving previous default behavior. Channel-specific decay overrides remain available. Old playground links discard the obsolete setting; research requests reject it. Non-default historical allocations are not reproducible in this revision.

## v0.17.2 — Resolution work from complexity

At discovery, a question's resolution work is affectedWork(S,c), where S is exposed accepted plus pending work for existing questions (including incidental/code review), or remaining unbuilt work for future questions, and c is the corresponding requirements or code complexity. Resolution expenditure is fixed cost plus this work divided by resolution effectiveness. The discovered work estimate is retained while the question is open and across forecast branches. It is separate from implementation invalidation and rebuilding; it is not multiplied by the eventual random severity. The retired c_range, c_range_B and channel resolution distributions are removed. Old links discard these settings; research rejects them. Snapshot known-question cost slots now represent derived resolution work, so older snapshots are not comparable. The old resolution random draw is consumed but discarded to preserve the underlying random streams. This is a structural hypothesis, not a calibrated relationship.

## v0.17.3 — Bounded review expenditure

Review cost is fDB × min(24.5, 1 + (actual pending batch investment / kB) × (1 + requirements_complexity + code_complexity)). The size term is nominal build effort in person-days, not total project size; one nominal build day is the fixed reference unit. fDB is now the minimum review overhead; both existing MCP names reviewer_effort_per_batch and review_cost are retained for compatibility but refer to this minimum. The upper multiplier is derived from the gross effort percentiles in team61_review_sessions.csv (1,859 inferred sessions; P10 = 6 min, P90 = 147.2 min, ratio rounded to 24.5). These are relative guardrails, not a fitted causal relationship or absolute limits; session grouping is approximate and gross effort includes correction. The additive linear size/complexity relationship is a modeling choice, not estimated from the data. Defaults are unchanged numerically; old fixed-cost results are not comparable and fDB requires recalibration. Review gating, waiting time, confidence acquisition (existing-how only), discovery mechanism and scope remain unchanged. No new configurable parameters.

Historical note: v0.18 supersedes the decay configuration described here with a single elapsed-time `confidence_decay` parameter; no channel overrides, team multiplier or future decay exemption remain.
