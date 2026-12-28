import type { Mark, ExaminationPolicyState } from './config.js';
import type { NeedComplexity } from './economics.js';
import type { BuildQueue, StoryResolution } from './build-queue.js';
export interface PendingReview extends Partial<NeedComplexity> {
    amount: number;
    ready: number;
    opportunities: number;
}
export interface Snapshot {
    pending?: PendingReview[];
    openPending?: number;
    openOpportunities?: number;
    elapsed?: number;
    /** Accepted implementation (work units). */
    I: number;
    /** Understood scope (work units). */
    T: number;
    /** Expected hidden alignment needs by channel. */
    H: number[];
    /** Expenditure (person-days). */
    E: number;
    known: Mark[];
    gross: number;
    trial: number;
    queue?: BuildQueue;
    carried_rate?: number | null;
    examination_policy_state?: ExaminationPolicyState;
}
export interface ResearchCheckpoint {
    checkpoint: number;
    expenditure: number;
    build: number;
    detect_I: number;
    detect_F: number;
    resolution: number;
    review_effort: number;
    investment: number;
    scope: number;
    pending: number;
    actual_scope?: number;
    actual_remaining_work?: number;
}
export interface Forecast {
    checkpoint: number;
    investment: number;
    expenditure: number;
    CI: number;
    CF: number;
    mean: number;
    lo: number;
    hi: number;
    completion: number;
    mean_days?: number;
    lo_days?: number;
    hi_days?: number;
    pending?: number;
    CIwhat?: number;
    CIhow?: number;
    CFwhat?: number;
    CFhow?: number;
}
export interface Event {
    action: string;
    E: number;
    I: number;
    T: number;
    CI: number;
    CF: number;
    [key: string]: number | string;
}
export interface Result {
    effort: number;
    days: number;
    rework: number;
    newwork: number;
    build: number;
    detect_I: number;
    detect_F: number;
    resolution: number;
    first_build: number;
    first_CF: number;
    questions_I: number;
    questions_F: number;
    CI: number;
    CF: number;
    mean_CI: number;
    mean_CF: number;
    gap_I: number;
    gap_F: number;
    forecasts: Forecast[];
    checkpoints?: ResearchCheckpoint[];
    events?: Event[];
    story_resolutions?: StoryResolution[];
    stories_completed: number;
    stories_cancelled: number;
    stories_added: number;
    building_units: number;
    [key: string]: number | Forecast[] | ResearchCheckpoint[] | Event[] | StoryResolution[] | undefined;
}
export interface Options {
    /** Deprecated timing option; all economic decisions use direct marginal value. */
    timingAnalytic?: boolean | 'resolution-aware' | 'repeated';
    /** Deprecated research option; no action forecast or sampling is performed. */
    timingLookahead?: {
        samples: number;
        maxStories: number;
    };
    /** Internal counterfactual first action, not a production timing policy. */
    timingFirstAction?: {
        review?: {
            j: number;
            x: number;
        };
        resolve?: number;
        deferBuild?: number;
    };
    trace?: boolean;
    onEvent?: (event: Event) => void;
    snapshot?: Snapshot;
    budget?: number;
    onPartial?: (result: Result, reason: string) => void;
    checkpoints?: number[];
    branches?: number;
    onForecastSamples?: (checkpoint: number, expenditure: number, samples: number[], elapsed?: number, daySamples?: number[]) => void;
}
