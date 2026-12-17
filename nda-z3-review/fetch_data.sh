#!/bin/sh
# ContractNLI (Koreeda & Manning 2021, CC BY 4.0, Hitachi America terms in the zip). Not committed: fetched on demand.
set -eu
cd "$(dirname "$0")"
mkdir -p data
if [ ! -f data/contract-nli/test.json ]; then
  curl -sSL -o data/contract-nli.zip https://stanfordnlp.github.io/contract-nli/resources/contract-nli.zip
  (cd data && unzip -q -o contract-nli.zip && rm contract-nli.zip)
fi
ls data/contract-nli
# CUAD v1 (The Atticus Project, CC BY 4.0), for the contradiction search in contracts/.
mkdir -p contracts/data
[ -f contracts/data/CUAD_v1.json ] || curl -sSL -o contracts/data/CUAD_v1.json \
  https://huggingface.co/datasets/theatticusproject/cuad/resolve/main/CUAD_v1/CUAD_v1.json
