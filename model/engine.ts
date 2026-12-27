import type {Config,Mark} from './config.js';
import type {Options,Result,Event,Forecast,ResearchCheckpoint,Snapshot} from './types.js';
import {check,sum,range,best} from './common.js';
import {ids,isExisting,uncertaintyShare,boundedScopeCorrection,combined,confidence,detectionSensitivity,detectionCost,examinationSize,questionComplexity,invalidatedWork,resolutionWork,resolutionExpense,knownResolutionEconomics,knownConsequenceValue,resolveAtRelease,implementationComplexity,reviewCost,detectionRate,decay,flow,detectionEffectiveness,efficientDetectionEffort,detectionDurations} from './economics.js';
import {scopeDistribution,prior,DiscoveryStreams,buildMultiplier,Random,seedOf,expectedMark} from './random.js';
import {BuildQueue,implementationExtent,IMPLEMENTATION_NEED_MEAN} from './build-queue.js';
import type {BuildingUncertainty} from './build-queue.js';
import {acceptancePlan,acceptanceIncrement} from './acceptance.js';
import type {Candidate} from './timing.js';
import {captureForecast,chooseEconomicAction} from './forecast.js';
import {assembleResult} from './result.js';

export function simulate(p: Config, seed: number, o: Options = {}): Result {
    // Economic timing compares legal next actions using the same simulation.
    // Scheduled timing is a separate mandatory cadence.
    if(!o.expected&&o.timingAnalytic===undefined&&!o.timingLookahead&&!o.timingFirstAction&&p.world_model==='fixed_scope'&&
        (p.examination_trigger??'economic')==='economic'&&p.decision_policy==='legacy')
        o={...o,timingAnalytic:'repeated'};
    const trigger=p.examination_trigger??'economic', interval=p.examination_interval;
    const scheduled=trigger!=='economic', fixedScope=p.world_model==='fixed_scope', trackActual=fixedScope||p.world_model==='actual_scope';
    check(p.world_model===undefined||p.world_model==='legacy'||trackActual,'invalid world model');
    check(['economic','progress','time'].includes(trigger) &&
        (scheduled ? Number.isFinite(interval)&&interval!>=.01&&(trigger!=='progress'||interval!<=100) : interval===undefined), 'invalid examination policy');
    const restored=o.snapshot?.examination_policy_state;
    check(!scheduled||!o.snapshot||!!restored,'scheduled examination snapshot requires policy state');
    check(!restored||(scheduled&&Number.isSafeInteger(restored.next)&&restored.next>=0&&typeof restored.active==='boolean'&&(!restored.active||restored.next>0)),'invalid examination policy state');
    let nextExamination=restored?.next??0, examinationActive=restored?.active??false, examinationPeriods=0, periodReviewed=restored?.reviewed??false;
    const s = o.expected?undefined:new DiscoveryStreams(seed), m = Array.from({length:5},(_,j)=>prior(p,j)), q = m.map(x => x[0]), d = decay(p);
    check(Number.isFinite(p.scope_change_magnitude) && p.scope_change_magnitude >= 0 && Number.isFinite(p.confidence_decay) && p.confidence_decay >= 0 && p.R > 0 && p.kB > 0 && ids.every(j => Number.isFinite(detectionEffectiveness(p,j)) && detectionEffectiveness(p,j)>=0 && detectionEffectiveness(p,j)<=1 && detectionCost(p,j) >= 0 && Number.isFinite(detectionSensitivity(p,j)) && detectionSensitivity(p,j)>0) && p.kR > 0 && Math.min(...q, m[2][0]) > 0 && p.thetaI > 0 && p.thetaF > 0 && p.CG > 0 && p.CG < 1 && p.build_variability >= 0 && p.build_variability < 1, 'invalid configuration');
    let I = o.snapshot?.I ?? p.I0, T = o.snapshot?.T ?? p.T0, H = o.snapshot?.H.slice() ?? Array.from({length:5},(_,j)=>{if(j===2)return 0;const c=isExisting(j)?p.CI0:p.CF0;return uncertaintyShare*(c===null?q[j]*p.density*(fixedScope?(isExisting(j)?I:Math.max(0,p.T0-I)):T):-Math.log(c));}), E = o.snapshot?.E ?? 0, known = o.snapshot?.known.map(x => [...x] as Mark) ?? [], gross = o.snapshot?.gross ?? 0, trial = o.snapshot?.trial ?? 1;
    if(fixedScope&&!o.snapshot){
        // The initial understood estimate uses the existing scope-change prior,
        // not a second random world or pre-generated list of uncertainties.
        const expectedCorrection=sum(scopeDistribution(p,1).map(([probability,change])=>probability*change));
        T=p.initial_understood_scope??Math.max(I,p.T0-H[1]/q[1]*expectedCorrection);
        check(Number.isFinite(T)&&T>=I,'invalid initial understood scope');
        if(H[0]+H[1]<=1e-12)check(Math.abs(T-p.T0)<1e-8,'perfect understanding requires the true scope estimate');
    }
    if(fixedScope&&o.snapshot){
        let gap=p.T0-T;
        for(const [j,,n] of known){check(Math.abs(n-boundedScopeCorrection(j,n,gap))<1e-8,'snapshot scope correction exceeds fixed target');gap-=n;}
    }
    const gated = p.reviewRequired ?? false, latency = p.tDB ?? 0, reviewerCost = p.fDB ?? .25, reviewRate = p.kDB ?? 5;
    check(!gated || (p.R >= 2 && Number.isFinite(latency) && latency >= 0 && Number.isFinite(reviewerCost) && reviewerCost > 0 && Number.isFinite(reviewRate) && reviewRate >= 0), 'invalid review configuration');
    let elapsed = o.snapshot?.elapsed ?? E/p.R, openPending = o.snapshot?.openPending ?? 0, openOpportunities = o.snapshot?.openOpportunities ?? 0;
    const pending = o.snapshot?.pending?.map(x=>({...x})) ?? [];
    const P = () => openPending + sum(pending.map(x=>x.amount));
    const exposed = () => I + P();
    examinationSize(1,p.requirements_complexity); examinationSize(1,p.code_complexity);
    // Only already-realized discoveries are counted. Undiscovered consequences are
    // still drawn by the existing stochastic examination mechanism, not seeded.
    let actualScope=fixedScope?p.T0:T+sum(known.map(item=>item[2]));
    const actualRemaining=()=>{
        // Existing unresolved consequences may require rebuilding. Reuse the
        // same invalidation formula as the audit, without generating any marks.
        let valid=exposed();
        for(const [j,,,r] of known)valid-=invalidatedWork(p,j,valid,r);
        return Math.max(0,Math.max(0,actualScope)-valid);
    };
    const actualState=()=>({actual_scope:Math.max(0,actualScope),actual_remaining_work:actualRemaining(),...(fixedScope?{actual_useful_work:Math.max(0,p.T0-actualRemaining()),actual_unnecessary_work:Math.max(0,exposed()-(p.T0-actualRemaining()))}:{})});
    const initialActual=trackActual?actualState():undefined;
    const detectionSize = (j:number) => examinationSize(isExisting(j) ? exposed() : T-exposed(),questionComplexity(p,j));
    const physicalSize = (j:number) => trackActual&&!isExisting(j)?examinationSize(actualRemaining(),questionComplexity(p,j)):detectionSize(j);
    const submit = (item?:BuildingUncertainty) => { if(openPending > 1e-9) {const complexity=item?{requirements_complexity:item.requirements_complexity,code_complexity:item.code_complexity}:implementationComplexity(p,openPending,T);pending.push({amount:openPending,ready:elapsed+latency,opportunities:openOpportunities,...complexity});openPending=0;openOpportunities=0;} };
    if(o.snapshot&&!o.snapshot.queue&&openPending>1e-9)throw Error('Snapshot must include active implementation need');
    const queue = o.snapshot?.queue?.copy() ?? new BuildQueue(Math.max(0, T - exposed())), startE = E, startI = exposed(), startT = T, budget = o.budget ?? 10 * p.T0 / p.kB;
    const identifyImplementation=(amount:number)=>{
        const extent=o.expected?Math.min(IMPLEMENTATION_NEED_MEAN,amount):implementationExtent(seed,queue.added,amount);
        return queue.identifyFromDetection(extent,p,T);
    };
    // A separate stream keeps implementation acquisition independent of question discovery.
    const implementationDiscovery = o.expected?undefined:new Random(seedOf(seed,1000037,712));
    function discoverImplementation(probability:number) {
        const unknown=queue.unidentified;
        const opportunities=Math.ceil(unknown/IMPLEMENTATION_NEED_MEAN);
        if(o.expected){
            let amount=Math.min(unknown,opportunities*IMPLEMENTATION_NEED_MEAN*probability);
            while(amount>1e-9){
                if(!identifyImplementation(amount))break;
                amount-=queue.items[queue.items.length-1].initial;
            }
            return;
        }
        for(let i=0;i<opportunities;i++) {
            if(implementationDiscovery!.random()>=probability)continue;
            if(!identifyImplementation(queue.unidentified))break;
            const item=queue.items[queue.items.length-1];
            log('implementation_need_identified',{size:item.initial,requirements_complexity:item.requirements_complexity,code_complexity:item.code_complexity,channel:1});
        }
    }
    function resizeImplementation(target:number) {
        const active=queue.items[0],increase=queue.resize(target);
        if(gated&&openPending>1e-9&&active&&!queue.items.includes(active))submit(active);
        let remainder=increase;
        while(remainder>1e-9){
            const previous=queue.identified;
            if(!identifyImplementation(remainder))break;
            remainder-=queue.identified-previous;
        }
    }
    let carriedRate = o.snapshot?.carried_rate ?? null;
    const currentMultiplier = () => carriedRate ?? (o.expected?1:buildMultiplier(seed, Math.trunc(trial), p.build_variability));
    const startElapsed=elapsed; let reviewEffort=0, idleDays=0, reviewedBatches=0, peakPending=P(), pendingArea=0;
    const initialIdentified=known.length+(o.snapshot?.queue?0:pending.length);
    const examination = [0,0,0,0,0];
    let B = 0, D = 0, F = 0, Z = 0, L = 0, N = 0, builtUnits = 0, firstBuild: number | undefined, firstCF: number | undefined;
    let timingDecisions=0, timingDeferrals=0, deferUntil=o.timingFirstAction?.deferBuild??0, forcedReview=o.timingFirstAction?.review, forcedResolution=o.timingFirstAction?.resolve, plannedBuild=0;
    const economic=Boolean(o.timingAnalytic||o.timingLookahead);
    if(o.timingAnalytic)check(fixedScope&&!scheduled&&p.decision_policy==='legacy'&&(p.release_rule==='strict'||o.timingAnalytic==='repeated')&&!o.timingLookahead,'unsupported analytic timing configuration');
    if(o.timingLookahead)check(fixedScope&&!scheduled&&p.decision_policy==='legacy'&&p.release_rule==='strict'&&Number.isInteger(o.timingLookahead.samples)&&o.timingLookahead.samples>0&&Number.isInteger(o.timingLookahead.maxStories)&&o.timingLookahead.maxStories>0,'unsupported lookahead configuration');

    let firstImplementationEffort:number|undefined, firstImplementationDay:number|undefined, firstImplementationCI:number|undefined, firstImplementationCF:number|undefined;
    const events: Event[] = [], areas = [0, 0], gaps = [0, 0], counts = [0, 0, 0, 0, 0], forecasts: Forecast[] = [], cp = o.checkpoints ?? [];
    const checkpoints: ResearchCheckpoint[] = [];
    let ci = 0;
    const branches = o.branches ?? 0;
    const log = (action: string, kw: Record<string, number> = {}) => { if (o.trace || o.onEvent) {
        const event = { action, E, I, T, ...(gated?{P:P(), day:elapsed}:{}), CI: confidence(H,0), CF: confidence(H,1), CIwhat:Math.exp(-H[0]), CIhow:Math.exp(-H[3]), CFwhat:Math.exp(-H[1]), CFhow:Math.exp(-H[4]), ...(trackActual?actualState():{}), open_alignment_needs:known.length+queue.items.length+pending.length, open_implementation_needs:queue.items.length+pending.length, open_question_needs:known.length, identified_alignment_needs:initialIdentified+queue.added+sum(counts), ...kw };
        if (o.trace) events.push(event);
        o.onEvent?.(event);
    } };
    const schedulePosition=()=>trigger==='time'?elapsed:T>1e-9?100*exposed()/T:100;
    const due=()=>scheduled&&(trigger!=='progress'||nextExamination*interval!<100-1e-9)&&schedulePosition()+1e-9>=nextExamination*interval!;
    function consumeDue() {
        nextExamination=Math.max(nextExamination,Math.floor((schedulePosition()+1e-9)/interval!)+1);
    }
    function closeExamination() {
        if(!scheduled||!examinationActive)return;
        consumeDue();examinationActive=false;
        log('examination_period_end',{position:schedulePosition(),next_trigger:nextExamination*interval!});
    }
    function spend(x: number, j = -1, built = 0, resolving = false) { if (E + x > budget + 1e-8)
        throw Error('resource limit'); const old = H.slice(); let removed = 0; for (const k of ids) {
        const [h, v] = flow(H[k], fixedScope&&isExisting(k)&&p.CI0===null&&exposed()<=1e-9&&built===0?0:d[k] / p.R, k === j && physicalSize(k) > 0 ? detectionRate(p,k) / physicalSize(k) : 0, x);
        H[k] = h;
        if (k === j)
            removed = v / q[k];
    }
    // During building or resolution only, add existing-what hazard at the
    // ordinary channel decay rate times (1 - future-what confidence).
    // Integrate over the action since future-what confidence itself decays.
    if(p.action_dependent_decay && (built>0 || resolving) && (!fixedScope||p.CI0!==null||exposed()>1e-9||built>0)){
        const a=d[1]*x/p.R;
        H[0]+=Math.max(0,a+Math.exp(-old[1])*Math.expm1(-a));
    }
    // Building moves exposure, not known questions. Conserve total hazard for
    // each what/how pair; use actual remaining work in the actual-scope world.
    if(p.risk_transfer_on_build && built>0){
        const remaining=trackActual?actualRemaining():Math.max(0,T-exposed());
        const fraction=remaining>0?Math.min(1,built/remaining):1;
        for(const j of [1,4]){
            const moved=H[j]*fraction;
            H[j]-=moved; H[j-1]+=moved;
        }
    }
    pendingArea += P()*x/p.R; if(gated) openPending += built; else I += built; peakPending=Math.max(peakPending,P()); for (const k of [0,1]) {
        const c = (confidence(old,k) + confidence(H,k)) / 2;
        areas[k] += x / p.R * c;
        gaps[k] += x / p.R * T * (1 - c);
    } E += x; elapsed += x/p.R; return removed; }
    function idleUntil(day:number) {
        const dt=Math.max(0,day-elapsed); check(dt>0,'nonpositive idle');
        pendingArea+=P()*dt;
        const old=H.slice();for(const k of ids)if(!fixedScope||!isExisting(k)||p.CI0!==null||exposed()>1e-9)H[k]+=d[k]*dt;for(const k of [0,1]){const c=(confidence(old,k)+confidence(H,k))/2;areas[k]+=dt*c;gaps[k]+=dt*T*(1-c);}
        elapsed+=dt; idleDays+=dt; log('wait_review',{duration:dt});
    }
    function completeReview() {
        const batch=pending[0]; check(batch.ready<=elapsed+1e-9,'review not ready');
        const complexity={requirements_complexity:batch.requirements_complexity??implementationComplexity(p,batch.amount,T).requirements_complexity,code_complexity:batch.code_complexity??implementationComplexity(p,batch.amount,T).code_complexity};
        const cost=reviewCost(p,batch.amount,complexity); spend(cost); reviewEffort+=cost;
        // Feedback applies only after reviewer effort has been spent; confidence gain is independent of deliberate examination.
        const removed=H[3]*(-Math.expm1(-reviewRate*(batch.opportunities/p.kB)/detectionSize(3)));
        H[3]-=removed; const found=discover(2,removed/m[2][0]);
        pending.shift(); I+=batch.amount; reviewedBatches++; log('code_review',{accepted:batch.amount,found,cost,...complexity});
    }
    function discover(j: number, v: number) { const n = o.expected?Math.max(0,v):s!.poisson(j, Math.max(0, v)); if(n>0)plannedBuild=builtUnits; counts[j] += n; for (let i = 0; i < (o.expected?Number(n>1e-9):n); i++)
        {
            const item=o.expected?expectedMark(p,j,n):s!.mark(p,j);
            if(trackActual){
                if(fixedScope){
                    // Revealed scope corrects a scalar estimate of the fixed target.
                    // Already discovered corrections are reserved until resolution.
                    const gap=p.T0-T-sum(known.map(item=>item[2]));
                    item[2]=boundedScopeCorrection(j,item[2],gap);
                }else actualScope+=item[2]; // historical realization mode
                known.push(item);
                item[1]=resolutionWork(p,j,isExisting(j)?exposed():actualRemaining())*(item[4]??1);
            }else{
                item[1]=resolutionWork(p,j,isExisting(j)?exposed():T-exposed())*(item[4]??1);known.push(item);
            }
        } return n; }
    function examine(j: number, x: number, incidental = false, physical = false) { if (incidental) {
        if (!T)
            return;
        const removed = H[j] * (-Math.expm1(-(p.kDB ?? (detectionRate(p,j) * (p.incidentalScale ?? 1))) * x / detectionSize(j)));
        H[j] -= removed;
        log('incidental', { channel: j, found: discover(2, removed / m[2][0]) });
        return;
    } const overhead=detectionCost(p,j); spend(overhead); examination[j]+=overhead; if(isExisting(j)) D+=overhead; else F+=overhead;
    const size=physicalSize(j);
    const scale=trackActual&&!isExisting(j)?size/detectionSize(j):1;
    const estimated=physical?x/scale:x;
    if(!physical)x*=scale;
    const removed=spend(x,j); examination[j]+=x; if(isExisting(j)) D+=x; else F+=x;
    const n=discover(j,removed);
        if(fixedScope&&(j===0||j===1)&&H[0]+H[1]<=1e-10){
            const correction=p.T0-T-sum(known.map(item=>item[2]));
            if(Math.abs(correction)>1e-9){T+=correction;N+=correction;resizeImplementation(Math.max(0,T-exposed()));}
        }
        log('review' , { channel: j, found: n, cost: x + overhead, ...(trackActual?{estimated_cost:estimated+overhead}:{}) });
        // Future-what detection identifies work as well as uncovering discrepancies.
        if(j===1&&queue.unidentified>1e-9)
            discoverImplementation(-Math.expm1(-detectionRate(p,j)*x/size));
    }
    const expectedDiscoveryValue = (j: number, W: number) => (invalidatedWork(p,j,isExisting(j) ? exposed() : W,m[j][2]) + m[j][1]) / p.kB;
    const reviewCandidates = (mandatory=false) => { const actions: Candidate[] = []; if(scheduled&&(!mandatory||!examinationActive||periodReviewed))return actions; for (const j of ids) {
        if (T <= 1e-10 || (mandatory ? (isExisting(j)?exposed():T-exposed())<=1e-9 : H[j]<=0))
            continue;
        const v = expectedDiscoveryValue(j, Math.max(0, T - exposed())), theta = mandatory ? 1 : detectionSensitivity(p,j), b = detectionRate(p,j) / detectionSize(j), a = d[j] / p.R;
        if(b<=0)continue;
        for (const x of detectionDurations(b)) {
            const cost = detectionCost(p,j) + x, after = flow(H[j] + a * detectionCost(p,j), a, b, x)[0], benefit = Math.max(0, H[j] - after) / q[j] * v, net = benefit - theta * cost;
            if (net > 0 || mandatory)
                actions.push({ kind: 'review', j, x, net, benefit, cost });
        }
    } return actions; };
    function selectAction(W: number) { const actions = reviewCandidates(); for (const item of known) {
        const [j] = item, {cost,benefit,net}=knownResolutionEconomics(p,item,exposed(),T);
        if (net > 0)
            actions.push({ kind: 'resolve', j, x: 0, item, net, benefit, cost });
    } return best(actions, a => { const { kind, j, net, benefit, cost } = a; switch (p.decision_policy) {
        case 'efficiency': return [net / cost];
        case 'net_value': return [net];
        case 'exposure': return [kind === 'review' ? T * (-Math.expm1(-H[j])) : 0, net];
        case 'resolution_first': return [Number(kind === 'resolve'), net / cost];
        case 'consequence_first': return [Number(kind === 'resolve'), benefit, net / cost];
        default: throw Error('unknown policy');
    } }); }
    function resolve(item:Mark){
        const [j,c,n,r]=item,cost=resolutionExpense(p,item);
        spend(cost,-1,0,true);
        Z += cost;
        known.splice(known.indexOf(item), 1);
        const loss = invalidatedWork(p,j,exposed(),r), fraction=exposed()>0?loss/exposed():0;
        I -= fraction*I;
        if(gated) {openPending*=1-fraction; for(const b of pending)b.amount*=1-fraction;}
        const actual = Math.max(-T, n);
        T += actual;
        // Normally resolution transfers an already-realized change into T.
        // If clipping prevents removing nonexistent scope, reconcile the
        // excess with the scalar so it cannot create phantom work.
        if(trackActual&&!fixedScope)actualScope+=actual-n;
        L += loss;
        N += actual;
        resizeImplementation(Math.max(0, T - exposed()));
        if (actual > 0 && !fixedScope)
            for (const k of ids)
                H[k] += uncertaintyShare*q[k] * p.density * actual;
        log('resolve', { channel: j, n: actual, rework: loss, ...(trackActual?{cost}:{}) });
        plannedBuild=builtUnits;
    }
    const snapshot=():Snapshot=>({I,T,H,E,known,gross,trial,queue,pending,openPending,openOpportunities,elapsed,carried_rate:gross>trial-1+1e-9?currentMultiplier():null,...(scheduled?{examination_policy_state:{next:nextExamination,active:examinationActive,reviewed:periodReviewed}}:{})});
    function capture(nxt:number){forecasts.push(captureForecast(p,seed,o,nxt,snapshot(),budget,branches,fixedScope,gated,P(),simulate));}
    const result=(complete:boolean)=>assembleResult(p,seed,o,complete,{I, T, budget, examination, counts, E, elapsed, startElapsed, startE, gated, reviewEffort, idleDays, reviewedBatches, peakPending, pendingArea, P, L, N, B, D, F, Z, firstBuild, firstCF, H, areas, gaps, forecasts, queue, builtUnits, firstImplementationEffort, firstImplementationDay, firstImplementationCI, firstImplementationCF, initialIdentified, pending, known, scheduled, examinationPeriods, timingDecisions, timingDeferrals, trackActual, actualState, initialActual, fixedScope, startT, cp, checkpoints, events});
    log('initial');
    try {
    for (let step = 0; step < 100000; step++) {
        const W = queue.remaining;
        if(W<=1e-9&&firstImplementationEffort===undefined){
            firstImplementationEffort=E;firstImplementationDay=elapsed;firstImplementationCI=confidence(H,0);firstImplementationCF=confidence(H,1);
        }
        check(Math.abs(W - Math.max(0, T - exposed())) < 1e-6 && queue.identified<=W+1e-6, 'queue balance');
        while (ci < cp.length && E >= cp[ci] - 1e-9) {
            checkpoints.push({checkpoint:cp[ci], expenditure:E, build:B, detect_I:D, detect_F:F, resolution:Z, review_effort:reviewEffort, investment:I, scope:T, pending:P(),...(trackActual?actualState():{})});
            if (branches)
                capture(cp[ci]);
            ci++;
        }
        if(gated && W<=1e-9) submit();
        if(gated && pending.length && pending[0].ready<=elapsed+1e-9) {completeReview();continue;}
        const atRelease = W <= 1e-9 && P() <= 1e-9;
        if(scheduled){
            if(atRelease){closeExamination();if(due())consumeDue();}
            else if(!examinationActive&&due()){
                const milestone=nextExamination*interval!;
                consumeDue();examinationActive=true;examinationPeriods++;periodReviewed=false;
                log('examination_period_start',{milestone,position:schedulePosition()});
            }
        }
        const action = !atRelease && p.decision_policy !== 'legacy' ? selectAction(W) : undefined, eligible = atRelease ? known.filter(item=>resolveAtRelease(p,item,exposed())) : [];
        if(!atRelease&&forcedResolution!==undefined){
            const item=known[forcedResolution];check(!!item,'resolution requires a known need');
            forcedResolution=undefined;resolve(item);continue;
        }
        if(!atRelease&&forcedReview){const r=forcedReview;forcedReview=undefined;examine(r.j,r.x);if(scheduled)periodReviewed=true;continue;}
        // A mean-state projection cannot require zero fractional discoveries.
        // Once the release confidence target is met, price the outstanding work
        // in the terminal result instead of repeatedly rebuilding its mean loss.
        if(o.expected&&atRelease&&Math.max(combined(H,0),combined(H,1))<=-Math.log(p.CG)+1e-10){
            const out=result(true);
            out.delivery_plus_remaining_build_effort=Number(out.delivery_plus_remaining_build_effort)+sum(eligible.map(item=>resolutionExpense(p,item)));
            return out;
        }
        if (known.length&&(atRelease||(!economic&&builtUnits+1e-9>=deferUntil))) {
            let item: Mark;
            if (atRelease && eligible.length) {
                item = best(eligible, item => { const cost = resolutionExpense(p,item), v = knownConsequenceValue(p,item,exposed()), net = v - p.thetaR * cost; switch (p.decision_policy) {
                    case 'legacy': return [-cost];
                    case 'efficiency':
                    case 'resolution_first': return [net / cost];
                    case 'consequence_first': return [v, net / cost];
                    default: return [net];
                } })!;
            }
            else
                item = action?.kind === 'resolve' ? action.item! : (best(known.filter(v=>knownResolutionEconomics(p,v,exposed(),T).net>1e-9), v => [-v[1]]) ?? known[0]);
            if ((atRelease && eligible.length > 0) || (!atRelease && ((p.decision_policy === 'legacy' && knownResolutionEconomics(p,item,exposed(),T).net>1e-9) || action?.kind === 'resolve'))) {
                resolve(item);
                continue;
            }
        }
        if (atRelease) {
            if (Math.max(combined(H,0),combined(H,1)) <= -Math.log(p.CG) + 1e-10 && !eligible.length) {
                check(Math.abs(E - startE - B - D - F - Z - reviewEffort) < 1e-6 && Math.abs(I - startI - builtUnits + L) < 1e-6 && Math.abs(T - startT - N) < 1e-6, 'accounting');
                return result(true);
            }
            const sizes=Array.from({length:5},(_,j)=>physicalSize(j));
            const opt=acceptancePlan(p,sizes,H);
            if(opt?.length){const count=known.length;for(const [j,t] of opt){examine(j,t-detectionCost(p,j),false,true);if(!o.expected&&known.length!==count)break;}continue;}
            const [j,x]=acceptanceIncrement(p,sizes,H);examine(j,x,false,true);
            continue;
        }
        if(economic&&W>1e-9&&builtUnits+1e-9>=plannedBuild){
            timingDecisions++;
            const choice=chooseEconomicAction(p,snapshot(),simulate);
            if(choice){
                const selected=choice.action;
                if(o.timingLookahead)log('timing_decision',{review_channel:selected.review?.j??-1,delay_build_units:choice.wait,immediate_estimated_cost:choice.immediateCost,selected_estimated_cost:choice.selectedCost});
                if(selected.resolve!==undefined){resolve(known[selected.resolve]);continue;}
                if(selected.review){examine(selected.review.j,selected.review.x);continue;}
                plannedBuild=builtUnits+choice.wait;timingDeferrals++;
            }
        }
        // With no identified implementation, building is not a legal action.
        // Acquire work through future-what detection; choose the existing examination
        // duration that minimizes effort per expected fraction of work identified.
        if(W>1e-9&&queue.identified<=1e-9) {
            const b=detectionRate(p,1)/detectionSize(1), f=detectionCost(p,1);
            if(b<=0)throw Error('resource limit');
            examine(1,efficientDetectionEffort(b,f));
            if(examinationActive)periodReviewed=true;
            continue;
        }
        // A scheduled checkpoint always executes one examination, independent of
        // the economic trigger or examination priorities. The neutral score only
        // allocates that examination to a channel and amount of investigation.
        let review:Candidate|undefined;
        if(scheduled)review=best(reviewCandidates(true),a=>[a.net]);
        else if(!economic&&builtUnits+1e-9>=deferUntil)
            review=p.decision_policy==='legacy'?best(reviewCandidates(),a=>[a.net]):action?.kind==='review'?action:undefined;
        if(review){examine(review.j,review.x);periodReviewed=true;continue;}
        closeExamination();
        if(gated && W<=1e-9) {
            check(pending.length>0,'missing pending review');
            const until=trigger==='time'?Math.min(pending[0].ready,nextExamination*interval!):pending[0].ready;
            idleUntil(until);continue;
        }
        if (firstBuild === undefined) {
            firstBuild = E;
            firstCF = confidence(H,1);
        }
        const item=queue.items[0];
        check(!!item&&item.remaining>1e-9,'building requires detected implementation work');
        const b = Math.min(W, trial - gross, item.remaining), cost = b / p.kB * currentMultiplier();
        spend(cost, -1, b);
        B += cost;
        builtUnits += b;
        const implementationCompleted=queue.consume(b, cost);
        gross += b;
        if(gated && implementationCompleted) submit(item);
        log('build');
        if (gross >= trial - 1e-9) {
            trial++;
            carriedRate = null;
            const opportunity=o.expected?p.betaB:Number(s!.b.random()<p.betaB);
            if(opportunity>0){
                if(gated) {if(implementationCompleted&&pending.length)pending[pending.length-1].opportunities+=opportunity;else openOpportunities+=opportunity;}
                else examine(3,opportunity/p.kB,true);
            }
        }
    }
    throw Error('step limit');
    } catch (e) {
        if (o.onPartial && e instanceof Error && ['resource limit','step limit'].includes(e.message)) o.onPartial(result(false), e.message);
        throw e;
    }
}
