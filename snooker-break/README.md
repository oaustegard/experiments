# snooker-break

Does Shaun Murphy's third-red break leave the opponent less than the traditional break off the end red? This directory has the study behind the [Snooker Break Simulator](https://austegard.com/fun-and-games/snooker-break.html), which plays both breaks thousands of times in the browser. The answer and its limits are in [RESULTS.md](RESULTS.md).

| Path | Contents |
|---|---|
| `RESULTS.md` | The answer, the findings and the method |
| `study/` | The searches, the 100,000-break study, the sensitivity test and the physics checks |
| `study/results/` | Their output, including the runs on a Mac's GPU |
| `snooker-break.html` | A redirect to the page, which moved to austegard.com |

The physics engine is part of the page and lives in [oaustegard.github.io](https://github.com/oaustegard/oaustegard.github.io/tree/main/fun-and-games/snooker-break). The scripts import it from a checkout of that repository beside this one, or from the path in `SITE`.
