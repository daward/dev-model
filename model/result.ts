import type {Config,Mark} from './config.js';
import type {Options,Result,Forecast,PendingReview,ResearchCheckpoint,Event} from './types.js';
import type {BuildQueue} from './build-queue.js';
import {sum} from './common.js';
import {confidence,ids,invalidatedWork} from './economics.js';
import {prior,Streams,seedOf,draw,expectedMark} from './random.js';

export function deliveryQuality(p: Config, I: number, T: number, H: number[], known: Mark[], seed: number, expected=false) { const q = Array.from({length:5},(_,j)=>prior(p,j)[0]), audit = expected?undefined:new Streams(seedOf(seed, 104729, 987654321)), latent: Mark[] = []; for (const j of ids) {
    if(expected){if(H[j]>1e-12)latent.push(expectedMark(p,j,H[j]/q[j]));}
    else for (let k = audit!.poisson(H[j] / q[j]); k > 0; k--)latent.push(draw(p,j,audit!.q));
} function evaluate(items: Mark[]) { let valid = I, scope = p.world_model==='fixed_scope'?p.T0:T, missing = 0, removed = 0, bugs = 0, changes = 0; for (const [j, , n, r] of items) {
    const loss = invalidatedWork(p,j,valid,r);
    valid -= loss;
    if(p.world_model!=='fixed_scope'){scope += Math.max(-scope, n);
    missing += Math.max(0, n);
    removed += Math.max(0, -n);}
    bugs += Number((p.world_model!=='fixed_scope'&&n > 0) || loss > 0);
    changes += Number((p.world_model!=='fixed_scope'&&n !== 0) || loss > 0);
} return { bugs, changes, invalidated: I - valid, scope_added: missing, scope_removed: removed, repair: Math.max(0, scope - valid), surplus: Math.max(0, valid - scope) }; } const out: Record<string, number> = { open_questions: known.length, known_U: 1 - known.reduce((v, m) => v * (1 - prior(p,m[0])[0]), 1), latent_questions: latent.length }; for (const [name, items] of [['known', known], ['latent', latent], ['qa', [...known, ...latent]]] as [
    string,
    Mark[]
][])
    for (const [k, v] of Object.entries(evaluate(items)))
        out[name + '_' + k] = v; out.qa_build_effort = out.qa_repair / p.kB; return out; }

