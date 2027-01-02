// Shared UI labels and research vocabulary; model symbols remain unchanged.
export const researchParameterDefinitions = [
  {
    "legacy": "building_rate",
    "name": "building_effectiveness",
    "symbol": "kB",
    "label": "Building effectiveness",
    "description": "Implementation units per person-day; building cost = units / kB times variability."
  },
  {
    "legacy": "building_confidence",
    "name": "learning_by_doing_probability",
    "symbol": "betaB",
    "label": "Learning-by-doing probability per built unit",
    "description": "Probability of a learning-by-doing opportunity per built unit."
  },
  {
    "legacy": "review_rate",
    "name": "code_review_effectiveness",
    "symbol": "kDB",
    "label": "Code review effectiveness",
    "description": "Fraction (0–1, excluding 1) of existing-how confidence deficit restored by one feedback opportunity at reference size 200, complexity 0.5 and building effectiveness 1. Not reviewer throughput."
  },
  {
    "legacy": "review_cost",
    "name": "reviewer_effort_per_batch",
    "symbol": "fDB",
    "label": "Minimum reviewer effort per batch",
    "description": "Minimum person-days per review; actual effort scales with batch size and both complexities, capped at 24.5 times the minimum."
  },
  {
    "legacy": "review_latency",
    "name": "review_waiting_time",
    "symbol": "tDB",
    "label": "Review waiting time (days)",
    "description": "Minimum elapsed days before a submitted batch becomes reviewable."
  },
  {
    "legacy": "resolution_rate",
    "name": "resolution_effectiveness",
    "symbol": "kR",
    "label": "Resolution effectiveness",
    "description": "Divisor of variable resolution effort: fR + c/kR."
  },
  {
    "legacy": "resolution_cost",
    "name": "resolution_fixed_cost",
    "symbol": "fR",
    "label": "Resolution fixed cost",
    "description": "Fixed person-days per resolution, in addition to variable effort."
  },
  {
    "legacy": "existing_cost",
    "name": "existing_examination_fixed_cost",
    "symbol": "channels[0,2].cost",
    "label": "Detection duration",
    "description": "Elapsed working days per existing-work detection session; participants affect effectiveness with a peak at four, not duration."
  },
  {
    "legacy": "future_cost",
    "name": "future_examination_fixed_cost",
    "symbol": "channels[1,3].cost",
    "label": "Detection duration",
    "description": "Elapsed working days per future-work detection session; participants affect effectiveness with a peak at four, not duration."
  },
  {
    "legacy": "existing_rate",
    "name": "existing_examination_effectiveness",
    "symbol": "channels[0,2].rate",
    "label": "Detection effectiveness",
    "description": "Fraction (0–1) of the confidence deficit removed by one person in a full detection session examining 200 units of relevant work at complexity 0.5; adjusted for actual size and complexity."
  },
  {
    "legacy": "future_rate",
    "name": "future_examination_effectiveness",
    "symbol": "channels[1,3].rate",
    "label": "Detection effectiveness",
    "description": "Fraction (0–1) of the confidence deficit removed by one person in a full detection session examining 200 units of relevant work at complexity 0.5; also identifies unknown implementation needs."
  }
] as const;
export const parameterLabels: Record<string,string> = Object.fromEntries(researchParameterDefinitions.map(p=>[p.symbol,p.label]));
export const examinationLabels = {cost:'Detection duration',rate:'Detection effectiveness'} as const;
export const priorityDefinitions = [
 {name:'existing_priority',symbol:'thetaI',label:'Detection priority: existing work'},
 {name:'future_priority',symbol:'thetaF',label:'Detection priority: future work'},
 {name:'resolution_priority',symbol:'thetaR',label:'Resolution priority'},
 {name:'existing_what_priority',symbol:'thetaIW',label:'Detection priority: existing what'},
 {name:'future_what_priority',symbol:'thetaFW',label:'Detection priority: future what'},
 {name:'existing_how_priority',symbol:'thetaIH',label:'Detection priority: existing how'},
 {name:'future_how_priority',symbol:'thetaFH',label:'Detection priority: future how'}
] as const;

/** Research ownership is independent of the internal shared/scenario storage layout. */
export const parameterGroups = {
 project:['size','T0','I0','CI0','CF0','density','requirements_complexity','code_complexity','build_variability'],
 team:['people','R','building_effectiveness','learning_by_doing_probability','code_review_effectiveness','resolution_effectiveness','existing_examination_effectiveness','future_examination_effectiveness','channels.rate'],
 process:['existing_priority','future_priority','existing_what_priority','future_what_priority','existing_how_priority','future_how_priority','resolution_priority','existing_examination_fixed_cost','future_examination_fixed_cost','resolution_fixed_cost','review_required','reviewer_effort_per_batch','review_waiting_time','CG','release_rule','channels.cost'],
 environment:['confidence_decay','scope_change_magnitude'],
 model_settings:['decision_policy'],
 experiment:['deadline','tG','seed','runs','checkpoints','branches','expenditure_multiplier']
} as const;
export const complexityLabels={requirements_complexity:'Requirements complexity',code_complexity:'Code complexity'} as const;


