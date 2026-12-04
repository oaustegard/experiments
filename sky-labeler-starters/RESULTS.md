# Sky Labeler starters

Starter spikes for the five labels Sky Labeler (the Chrome extension in `oaustegard/browser-extensions`, `sky-labeler/`) comes with: Sentiment, Sarcasm, Shitpost, Topic and Rage bait. Each starter is a label file in the extension's export format, so it can be imported by hand. It holds Sonnet's answers on about 1,100 Bluesky posts and a rank-8 LoRA spike trained on those answers. From 0.4.0 the extension loads the starters on a fresh install, and on an existing install its Starter button adds them to a label. Both read `out/starters.json`, which is served at https://austegard.com/experiments/sky-labeler-starters/out/.

Oskar asked: "can you run a training run that I can import into my local extension to get things kickstarted? Could/should we make that part of the extension?"

## Method

1. `run/collect.py` collected 1,098 English posts. 544 came from a sample of the live firehose (Jetstream, about one post in ten). The other 554 came from 17 public topical feeds, so each topic has examples: science, news, economics, business, tech, AI, sports, F1, UK politics, film, books, cooking and others. It skipped posts from accounts that hide from logged-out visitors (`!no-unauthenticated`). Each post becomes the text the extension's model reads, by the rules of `stateOf` in core.js.
2. `run/label.py` labelled them with Sonnet through `claude -p`, using the extension's own wording for each label (`data/templates.json`, copied from core.js `TEMPLATES`). It sent 25 posts a call and 6 calls at a time. 1,097 posts got valid answers to all five labels, for $1.28.
3. `run/train.py` trained one spike per label in PyTorch on 4 CPU cores, about 3 minutes a label (6 for Topic). The base was stock Ettin-17m, fake-quantized the way the extension ships it (base31: int8 codes in ±31 per output column and a 4-bit token table). The prompt is the extension's, token for token. Posts were split by a hash of their URI: 70% train, 10% validation, 20% test (224 posts). The best epoch was chosen by validation KL. Test accuracy was measured through adapter-library's LoraRef, which runs the packed spike on the shipped base31 weights as the browser engine does. Its logits are within 0.0013 of PyTorch's.
4. `run/import_check.mjs` imports each file into the extension in headless Chromium and checks that the spike scores posts there.

For Topic, a post can have several topics. Sonnet gave 709 of the 1,097 posts more than one topic (1.85 on average), and those posts train as an even split between their topics. A Topic answer counts as right when the spike's top topic is one of Sonnet's.

## Results

Accuracy is agreement with Sonnet on the 224 test posts. The baseline always gives the most common answer.

| Label | Test accuracy | Baseline | Notes |
|---|---|---|---|
| Topic | **0.705** | 0.339 (news) | Learns the label |
| Sentiment | **0.482** | 0.388 (neutral) | Some signal; 4 options, mixed is rare (41 posts) |
| Shitpost | 0.893 | 0.906 (no) | AUC 0.79: catches 9 of 21 yes posts and says yes to 12 of the 203 no posts |
| Sarcasm | 0.821 | 0.911 (no) | AUC 0.66: catches 3 of 20 yes posts and says yes to 23 no posts |
| Rage bait | 0.978 | 0.978 (no) | Says no to all 224. AUC 0.77 over only 5 yes posts |

Topic is the starter that helps most, and Sentiment helps some. The three yes/no labels have too few yes answers. Sonnet said yes to 98 posts for Sarcasm, 98 for Shitpost and 15 for Rage bait. On the plain data, all three spikes said no to almost everything and matched the baseline: 0.915, 0.906 and 0.978. The shipped spikes repeat the yes posts until they make up about a third of the training data (5×, 6× and 39×). After that, Shitpost ranks posts usefully, and Sarcasm ranks them only a little better than chance. Rage bait has 10 yes posts in training, and the spike memorized them.

For these three labels, the starter's value is the answers more than the spike. Each starter gives the user about 1,100 answered posts to train on. When the spike is unsure, the extension's ask queue puts the posts it may call yes in front of the user, so the user's answers supply what the starter lacks.

## Limits

- Sonnet is the teacher. A spike agreeing with Sonnet 70% of the time does not mean it agrees with the user 70% of the time, and Sonnet's calls on sarcasm and shitposting are its own.
- The feeds were chosen to cover topics, so the posts are not a sample of what one person's timeline shows.
- Each test set has 224 posts. For yes/no labels it holds 5 to 21 yes posts, so recall on yes is coarse.

## Files

- `run/collect.py`, `run/label.py`, `run/train.py`, `run/import_check.mjs`
- `data/templates.json`, `data/posts.jsonl` (post URI and the text the model reads), `data/labels.jsonl` (Sonnet's answers), and the run logs
- `out/<label>.label.json` and `out/starters.json`: what the extension downloads
- `results/<label>.json`: metrics, temperatures, answer counts and the per-epoch training log
