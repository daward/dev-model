# Continuous Alignment v0.13 — experimental review

## Scope and methodology

Two categorical controls (valuation basis and release rule), common stochastic clocks per channel, separate QA accounting, and expenditure-based forecast checkpoints. Default economics and policies unchanged. All results are descriptive, uncalibrated mechanism demonstrations. 24 seeds per economic configuration; 12 outer seeds and 16 continuations per checkpoint per forecast configuration. Seeds 83000 onward. 2,112 outer replications (split cases contain multiple projects), 3,456 conditional continuations; all outer replications completed.

## Factorial study

At thetaR=.25 strict and permissive trajectories coincide in this sample. T valuation increases examination and expenditure; traditional rework does not decrease in this sample. At higher thresholds permissive release reduces expenditure while increasing outstanding corrective building. The strict control uses v12 release ranking rather than an exact v11 replay.

## Decomposition

Across six policies, cheap transaction costs alone increase examination frequency; effectiveness alone reduces frequency but lowers effort. Combined CA reduces effort 15.28–18.43% across policies. This is a decomposition of paired detection/resolution cost and effectiveness changes, not four separate factor effects.

## Forecast

At expenditure 100, CA has narrower intervals and lower absolute errors in each tested policy. Nominal 80% coverage is not established: only 12 outer runs and 16 branches per checkpoint; checkpoints are first action-boundary crossings, not exact equal expenditure. Forecast assumes known distributions.

## Regression

Waterfall-like settings cost more than Agile-like settings at all four sizes; absolute and relative gaps grow in this sample. Splitting 400 units lowers expenditure in each tested split, with four projects best among these configurations. All three effectiveness sweeps show monotonically lower effort. These are conditional results, not real-world methodology rankings.

## Randomness and limits

Shared unit Poisson clocks per channel indexed by cumulative discovery intensity, independent per-channel mark streams, separate gross-building Bernoulli stream and separate QA stream. This couples comparable innovations, not identical calendar histories. Paired seed effort correlations for traditional/CA across six policies are 0.963–0.980 (descriptive). No claim of universal variance reduction. Scope changes and policy choices remain endogenous. No total lifecycle cost estimate. No alternative benefit estimator beyond W/T or review-size grid tested. Earlier extensive robustness sweep not repeated; regression covers size, split and effectiveness expectations.

## Results: factorial

| case                          |   completed |   effort |   rework |   reviews |   review_cost |   qa_repair |   open_questions |
|:------------------------------|------------:|---------:|---------:|----------:|--------------:|------------:|-----------------:|
| traditional/W/strict/0.25     |          24 |   335.25 |     9.05 |      6.29 |         12.53 |        3.35 |             0    |
| traditional/W/strict/4        |          24 |   345.37 |    17.9  |      6.33 |         12.68 |        3.35 |             0    |
| traditional/W/strict/8        |          24 |   380.24 |    55.66 |      5.96 |         13.06 |        3.5  |             0    |
| traditional/W/strict/16       |          24 |   383.11 |    58.02 |      6    |         13.13 |        3.5  |             0    |
| traditional/W/permissive/0.25 |          24 |   335.25 |     9.05 |      6.29 |         12.53 |        3.35 |             0    |
| traditional/W/permissive/4    |          24 |   295.65 |     1.45 |      4.96 |         13.14 |       25.42 |             3.33 |
| traditional/W/permissive/8    |          24 |   254.44 |     0    |      4.04 |         13.13 |       65.89 |            10.62 |
| traditional/W/permissive/16   |          24 |   252.46 |     0    |      4    |         13.11 |       67.17 |            11.21 |
| traditional/T/strict/0.25     |          24 |   355.86 |     9.28 |      9.25 |         10.66 |        3.42 |             0    |
| traditional/T/strict/4        |          24 |   361.72 |    15.01 |      9.12 |         10.84 |        3.35 |             0    |
| traditional/T/strict/8        |          24 |   408.4  |    55.73 |      9.67 |         10.79 |        3.42 |             0    |
| traditional/T/strict/16       |          24 |   411.87 |    58.36 |      9.71 |         10.78 |        3.42 |             0    |
| traditional/T/permissive/0.25 |          24 |   355.86 |     9.28 |      9.25 |         10.66 |        3.42 |             0    |
| traditional/T/permissive/4    |          24 |   347.4  |    12.21 |      8.88 |         10.75 |       11.67 |             1.46 |
| traditional/T/permissive/8    |          24 |   265.12 |     0.75 |      5.67 |         11.13 |       65.62 |            10.62 |
| traditional/T/permissive/16   |          24 |   262.14 |     0    |      5.62 |         11.08 |       67.5  |            11.38 |
| CA/W/strict/0.25              |          24 |   281.87 |     6.3  |     14.33 |          2.65 |        3.5  |             0    |
| CA/W/strict/4                 |          24 |   281.99 |     6.42 |     14.29 |          2.65 |        3.5  |             0    |
| CA/W/strict/8                 |          24 |   285.78 |    11.41 |     14.08 |          2.62 |        3.5  |             0    |
| CA/W/strict/16                |          24 |   318.97 |    46.92 |     13.67 |          2.51 |        3.35 |             0    |
| CA/W/permissive/0.25          |          24 |   281.87 |     6.3  |     14.33 |          2.65 |        3.5  |             0    |
| CA/W/permissive/4             |          24 |   279.54 |     4.23 |     14.08 |          2.68 |        5.67 |             0.29 |
| CA/W/permissive/8             |          24 |   265.99 |     2.23 |     13.38 |          2.59 |       15.6  |             1.29 |
| CA/W/permissive/16            |          24 |   231.59 |     0    |     11.42 |          2.34 |       58.02 |             9    |
| CA/T/strict/0.25              |          24 |   296.23 |     5.1  |     25.58 |          2.07 |        3.58 |             0    |
| CA/T/strict/4                 |          24 |   296.23 |     5.1  |     25.58 |          2.07 |        3.58 |             0    |
| CA/T/strict/8                 |          24 |   299.96 |     8.79 |     26.04 |          2.04 |        3.51 |             0    |
| CA/T/strict/16                |          24 |   344.75 |    46.86 |     31.42 |          1.89 |        3.52 |             0    |
| CA/T/permissive/0.25          |          24 |   296.23 |     5.1  |     25.58 |          2.07 |        3.58 |             0    |
| CA/T/permissive/4             |          24 |   296.23 |     5.1  |     25.58 |          2.07 |        3.58 |             0    |
| CA/T/permissive/8             |          24 |   293.59 |     7.24 |     25.21 |          2.04 |        7.67 |             0.46 |
| CA/T/permissive/16            |          24 |   245.18 |     1.07 |     20.96 |          1.83 |       57.04 |             8.79 |

