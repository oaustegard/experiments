#!/bin/sh
# Download the corpus this experiment measures (55,314 x 768 fp32, 170 MB).
set -e
DEST="${1:-/tmp/exact-allpairs}"
mkdir -p "$DEST"
BASE=https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/embeddings/bsky-ai-list/embeddinggemma-2-q4/query-targets-v1
for f in gpu_posts.eg2.npy gpu_posts.jsonl; do
  curl -sSf -o "$DEST/$f" "$BASE/$f"
done
ls -la "$DEST"
