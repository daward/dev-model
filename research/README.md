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
