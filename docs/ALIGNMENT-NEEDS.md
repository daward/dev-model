# Alignment needs and implementation

Development revision; not released. The initial estimate of understood scope is a scalar quantity, not an enumerated backlog. A new project begins with zero identified alignment needs, irrespective of that estimate.

- Detection creates a known question. Resolving the question closes it; positive net additional building effort becomes a new explicit implementation need.
- When a team selects building and no identified implementation need is waiting, it identifies a new implementation need from the understood remaining work. Its extent is `affectedWork(remaining, requirements_complexity)`. This is the existing locality law, reused as a **new modeling assumption**, not an empirically calibrated distribution of implementation needs. There is no fixed ticket size or new adjustable size parameter.
- Work is still integrated along numerical stochastic trial boundaries, which are not review or alignment-need boundaries. Mandatory code review is submitted when an implementation need finishes, at the actual amount built. A cancelled, partially built need submits its built portion rather than abandoning unreviewed code.
- The scalar balance remains `remaining = max(0, understood scope - exposed investment)`. Explicit unfinished implementation needs are a subset of that remaining quantity. Resolving discrepancies changes understood scope and can invalidate previously built work; true fixed scope is unchanged.
- Open alignment needs include all known questions, identified unfinished implementation, and completed implementation awaiting review. Cumulative identified alignment needs add the observed questions and explicitly opened implementation needs; they do not include undiscovered problems or infer ticket counts from scope. Legacy story-count result names remain for compatibility.
- Old saved playground links discard story size; the research API does not accept it. Arbitrary external snapshots must be captured between partially built implementation needs; engine-internal forecasts preserve the full queue state.
- The approximation used in economic timing estimates review costs with the same locality-based extent. Numerical cache bins use 64 intervals over the initial understood estimate, no longer the removed story-size parameter. This is an approximation adjustment, not a new process rule.

## Initial experiment

80 matched seeds per process, 400 units, 10 people, strict release, the Illusion of Progress report input configuration with the story-size field removed. All 240 delivered. Mean expenditure (person-days): Waterfall 1114.15 (previously 1164.41); Agile 885.79 (911.40); CA 620.41 (643.49). All fresh runs began with zero identified and open alignment needs and ended with zero open needs. Mean cumulative identified needs at delivery: 70.0, 64.36, 60.48 respectively. These counts depend on the locality assumption above; they are not calibrated empirical claims.

The entire report suite must be regenerated and independently assessed before release. Prior CESAW/TSP calibration is not valid by default after this change.

## Regression status

Model tests: 59/59. Research and remote API tests: 37/37. Six economic timing comparisons and eight analytic timing tests passed. The independent expensive-detection regression failed: at fixed cost 4, priority 2, three of 48 training seeds reached the expenditure limit (95001, 95002, 95003), while the cost-1 interior-optimum test passed. The failed runs were close to completing understood implementation but continued to alternate costly detection rather than building the remaining fraction. The neutrality sweep was stopped after 45 seconds. The full report suite has not been regenerated. Neither the failed regression nor the delivery threshold was weakened. This is a development branch, not a deployable model release.
