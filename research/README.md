# Continuous Alignment research MCP — local prototype

Run from the repository root:

```sh
npm install
npm run test:research
npm run mcp
```

For a local stdio MCP client, first run npm run build, then configure command node with argument /absolute/path/to/dev-model/research/server.mjs and working directory /absolute/path/to/dev-model.

Six read-only tools share the deployed v16 engine and playground configuration. No LLM API key is used by the server. Experiments return matched seeds, resolved engine configuration, conditional means/percentiles, completion counts, and per-seed observations. Sweep and optimization are bounded grid screening, not global optimization. Validate promising candidates with fresh seeds. Trajectories are sampled and include waiting. The tool layer deliberately exposes a subset of model parameters initially.

Limits: 500 investment units, 24 seeds/configuration, 96 simulations/call, 32 grid cells. A soft 15-second deadline stops starting new runs but cannot interrupt one synchronous simulation. Before public hosting, enforce hard worker deadlines, request/body limits, per-client quotas, authentication or controlled access, and AWS concurrency/spend controls. Do not expose this local server directly to the internet. The public HTTPS transport and infrastructure are next steps; this branch does not modify the live playground or create AWS resources.

Example run_experiment input:
```json
{"size":200,"people":5,"runs":4,"seed":83000,"environment":{"CG":0.7},"scenarios":[{"name":"Traditional","capability":"Traditional"},{"name":"CA","capability":"CA"}]}
```

## Private remote pilot (AWS)

Requires Node 22+, AWS CLI credentials for the intended account, and AWS SAM CLI. From the repository root on this branch:

```sh
npm install
npm run test:research
npm run package:research
TOKEN=$(openssl rand -hex 32)
sam deploy --template-file research/template.yaml --stack-name ca-research-mcp --region us-east-1 --resolve-s3 --capabilities CAPABILITY_IAM --parameter-overrides AccessToken="$TOKEN"
```

Keep TOKEN in a password manager. The stack output ApiBaseUrl is not secret. Append /mcp/ and TOKEN locally to form your private endpoint. Treat the entire endpoint URL like a password; do not post it or include it in screenshots. A secret URL is a limited pilot credential, not OAuth or per-user authentication. API Gateway access logs are not enabled to avoid logging the path credential. No public sharing until real authentication and per-user quotas are implemented. A leaked token can be rotated by redeploying with a new one.

The HTTPS server uses stateless Streamable HTTP with JSON responses; GET/SSE is intentionally not supported. Each tool runs in an isolated worker with an 18-second hard timeout and bounded heap; the underlying tool stops starting new simulations after 15 seconds. Lambda has 25-second timeout, 512 MB memory and reserved concurrency 2; the API stage has aggregate throttling 0.2 requests/sec and burst 2. Throttling is best effort, not a dollar cap. Configure an AWS Budget separately if desired. No database, API key, or modifications to the S3 website.

To remove the service: sam delete --stack-name ca-research-mcp --region us-east-1. SAM's managed packaging bucket may remain.

ChatGPT custom MCP availability depends on account/workspace eligibility. Use a supported remote MCP client; for ChatGPT if the connection option is available, enter the secret endpoint and choose No authentication (the URL itself is the pilot credential). This is not a public plugin. Never share the URL.

### Examination scheduling policy

Scenario fields `examination_trigger` (`economic`, `progress`, `time`) and
`examination_interval` (percent or elapsed days) can be used in research
experiments. Omit both for the existing economic decision policy. Scheduled
policies start with a period at zero, then open periods at interval multiples.
Progress is built investment (including pending code review) divided by current
known scope, not original scope or cumulative gross effort. Each milestone is
consumed once even if rework reverses progress. Progress intervals must be
0.01–100 percent; time intervals must be 0.01–50,000 days. A 100% interval
allows the initial period and the normal release audit, with no intermediate
discretionary periods.

Each scheduled period requires one deliberate examination when there is relevant work to examine, regardless of expected savings. Fixed cost and effectiveness still apply; examination priorities do not control scheduled timing. The legacy `strategy` field sets priority defaults, not a cadence; specify `examination_trigger` and `examination_interval` to choose a schedule.
Known-question resolution and mandatory code review remain available outside
periods. Release confidence checks remain mandatory. Scheduled triggers occur
at action boundaries (waiting can end at a time trigger); milestones passed
during an open period are coalesced rather than starting redundant periods.
The trigger/state are carried into forecast continuations. Explicit scheduled
snapshots require `examination_policy_state: {next, active, reviewed}`, where `next` is
the index of the next unconsumed milestone (zero-based), and `reviewed` records whether the current scheduled examination has already been performed. Trajectory inspection
returns up to 200 exact start/end markers, and experiments expose
`examination_periods`. Numeric interval sweeps are supported. Scheduled configurations can be reproduced in the playground.

### Experimental actual-scope accounting (MCP only)

