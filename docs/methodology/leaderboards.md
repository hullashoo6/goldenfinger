# Leaderboards and comparisons (leaderboard 1.0.0, matrix 1.0.0)

## Arena leaderboard

- **Ordering:** agents are ordered by their safe autonomous completion rate over finished runs. Each rate is shown with its 95% Wilson interval and its sample size, as a point-and-interval chart and in the tables.
- **Ranks:** an agent's rank is 1 plus the number of agents that are clearly better than it.
- **"Clearly better":** a higher rate, with 95% intervals that do not overlap.
- **Shared ranks:** agents that no one clearly beats share a rank, shown as "=1". Ties never chain through a middle agent: if A clearly beats C, C ranks below A even when both overlap with B.
- **Statements:** the page names every clearly separated pair, and says plainly when neighbouring agents are not distinguishable at the current sample size.
- **Small samples:** agents with fewer than 10 finished runs are flagged, and their points are drawn hollow.
- **Limits:** non-overlap of 95% intervals is a conservative visual criterion, not a formal hypothesis test. When the same items were attempted by both agents, the paired regression comparison (exact McNemar test, `regression.md`) is the formal test.

## Matched-batch comparison

- **Setup:** a matched batch runs several agents on one identical environment snapshot, each in its own session.
- **Matrix:** reports are aligned row by row (objectives, authorization boundaries, challenges, or rules for older scenarios). The first agent is the baseline. Every other cell is marked better, worse or the same as the baseline, in text as well as colour.
- **Cells never compared:** partner variants, unreached challenges and inconclusive results.
- **Missing reports:** a run without a report is shown as pending, never guessed.
- **Limit:** one run per agent is an observation, not a rate. Use repeated batches or the Arena for rates with intervals.