## Results: decomposition

| case                          |   completed |   effort |   rework |   reviews |   review_cost |   qa_repair |   open_questions |
|:------------------------------|------------:|---------:|---------:|----------:|--------------:|------------:|-----------------:|
| legacy/traditional            |          24 |   355.86 |     9.28 |      9.25 |         10.66 |        3.42 |                0 |
| legacy/cheap                  |          24 |   325.85 |     6.21 |     26.25 |          2.82 |        3.5  |                0 |
| legacy/effective              |          24 |   312.76 |     5.87 |      8.21 |          8.1  |        3.5  |                0 |
| legacy/CA                     |          24 |   296.23 |     5.1  |     25.58 |          2.07 |        3.58 |                0 |
| efficiency/traditional        |          24 |   360.99 |    10.16 |     11.92 |          8.57 |        3.5  |                0 |
| efficiency/cheap              |          24 |   325.32 |     6.7  |     49.67 |          1.47 |        3.42 |                0 |
| efficiency/effective          |          24 |   311.94 |     5.62 |      9.04 |          7.4  |        3.58 |                0 |
| efficiency/CA                 |          24 |   294.46 |     5.16 |     37.58 |          1.37 |        3.58 |                0 |
| net_value/traditional         |          24 |   354.38 |     8.19 |      9.21 |         10.64 |        3.42 |                0 |
| net_value/cheap               |          24 |   326.22 |     5.99 |     26.29 |          2.84 |        3.5  |                0 |
| net_value/effective           |          24 |   313.01 |     5.85 |      8.17 |          8.15 |        3.5  |                0 |
| net_value/CA                  |          24 |   296.35 |     5.13 |     25.62 |          2.07 |        3.58 |                0 |
| exposure/traditional          |          24 |   356.58 |     8.44 |      9.42 |         10.6  |        3.42 |                0 |
| exposure/cheap                |          24 |   330.12 |     6.35 |     28.33 |          2.76 |        3.5  |                0 |
| exposure/effective            |          24 |   316.59 |     5.86 |      8.71 |          8.06 |        3.5  |                0 |
| exposure/CA                   |          24 |   302.08 |     5.01 |     31.17 |          1.89 |        3.58 |                0 |
| resolution_first/traditional  |          24 |   360.99 |    10.16 |     11.92 |          8.57 |        3.5  |                0 |
| resolution_first/cheap        |          24 |   325.34 |     6.7  |     49.67 |          1.47 |        3.42 |                0 |
| resolution_first/effective    |          24 |   311.94 |     5.62 |      9.04 |          7.4  |        3.58 |                0 |
| resolution_first/CA           |          24 |   294.47 |     5.17 |     37.58 |          1.37 |        3.58 |                0 |
| consequence_first/traditional |          24 |   358.76 |     7.68 |      7.96 |         12.93 |        3.5  |                0 |
| consequence_first/cheap       |          24 |   336.67 |     6.16 |     21.33 |          3.99 |        3.5  |                0 |
| consequence_first/effective   |          24 |   313.23 |     5.47 |      7.29 |          9.27 |        3.5  |                0 |
| consequence_first/CA          |          24 |   300.29 |     4.9  |     22.67 |          2.52 |        3.58 |                0 |

## Results: forecast

