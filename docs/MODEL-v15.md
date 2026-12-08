# v0.15 — confidence acquisition scaling

Only the productive examination rate changes relative to v0.14. Existing investment uses kD / max(I, 1e-8); future work uses kD / max(T-I, 1e-8). The same denominators are used in ordinary examination, incidental detection, review candidates and the release examination planner. Forecast continuations use the same canonical engine. The fixed positive floor avoids division by zero and is not an environment or strategy parameter.

Initial confidence, confidence decay, uncertainty generation and resolution, economic valuation, building, release criteria and fixed overhead are unchanged. No uncertainty is transferred between confidence states when building or invalidating work.

## Validation

Matched-seed experiment: 200, 400 and 1,000 initial units; CG .8 and .9; 10 people; seeds 83000–83023; Waterfall (thetaI=1, thetaF=.1), Agile (thetaI=.25, thetaF=1), Agile + CA (Agile sensitivities, fD=.25, fR=.05, kD=100, kR=2). Other settings are defaults. The new canonical source was compiled locally with TypeScript 5.8.3 and compared exactly against the approved experimental variant for all 432 modified-model runs. All completed. Three additional trace, observer and forecast comparisons passed.

At size 1,000 and CG .9, the original Waterfall and Agile scenarios reached the resource limit in all 24 runs each; CA completed 24/24. All three completed 24/24 with revised scaling. Mean total expenditures in the revised model were 3060.818, 2342.599 and 2166.729 respectively.

These are conditional mechanism demonstrations, not empirical estimates. The floor permits inexpensive examination even when the corresponding work quantity is zero; the underlying confidence state still evolves by the inherited rules. No other assumptions are revised here.

See [v0.14](MODEL-v14.md) for the previous version and [v0.13 specification](continuous-alignment-model-v13.md) for the inherited mathematics.
