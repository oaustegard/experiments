# Circular differences: checking the paper, and testing its ordering as a fatigue load sequence

The preprint [*One circular order for every finite difference*](https://rxiv.mino.mobi/funferall.bsky.social/circular-differences/v1/) (@funferall.bsky.social, 2026-12-13) places a fixed set of numbers around a circle. Take the differences between neighbours, a₂−a₁, a₃−a₂, and so on, wrapping around at the end. Repeat that r times to get the r-th differences: r = 1 is slope, r = 2 curvature, r = 3 the change in curvature.

The paper proves that one ordering makes these differences as large as possible for every r at once. Specifically, for every k and every r, the sum of the k largest absolute r-th differences is maximal. Hence every ℓᵖ norm of them is maximal, and so is any convex, nondecreasing cost of their sizes.

The ordering is Supnick's tour, named after F. Supnick (1957), who found it for first differences. Rank the values from 1 (largest) to n (smallest). The largest and smallest sit next to each other, and the order zig-zags inward from both ends until it meets at the median. For n = 9 the ranks read 1, 9, 2, 7, 4, 5, 6, 3, 8. The paper also counts exactly how many orderings tie for the maximum.

This experiment asks two questions:
1. Do the paper's claims hold?
2. Is the tour a worst-case load sequence for materials testing? Oskar asked this as the obvious practical reading: if the levels of a stress or temperature profile are fixed, does the tour give the most damaging order for them?

## Answer

**The paper holds up.** No counterexample to the main theorem appears in any arrangement of n = 3..11 values (3.6M per value set at n = 11), for difference orders 1..12. <!-- @evidence[[results/run5.txt#L1]] --> Its counts of tied maximizers match brute force. A proof review by Fable, a second Claude model, found no false statement (`FABLE_REVIEW.md`).

**As a fatigue load sequence, the tour is not the worst case.** A crack grows under a repeated block of nine stress levels (20–200 MPa) in each of the 40,320 orders; life is blocks until it grows from 1 to 20 mm, so shorter is more damaging. With no load-interaction effects the tour fails after 746 blocks, against 690 for the most damaging order. <!-- @evidence[[results/crack_linear9.json#/by_p/0.0/tour]] --> When an overload is allowed to slow later growth (Wheeler retardation, exponent p = 3), the tour fails at 1,051 blocks, 1.215 times the shortest life. <!-- @evidence[[results/crack_linear9.json#/by_p/3.0/tour_over_min]] -->

The most damaging order climbs from the minimum through a middle level to the maximum, then zig-zags inward: 20, 110, 200, 42.5, 177.5, 65, 155, 87.5, 132.5 MPa.

The tour's guarantee covers damage driven by step size, such as thermal-shock stress, which tracks the rate of temperature change (not tested here). It does not cover crack growth, which depends on how load swings nest. A calibrated closure model could rank orders differently.

## Findings

1. The main theorem (Theorem 1) has no counterexample in any arrangement for n = 3..11 and difference orders 1..12. Value sets were distinct, cubic-spaced, and with repeats. The n = 11 case covers 3.6M arrangements per set (`run1.py`, `run5.py`). <!-- @evidence[[results/run1.txt#L33]] -->
2. The paper's exact counts of tied maximizers (Theorem 4) match brute force on every distinct-value set tested. These include its n = 9 table, its n = 11 count of 10,368 for curvature, and five constructed lists out to difference order 22 (`run2.py`, `run5.py`). <!-- @evidence[[results/run2.txt#L2]] -->
3. Every other numbered result agrees with brute force or exact arithmetic. That covers the minimum-curvature tour, uniqueness under strictly convex costs, and the closed-form maximum (`run2.py`, `run3.py`, `run4.py`). <!-- @evidence[[results/run3.txt#L10]] -->
4. Shorter life means a more damaging order. Under cycle-by-cycle crack growth the tour is never the shortest-life order. It lives 1.029 to 1.285 times as long as the shortest-life order (`crack.py`, `results/crack_*.json`): <!-- @evidence[[results/crack_random8.json#/by_p/3.0/tour_over_min]] -->

   | level set (MPa) | retardation p | tour | tour reversed | shortest | tour's rank of all orders |
   |---|---|---|---|---|---|
   | 20–200, nine evenly spaced | 0 | 746 | 717 | 690 | 2,449 / 40,320 |
   | | 3 | 1,051 | 912 | 865 | 11,273 / 40,320 |
   | 10, 35, 48, 96, 120, 121, 170, 200 | 0 | 701 | 675 | 647 | 675 / 5,040 |
   | | 3 | 1,028 | 826 | 800 | 1,964 / 5,040 |
   | 0, 15, 33, 70, 104, 140, 151, 188, 200 | 0 | 427 | 432 | 415 | 649 / 40,320 |
   | | 3 | 550 | 557 | 516 | 4,105 / 40,320 |

   Lives are in blocks to failure. "Tour reversed" is the same circle read the other way. It can differ from the tour because each rising excursion of load counts as one cycle, and reversing the circle changes which swings are rising.
5. The reason is how each order splits its big swings. Counting a cycle as a valley followed by the next peak, the shortest-life order's swings are 180, 135, 90 and 45 MPa: the largest minus the smallest, the second largest minus the second smallest, and so on. The tour splits those same extremes across neighbours, so its swings are 157.5, 67.5, 67.5 and 157.5 MPa. Paris-law growth rises with the cube of the swing, so the nested set does more damage (`crack.py`, nine evenly spaced levels).
6. Under rainflow counting with Miner's rule, the standard order-blind damage estimate, the tour does reach the maximum damage. 48 of 5,040 orders at n = 8 and 384 of 40,320 at n = 9 reach it too (`rain.py`). <!-- @evidence[[results/rain.txt#L3]] --> Rainflow re-pairs the tour's split swings into the full nested cycles, so it cannot tell the tour from the shortest-life order.
7. Orders that rainflow scores identically differ widely in crack-growth life. Across the 384 tied orders at n = 9, life runs from 690 to 1,103 blocks with p = 0 and from 865 to 2,448 with p = 3 (`results/crack_linear9.json`). <!-- @evidence[[results/crack_linear9.json#/by_p/3.0/ties_max]] --> The p = 0 spread comes only from the cycle-counting convention. The larger spread at p = 3 adds the retardation effect.

## Method

**Paper checks** (`check.py`, `run1.py`–`run5.py`; written without the authors' replication code). Every arrangement is enumerated with the smallest value fixed in first place. This lists each arrangement once up to rotation, while an arrangement and its mirror image count as two. The r-th differences come from repeated cyclic differencing in exact integers. S_k, the sum of the k largest absolute values, is compared with the tour's for every k. Tie counts are compared with the paper's formula (5). The closed-form maximum (the paper's Theorem 10, a sine sum) is evaluated at 80 digits against the paper's integer recurrence for odd n ≤ 31 and orders ≤ 100. Bounds that cannot be enumerated in full were tested by exhaustive search over small integer value sets: 667,716 asymmetric lists for Theorem 9. `fable/` holds the referee's scripts, and `FABLE_REVIEW.md` its report.

**Load-sequence test** (`rain.py`, `crack.py`).
- **Load history.** Each order of the levels is one block, repeated until failure. Stress is in MPa.
- **Crack growth.** The Paris law gives growth per cycle da/dN = C·ΔKᵐ, with ΔK in MPa√m, a in metres, C = 1e-9 and m = 3. The crack is an edge crack, ΔK = (peak − valley)·1.12·√(πa), grown from a₀ = 1 mm to a_c = 20 mm.
- **Cycles.** Each valley-to-next-peak excursion is one cycle.
- **Retardation.** Wheeler's model: a large peak leaves a plastic zone ahead of the crack. The size of that zone is r = (K_max/σ_y)²/(2π), with yield stress σ_y = 350 MPa. While a later cycle's zone lies inside the edge of the furthest-reaching earlier zone, a_OL + r_OL, that cycle's growth is multiplied by (r/(a_OL + r_OL − a))ᵖ. The cases run are p = 0 (no retardation), 0.5, 1.5 and 3.
- **Rainflow and Miner.** The three-point rainflow method is applied to the periodic sequence, started at its maximum, and damage is Σ rangeᵇ for b = 3 and b = 6.
- **Level sets.** Nine evenly spaced levels and two hand-picked irregular sets (listed in the table).

C is set high so that a run takes hundreds of blocks rather than tens of thousands. That changes how fast the crack moves through a plastic zone, so a realistic C could change the p > 0 ranks; this was not checked.

To rerun: `python3 run1.py` … `run5.py`, `python3 rain.py`, `python3 crack.py <levels comma-separated> <name>`. Python 3 with numpy and mpmath is needed. Each check takes under a minute; each nine-level crack run takes about 4 minutes on one CPU.

**Limits.** Only one crack model was tested, with uncalibrated Wheeler exponents and no crack closure, threshold or stress-ratio effect. Every step has equal duration and there are no dwells. A [1973 NASA study](https://ntrs.nasa.gov/api/citations/19730012186/downloads/19730012186.pdf) found that delay models like Wheeler's predict ordered spectra poorly. The ranking at p > 0 is therefore indicative only.

## Log

### 2026-12-13: verifying the preprint

Oskar asked whether Opus and Fable, two Claude models, could verify the paper. Opus wrote the independent brute force. Fable reviewed the proofs in a separate context without reading the authors' code, and judged every result correct; the gaps it filled were exposition only. Its review also found that eq. (14) holds from q = m−1, one order earlier than stated.

Novelty for r ≥ 2 was not established. Four searches found only first-order results. The literature to check next is quadratic assignment with anti-Monge and Toeplitz matrices (Burkard, Çela, Rote and Woeginger, 1998).

### 2026-12-13: the tour as a materials-test load sequence

Oskar asked whether the tour could be used for synthetic materials testing. The expectation was that the tour would tie for worst under rainflow counting with Miner's rule, and that load-interaction effects might move it. The rainflow tie was confirmed. The crack-growth runs showed that the tour is not the worst order even without retardation, because counting cycles valley to peak already separates orders that rainflow merges.

Two web searches looked for prior work: one on the effect of block order on fatigue crack growth, one on ordering in thermal-cycling profiles. They found studies of ramp rate, dwell time and high-low block sequences, but none that optimizes the order of a fixed set of levels.
