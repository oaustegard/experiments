# Bike Fit: a rider's position from a phone camera

A bike fitter films a rider on a trainer, marks the joints and reads the angles: how straight the leg gets at the bottom of the stroke, how far the knee folds at the top, how low the back is. Oskar Austegard, whose site this is, asked on 2026-12-29 for an app that does this with the camera of a phone, and sent two frames from a professional fit, before and after, as the example to follow.

The [page](https://experiments.austegard.com/bike-fit/web/) records 12 seconds of pedalling, finds the joints in every frame inside the browser, and shows the angles beside published ranges. It keeps each fit on the device and lays two of them side by side. The [example](https://experiments.austegard.com/bike-fit/web/#/compare/example-before/example-after) shows a drawn rider before and after the saddle went up by 40 mm. The question for this write-up is how far the numbers can be trusted.

## Answer

Trust a change in knee angle between two recordings once it is more than about 2°. A single angle is only an estimate.

Eight videos of a drawn rider, filmed exactly from the side, gave known angles to test against. The knee at the bottom of the stroke (180° would be a straight leg) read 4.9 to 6.6° too large. <!-- @evidence[[results/accuracy.json#square.kneeMax.least]] --> <!-- @evidence[[results/accuracy.json#square.kneeMax.most]] -->
The error hardly changed, so most of it cancels in a comparison. Raising the saddle by 40 mm opened the knee by 13.6°, and the page measured 14.5°. <!-- @evidence[[results/accuracy.json#change.low_to_good.truth]] --> <!-- @evidence[[results/accuracy.json#change.low_to_good.measured]] --> One video read twice, uploaded and then filmed through a simulated camera, gave 145.2° and 147.0°.

The camera has to stand in the same place both times. Filming the same rider from 15° off the side changed the knee angle by up to 3.7°. <!-- @evidence[[results/accuracy.json#turned.right15]] -->

The error on real people is unknown. On the two frames from the professional fit, the page read the knee 3.4° and 4.2° less open than the fitting software, whose drawing was already on the picture. On real riders the error may even have the opposite sign. A test on real riders with markers or a goniometer (a protractor for joints) could change this answer. The page has not yet run on a phone.

## Findings

1. **Angles.** On the drawn rider the back read 4 to 5° too upright, the hip at the top of the stroke 7 to 10° too open, the elbow 4 to 10° too straight and the arm-to-body angle 15 to 17° too small (`results/accuracy.json`). The page therefore calls a value out of range only when it is further out than these errors: 5° below or 7° above the range for the knee, 5° and 10° for the hip, 7° and 10° for the elbow, 5° either way for the back. The price is that a real fault smaller than that is shown only as near the range. The arm-to-body angle has no range at all. Part of the error may come from the drawn body, whose hip and shoulder joints may not sit where a model trained on people expects them.
2. **Changes.** Between two recordings the errors shrink to at most 0.9° for the knee, <!-- @evidence[[results/accuracy.json#change_error.kneeMax]] --> 0.3° for the back, <!-- @evidence[[results/accuracy.json#change_error.torso]] --> 2.1° for the hip <!-- @evidence[[results/accuracy.json#change_error.hipMin]] --> and 3.3° for the elbow. <!-- @evidence[[results/accuracy.json#change_error.elbow]] --> These come from three changes of position, all on the same drawn body.
3. **Joint finder.** RTMPose-m, an open model from OpenMMLab, never confused the left and right leg on the five videos it was compared on. Google's MediaPipe, used in the earlier page [X-ray Glasses](../xray-glasses/RESULTS.md), gave the near leg's joints to the far leg in 8 to 26% of frames in its smallest version <!-- @evidence[[results/models.json#mediapipe_lite.legs_swapped_percent.least]] --> <!-- @evidence[[results/models.json#mediapipe_lite.legs_swapped_percent.most]] --> and in up to 0.6% in its largest (`results/models.json`). <!-- @evidence[[results/models.json#mediapipe_heavy.legs_swapped_percent.most]] -->
4. **Jitter.** From frame to frame, RTMPose-m's knee error varied by 1.3 to 1.5° (standard deviation), <!-- @evidence[[results/models.json#rtmpose_m.knee_error_sd.least]] --> <!-- @evidence[[results/models.json#rtmpose_m.knee_error_sd.most]] --> against 4.1 to 5.4° for the largest MediaPipe model. <!-- @evidence[[results/models.json#mediapipe_heavy.knee_error_sd.least]] --> <!-- @evidence[[results/models.json#mediapipe_heavy.knee_error_sd.most]] -->
5. **Estimate for a saddle not yet moved.** The page has a slider that shows what a different saddle height would do to the knee. For a saddle 40 mm lower, the estimate was within 0.9° of what the page read from a video at that height. For one 25 mm higher it overshot by 4.2°, on a change of about 11° (`results/accuracy.json`). The estimate keeps the foot at the same angle, and a real rider also points or drops the toes.
6. **Front view.** The page can also film from the front and measure how far each knee moves sideways. In the one test video both knees moved 21.5 mm. <!-- @evidence[[results/accuracy.json#clips.front.travelR.truth]] --> The page was 0.1 mm off for the left knee and read 7 mm too much for the right. <!-- @evidence[[results/accuracy.json#clips.front.travelR.error]] -->
7. **Camera angle.** An estimate of how far the camera stands from square, made from the circles that the two pedals draw, was not usable: two videos of what looks like the same real scene gave −10° and +12°. The page asks for the same camera position instead, and can show the last fit as a transparent overlay to line up with.

## Method

**Joints.** RTMPose-m finds 26 joints in a picture of 256×192 pixels (the "body7" weights, Apache-2.0). It runs in the browser on the graphics chip through [webgpu-kit](https://github.com/oaustegard/webgpu-kit), or on the processor through ONNX Runtime where the browser has no WebGPU. The weights are stored as 16-bit floats, 27.9 MB. There is no person detector: the first look takes the whole frame, and each next one the box around the joints just found. `web/js/pose.js`.

**Angles.** `web/js/fit.js` repairs exchanged legs, takes the crank angle from the path of the near foot, uses the longest stretch of steady pedalling, and fits every joint as a smooth function of the crank angle over all turns. The angles are read from that average stroke, so that one blurred frame cannot set the maximum. The crank is also the ruler for millimetres: its length is known and its circle is in the picture. The pedal axle is assumed to be 70% of the way from heel to big toe.

**Ranges.** Two papers supply them: the reference values of the Retül motion capture system in table 2 of [a study of mountain bikers](https://doi.org/10.1136/bmjsem-2021-001096), and table 2 of [Holliday and Swart's review of road bike fitting](https://doi.org/10.1016/j.smhs.2021.02.007). Both were read through PubMed. The knee and pedal ranges come from the first and are applied to every kind of bike.

**Test videos.** `test/rig/` draws a pedalling cyclist, with a body from the earlier page [rider-bodies](../rider-bodies/RESULTS.md), at 88 rpm for 6 seconds, and writes down the true position of every joint. There are eleven clips: eight from the side with different saddle heights, backs, bodies, clothes and picture shapes, two with the camera turned by 15°, and one from the front. Five of the eight were used to compare the joint finders. `test/fixtures/tracks.json.gz` contains the joints found in the clips and the true angles. `node --test test/fit.test.mjs` checks the analysis against them, and `node test/accuracy.mjs` writes `results/accuracy.json`.

**The page.** `node test/stall.cjs once` checks that a model download that stops half way is started again. `node test/e2e.cjs camera good` plays a clip as a fake camera in Chromium. The page finds the rider, notices the pedalling, records, measures and saves by itself. The knee at the bottom of the stroke read 145.2° when the clip was uploaded and 147.0° when it was recorded from the fake camera. Four short videos of real riders, found in other people's public repositories and not published here, also went through the analysis. A fifth, of a rider on rollers filmed with a hand-held camera, was refused for lack of steady pedalling.

## Log

### 2026-12-29: first version

Asked for: a bike fit app that uses a device camera to record posture, with a model like the one in X-ray Glasses, and a before and after pair as the example.

Compared the joint finders on the two frames of the professional fit. The fitting software's own drawing gives a knee of 150.0° before and 145.4° after. The drawing is on the picture that the models saw, which may have helped them.

| model | before | after | change |
|---|---|---|---|
| fitting software | 150.0° | 145.4° | −4.6° |
| RTMPose-m, 256×192, in the page | 146.6° | 141.2° | −5.4° |
| the same model, run in Python | 148.2° | 142.7° | −5.5° |
| RTMPose-m, 384×288 | 144.7° | 140.3° | −4.4° |
| RTMPose-s | 156.3° | 146.7° | −9.6° |
| MediaPipe lite | 146.5° | 142.8° | −3.7° |
| MediaPipe full | 154.5° | 150.6° | −3.9° |
| MediaPipe heavy | 145.7° | 143.4° | −2.3° |

The page and the Python run cut the rider out of the frame in slightly different ways, which moved the knee angle by 1.5°.

On the first frame, MediaPipe placed the shoulder 32 to 41 pixels from where the fitting software drew it, and RTMPose 9 to 16 (picture 920 pixels wide).

WebGPU (in Chromium's software renderer) and ONNX Runtime gave the same joints to two decimals for the same frame. Speed on a real graphics chip was not measured. On four processor cores without WebGPU a frame took about 0.19 s. The page plays the recording back slowly enough for the model to keep up, so analysing 12 seconds took up to 80 s there. The analysis stops early once it has seen ten steady turns of the crank.

A first reader of this page noticed that the errors in the hip and arm-to-body angles were larger than the margin the page allowed around its ranges. The margins were widened, the arm-to-body angle lost its range, and a test now checks on the drawn riders that a good angle is not called a fault. Larger errors on real riders would still get through.
