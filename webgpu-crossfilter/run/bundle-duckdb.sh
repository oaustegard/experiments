#!/bin/sh
# Rebuilds web/vendor/duckdb.js: the browser API of DuckDB-Wasm and the two Arrow IPC functions the page uses, in one
# module. The database itself (a worker and a 36 MB .wasm) is loaded from jsDelivr by web/data.js, same version.
#   run/bundle-duckdb.sh            needs npm
set -e
here=$(cd "$(dirname "$0")" && pwd); d=$(mktemp -d); cd "$d"
npm init -y >/dev/null
npm install --silent --no-audit --no-fund @duckdb/duckdb-wasm@1.33.1-dev57.0 apache-arrow@17.0.0 esbuild@0.28.2
cat > entry.js <<'J'
export { AsyncDuckDB, ConsoleLogger, VoidLogger, DuckDBDataProtocol } from "@duckdb/duckdb-wasm";
export { tableFromIPC, tableToIPC } from "apache-arrow";
J
npx esbuild entry.js --bundle --minify --format=esm --platform=browser --target=es2022 --outfile="$here/../web/vendor/duckdb.js"
cp node_modules/apache-arrow/LICENSE.txt "$here/../web/vendor/apache-arrow-LICENSE.txt"
