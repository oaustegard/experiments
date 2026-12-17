#!/bin/sh
# ContractNLI (Koreeda & Manning 2021, CC BY 4.0, Hitachi America terms in the zip). Not committed: fetched on demand.
set -eu
cd "$(dirname "$0")"
mkdir -p data
[ -f data/contract-nli/test.json ] && exit 0
curl -sSL -o data/contract-nli.zip https://stanfordnlp.github.io/contract-nli/resources/contract-nli.zip
(cd data && unzip -q -o contract-nli.zip && rm contract-nli.zip)
ls data/contract-nli
