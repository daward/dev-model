# Validation workflow

Validation is part of model development, not a report-generation ceremony.
Use the smallest appropriate tier. Read `.validation/summary.md` and only
the named failure excerpts. Do not continuously poll a job or print evidence
files into the conversation.

| Command | Purpose |
| --- | --- |
| `npm run validate:fast -- --base <ref>` | Map changed paths to behavior tests and fixed-config sentinel cells. Defaults to origin/main; unknown base conservatively runs all sentinels. |
| `npm run validate:report -- economics-of-batching` | Generate only that report (release panic includes its audit), reuse valid checkpoints, and check its claims. Other names: default, release-panic, illusion-of-progress, economics-of-listening, when-waterfall-wins. |
| `npm run validate:evidence` | Verify saved provenance, hashes, completion and claim evidence directly without a dist directory or simulations. Use --holdouts explicitly for the independent holdouts, --historical for archived evidence only. |
| `npm run validate:full` | Generate all reports once, check all report claims and holdouts, compare baseline magnitudes/completion, and test stored candidate rendering. Preserve failures without saving them as approved evidence. |
| `npm run refresh:reports` | Promote a passing full-validation candidate with matching input/claim hashes. Requires committed inputs; no simulations. |
| `npm run validate:presentation` | Build from current saved evidence and check presentation. No simulations. |

Full validation runs independent reports with two workers. Each worker
writes a verified checkpoint to the ignored .validation/cache directory,
keyed by the exact experiment input fingerprint and compiled engine hash.
A failed or interrupted run resumes from the completed reports, not from
individual cells. A passing full-validation receipt is reusable when the
experiment and claim-test inputs match. No claim failure creates a receipt.
The candidate can be downloaded from the manual GitHub Actions workflow;
the checked-in evidence is not automatically replaced or deployed.

Fast validation deliberately does not reselect batches, test every cost,
regenerate audit telemetry, or run independent holdouts. Its sentinel cells
use archived configurations and the original seed blocks; when a preset,
configuration, or experiment script changes, run its affected full report
to test the new configuration. Sentinels do not replace baseline claim tests.
Baseline metrics are observations (the initial v0.26 reference has known
failures), not golden numbers or approval of the model. Completion drops
are failures; magnitude deltas are reported for review, without inventing
arbitrary numerical tolerances. Existing statistical assertions remain
authoritative. Update the baseline only after explicit review and approval.

Raw logs are file-backed, the final summary is bounded, and generated result
JSON is excluded from textual Git diffs. Use git diff --stat or --numstat.
The manifest and small baseline remain diffable. The old test:reports name
is an alias for full validation. Presentation builds never regenerate.
