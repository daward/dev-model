# GitHub deployment
The research-deploy workflow builds and tests an explicit ZIP on Linux and updates only the existing Lambda. It does not deploy CloudFormation, change environment variables, rotate credentials, or update the playground. It verifies a real invocation including a simulation, not the external API Gateway route.

One-time AWS setup (run from repo root with administrative CLI credentials):
```cmd
aws iam put-role-policy --role-name GithubDeployer --policy-name DeployContinuousAlignmentResearch --policy-document file://research/github-deploy-policy.json
```
The role trust policy must also permit the exact GitHub OIDC subject repo:daward/dev-model:ref:refs/heads/integration/research-mcp with audience sts.amazonaws.com. Inspect the existing policy before adding a separate narrowly scoped statement; preserve the main-branch trust. Do not add a repository-wide wildcard. This grants the existing role permission to replace and invoke this Lambda, so protect both trusted branches. If separating website and research permissions is important, create a dedicated role instead.

After setup, rerun the failed deploy job in Actions. No access token is passed to GitHub. A direct IAM-authorized deployment probe uses the existing Lambda environment internally, returns only tool count and completion count, and rejects API Gateway events. Verify external routing separately using the existing private curl command. Infrastructure changes still use SAM.
