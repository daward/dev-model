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

8. **Plain-language units:** spell out person-days, person-hours and other
   units in reader-facing text, chart labels and legends. Do not assume that
   readers recognize abbreviations such as PD. Put the unit immediately next
   to the number or in its directly associated label.

Keep data tables in the same order as their charts. Start quantitative axes
at zero where meaningful; if truncated, state the starting value prominently
beside the chart. Label simulation quantities, units, cohorts and selection
methods accurately. Use a common scale for comparable plots where practical.
Check the rendered mobile and desktop presentation, not just the source.

The report browser smoke test checks the batching chart contract and final
learning slides. New chart implementations should extend it with equivalent
checks. Do not rerun the model merely to test presentation changes: use
checked-in report data for presentation changes and deployments. Regenerate
only when model behavior or experiment definitions change, per [report regressions](REPORT-REGRESSIONS.md).

## Discovery-led editorial style

A question-led report should follow the inquiry the reader would naturally
make. Use a question as the headline, briefly clarify what is being asked
and what is held constant, then present the evidence. Use the green takeaway
only when the answer needs interpretation beyond what the chart already makes
obvious. The next question should follow from that answer and become the
next slide's headline. Reserve the last experimental slide for the payoff
to the inquiry, and use the conclusion to synthesize what the reader learned.

New or refreshed reports should use a consistent, high-contrast headline that
states the slide's finding or poses the question being investigated, one focal
data-backed result when appropriate,
and a full-width chart. Set body prose consistently at 16px, line height 1.5,
left-align paragraphs and reserve 14px text for compact notes. Use dark teal
for the headline, a brighter accent for the principal result, and quiet
neutral grid lines. Distinguish selected schedules from observed minima.
Highlight the relevant mark directly on the chart without obscuring the data.
Conclude each intermediate slide with a natural question when it helps the
argument. Use expandable methodology for lengthy qualifications, but keep
material assumptions and release criteria visible. Avoid repeated glossary
underlines and do not decorate headlines. All five reports use the same editorial frame (`reportFrame`), focal result,
and takeaway components from `ui/reports/comparison-layout.js`, with the shared
stylesheet `ui/reports/viewer.css`. Use the golden progress-bar token, not a
report-specific color or another copy of the header CSS.

Use an edge-to-edge dark headline band directly below the slide progress bar,
with no surrounding white gutter or rounded inset-card corners. Keep the headline
text aligned with the inset evidence below, including on mobile and fullscreen.
Integrate the principal finding into the headline panel rather than using a
separate large block. When comparing outcomes, place both values side by side
with a shared spelled-out unit. Keep the experimental setup concise before
the chart; highlight the exact data that supports the headline. Put the
interpretation immediately after the chart and legend, ahead of optional
methodology and data disclosures. On phones, prioritize the complete chart
and legend over long explanatory paragraphs.



## Vocabulary and interpretation

Use the Continuous Alignment essay terms throughout: detection (effort to
identify unknown unknowns), alignment needs (identified gaps between knowledge and work, including
missing implementation as well as known questions), resolution (reconciling
those gaps; model resolution effort covers known questions while building
is accounted for separately), and re-alignment (reconciling affected information and
work). Use detection session or checkpoint only for an individual scheduled
investigation; do not imply it necessarily discovers a problem. Confidence
concerns undiscovered problems; uncertainty is a general concept, not a
synonym for alignment needs. Label the model’s question counts as known or unresolved questions; they exclude ordinary outstanding implementation work. Historical model and API identifiers stay stable.

Distinguish the effort of an individual activity from total project effort
under a policy. Name what is measured, in which units, and how policies
differ. Say “the project requires 440 person-days of total work when
detection is scheduled every 40 days,” not “detecting every 40 days costs
440 person-days.” Spell out what a detection interval measures, instead of
using an undefined cycle.

Keep the glossary for model-specific concepts. Do not define routine units or
ordinary language, or add dotted underlines to standard statistical terms.
Explain experimental selection, matched seeds, incomplete runs and statistical
ranges alongside the evidence, in plain language. Use a single confidence
entry describing its four dimensions.


## Report editorial and evidence contract

Every report must begin with a dedicated, graph-free introduction slide. Start
with a recognizable software development experience, establish the question
that the report will answer, then introduce the experiment in a separate
section. Do not compress the introduction into a paragraph above the first
chart. The shared `.story-introduction` and `.story-experiment` classes define
this structure, and the browser test checks all five reports. Use an analytical, accessible voice appropriate to a research
report rather than a first-person essay. Avoid personal pronouns in the report
voice; use familiar situations and direct language to frame the inquiry. Echo the essays where useful.
Separate methodology from the argument; use glossary popovers for specialized
definitions, not routine terminology such as implementation milestone. Keep
material assumptions and qualifications visible.

Every intermediate slide must advance the argument. Remove a slide that merely presents the previous finding in another format, or introduces a side question better addressed by another report. Explain why a measured quantity matters economically, not merely which process scores higher. Choose controlled comparisons when they support the question, and make any changes in assumptions explicit.

Conclusions must synthesize findings established in the report itself. Do not introduce new concepts, experimental conditions, comparisons, or evidence in the conclusion. Keep unrelated controls and supporting experiments in the underlying data or the appropriate separate report.

Use a prominent numerical callout only when it adds meaning that the graph
does not already communicate. A finding that is directly evident in a chart
does not need to be repeated as a large number. A comparative number needs
immediate context. A finding-led headline should state the finding; a question-led headline should
pose the inquiry that its chart answers.

All Cartesian charts, including responsive horizontal bars and heatmaps,
must have a descriptive title, a quantitative or categorical x-axis title
beneath the ticks, and a rotated y-axis title at the left of the plot.
Use the shared `axisChart` / `compactChart` / `mobileBars` components for
standard charts; the batching SVG layout retains the same visual contract.
Browser smoke tests enforce the contract for every visible report chart at
phone and desktop widths, not only the batching report.


## Layout and disclosure

Place previous and next navigation at the far left and right edges of the shared dark green headline band, with the title between them, leaving the entire chart area unobstructed. This applies on mobile, desktop and fullscreen. Keep the page count and fullscreen control
in the white toolbar. Retain swipe navigation and the slide-number controls.
Group experiment controls in the shared `reportTabs` component, with concise
labels and clear spacing between controls and chart titles. Center chart titles
over their graphs. Align prose, headings, controls, evidence and takeaway
panels on common content margins; the homepage introduction follows the same
width as its report list.

Do not add a green takeaway just to fill a template. It should make an
interpretive point beyond the visible result. A See data disclosure is only
appropriate when it adds information the graph does not provide; identical
completion counts belong in methodology, while incomplete outcomes remain
visible. Consolidate supporting notes, configuration, sample sizes and
reproduction links into one collapsed Experiment methodology disclosure per
slide. Important experimental qualifications remain visible next to the result.

## Review and deployment gate

Treat confirmed feedback as part of this specification unless explicitly scoped to
one report. Update the specification, shared components and relevant regression
checks together. Before deploying a presentation change, audit all five reports:
read the introduction and conclusion, check the argument and chart labels,
inspect rendered mobile and desktop layouts, exercise navigation and disclosures,
and confirm the checked-in simulation results and their provenance are unchanged.
An automated pass is necessary but not sufficient for editorial clarity. A new
visual treatment must be applied through shared CSS, not report-specific patches.
