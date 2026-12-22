# What was fixed before the measured speeds were opened

Written 2026-12-22, before anyone in this session read `data/measured_SEALED.json` (sha256 `4f1cfd220f40442f38785cbd712f3ea25c962cf6fda5c384707e7188ab32cebb`),
which a separate agent filled from Alerstam et al. 2007. Simulator: `web/sim.js`, sha256 `d341e0881d10c9505a97ae412fcbb52c34f0b2b89e15e8763ef3e90302f7f010`.

**Not blind.** I had already seen 3.9 Hz quoted for crows and ravens in a web search, and I half remember a raven
airspeed near 14 m/s from training. The raven alone therefore tests little. The other 26 species are the test.

**Known already, from work on the raven body before the freeze.** Runs settle at 14 to 15 m/s. With the wingbeat
locked, the cheapest flight costs about the same from 2.5 to 8 Hz, so energy barely chooses a wingbeat, and an
early "it found 4 Hz" came from a search range centred on 4.5 Hz.

**Coefficients.** Taken from the literature or from the defaults of the AFPT flight-performance package (friction
2.66/sqrt(Re), lift-dependent profile drag 0.03, body drag 0.2 on published frontal areas), induced factor 1.2. None
was adjusted against a bird's measured flight.

**Protocol.** `run/species.mjs`: 27 species, 6 seeds, 32 birds a generation, 160 generations, the same limits in hertz
for all. A species' answer is the speed of its cheapest run. `run/profile.mjs`: siskin, raven and mute swan with the
wingbeat locked over a grid, 4 seeds.

**Measures.** (1) Median absolute error of speed, in percent. (2) Slope of log speed on log mass, learned against
measured. (3) The same error for two rivals that are fitted to the measured speeds, which the learner is not: one
constant speed for every bird, and k*sqrt(m g / rho S) with k fitted. (4) Whether the wingbeat from Pennycuick's 1996
regression on 47 species lies in the band that costs within 5% of the cheapest.

**Predictions.** The raven comes within 15%. The median error is 10 to 20%. The learned slope is steeper than the
measured one, because Alerstam et al. report that speed rises with size less than aerodynamic theory says: small birds
fly faster than the learner and swans slower. The fitted k*sqrt(m g / rho S) beats the learner. Pennycuick's wingbeat
lies inside the cheap band for all three birds, and the band is wide.