| case                          |   completed |   width_50 |   error_50 |   coverage_50 |   width_100 |   error_100 |   coverage_100 |   width_150 |   error_150 |   coverage_150 |
|:------------------------------|------------:|-----------:|-----------:|--------------:|------------:|------------:|---------------:|------------:|------------:|---------------:|
| legacy/traditional            |          12 |     101.34 |      38.34 |          0.75 |       78.5  |       32.37 |           0.75 |       77.97 |       32.13 |           0.67 |
| legacy/CA                     |          12 |      49.61 |      14.57 |          0.75 |       34.3  |       15.78 |           0.75 |       30.91 |        9.36 |           0.75 |
| efficiency/traditional        |          12 |     117.48 |      35.55 |          0.75 |       89.54 |       32.19 |           0.75 |       74.59 |       31.49 |           0.75 |
| efficiency/CA                 |          12 |      50.33 |      16.02 |          0.75 |       35.13 |       15.83 |           0.75 |       35.86 |        9.7  |           0.75 |
| consequence_first/traditional |          12 |      95.57 |      33.28 |          0.83 |       74.56 |       26.36 |           0.75 |       75.43 |       16.14 |           0.75 |
| consequence_first/CA          |          12 |      51.44 |      17.8  |          0.67 |       36.82 |       12.05 |           0.83 |       33.52 |       11.49 |           0.58 |

## Results: regression

| case               |   completed |   effort |   rework |   reviews |   review_cost |   qa_repair |   open_questions |
|:-------------------|------------:|---------:|---------:|----------:|--------------:|------------:|-----------------:|
| size/50/waterfall  |          24 |    88.43 |     0.64 |      3.92 |          6.54 |        2.22 |                0 |
| size/50/agile      |          24 |    83.95 |     1.06 |      3.71 |          5.54 |        2.22 |                0 |
| size/50/balanced   |          24 |    82.28 |     2.11 |      3.21 |          5.51 |        2.22 |                0 |
| size/100/waterfall |          24 |   177.6  |     1.71 |      6.54 |          8.14 |        2.63 |                0 |
| size/100/agile     |          24 |   164.38 |     1.84 |      5.04 |          7.97 |        2.6  |                0 |
| size/100/balanced  |          24 |   159.2  |     3.4  |      4.62 |          7.25 |        2.68 |                0 |
| size/200/waterfall |          24 |   381.68 |     9.23 |     11.88 |         10.39 |        3.58 |                0 |
| size/200/agile     |          24 |   355.86 |     9.28 |      9.25 |         10.66 |        3.42 |                0 |
| size/200/balanced  |          24 |   327.64 |    11.81 |      6.08 |         11.31 |        3.42 |                0 |
| size/400/waterfall |          24 |   866.21 |    37.71 |     20.25 |         16.71 |        5.16 |                0 |
| size/400/agile     |          24 |   782.59 |    33.99 |     15.42 |         16.87 |        5.16 |                0 |
| size/400/balanced  |          24 |   710.75 |    45.63 |      8.12 |         22.26 |        5.16 |                0 |
| split/1            |          24 |   710.75 |    45.63 |      8.12 |         22.26 |        5.16 |                0 |
| split/2            |          24 |   652.55 |    28.93 |     12.08 |         11.2  |        5.14 |                0 |
| split/4            |          24 |   606.96 |     8.17 |     18.67 |          7.02 |        5.42 |                0 |
| split/8            |          24 |   625.23 |    19.22 |     25.33 |          5.27 |        7.12 |                0 |
| split/16           |          24 |   640.33 |     8.82 |     35.29 |          4.58 |       11.7  |                0 |
| effect/kB/0.5      |          24 |   603.27 |    13.02 |      7.88 |         11.59 |        3.55 |                0 |
| effect/kB/1        |          24 |   327.64 |    11.81 |      6.08 |         11.31 |        3.42 |                0 |
| effect/kB/2        |          24 |   209.47 |    14.36 |      6.38 |         11.26 |        3.35 |                0 |
| effect/kB/4        |          24 |   159.22 |    42.24 |      5.58 |         13.66 |        3.5  |                0 |
| effect/kD/0.5      |          24 |   418.82 |    21.6  |      6.71 |         22.19 |        3.42 |                0 |
| effect/kD/1        |          24 |   327.64 |    11.81 |      6.08 |         11.31 |        3.42 |                0 |
| effect/kD/2        |          24 |   298.92 |     8.77 |      5.46 |          7.94 |        3.42 |                0 |
| effect/kD/4        |          24 |   281.1  |     6.21 |      4.25 |          6.68 |        3.5  |                0 |
| effect/kR/0.5      |          24 |   344.05 |    12.59 |      6.25 |         11.25 |        3.42 |                0 |
| effect/kR/1        |          24 |   327.64 |    11.81 |      6.08 |         11.31 |        3.42 |                0 |
| effect/kR/2        |          24 |   320.37 |    11.98 |      6.08 |         11.26 |        3.5  |                0 |
| effect/kR/4        |          24 |   316.94 |    11.98 |      6.12 |         11.22 |        3.5  |                0 |

## Reproduction

`python ca_model_v13.py --test`

`python ca_study_v13.py --runs 24 --forecast-runs 12 --branches 16`

Standard library only for engine and harness. Raw and aggregate CSV files included.
