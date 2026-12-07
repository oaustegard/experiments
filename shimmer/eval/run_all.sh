#!/bin/sh
# Reproduce every eval/results/*.json. Needs: pip install --break-system-packages "model2vec[sparse]>=0.12.1" bm25s PyStemmer datasets
# and, for the memories suite, the Muninn store credentials in the environment. Order: suite 1, 2, 3, timing, report.
set -e
cd "$(dirname "$0")"
python3 -I fetch_beir.py
python3 -I beir.py
python3 -I muninn.py          # needs /home/user/muninn.austegard.com with blog perch scratch references checked out
python3 -I fetch_msd.py && python3 -I msd.py
python3 -I fetch_memories.py && python3 -I memories.py
python3 -I timing.py
python3 -I make_report.py && python3 -I check_report.py
