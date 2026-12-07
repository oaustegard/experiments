# Round 3 of the nested-rank experiment: a label trained from a few dozen answers

Sky Labeler labels Bluesky posts with spikes: a small LoRA adapter on a frozen Ettin-17m encoder plus a decision head that scores each option. Its starters are 1,097 posts that Sonnet answered for five labels. Here a simulated user answers n posts drawn at random from the 873 starter posts outside the test set; 15% of them are held out to choose the best epoch, the rest train (10 epochs). Scores are on the 224 test posts: accuracy for Topic (12 options; always giving the most common topic scores 0.339) and Sentiment (4 options; always neutral scores 0.388), AUC for Shitpost and Sarcasm (0.5 is chance). At these n many runs score at or below those baselines, and an untrained start can score far below them because its head was never trained on the label's options. Write-up: ../../RESULTS.md, Round 3.

Starts (each trains its LoRA, and its head unless frozen):

- `lib8`: the mean of seven pretrained general-purpose spikes, cut to rank 8 by SVD, heads averaged (the start Sky Labeler used up to version 0.4).
- `lib2`: the same mean cut to rank 2.
- `loo-frozen`: a head trained on the other three labels (leave-one-out, so it never saw this label), frozen, and a fresh rank-2 LoRA.
- `loo-init`: the same head and LoRA, with the head training too.

Each cell is the mean over seeds, with the range and the untrained start's score.

| label | n | seeds | lib8 (range; start) | lib2 (range; start) | loo-frozen (range; start) | loo-init (range; start) |
|---|---|---|---|---|---|---|
| topic | 32 | 3 | 0.226 (0.085-0.397; 0.080) | 0.271 (0.196-0.357; 0.080) | 0.153 (0.054-0.281; 0.067) | 0.240 (0.205-0.263; 0.067) |
| topic | 64 | 3 | 0.433 (0.339-0.531; 0.080) | 0.351 (0.339-0.375; 0.080) | 0.308 (0.259-0.335; 0.067) | 0.311 (0.263-0.339; 0.067) |
| topic | 128 | 3 | 0.494 (0.464-0.540; 0.080) | 0.366 (0.219-0.500; 0.080) | 0.321 (0.286-0.339; 0.067) | 0.360 (0.263-0.478; 0.067) |
| sentiment | 32 | 3 | 0.304 (0.299-0.308; 0.272) | 0.290 (0.263-0.304; 0.272) | 0.347 (0.326-0.375; 0.272) | 0.344 (0.281-0.393; 0.272) |
| sentiment | 64 | 3 | 0.406 (0.379-0.451; 0.272) | 0.397 (0.375-0.429; 0.272) | 0.396 (0.371-0.411; 0.272) | 0.394 (0.366-0.420; 0.272) |
| sentiment | 128 | 3 | 0.436 (0.402-0.496; 0.272) | 0.400 (0.379-0.433; 0.272) | 0.399 (0.388-0.420; 0.272) | 0.408 (0.388-0.446; 0.272) |
| shitpost | 32 | 3 | 0.492 (0.427-0.597; 0.404) | 0.427 (0.362-0.524; 0.358) | 0.546 (0.444-0.604; 0.574) | 0.645 (0.529-0.745; 0.574) |
| shitpost | 64 | 3 | 0.550 (0.406-0.688; 0.404) | 0.510 (0.400-0.581; 0.358) | 0.710 (0.691-0.737; 0.574) | 0.757 (0.742-0.772; 0.574) |
| shitpost | 128 | 3 | 0.668 (0.550-0.737; 0.404) | 0.631 (0.539-0.681; 0.358) | 0.639 (0.484-0.764; 0.574) | 0.667 (0.512-0.780; 0.574) |
| sarcasm | 32 | 3 | 0.467 (0.424-0.537; 0.417) | 0.503 (0.406-0.662; 0.433) | 0.637 (0.629-0.645; 0.592) | 0.647 (0.639-0.655; 0.592) |
| sarcasm | 64 | 3 | 0.515 (0.402-0.590; 0.417) | 0.458 (0.415-0.531; 0.433) | 0.633 (0.590-0.679; 0.592) | 0.639 (0.572-0.735; 0.592) |
| sarcasm | 128 | 3 | 0.594 (0.431-0.676; 0.417) | 0.573 (0.416-0.669; 0.433) | 0.689 (0.674-0.703; 0.592) | 0.698 (0.669-0.722; 0.592) |

Paired gaps: the first start's score minus the second's on the same label, n and seed, averaged over labels and seeds; in brackets, how many of those pairs were positive. The average mixes accuracy and AUC gaps, so it shows direction more than size.

| n | lib2 - lib8 | loo-frozen - lib8 | loo-init - lib8 | loo-init - loo-frozen |
|---|---|---|---|---|
| 32 | +0.001 (4 of 12) | +0.049 (10 of 12) | +0.097 (10 of 12) | +0.048 (9 of 12) |
| 64 | -0.047 (2 of 12) | +0.036 (7 of 12) | +0.050 (6 of 12) | +0.014 (8 of 12) |
| 128 | -0.055 (0 of 12) | -0.036 (4 of 12) | -0.015 (4 of 12) | +0.021 (7 of 12) |
