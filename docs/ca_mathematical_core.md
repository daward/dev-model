# Continuous Alignment — mathematical core (v0.13)

Analytical companion to `ca_model_v13.py`, not a model revision. The following are conditional mathematical results, not empirical claims. Notation follows the v0.13 specification. Lean is unavailable in this environment; the companion Lean source is an uncompiled draft of elementary algebraic lemmas, not a machine-verified proof of the calculus results.

## 1. Resolution eligibility

For fixed observable state and question, define V=(E[r]T+E[|n|])/kB, K=fR+c/kR, and eligibility V>thetaR K. Assume thetaR,c,fR>=0 and kR>0. Decreasing fR or increasing kR weakly decreases K, so every previously eligible question remains eligible. This is a set inclusion at the same state, not a theorem about the number resolved across evolving project histories. With permissive release, the same inclusion applies to the requirement that no eligible question remains. Cheaper resolution can make an otherwise acceptable release require further work.

## 2. Exposure while building

Hold a known question's invalidation fraction r in [0,1] fixed. If useful investment increases from I to I+d, d>=0, resolving the question invalidates r(I+d) rather than rI. Incremental exposure is exactly rd; expectation is E[r]d. If no intervening scope changes or other resolutions occur, resolving before the additional building avoids this incremental invalidation, conditional on that same building being undertaken. This is not a claim that all uncertainty increases with age or that all early resolution saves net expenditure. Scope marks can be favorable; costs of examination and resolution still matter.

## 3. Maintaining confidence: a policy-independent necessary bound

Fix T>0, kD>0 and resource capacity R>0. In resource-expenditure time s, let a_j=lambda_j/R, b=kD/T. Ignore incidental detection, scope changes and overhead for an ideal capacity bound. Allow arbitrary fractional allocation u_j>=0 with sum u_j<=1. The v0.13 deliberate-review dynamics become H'_j=a_j-b u_j H_j. For sustained simultaneous confidence C_j>=CG in (0,1), write h=-ln CG. While both H_j<=h, (H_I+H_F)' >= a_I+a_F-bh. If a_I+a_F>bh, the bounded hazard sum must eventually exceed 2h: contradiction. Hence h >= (a_I+a_F)/b, or CG <= exp[-T(lambda_I+lambda_F)/(R kD)]. For equal decay lambda, T <= -R kD ln(CG)/(2 lambda). At equality, ideal fractional continuous examination of each channel in proportion to its drift maintains H_j=h; real overhead, sequential examination, and competing work can make the bound unattainable. This is a sustained-maintenance bound, not a universal bound on hitting a release target once from an arbitrary initial state. Incidental acquisition would require modifying the capacity assumption.

## 4. Exact batching result: symmetric alternating confidence maintenance

Hold T fixed, equal positive a=lambda/R, b=kD/T, review overhead f=fD>=0, no building or scope changes. Alternate channels forever, each with productive duration x>0 and overhead f. The end-of-own-review hazard L obeys the recurrence L_next=(L+a(x+2f)) exp(-bx)+(a/b)(1-exp(-bx)). Its unique stationary value is L=a/b+a(x+2f)/(exp(bx)-1). At the end of either review the maximum channel hazard is P=L+a(x+f), exactly the proxy in v0.13 acceptance_increment for equal rates. The peak over the entire cycle is P+af (just before a channel's productive review starts). Both peaks have the same minimizing x.

Differentiate P:

P'(x)=a exp(bx) [exp(bx)-1-b(x+2f)]/(exp(bx)-1)^2.

Let z=bx. For f>0 the unique positive solution of exp(z)-1-z=2bf is the global minimum: the left side starts at zero, is strictly increasing for z>0, and diverges. Therefore x*=z/b strictly increases with f at fixed b. As f falls to zero, x* tends to zero, P tends to 2a/b, and the ideal symmetric sustained bound is recovered. Near zero overhead, x*~2 sqrt(f/b). This establishes the direction of batching without any of the six discretionary selection rules or their benefit estimator. It optimizes steady-state peak hazard within this alternating family, not full-project expenditure or global schedules.

Example with v0.13 traditional decay and T=200, R=10, kD=50: a=.0025, b=.25. f=4 gives x*=6.021 and end-of-review peak .04505 (confidence .95595); f=.25 gives x*=1.846 and peak .02524 (confidence .97508). These are analytical ideal-maintenance examples, not project simulation results. Productive review duration falls 69.3%. Review intervals including overhead shrink from 10.021 to 2.096 resource units.

## 5. What the actual discretionary estimator implies

For a fixed channel, state H, value V>0, q>0, threshold theta>0, set A=V/q and b=kD/T. The v0.13 flow gives raw hazard gain g=(H-a/b)(1-exp(-bx))-af exp(-bx). Candidate net N=A max(0,g)-theta(f+x). On positive-gain candidates, compare x2>x1. The difference N(x2,f)-N(x1,f) grows with f at rate A a(exp(-bx1)-exp(-bx2))>=0. Thus overhead favors larger candidates relative to smaller ones when both are eligible at both overheads. This single-crossing result is a property of the net-value criterion; it is not a guarantee for all policies or states. In the unclipped interior, N'=Ab(H-a/b+af) exp(-bx)-theta, and the stationary size x*=ln(Ab(H-a/b+af)/theta)/b increases with f when valid. Raising f also reduces each fixed candidate's net value and can eliminate reviews entirely. At zero decay, fixed overhead changes eligibility but cancels from the ranking by absolute net value at a fixed state; it does not directly change the optimal productive size. This nuance matters: the broader simulation result reflects evolving state and eligibility, not a universal theorem that lower overhead always shrinks each review.

## 6. What remains experimental

Throughput, project splitting, relative Waterfall/Agile outcomes, forecast accuracy and delivered quality depend on stochastic marks, policies and stopping conditions. None is proved by the results above. Connected/canonical information is a proposed way to improve economic parameters, not a represented intervention in this model. For the essays, the strongest formal result is section 4: lowering transaction cost favors smaller confidence-maintenance batches even without an economic ranking heuristic. Pair it with the project simulation decomposition, clearly distinguishing the theorem from the experiment.
