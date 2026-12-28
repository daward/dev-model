import type { Config, Mark } from './config.js';
import type { Options, Result, Event, Forecast, ResearchCheckpoint, Snapshot } from './types.js';
import { check, sum, best } from './common.js';
import {
    Channel,
    detectionChannels,
    isExisting,
    uncertaintyShare,
    boundedScopeCorrection,
    combined,
    confidence,
    detectionSensitivity,
    detectionCost,
    examinationSize,
    questionComplexity,
    invalidatedWork,
    resolutionWork,
    resolutionExpense,
    detectionValue,
    knownResolutionEconomics,
    knownConsequenceValue,
    resolveAtRelease,
    implementationComplexity,
    reviewCost,
    reviewDiscoveryFraction,
    detectionRate,
    decay,
    flow,
    detectionEffectiveness,
    efficientDetectionEffort,
    detectionDurations
} from './economics.js';
import { scopeDistribution, prior, DiscoveryStreams, buildMultiplier, Random, seedOf } from './random.js';
import { BuildQueue, implementationExtent, IMPLEMENTATION_NEED_MEAN } from './build-queue.js';
import type { BuildingUncertainty } from './build-queue.js';
import { acceptancePlan, acceptanceIncrement } from './acceptance.js';
import type { Candidate } from './timing.js';
import { captureForecast } from './forecast.js';
import { assembleResult } from './result.js';
export function simulate(configuration: Config, seed: number, options: Options = {}): Result {
    const trigger = configuration.examination_trigger ?? 'economic';
    const interval = configuration.examination_interval;
    const scheduled = trigger !== 'economic';
    const fixedScope = configuration.world_model === 'fixed_scope';
    const trackActualScope = fixedScope || configuration.world_model === 'actual_scope';
    check(configuration.world_model === undefined || configuration.world_model === 'legacy' || trackActualScope, 'invalid world model');
    check(
        ['economic', 'progress', 'time'].includes(trigger) &&
        (scheduled ? Number.isFinite(interval) && interval! >= .01 && (trigger !== 'progress' || interval! <= 100) : interval === undefined),
        'invalid examination policy'
    );
    const restoredSchedule = options.snapshot?.examination_policy_state;
    check(!scheduled || !options.snapshot || !!restoredSchedule, 'scheduled examination snapshot requires policy state');
    check(
        !restoredSchedule || (scheduled && Number.isSafeInteger(restoredSchedule.next) && restoredSchedule.next >= 0 && typeof restoredSchedule.active === 'boolean' && (!restoredSchedule.active || restoredSchedule.next > 0)),
        'invalid examination policy state'
    );
    let nextExamination = restoredSchedule?.next ?? 0;
    let examinationActive = restoredSchedule?.active ?? false;
    let examinationPeriods = 0;
    let scheduledDetectionPerformed = restoredSchedule?.reviewed ?? false;
    const discoveryStreams = new DiscoveryStreams(seed);
    const consequencePriors = Array.from({ length: Object.keys(Channel).length }, (_, channel) => prior(configuration, channel));
    const decayRates = decay(configuration);
    check(
        Number.isFinite(configuration.scope_change_magnitude) &&
        configuration.scope_change_magnitude >= 0 &&
        Number.isFinite(configuration.confidence_decay) &&
        configuration.confidence_decay >= 0 &&
        configuration.R > 0 &&
        configuration.kB > 0 &&
        detectionChannels.every(channel => {
            const effectiveness = detectionEffectiveness(configuration, channel);
            const sensitivity = detectionSensitivity(configuration, channel);
            return Number.isFinite(effectiveness) &&
                effectiveness >= 0 &&
                effectiveness <= 1 &&
                detectionCost(configuration, channel) >= 0 &&
                Number.isFinite(sensitivity) &&
                sensitivity > 0;
        }) &&
        configuration.kR > 0 &&
        configuration.thetaI > 0 &&
        configuration.thetaF > 0 &&
        configuration.CG > 0 &&
        configuration.CG < 1 &&
        configuration.build_variability >= 0 &&
        configuration.build_variability < 1,
        'invalid configuration'
    );

    // Hidden needs are a Poisson mean. Confidence is the probability of zero
    // hidden needs: exp(-hiddenNeeds). Consequence severity is independent.
    let acceptedWork = options.snapshot?.I ?? configuration.I0;
    let understoodScope = options.snapshot?.T ?? configuration.T0;
    const hiddenNeeds = options.snapshot?.H.slice() ?? Array.from(
        { length: Object.keys(Channel).length },
        (_, channel) => {
            if (channel === Channel.CodeReview) {
                return 0;
            }

            const initialConfidence = isExisting(channel) ? configuration.CI0 : configuration.CF0;
            if (initialConfidence !== null) {
                return uncertaintyShare * -Math.log(initialConfidence);
            }

            // Initial needs are proportional to the relevant scope, divided
            // equally between what and how. Legacy worlds use total scope.
            let relevantScope = understoodScope;
            if (fixedScope) {
                relevantScope = isExisting(channel)
                    ? acceptedWork
                    : Math.max(0, configuration.T0 - acceptedWork);
            }
            return uncertaintyShare * (configuration.density * relevantScope);
        }
    );
    let expenditure = options.snapshot?.E ?? 0;
    let knownNeeds = options.snapshot?.known.map(x => [...x] as Mark) ?? [];
    let totalBuiltUnits = options.snapshot?.gross ?? 0;
    let nextBuildUnit = options.snapshot?.trial ?? 1;
    if (fixedScope && !options.snapshot) {
        // The initial understood estimate uses the existing scope-change prior,
        // not a second random world or pre-generated list of uncertainties.
        const expectedCorrection = sum(scopeDistribution(configuration, Channel.FutureWhat).map(([probability, change]) => probability * change));
        understoodScope = configuration.initial_understood_scope ?? Math.max(acceptedWork, configuration.T0 - hiddenNeeds[Channel.FutureWhat] * expectedCorrection);
        check(Number.isFinite(understoodScope) && understoodScope >= acceptedWork, 'invalid initial understood scope');
        if (hiddenNeeds[Channel.ExistingWhat] + hiddenNeeds[Channel.FutureWhat] <= 1e-12) {
            check(Math.abs(understoodScope - configuration.T0) < 1e-8, 'perfect understanding requires the true scope estimate');
        }
    }
    if (fixedScope && options.snapshot) {
        let scopeGap = configuration.T0 - understoodScope;
        for (const [channel, , scopeCorrection] of knownNeeds) {
            check(Math.abs(scopeCorrection - boundedScopeCorrection(channel, scopeCorrection, scopeGap)) < 1e-8, 'snapshot scope correction exceeds fixed target');
            scopeGap -= scopeCorrection;
        }
    }
    const reviewRequired = configuration.reviewRequired ?? false;
    const latency = configuration.tDB ?? 0;
    const reviewerCost = configuration.fDB ?? .25;
    const reviewRate = configuration.kDB ?? 5;
    check(
        !reviewRequired || (configuration.R >= 2 && Number.isFinite(latency) && latency >= 0 && Number.isFinite(reviewerCost) && reviewerCost > 0 && Number.isFinite(reviewRate) && reviewRate >= 0),
        'invalid review configuration'
    );
    let elapsed = options.snapshot?.elapsed ?? expenditure / configuration.R;
    let unsubmittedWork = options.snapshot?.openPending ?? 0;
    let unsubmittedReviewOpportunities = options.snapshot?.openOpportunities ?? 0;
    const pendingReviews = options.snapshot?.pending?.map(x => ({ ...x })) ?? [];
    const pendingWork = () => unsubmittedWork + sum(pendingReviews.map(x => x.amount));
    const exposedWork = () => acceptedWork + pendingWork();
    examinationSize(1, configuration.requirements_complexity);
    examinationSize(1, configuration.code_complexity);
    // Only already-realized discoveries are counted. Undiscovered consequences are
    // still drawn by the existing stochastic examination mechanism, not seeded.
    let actualScope = fixedScope ? configuration.T0 : understoodScope + sum(knownNeeds.map(item => item[2]));
    const actualRemaining = () => {
        // Existing unresolved consequences may require rebuilding. Reuse the
        // same invalidation formula as the audit, without generating any marks.
        let validWork = exposedWork();
        for (const [channel, , , severity] of knownNeeds) {
            validWork -= invalidatedWork(configuration, channel, validWork, severity);
        }
        return Math.max(0, Math.max(0, actualScope) - validWork);
    };
    const actualState = () => ({
        actual_scope: Math.max(0, actualScope),
        actual_remaining_work: actualRemaining(),
        ...(fixedScope ? {
            actual_useful_work: Math.max(0, configuration.T0 - actualRemaining()),
            actual_unnecessary_work: Math.max(0, exposedWork() - (configuration.T0 - actualRemaining()))
        } : {})
    });
    const initialActual = trackActualScope ? actualState() : undefined;
    const detectionSize = (channel: number) => examinationSize(isExisting(channel) ? exposedWork() : understoodScope - exposedWork(), questionComplexity(configuration, channel));
    const actualDetectionSize = (channel: number) => trackActualScope && !isExisting(channel) ? examinationSize(actualRemaining(), questionComplexity(configuration, channel)) : detectionSize(channel);
    const submitForReview = (item?: BuildingUncertainty) => {
        if (unsubmittedWork > 1e-9) {
            const complexity = item ? {
                requirements_complexity: item.requirements_complexity,
                code_complexity: item.code_complexity
            } : implementationComplexity(configuration, unsubmittedWork, understoodScope);
            pendingReviews.push({
                amount: unsubmittedWork,
                ready: elapsed + latency,
                opportunities: unsubmittedReviewOpportunities,
                ...complexity
            });
            unsubmittedWork = 0;
            unsubmittedReviewOpportunities = 0;
        }
    };
    if (options.snapshot && !options.snapshot.queue && unsubmittedWork > 1e-9) {
        throw Error('Snapshot must include active implementation need');
    }
    const queue = options.snapshot?.queue?.copy() ?? new BuildQueue(Math.max(0, understoodScope - exposedWork()));
    const startingExpenditure = expenditure;
    const startingExposedWork = exposedWork();
    const startingScope = understoodScope;
    const budget = options.budget ?? 10 * configuration.T0 / configuration.kB;
    const identifyImplementation = (amount: number) => {
        const extent = implementationExtent(seed, queue.added, amount);
        return queue.identifyFromDetection(extent, configuration, understoodScope);
    };
    // A separate stream keeps implementation acquisition independent of question discovery.
    const implementationDiscovery = new Random(seedOf(seed, 1000037, 712));
    function discoverImplementation(probability: number) {
        const unknown = queue.unidentified;
        const opportunities = Math.ceil(unknown / IMPLEMENTATION_NEED_MEAN);
        for (let i = 0; i < opportunities; i++) {
            if (implementationDiscovery.random() >= probability) {
                continue;
            }
            if (!identifyImplementation(queue.unidentified)) {
                break;
            }
            const item = queue.items[queue.items.length - 1];
            log(
                'implementation_need_identified',
                {
                    size: item.initial,
                    requirements_complexity: item.requirements_complexity,
                    code_complexity: item.code_complexity,
                    channel: Channel.FutureWhat
                }
            );
        }
    }
    function resizeImplementation(target: number) {
        const active = queue.items[0];
        const increase = queue.resize(target);
        if (reviewRequired && unsubmittedWork > 1e-9 && active && !queue.items.includes(active)) {
            submitForReview(active);
        }
        let remainder = increase;
        while (remainder > 1e-9) {
            const previous = queue.identified;
            if (!identifyImplementation(remainder)) {
                break;
            }
            remainder -= queue.identified - previous;
        }
    }
    let carriedRate = options.snapshot?.carried_rate ?? null;
    const currentMultiplier = () => carriedRate ?? buildMultiplier(seed, Math.trunc(nextBuildUnit), configuration.build_variability);
    const startElapsed = elapsed;
    let reviewEffort = 0;
    let idleDays = 0;
    let reviewedBatches = 0;
    let peakPending = pendingWork();
    let pendingArea = 0;
    const initialIdentified = knownNeeds.length + (options.snapshot?.queue ? 0 : pendingReviews.length);
    const detectionEffortByChannel = [0, 0, 0, 0, 0];
    let buildingEffort = 0;
    let existingDetectionEffort = 0;
    let futureDetectionEffort = 0;
    let resolutionEffort = 0;
    let invalidatedWorkUnits = 0;
    let scopeCorrectionUnits = 0;
    let builtUnits = 0;
    let firstBuild: number | undefined;
    let confidenceAtFirstBuild: number | undefined;
    let timingDecisions = 0;
    let timingDeferrals = 0;
    let deferUntilBuiltUnits = options.timingFirstAction?.deferBuild ?? 0;
    let forcedDetectionAction = options.timingFirstAction?.review;
    let forcedResolutionIndex = options.timingFirstAction?.resolve;
    let firstImplementationEffort: number | undefined;
    let firstImplementationDay: number | undefined;
    let existingConfidenceAtFirstImplementation: number | undefined;
    let futureConfidenceAtFirstImplementation: number | undefined;
    const events: Event[] = [];
    const confidenceIntegral = [0, 0];
    const confidenceGapIntegral = [0, 0];
    const discoveryCounts = [0, 0, 0, 0, 0];
    const forecasts: Forecast[] = [];
    const checkpointTargets = options.checkpoints ?? [];
    const checkpoints: ResearchCheckpoint[] = [];
    let nextCheckpointIndex = 0;
    const branches = options.branches ?? 0;
    const log = (action: string, details: Record<string, number> = {}) => {
        if (options.trace || options.onEvent) {
            const event = {
                action,
                E: expenditure,
                I: acceptedWork,
                T: understoodScope,
                ...(reviewRequired ? { P: pendingWork(), day: elapsed } : {}),
                CI: confidence(hiddenNeeds, Channel.ExistingWhat),
                CF: confidence(hiddenNeeds, Channel.FutureWhat),
                CIwhat: Math.exp(-hiddenNeeds[Channel.ExistingWhat]),
                CIhow: Math.exp(-hiddenNeeds[Channel.ExistingHow]),
                CFwhat: Math.exp(-hiddenNeeds[Channel.FutureWhat]),
                CFhow: Math.exp(-hiddenNeeds[Channel.FutureHow]),
                ...(trackActualScope ? actualState() : {}),
                open_alignment_needs: knownNeeds.length + queue.items.length + pendingReviews.length,
                open_implementation_needs: queue.items.length + pendingReviews.length,
                open_question_needs: knownNeeds.length,
                identified_alignment_needs: initialIdentified + queue.added + sum(discoveryCounts),
                ...details
            };
            if (options.trace) {
                events.push(event);
            }
            options.onEvent?.(event);
        }
    };
    const schedulePosition = () => trigger === 'time' ? elapsed : understoodScope > 1e-9 ? 100 * exposedWork() / understoodScope : 100;
    const due = () => scheduled && (trigger !== 'progress' || nextExamination * interval! < 100 - 1e-9) && schedulePosition() + 1e-9 >= nextExamination * interval!;
    function consumeDue() {
        nextExamination = Math.max(nextExamination, Math.floor((schedulePosition() + 1e-9) / interval!) + 1);
    }
    function closeExamination() {
        if (!scheduled || !examinationActive) {
            return;
        }
        consumeDue();
        examinationActive = false;
        log('examination_period_end', { position: schedulePosition(), next_trigger: nextExamination * interval! });
    }
    function spend(effort: number, detectionChannel = -1, workBuilt = 0, resolvingNeed = false) {
        if (expenditure + effort > budget + 1e-8) {
            throw Error('resource limit');
        }
        const previousHiddenNeeds = hiddenNeeds.slice();
        let removed = 0;
        for (const channel of detectionChannels) {
            // Existing work does not acquire risk before any work exists.
            const noExistingWork = fixedScope && isExisting(channel) &&
                configuration.CI0 === null && exposedWork() <= 1e-9 && workBuilt === 0;
            const decayPerEffort = noExistingWork ? 0 : decayRates[channel] / configuration.R;
            const detectionPerEffort = channel === detectionChannel && actualDetectionSize(channel) > 0
                ? detectionRate(configuration, channel) / actualDetectionSize(channel)
                : 0;
            const [remainingHiddenNeeds, discoveredHazard] = flow(
                hiddenNeeds[channel], decayPerEffort, detectionPerEffort, effort
            );
            hiddenNeeds[channel] = remainingHiddenNeeds;
            if (channel === detectionChannel) {
                removed = discoveredHazard;
            }
        }
        // During building or resolution only, add existing-what hazard at the
        // ordinary channel decay rate times (1 - future-what confidence).
        // Integrate over the action since future-what confidence itself decays.
        if (configuration.action_dependent_decay && (workBuilt > 0 || resolvingNeed) && (!fixedScope || configuration.CI0 !== null || exposedWork() > 1e-9 || workBuilt > 0)) {
            const additionalHazard = decayRates[Channel.FutureWhat] * effort / configuration.R;
            hiddenNeeds[Channel.ExistingWhat] += Math.max(0, additionalHazard + Math.exp(-previousHiddenNeeds[Channel.FutureWhat]) * Math.expm1(-additionalHazard));
        }
        // Building moves exposure, not known questions. Conserve total hazard for
        // each what/how pair; use actual remaining work in the actual-scope world.
        if (configuration.risk_transfer_on_build && workBuilt > 0) {
            const remaining = trackActualScope ? actualRemaining() : Math.max(0, understoodScope - exposedWork());
            const fraction = remaining > 0 ? Math.min(1, workBuilt / remaining) : 1;
            for (const [futureChannel, existingChannel] of [
                [Channel.FutureWhat, Channel.ExistingWhat],
                [Channel.FutureHow, Channel.ExistingHow]
            ]) {
                const transferredNeeds = hiddenNeeds[futureChannel] * fraction;
                hiddenNeeds[futureChannel] -= transferredNeeds;
                hiddenNeeds[existingChannel] += transferredNeeds;
            }
        }
        pendingArea += pendingWork() * effort / configuration.R;
        if (reviewRequired) {
            unsubmittedWork += workBuilt;
        }
        else {
            acceptedWork += workBuilt;
        }
        peakPending = Math.max(peakPending, pendingWork());
        for (const channel of [Channel.ExistingWhat, Channel.FutureWhat]) {
            const averageConfidence = (confidence(previousHiddenNeeds, channel) + confidence(hiddenNeeds, channel)) / 2;
            confidenceIntegral[channel] += effort / configuration.R * averageConfidence;
            confidenceGapIntegral[channel] += effort / configuration.R * understoodScope * (1 - averageConfidence);
        }
        expenditure += effort;
        elapsed += effort / configuration.R;
        return removed;
    }
    function idleUntil(day: number) {
        const idleDuration = Math.max(0, day - elapsed);
        check(idleDuration > 0, 'nonpositive idle');
        pendingArea += pendingWork() * idleDuration;
        const previousHiddenNeeds = hiddenNeeds.slice();
        for (const channel of detectionChannels)
            if (!fixedScope || !isExisting(channel) || configuration.CI0 !== null || exposedWork() > 1e-9) {
                hiddenNeeds[channel] += decayRates[channel] * idleDuration;
            }
        for (const channel of [Channel.ExistingWhat, Channel.FutureWhat]) {
            const averageConfidence = (confidence(previousHiddenNeeds, channel) + confidence(hiddenNeeds, channel)) / 2;
            confidenceIntegral[channel] += idleDuration * averageConfidence;
            confidenceGapIntegral[channel] += idleDuration * understoodScope * (1 - averageConfidence);
        }
        elapsed += idleDuration;
        idleDays += idleDuration;
        log('wait_review', { duration: idleDuration });
    }
    function completeReview() {
        const batch = pendingReviews[0];
        check(batch.ready <= elapsed + 1e-9, 'review not ready');
        const complexity = {
            requirements_complexity: batch.requirements_complexity ?? implementationComplexity(configuration, batch.amount, understoodScope).requirements_complexity,
            code_complexity: batch.code_complexity ?? implementationComplexity(configuration, batch.amount, understoodScope).code_complexity
        };
        const cost = reviewCost(configuration, batch.amount, complexity);
        spend(cost);
        reviewEffort += cost;
        // Feedback applies only after reviewer effort has been spent; confidence gain is independent of deliberate examination.
        const removed = hiddenNeeds[Channel.ExistingHow] * reviewDiscoveryFraction(configuration, exposedWork(), batch.opportunities);
        hiddenNeeds[Channel.ExistingHow] -= removed;
        const found = discover(Channel.CodeReview, removed);
        pendingReviews.shift();
        acceptedWork += batch.amount;
        reviewedBatches++;
        log('code_review', {
            accepted: batch.amount, found, cost, ...complexity
        });
    }
    function discover(channel: number, expectedDiscoveries: number) {
        const discoveredCount = discoveryStreams.poisson(channel, Math.max(0, expectedDiscoveries));
        discoveryCounts[channel] += discoveredCount;
        for (let i = 0; i < discoveredCount; i++) {
            const item = discoveryStreams.mark(configuration, channel);
            if (trackActualScope) {
                if (fixedScope) {
                    // Revealed scope corrects a scalar estimate of the fixed target.
                    // Already discovered corrections are reserved until resolution.
                    const scopeGap = configuration.T0 - understoodScope - sum(knownNeeds.map(item => item[2]));
                    item[2] = boundedScopeCorrection(channel, item[2], scopeGap);
                }
                else {
                    actualScope += item[2];
                } // historical realization mode
                knownNeeds.push(item);
                item[1] = resolutionWork(configuration, channel, isExisting(channel) ? exposedWork() : actualRemaining());
            }
            else {
                item[1] = resolutionWork(configuration, channel, isExisting(channel) ? exposedWork() : understoodScope - exposedWork());
                knownNeeds.push(item);
            }
        }
        return discoveredCount;
    }
    function detect(channel: number, activeEffort: number, incidental = false, physicalEffort = false) {
        if (incidental) {
            if (!understoodScope) {
                return;
            }
            const incidentalRate = configuration.kDB ??
                (detectionRate(configuration, channel) * (configuration.incidentalScale ?? 1));
            const removed = hiddenNeeds[channel] *
                (-Math.expm1(-incidentalRate * activeEffort / detectionSize(channel)));
            hiddenNeeds[channel] -= removed;
            log('incidental', { channel: channel, found: discover(Channel.CodeReview, removed) });
            return;
        }
        const overhead = detectionCost(configuration, channel);
        spend(overhead);
        detectionEffortByChannel[channel] += overhead;
        if (isExisting(channel)) {
            existingDetectionEffort += overhead;
        }
        else {
            futureDetectionEffort += overhead;
        }
        const size = actualDetectionSize(channel);
        const scale = trackActualScope && !isExisting(channel) ? size / detectionSize(channel) : 1;
        const estimated = physicalEffort ? activeEffort / scale : activeEffort;
        if (!physicalEffort) {
            activeEffort *= scale;
        }
        const removed = spend(activeEffort, channel);
        detectionEffortByChannel[channel] += activeEffort;
        if (isExisting(channel)) {
            existingDetectionEffort += activeEffort;
        }
        else {
            futureDetectionEffort += activeEffort;
        }
        const discoveredCount = discover(channel, removed);
        if (fixedScope && (channel === Channel.ExistingWhat || channel === Channel.FutureWhat) && hiddenNeeds[Channel.ExistingWhat] + hiddenNeeds[Channel.FutureWhat] <= 1e-10) {
            const correction = configuration.T0 - understoodScope - sum(knownNeeds.map(item => item[2]));
            if (Math.abs(correction) > 1e-9) {
                understoodScope += correction;
                scopeCorrectionUnits += correction;
                resizeImplementation(Math.max(0, understoodScope - exposedWork()));
            }
        }
        log(
            'review',
            {
                channel: channel,
                found: discoveredCount,
                cost: activeEffort + overhead,
                ...(trackActualScope ? { estimated_cost: estimated + overhead } : {})
            }
        );
        // Future-what detection identifies work as well as uncovering discrepancies.
        if (channel === Channel.FutureWhat && queue.unidentified > 1e-9) {
            discoverImplementation(-Math.expm1(-detectionRate(configuration, channel) * activeEffort / size));
        }
    }
    const detectionCandidates = (mandatory = false) => {
        const actions: Candidate[] = [];
        if (scheduled && (!mandatory || !examinationActive || scheduledDetectionPerformed)) {
            return actions;
        }
        for (const channel of detectionChannels) {
            const currentExposure = exposedWork();
            const relevantScope = isExisting(channel) ? currentExposure : understoodScope - currentExposure;
            const rate = detectionRate(configuration, channel) / detectionSize(channel);
            if (relevantScope <= 1e-9 || rate <= 0 || (!mandatory && hiddenNeeds[channel] <= 0)) {
                continue;
            }
            const [, , meanSeverity] = consequencePriors[channel];
            const savingsPerDiscovery = detectionValue(configuration, channel, currentExposure, understoodScope, meanSeverity);
            const sensitivity = mandatory ? 1 : detectionSensitivity(configuration, channel);
            for (const activeEffort of detectionDurations(rate)) {
                const cost = detectionCost(configuration, channel) + activeEffort;
                // Only existing risk is a saving; problems created by spending
                // time on detection cannot pay for the detection itself.
                const discoveries = flow(hiddenNeeds[channel], 0, rate, activeEffort)[1];
                const benefit = discoveries * savingsPerDiscovery;
                const net = benefit - sensitivity * cost;
                if (net > 0 || mandatory) {
                    actions.push({
                        kind: 'review',
                        channel,
                        effort: activeEffort,
                        net,
                        benefit,
                        cost
                    });
                }
            }
        }
        return actions;
    };
    function selectAction() {
        const actions = detectionCandidates();
        for (const item of knownNeeds) {
            const { cost, benefit, net } = knownResolutionEconomics(configuration, item, exposedWork(), understoodScope);
            if (net > 0) {
                actions.push({
                    kind: 'resolve',
                    channel: item[0],
                    effort: 0,
                    item,
                    net,
                    benefit,
                    cost
                });
            }
        }
        // Building earns its required implementation cost, so its incremental
        // value is zero. Prefer a positive saving; otherwise build if legal.
        return best(
            actions,
            candidate => {
                switch (configuration.decision_policy) {
                    case 'efficiency': return [candidate.net / candidate.cost];
                    case 'exposure': return [candidate.kind === 'review' ? understoodScope * (-Math.expm1(-hiddenNeeds[candidate.channel])) : 0, candidate.net];
                    case 'resolution_first': return [Number(candidate.kind === 'resolve'), candidate.net / candidate.cost];
                    case 'consequence_first': return [Number(candidate.kind === 'resolve'), candidate.benefit, candidate.net / candidate.cost];
                    default: return [candidate.net];
                }
            }
        );
    }
    function resolve(item: Mark) {
        const [channel, , scopeCorrection, severity] = item;
        const cost = resolutionExpense(configuration, item);
        spend(cost, -1, 0, true);
        resolutionEffort += cost;
        knownNeeds.splice(knownNeeds.indexOf(item), 1);
        const loss = invalidatedWork(configuration, channel, exposedWork(), severity);
        const fraction = exposedWork() > 0 ? loss / exposedWork() : 0;
        acceptedWork -= fraction * acceptedWork;
        if (reviewRequired) {
            unsubmittedWork *= 1 - fraction;
            for (const batch of pendingReviews) {
                batch.amount *= 1 - fraction;
            }
        }
        const appliedScopeCorrection = Math.max(-understoodScope, scopeCorrection);
        understoodScope += appliedScopeCorrection;
        // Normally resolution transfers an already-realized change into T.
        // If clipping prevents removing nonexistent scope, reconcile the
        // excess with the scalar so it cannot create phantom work.
        if (trackActualScope && !fixedScope) {
            actualScope += appliedScopeCorrection - scopeCorrection;
        }
        invalidatedWorkUnits += loss;
        scopeCorrectionUnits += appliedScopeCorrection;
        resizeImplementation(Math.max(0, understoodScope - exposedWork()));
        if (appliedScopeCorrection > 0 && !fixedScope) {
            for (const channel of detectionChannels) {
                hiddenNeeds[channel] += uncertaintyShare * configuration.density * appliedScopeCorrection;
            }
        }
        log('resolve', {
            channel: channel,
            n: appliedScopeCorrection,
            rework: loss,
            ...(trackActualScope ? { cost } : {})
        });
    }
    const snapshot = (): Snapshot => ({
        I: acceptedWork,
        T: understoodScope,
        H: hiddenNeeds,
        E: expenditure,
        known: knownNeeds,
        gross: totalBuiltUnits,
        trial: nextBuildUnit,
        queue,
        pending: pendingReviews,
        openPending: unsubmittedWork,
        openOpportunities: unsubmittedReviewOpportunities,
        elapsed,
        carried_rate: totalBuiltUnits > nextBuildUnit - 1 + 1e-9 ? currentMultiplier() : null,
        ...(scheduled ? {
            examination_policy_state: {
                next: nextExamination,
                active: examinationActive,
                reviewed: scheduledDetectionPerformed
            }
        } : {})
    });
    function capture(checkpoint: number) {
        forecasts.push(captureForecast(configuration, seed, options, checkpoint, snapshot(), budget, branches, fixedScope, reviewRequired, pendingWork(), simulate));
    }
    const result = (complete: boolean) => assembleResult(
        configuration,
        seed,
        options,
        complete,
        {
            acceptedWork,
            understoodScope,
            budget,
            detectionEffortByChannel,
            discoveryCounts,
            expenditure,
            elapsed,
            startElapsed,
            startingExpenditure,
            reviewRequired,
            reviewEffort,
            idleDays,
            reviewedBatches,
            peakPending,
            pendingArea,
            pendingWork,
            invalidatedWorkUnits,
            scopeCorrectionUnits,
            buildingEffort,
            existingDetectionEffort,
            futureDetectionEffort,
            resolutionEffort,
            firstBuild,
            confidenceAtFirstBuild,
            hiddenNeeds,
            confidenceIntegral,
            confidenceGapIntegral,
            forecasts,
            queue,
            builtUnits,
            firstImplementationEffort,
            firstImplementationDay,
            existingConfidenceAtFirstImplementation,
            futureConfidenceAtFirstImplementation,
            initialIdentified,
            pendingReviews,
            knownNeeds,
            scheduled,
            examinationPeriods,
            timingDecisions,
            timingDeferrals,
            trackActualScope,
            actualState,
            initialActual,
            fixedScope,
            startingScope,
            checkpointTargets,
            checkpoints,
            events
        }
    );
    // Execute one legal action at a time until release or the expenditure limit.
    log('initial');
    try {
        for (let step = 0; step < 100000; step++) {
            const remainingWork = queue.remaining;
            if (remainingWork <= 1e-9 && firstImplementationEffort === undefined) {
                firstImplementationEffort = expenditure;
                firstImplementationDay = elapsed;
                existingConfidenceAtFirstImplementation = confidence(hiddenNeeds, Channel.ExistingWhat);
                futureConfidenceAtFirstImplementation = confidence(hiddenNeeds, Channel.FutureWhat);
            }
            check(Math.abs(remainingWork - Math.max(0, understoodScope - exposedWork())) < 1e-6 && queue.identified <= remainingWork + 1e-6, 'queue balance');
            while (nextCheckpointIndex < checkpointTargets.length && expenditure >= checkpointTargets[nextCheckpointIndex] - 1e-9) {
                checkpoints.push({
                    checkpoint: checkpointTargets[nextCheckpointIndex],
                    expenditure: expenditure,
                    build: buildingEffort,
                    detect_I: existingDetectionEffort,
                    detect_F: futureDetectionEffort,
                    resolution: resolutionEffort,
                    review_effort: reviewEffort,
                    investment: acceptedWork,
                    scope: understoodScope,
                    pending: pendingWork(),
                    ...(trackActualScope ? actualState() : {})
                });
                if (branches) {
                    capture(checkpointTargets[nextCheckpointIndex]);
                }
                nextCheckpointIndex++;
            }
            if (reviewRequired && remainingWork <= 1e-9) {
                submitForReview();
            }
            if (reviewRequired && pendingReviews.length && pendingReviews[0].ready <= elapsed + 1e-9) {
                completeReview();
                continue;
            }
            const atRelease = remainingWork <= 1e-9 && pendingWork() <= 1e-9;
            if (scheduled) {
                if (atRelease) {
                    closeExamination();
                    if (due()) {
                        consumeDue();
                    }
                }
                else if (!examinationActive && due()) {
                    const milestone = nextExamination * interval!;
                    consumeDue();
                    examinationActive = true;
                    examinationPeriods++;
                    scheduledDetectionPerformed = false;
                    log('examination_period_start', { milestone, position: schedulePosition() });
                }
            }
            const action = !atRelease && builtUnits + 1e-9 >= deferUntilBuiltUnits ? selectAction() : undefined;
            const eligible = atRelease ? knownNeeds.filter(item => resolveAtRelease(configuration, item, exposedWork())) : [];
            if (!atRelease && forcedResolutionIndex !== undefined) {
                const item = knownNeeds[forcedResolutionIndex];
                check(!!item, 'resolution requires a known need');
                forcedResolutionIndex = undefined;
                resolve(item);
                continue;
            }
            if (!atRelease && forcedDetectionAction) {
                const forcedDetection = forcedDetectionAction;
                forcedDetectionAction = undefined;
                detect(forcedDetection.j, forcedDetection.x);
                if (scheduled) {
                    scheduledDetectionPerformed = true;
                }
                continue;
            }
            if (atRelease && eligible.length) {
                resolve(best(
                    eligible,
                    item => {
                        const cost = resolutionExpense(configuration, item);
                        const consequenceValue = knownConsequenceValue(configuration, item, exposedWork());
                        const net = consequenceValue - configuration.thetaR * cost;
                        switch (configuration.decision_policy) {
                            case 'legacy': return [-cost];
                            case 'efficiency':
                            case 'resolution_first': return [net / cost];
                            case 'consequence_first': return [consequenceValue, net / cost];
                            default: return [net];
                        }
                    }
                )!);
                continue;
            }
            if (action?.kind === 'resolve') {
                resolve(action.item!);
                continue;
            }
            if (atRelease) {
                if (Math.max(combined(hiddenNeeds, Channel.ExistingWhat), combined(hiddenNeeds, Channel.FutureWhat)) <= -Math.log(configuration.CG) + 1e-10 && !eligible.length) {
                    check(
                        Math.abs(
                            expenditure - startingExpenditure - buildingEffort -
                            existingDetectionEffort - futureDetectionEffort - resolutionEffort - reviewEffort
                        ) < 1e-6 &&
                        Math.abs(acceptedWork - startingExposedWork - builtUnits + invalidatedWorkUnits) < 1e-6 &&
                        Math.abs(understoodScope - startingScope - scopeCorrectionUnits) < 1e-6,
                        'accounting'
                    );
                    return result(true);
                }
                const sizes = Array.from({ length: Object.keys(Channel).length }, (_, channel) => actualDetectionSize(channel));
                const releaseDetectionPlan = acceptancePlan(configuration, sizes, hiddenNeeds);
                if (releaseDetectionPlan?.length) {
                    const count = knownNeeds.length;
                    for (const [channel, totalCost] of releaseDetectionPlan) {
                        detect(channel, totalCost - detectionCost(configuration, channel), false, true);
                        if (knownNeeds.length !== count) {
                            break;
                        }
                    }
                    continue;
                }
                const [channel, detectionEffort] = acceptanceIncrement(configuration, sizes, hiddenNeeds);
                detect(channel, detectionEffort, false, true);
                continue;
            }
            if (options.timingLookahead && remainingWork > 1e-9) {
                timingDecisions++;
                if (!action && queue.identified > 1e-9) {
                    timingDeferrals++;
                }
            }
            if (action?.kind === 'review') {
                detect(action.channel, action.effort);
                continue;
            }
            // With no identified implementation, building is not a legal action.
            // Acquire work through future-what detection; choose the existing examination
            // duration that minimizes effort per expected fraction of work identified.
            if (remainingWork > 1e-9 && queue.identified <= 1e-9) {
                const rate = detectionRate(configuration, Channel.FutureWhat) / detectionSize(Channel.FutureWhat);
                const setupCost = detectionCost(configuration, Channel.FutureWhat);
                if (rate <= 0) {
                    throw Error('resource limit');
                }
                detect(Channel.FutureWhat, efficientDetectionEffort(rate, setupCost));
                if (examinationActive) {
                    scheduledDetectionPerformed = true;
                }
                continue;
            }
            // A scheduled checkpoint always executes one examination, independent of
            // the economic trigger or examination priorities. The neutral score only
            // allocates that examination to a channel and amount of investigation.
            let review: Candidate | undefined;
            if (scheduled) {
                review = best(detectionCandidates(true), candidate => [candidate.net]);
            }
            if (review) {
                detect(review.channel, review.effort);
                scheduledDetectionPerformed = true;
                continue;
            }
            closeExamination();
            if (reviewRequired && remainingWork <= 1e-9) {
                check(pendingReviews.length > 0, 'missing pending review');
                const until = trigger === 'time' ? Math.min(pendingReviews[0].ready, nextExamination * interval!) : pendingReviews[0].ready;
                idleUntil(until);
                continue;
            }
            if (firstBuild === undefined) {
                firstBuild = expenditure;
                confidenceAtFirstBuild = confidence(hiddenNeeds, Channel.FutureWhat);
            }
            const item = queue.items[0];
            check(!!item && item.remaining > 1e-9, 'building requires detected implementation work');
            const buildUnits = Math.min(remainingWork, nextBuildUnit - totalBuiltUnits, item.remaining);
            const cost = buildUnits / configuration.kB * currentMultiplier();
            spend(cost, -1, buildUnits);
            buildingEffort += cost;
            builtUnits += buildUnits;
            const implementationCompleted = queue.consume(buildUnits, cost);
            totalBuiltUnits += buildUnits;
            if (reviewRequired && implementationCompleted) {
                submitForReview(item);
            }
            log('build');
            if (totalBuiltUnits >= nextBuildUnit - 1e-9) {
                nextBuildUnit++;
                carriedRate = null;
                const opportunity = Number(discoveryStreams.b.random() < configuration.betaB);
                if (opportunity > 0) {
                    if (reviewRequired) {
                        if (implementationCompleted && pendingReviews.length) {
                            pendingReviews[pendingReviews.length - 1].opportunities += opportunity;
                        }
                        else {
                            unsubmittedReviewOpportunities += opportunity;
                        }
                    }
                    else {
                        detect(Channel.ExistingHow, opportunity / configuration.kB, true);
                    }
                }
            }
        }
        throw Error('step limit');
    }
    catch (error) {
        if (options.onPartial && error instanceof Error && ['resource limit', 'step limit'].includes(error.message)) {
            options.onPartial(result(false), error.message);
        }
        throw error;
    }
}
