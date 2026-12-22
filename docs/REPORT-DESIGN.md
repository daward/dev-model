# Permanent report presentation standards

Apply these requirements to every newly created or revised experimental chart
and report. The report is an argument supported by evidence, not merely a
collection of plots.

1. **Chart title:** every chart has a distinct, clear title that describes what
   is measured and compared. A slide title does not replace a chart title.
2. **Y axis:** label the measured quantity and units alongside the vertical
   axis, rotated 90 degrees (bottom to top). Never use a heading above the
   plot as a substitute for its y-axis label.
3. **X axis:** numerical values always increase left to right. Never reverse
   an axis to tell a story. Sort data points and associated table rows with
   ticks; preserve their association. Use actual numeric spacing (linear or
   explicitly labeled logarithmic) for numerical variables. For genuinely
   categorical comparisons, describe the ordering; do not imply equal
   numerical increments. Tested cost/effectiveness combinations are ordered
   by increasing setup cost.
4. **X-axis label:** put a clear label including units directly below the
   tick labels, above legends, tables, and methodology notes. Labels must be
   readable at phone and desktop widths without overlap or clipping.
5. **What did we learn?** End every report with an explicit learning slide
   that explains the measured findings, why they matter, and the limits of
   the evidence. A prior chart or generic conclusion is not a substitute.

6. **Mobile navigation:** swipe left for the next slide and right for the previous
   slide. Keep previous/next buttons and slide dots accessible; do not intercept
   vertical scrolling, pinch zoom, tables or interactive controls.

7. **Series labels:** explicitly name the variable distinguished by the colored
   series, including units where relevant. A legend of unexplained numbers is
   not sufficient. Distinguish elapsed time from person-time when both appear.

Keep data tables in the same order as their charts. Start quantitative axes
at zero where meaningful; if truncated, state the starting value prominently
beside the chart. Label simulation quantities, units, cohorts and selection
methods accurately. Use a common scale for comparable plots where practical.
Check the rendered mobile and desktop presentation, not just the source.

The report browser smoke test checks the batching chart contract and final
learning slides. New chart implementations should extend it with equivalent
checks. Do not rerun the model merely to test presentation changes: use
existing report data for rapid layout checks, and regenerate the full reports
when preparing a release per [report regressions](REPORT-REGRESSIONS.md).
