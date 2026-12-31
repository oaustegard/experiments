# sub-polarity: which way round do a subwoofer's wires go?

[The page](https://experiments.austegard.com/sub-polarity/web/) compares two phone recordings, one with each wiring of an unpowered
subwoofer (one driven by an amp through two bare wires), and says which gives more bass where you sit. The main speakers play too. So far it has been tested only with a simulated room in headless Chromium, not with real speakers.

The main speakers and the sub overlap around the crossover, the range where one hands over to the other. With matching polarity they add
there; reversed, they partly cancel.

- **Sound:** ten tones from 45 to 194 Hz at once, because a room can boost or cancel any single one, and eight quieter ones from 523 to 1129 Hz.
- **Measurement:** 8 s, the level of each tone. The sound can come from the recording phone or from another device.
- **Check:** a sub does not play the high tones. Their median change is subtracted from the bass, to correct for a small change in volume between recordings; if it exceeds 4 dB the page asks for both recordings again.
- **Verdict:** a wiring wins if its bass is at least 1.5 dB louder on average and some tone differs by at least 3 dB. Otherwise the page says there is no real difference or that it is too close to call. These limits were chosen by judgment, not fitted to real rooms.

The result is the better wiring at that seat. A sub much farther away than the main speakers can give more bass wired against its + and − markings.

Test, which needs Playwright: `NODE_PATH=$(npm root -g) node sub-polarity/test/page.mjs [folder for pictures]`
