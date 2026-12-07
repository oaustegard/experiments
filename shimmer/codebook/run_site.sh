#!/bin/bash
cd "$(dirname "$0")"
python3 eval_grid.py --name stock --neighbours 15 --min-cos 0.4 --suites site > results/log_stock.site.txt 2>&1
./run_grid.sh site
./run_jargon.sh site
python3 postings_stats.py > results/log_postings.txt 2>&1
echo done > results/site_done.flag
