# Continuous Alignment repository instructions

When creating or revising a report, follow [the permanent report presentation standards](docs/REPORT-DESIGN.md) as requirements, not suggestions.

- Treat approved report feedback as a permanent cross-report requirement unless explicitly report-specific. Update the specification and applicable tests in the same change.
- Every report begins with a dedicated, graph-free introduction: a familiar problem, a question, then the experimental setup. Every report ends with what was learned. Every intermediate slide must advance the argument; remove redundant comparisons. Conclusions synthesize only concepts and evidence established earlier in that report.
- Use the shared report frame and stylesheet; previous/next controls belong at opposite outer edges of the dark green headline with the title between them, never beside charts or in the white toolbar.
- Audit all five rendered reports at mobile and desktop widths before deployment; editorial quality requires human-readable review as well as automated checks.
- Presentation-only changes use checked-in simulation results; do not regenerate them or run model sweeps.
- Give each chart a clear, descriptive title.
- Put the y-axis quantity and units beside the vertical axis, rotated 90 degrees.
- Numerical x axes increase left to right; keep the ticks and data aligned.
- Put the x-axis quantity and units directly beneath the tick labels.
- End every report with an explicit "What did we learn?" slide.
- Check chart labels and layout on mobile and desktop; use existing data for fast presentation-only checks, and do not weaken report claims to make tests pass.

For changes to model behavior, also follow [report regression requirements](docs/REPORT-REGRESSIONS.md).


## Branch management

Keep `main` as the validated deployment branch and `development` as the single integration branch for model, UI, and research work. Avoid additional long-lived branches; temporary branches are exceptional and must be removed after their work is integrated or explicitly superseded. Do not deploy unvalidated development changes.