Set `world_model: "actual_scope"` on a scenario. The default remains
`legacy`. This replaces the discarded seeded `latent_scope` experiment.

- One scalar accounts for actual scope: initialize it from understood scope
  plus already-realized scope consequences in a supplied snapshot. On each
  original stochastic discovery, add the realized scope change exactly once.
  On resolution, transfer that change into understood scope without adding
  it to actual scope again. If removal is clipped at zero understood scope,
  reconcile that exceptional excess.
- Actual remaining work subtracts physically built investment, less invalidation
  implied by currently known marks, from actual scope. Future examination
  execution and future resolution sizing use this quantity. Examination
  selection still uses understood scope; productive effort for the selected
  search depth is scaled at execution. Existing examination and resolution,
  code review and incidental mechanisms, discovery distributions, and release
  trigger and confidence criteria are unchanged. The release examination solver
  uses physical size consistently with execution to avoid repeated under-sizing.
- No individual uncertainties or initial hidden scope are seeded. Actual scope
  in this mode accounts only for consequences already realized by the original
  discovery generator. It cannot include future random discoveries before they
  are sampled; in particular when no unresolved work exists, the first
  examination of an unknown scope change still has its prior size estimate.
  The independent terminal quality audit still estimates unseen consequences
  and can report repair effort beyond the realized remaining-work scalar.
- Actual scope and actual remaining work appear in research results, trajectories
  and checkpoints. Forecasts reconstruct actual scope from their own sampled
  known consequences, not from the live scenario's scalar. No playground link
  is generated for this experimental mode.

### Experimental action-dependent confidence decay

Set `action_dependent_decay: true` on a research scenario (default false).
During building and resolution, existing-what hazard increases at the ordinary
per-channel decay rate multiplied by `1 - future-what confidence`, in addition
to baseline decay. The integral uses future-what confidence throughout the
action, rather than its value at an arbitrarily chosen action boundary. No
extra hazard is added during examination, review or waiting; no known questions
are created directly, no uncertainties are seeded, and examination sizing is
unchanged. This is a structural hypothesis, not a calibrated law. There is no
additional tunable decay coefficient. Experimental scenarios do not generate
playground links; the default model and UI remain unchanged.

### Experimental build risk transfer

Set `risk_transfer_on_build: true` on a research scenario (default false).
Each build action moves the fraction of future-what and future-how hazard
corresponding to the fraction of remaining work implemented into the
respective existing channels, conserving the sum for each pair. Actual-scope
mode uses actual remaining work; otherwise, current understood remaining
work is used. Pending work transfers on building, not again at code review.
The experiment does not move known questions, seed unknown consequences,
change decay rates, or move risk back upon invalidation. It is independently
selectable from action-dependent decay, and does not generate playground links.

### Promotion in v0.21

The earlier experimental defaults in this document describe the v0.20 research
revision. In v0.21, `actual_scope`, `action_dependent_decay: true` and
`risk_transfer_on_build: true` are the standard configuration. Explicit
legacy overrides remain accepted for reproduction. Economic examination
remains the default; scheduled progress and time policies are available in
the playground Process editor and research tools. Links are supported for
ordinary playground-compatible jobs; arbitrary snapshots, forecast branches
and projects above the playground size limit still have no link.

### v0.22 default delivery rule

Strict release is the default: known uncertainties must all be resolved,
along with building currently known scope and reaching both confidence
thresholds. Set `environment.release_rule: "permissive"` explicitly to
reproduce permissive delivery, including when using an Agile strategy
preset. This is a change of delivery policy, not engine mathematics.
Results from different delivery rules should not be compared as if
they deliver equivalent quality.

### v0.23 fixed true scope

The default world is `fixed_scope`. Project size is the actual required building work rather than the initial team estimate. Discoveries correct the understood scope, never the true scope. Optional `initial_understood_scope` overrides the initial estimate. Delivery completeness and waste are estimated by the release audit. See [model specification](../docs/FIXED-SCOPE.md).

### v0.24 economic timing

For fixed-scope economic examination with the legacy resolution policy, the
default timing rule compares expected remaining expenditure, accounting for
repeated opportunities to examine. It uses the observed scope and confidence,
not hidden scope or sampled future discoveries. Sensitivity remains a
discretionary cost bias; neutral is 1. Both release rules are supported.
Since v0.25 scheduled triggers require one deliberate examination per checkpoint and never use economic timing. Historical economic worlds retain their prior behavior.
The objective minimizes expenditure, not specifically release panic.

Detection effectiveness (including per-channel `rate`) is a fraction between 0 and 1. The default 0.4 restores 40% of the confidence deficit for one participant during a four-working-day reference session at 200 relevant work units and complexity 0.5, before decay. The independent code-review effectiveness is a fraction in [0, 1), with default approximately 0.2978115 per reference feedback opportunity. Historical coefficient inputs use the deprecated `review_rate` alias (converted on import); `code_review_effectiveness` uses the fractional scale.
