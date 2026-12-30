# Confidence decay: rationale and evidence

Confidence is the modeled likelihood of achieving the intended outcome, not a stock of facts remembered by employees. The confidence gap grows as earlier evidence becomes less reliable. That does not establish that new uncertainty exists. Detection restores confidence and may discover alignment needs; resolution addresses discovered needs.

## Sources considered

- Organizational forgetting: people lose familiarity with details, decisions and rationale even without personnel changes.
- Personnel turnover: departing people take experience and context with them; new participants may lack it.
- External change: customer needs, markets, competition, regulation and technological conditions can invalidate plans and existing implementation.
- Internal communication failure: participants misunderstand, fail to receive, or act on different versions of a decision. A misunderstanding already present at initialization is not itself a new decay event; its persistence or later divergence can undermine confidence.
- Internal organizational change: priorities, interfaces, policies and dependencies change independently of the team.
- Technology and dependency evolution: a previously validated implementation may no longer be appropriate, secure or compatible without any edits to its own code.
- Uncommunicated learning and local decisions: discoveries or decisions in one part of an organization can invalidate assumptions elsewhere.

These mechanisms are overlapping explanations of confidence decay, not separately calibrated rates to add together or proposed new model parameters. Newly discovering an old problem must not be counted as a new environmental event merely because it has become visible.

## Research

- C. Lanier Benkard (2000), *Learning and Forgetting: The Dynamics of Aircraft Production*, American Economic Review 90(4), 1034–1054. [Working paper](https://www.nber.org/papers/w7127). His related [dynamic industry model](https://www.nber.org/system/files/working_papers/w7710/w7710.pdf) reports the earlier estimate of monthly experience retention at 0.960 (standard error 0.003), corresponding to annual retention of 0.613. This is approximately 39% annual depreciation of accumulated manufacturing experience, inferred from production costs, not a measured loss of 40% of all organizational knowledge or software confidence.
- Darr, Argote and Epple (1995), *The Acquisition, Transfer, and Depreciation of Knowledge in Service Organizations: Productivity in Franchises*, Management Science 41(11), 1750–1762. [Abstract](https://ideas.repec.org/a/inm/ormnsc/v41y1995i11p1750-1762.html). A study of 36 pizza stores supports the existence of organizational learning and depreciation outside manufacturing.
- Pee et al. (2008), *Turnover in Information Systems Development Projects — Managing Forgetting*. [Study](https://aisel.aisnet.org/pacis2008/72/). A survey of 151 project teams links turnover to poorer project performance through the lens of organizational forgetting.
- Kulk and Verhoef (2008), *Quantifying Requirements Volatility Effects*, Science of Computer Programming 72(3), 136–175. [DOI](https://doi.org/10.1016/j.scico.2008.04.003). Across 84 IT projects, over 21% of successful projects exceeded 5% monthly requirements volatility. Requirements growth/change is not equivalent to loss of confidence.
- *Analysis of requirements volatility during software development life cycle* (2004). [IEEE](https://ieeexplore.ieee.org/abstract/document/1290455). Identifies customer or market change, evolving developer understanding and organizational policy as drivers of changes.
- Curtis, Krasner and Iscoe (1988), *A Field Study of the Software Design Process for Large Systems*. [DOI](https://doi.org/10.1145/50087.50089). Interviews across 17 large projects identified dispersed domain expertise, conflicting/evolving requirements and communication failures as major problems.
- *Requirements Are Slipping Through the Gaps — A Case Study on Causes & Effects of Communication Gaps in Large-Scale Software Development*. [Full text](https://bth.diva-portal.org/smash/get/diva2%3A1450186/FULLTEXT01.pdf). Identifies communication gaps and nine categories of consequences, including quality and wasted effort.
- Decan et al. (2018), *On the Evolution of Technical Lag in the npm Package Dependency Network*. [Paper](https://arxiv.org/abs/1806.01545). Studies dependency evolution across over 1.4 million releases and 120,000 packages. [Related vulnerability study](https://decan.lexpage.net/files/MSR-2018.pdf) demonstrates another mechanism for evidence about existing code to become outdated.

## Baseline interpretation and limitations

The baseline environmental decay constant is 0.025 per working day. In the current implementation, effective daily confidence-deficit addition is 0.025 × team size / 10, divided evenly between what/how within each existing or future pair when enabled. Time is integrated in 15-minute intervals; each is 1/32 working day. At ten people, absent restoration, each exposed pair retains exp(-0.025 × elapsed working days) of its starting confidence. Twenty working days retain 60.65%, forty retain 36.79%, and approximately 27.73 working days halve confidence. This is relative confidence loss, not knowledge forgotten or newly created uncertainty.

Benkard's annual estimate, naively converted to 250 workdays, is about 0.00196 per day, over an order of magnitude below the baseline. The measures are not interchangeable: the evidence supports a mechanism, not the aggregate confidence decay rate. Other cited studies do not measure an equivalent aggregate hazard. There is no established empirical derivation of 0.025 in the retrieved project history; an early experimental split into 0.015 external and 0.001/person internal preserved the baseline and was explicitly illustrative, not calibrated. The model subsequently retained one constant.

Protect the baseline: changing the fundamental constant is a last resort, not normal calibration. Do not introduce an arbitrary multiplier merely to make release attainable. Explicit environmental sensitivity experiments are separate. Investigate exposure, detection effectiveness, duration and organizational assumptions first. Changes in exposure alter the effect of the constant on the confidence gap, never the environmental decay itself. The theoretical stall boundary is informative; inability to reach a release target need not be a defect. A future calibration could use repeated measurements of confidence against comparable outcomes after known elapsed intervals, accounting for detection and actual changes. No new rate is inferred from the studies above.
