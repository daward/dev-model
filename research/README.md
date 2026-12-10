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
