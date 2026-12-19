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

### Experimental examination policy (MCP only)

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

Periods permit existing economic examination choices until no further action
is selected; fixed cost, effectiveness and economic sensitivities still apply.
Known-question resolution and mandatory code review remain available outside
periods. Release confidence checks remain mandatory. Scheduled triggers occur
at action boundaries (waiting can end at a time trigger); milestones passed
during an open period are coalesced rather than starting redundant periods.
The trigger/state are carried into forecast continuations. Explicit scheduled
snapshots require `examination_policy_state: {next, active}`, where `next` is
the index of the next unconsumed milestone (zero-based). Trajectory inspection
returns up to 200 exact start/end markers, and experiments expose
`examination_periods`. Numeric interval sweeps are supported. Scheduled
configurations deliberately have no playground link while the deployed
playground lacks the policy.

### Experimental persistent hidden scope (MCP only)

Set a scenario's `world_model` to `latent_scope` to use a persistent, hidden
marked uncertainty population. Omit the field (or set it to `legacy`) to retain
the previous engine. No existing presets or public playground are changed.

- Initial questions are sampled using a Poisson population with intensity H/q
  per confidence channel. Environmental decay generates new questions using
  independent per-channel Poisson arrival clocks; newly recognized scope
  also creates questions according to the existing density rule.
- Each question's scope and invalidation marks are fixed at birth, not during
  examination. Examination removes questions by accumulating detection hazard;
  discoveries move latent marks into the known queue, without resampling
  consequences. The same seed gives the same initial hidden world across policies.
- Actual scope is the nonnegative sum of raw understood scope and outstanding
  scope marks. Actual valid investment estimates the remaining valid built work
  by applying all unresolved invalidation marks in stable order. Actual remaining
  work is max(0, actual scope - actual valid investment). This is an aggregate
  approximation, not a dependency graph or item-level ground truth.
- The action selector uses understood scope, estimated resolution cost and
  observed confidence, never realized outstanding marks. Progress milestones
  and release checks still use the observable model state. Examination chooses
  search depth using estimated cost; executing that depth scales productive
  future-examination effort with actual remaining work. Observed confidence
  updates from achieved depth. Actual future-resolution work is fixed at
  discovery using actual remaining work; the selector sees the estimate based
  on understood remaining work. Existing examination and resolution use built
  exposure, including incorrect built work.
- Code review and incidental learning examine the same existing-how population
  rather than assigning a new question distribution on detection. Source counts
  still distinguish code-review discoveries. This deliberately changes previous
  code-review consequence calibration.
- Forecast branches and externally initialized snapshots resample hidden
  questions from the team's current confidence. Branches sample known question
  consequences and use the observable cost estimate as a proxy for the original
  discovery-time cost. They do not read the realized hidden population. These
  are conditional scenarios, not replays of the hidden world.
- Research only: actual scope, valid investment and remaining work are exposed
  in trajectory events, checkpoints and results, not to the decision policy.
  Terminal QA repair audits the actual outstanding questions rather than
  sampling an independent world at release. Experimental settings do not
  generate playground links.

This world changes the stochastic process and initial true scope distribution.
Previous calibration and numerical results do not transfer automatically.
Compare policies within the same world model using matched seeds.
