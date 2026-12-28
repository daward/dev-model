import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulate} from '../dist/model.js';
import {scenarioConfig} from '../dist/ui/configuration.js';
import {listeningJob} from '../scripts/listening-experiment.mjs';

// Previously these matched seeds exhausted the report's 20x expenditure
// budget by alternating examination channels instead of proceeding with work.
// Do not impose a review-count cap or change the team's parameters.
for (const [priority,decay,seed] of [[5,.025,95011],[10,.025,95006],[2,.05,95002]]) {
 test('economic timing accounts for decay outside the examined pair: '+[priority,decay,seed],()=>{
  const job=listeningJob({cost:4,existing:priority,decay,seed});
  const p=scenarioConfig(job,job.scenarios[0]);
  const r=simulate(p,seed,{budget:job.expenditure_multiplier*p.T0/p.kB});
  assert.equal(r.implementation.actual?.scope,p.T0);
  assert.ok(r.confidence.existing>=p.CG-1e-9&&r.confidence.future>=p.CG-1e-9);
  assert.equal(r.alignmentNeeds.openQuestions,0);
  assert.ok(Number.isFinite(r.expenditure.total));
 });
}