interface ActualState {actual_scope:number; actual_remaining_work:number; actual_useful_work?:number; actual_unnecessary_work?:number}
interface ResultState {
I:number;
T:number;
budget:number;
E:number;
elapsed:number;
startElapsed:number;
startE:number;
reviewEffort:number;
idleDays:number;
reviewedBatches:number;
peakPending:number;
pendingArea:number;
L:number;
N:number;
B:number;
D:number;
F:number;
Z:number;
builtUnits:number;
initialIdentified:number;
examinationPeriods:number;
timingDecisions:number;
timingDeferrals:number;
startT:number;
gated:boolean;
scheduled:boolean;
trackActual:boolean;
fixedScope:boolean;
examination:number[];
counts:number[];
H:number[];
areas:number[];
gaps:number[];
cp:number[];
firstBuild:number|undefined;
firstCF:number|undefined;
firstImplementationEffort:number|undefined;
firstImplementationDay:number|undefined;
firstImplementationCI:number|undefined;
firstImplementationCF:number|undefined;
P:()=>number;
 forecasts:Forecast[];
 queue:BuildQueue;
 pending:PendingReview[];
 known:Mark[];
 actualState:()=>ActualState;
 initialActual:ActualState|undefined;
 checkpoints:ResearchCheckpoint[];
 events:Event[];

}
export function assembleResult(p:Config, seed:number, o:Options, complete:boolean, state:ResultState):Result {
 const {I, T, budget, examination, counts, E, elapsed, startElapsed, startE, gated, reviewEffort, idleDays, reviewedBatches, peakPending, pendingArea, P, L, N, B, D, F, Z, firstBuild, firstCF, H, areas, gaps, forecasts, queue, builtUnits, firstImplementationEffort, firstImplementationDay, firstImplementationCI, firstImplementationCF, initialIdentified, pending, known, scheduled, examinationPeriods, timingDecisions, timingDeferrals, trackActual, actualState, initialActual, fixedScope, startT, cp, checkpoints, events}=state;
                const out: Result = { investment: I, scope: T, expenditure_limit: budget, examination_existing_what: examination[0], examination_future_what: examination[1], examination_existing_how: examination[3], examination_future_how: examination[4], discoveries_existing_what: counts[0], discoveries_future_what: counts[1], discoveries_existing_how: counts[3], discoveries_future_how: counts[4], effort: E, days: gated?elapsed:E/p.R, ...(gated?{review_effort:reviewEffort,idle_days:idleDays,reviewed_batches:reviewedBatches,peak_pending:peakPending,mean_pending:pendingArea/Math.max(1e-12,elapsed-startElapsed),pending_investment:P()}:{}), rework: L, newwork: N, build: B, detect_I: D, detect_F: F, resolution: Z, first_build: firstBuild ?? 0, first_CF: firstCF ?? confidence(H,1), questions_I: counts[0]+counts[2]+counts[3], questions_B: counts[2], questions_F: counts[1]+counts[4], CI: confidence(H,0), CF: confidence(H,1), CIwhat:Math.exp(-H[0]), CIhow:Math.exp(-H[3]), CFwhat:Math.exp(-H[1]), CFhow:Math.exp(-H[4]), mean_CI: elapsed > startElapsed ? areas[0] / (gated?elapsed-startElapsed:(E-startE)/p.R) : 1, mean_CF: elapsed > startElapsed ? areas[1] / (gated?elapsed-startElapsed:(E-startE)/p.R) : 1, gap_I: gaps[0], gap_F: gaps[1], forecasts, ...(complete ? deliveryQuality(p, I, T, H, known, seed,o.expected) : {open_questions:known.length}), stories_completed: queue.completed, stories_cancelled: queue.cancelled, stories_added: queue.added, building_units: builtUnits, ...(firstImplementationEffort===undefined?{}:{first_implementation_effort:firstImplementationEffort,first_implementation_day:firstImplementationDay,first_implementation_CI:firstImplementationCI,first_implementation_CF:firstImplementationCF,release_panic_effort:E-firstImplementationEffort,release_panic_pct:100*(E-firstImplementationEffort)/(p.T0/p.kB),release_panic_days:elapsed-firstImplementationDay!}) };
                Object.assign(out,{alignment_needs_identified:initialIdentified+queue.added+sum(counts),alignment_needs_open:queue.items.length+pending.length+known.length,implementation_needs_identified:queue.added,implementation_needs_open:queue.items.length+pending.length});
                if(scheduled)out.examination_periods=examinationPeriods;
                if(o.timingLookahead){out.timing_decisions=timingDecisions;out.timing_deferrals=timingDeferrals;}
                if(trackActual)Object.assign(out,actualState(),{initial_actual_scope:initialActual!.actual_scope,initial_actual_remaining_work:initialActual!.actual_remaining_work});
                if(fixedScope){
                    out.initial_understood_scope=startT;
                    // Audit estimates latent incorrect work once; there is no latent scope to add.
                    if(complete){
                        const remaining=Number(out.qa_repair);
                        out.actual_remaining_work=remaining;
                        out.actual_useful_work=p.T0-remaining;
                        out.actual_unnecessary_work=Math.max(0,I-Number(out.actual_useful_work));
                        out.total_building_waste_units=L+Number(out.actual_unnecessary_work);
                        out.actual_completion_fraction=p.T0>0?Number(out.actual_useful_work)/p.T0:1;
                        out.delivery_plus_remaining_build_effort=E+Number(out.qa_build_effort);
                    }
                }
                if (cp.length) out.checkpoints = checkpoints.slice();
                if (o.trace) {
                    out.events = events;
                    out.story_resolutions = queue.resolved;
                }
                return out;
    }
