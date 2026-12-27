# Reproducing Report 03: The economics of detection

The report uses **720 simulation runs**: 576 baseline runs and 144 supplemental runs. All use model v0.26.0, engine hash `a51a07bb5625c654a01f9e84f0d4a301f029cf175523062c2222722cad0f5181`, strict release, and matched seeds 95000–95015 (16 per configuration). The count includes repeated baseline configurations, but not a baseline consistency check performed while generating the effectiveness supplement.

- Baseline: 36 configurations, generated 2026-12-26 UTC at [02842eb](https://github.com/daward/dev-model/commit/02842ebff8f191a7c7f242af4c9f1cec40cc62a3). The original [experiment script](https://github.com/daward/dev-model/blob/02842ebff8f191a7c7f242af4c9f1cec40cc62a3/scripts/economics-of-listening-report.mjs) and saved baseline data are unchanged. On the report website, download `economics-of-listening.json` for the configurations and per-seed results.
- Supplemental: 3 reciprocal-priority configurations × 16 seeds = 48; 6 doubled-effectiveness configurations × 16 seeds = 96. All completed. Both were archived in [779a16c](https://github.com/daward/dev-model/commit/779a16c6af4e7e70154a3574896f048d24ad2c4b). The [supplemental JSON](./detection-supplement.json) contains their complete configurations, seed mapping, per-seed outcomes and chart means. The reciprocal-priority configurations use the engine's default economic examination trigger; the effectiveness cells double channel rates in the corresponding baseline configurations.

To reproduce, use the repository revision containing this document (the report footer links to its exact website revision), with Node.js and npm installed. From the repository root:

```sh
npm install
npm run build
node scripts/economics-of-listening-report.mjs
node scripts/detection-supplement-report.mjs
```

The first experiment command regenerates the baseline into `dist/reports/economics-of-listening.json`; the second writes `dist/reports/detection-supplement-reproduced.json`. Compare the results with the report downloads. The original baseline generator is also available at its original source revision linked above. Neither experiment command is part of deployment.
