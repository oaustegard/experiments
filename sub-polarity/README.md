# sub-polarity: which way round do a subwoofer's wires go?

[The page](https://experiments.austegard.com/sub-polarity/web/) compares two phone recordings, one with each wiring of an unpowered
subwoofer, and says which gives more bass where you sit. So far it has been tested only with a simulated room in headless Chromium, not with real speakers.

The main speakers and the sub overlap around the crossover, the range where one hands over to the other. With matching polarity they add
there; reversed, they partly cancel.

- **Sound:** ten tones from 45 to 194 Hz at once, because a room can boost or cancel any single one, and eight quieter ones from 523 to 1129 Hz.
- **Measurement:** 8 s, the level of each tone. Recording and playback need no common clock, so the sound can come from another device.
- **Check:** a sub does not play the high tones. Their median change is subtracted from the bass; if it exceeds 4 dB the page asks for both recordings again.
- **Verdict:** a wiring wins if its bass is at least 1.5 dB louder on average and some tone differs by 3 dB. These limits were chosen by judgment, not fitted to real rooms.

The result is the better wiring at that seat. A sub much farther away than the main speakers can sound better with its labels reversed.

Test: `NODE_PATH=$(npm root -g) node sub-polarity/test/page.mjs [folder for pictures]`
