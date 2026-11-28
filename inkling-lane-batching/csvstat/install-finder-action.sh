#!/bin/bash
# Builds "CSV Stats.app": a macOS app that runs ~/bin/csvstat on each CSV it is
# given, writes the output to <file>.stats.txt and opens it in TextEdit.
# Once registered, it appears under Finder's right-click "Open With" for CSV files.
#
# Usage: ./install-finder-action.sh [destination-folder]   (default: ~/Applications)
set -euo pipefail

APP_NAME="CSV Stats"
DEST="${1:-$HOME/Applications}"
APP="$DEST/$APP_NAME.app"
LSREGISTER="/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"

if [ ! -x "$HOME/bin/csvstat" ]; then
  echo "error: $HOME/bin/csvstat not found. Copy the release binary there first." >&2
  exit 1
fi

mkdir -p "$DEST"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

cat > "$TMP/app.applescript" <<'APPLESCRIPT'
on open theFiles
	repeat with f in theFiles
		set p to POSIX path of f
		set outPath to p & ".stats.txt"
		-- csvstat's own errors go into the output file too, so always open it.
		do shell script "\"$HOME/bin/csvstat\" " & quoted form of p & " > " & quoted form of outPath & " 2>&1; true"
		do shell script "open -a TextEdit " & quoted form of outPath
	end repeat
end open

on run
	set chosen to choose file of type {"public.comma-separated-values-text"} with prompt "Choose a CSV file to summarise"
	open {chosen}
end run
APPLESCRIPT

rm -rf "$APP"
osacompile -o "$APP" "$TMP/app.applescript"

# Declare CSV as a document type so Finder offers this app under "Open With".
# LSHandlerRank "Alternate" keeps it from replacing the default CSV app.
python3 - "$APP/Contents/Info.plist" <<'PY'
import plistlib, sys
path = sys.argv[1]
with open(path, "rb") as fh:
    info = plistlib.load(fh)
info["CFBundleDocumentTypes"] = [{
    "CFBundleTypeName": "CSV file",
    "CFBundleTypeRole": "Viewer",
    "LSHandlerRank": "Alternate",
    "LSItemContentTypes": ["public.comma-separated-values-text"],
}]
with open(path, "wb") as fh:
    plistlib.dump(info, fh)
PY

# Editing Info.plist after osacompile invalidates its signature, so re-sign (ad hoc).
codesign --force --sign - "$APP" >/dev/null 2>&1 || true

if [ -x "$LSREGISTER" ]; then
  "$LSREGISTER" -f "$APP" || true
fi

echo "Built: $APP"
echo "Right-click a .csv in Finder > Open With > $APP_NAME"
