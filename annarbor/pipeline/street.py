"""House colours from street-level photographs: a vision model says what the walls are made of and points at a plain piece of wall, and the colour is measured there.

  python3 street.py read N        work/street/read.json: asks the model about at most N photographs not asked about yet (raw/street/ID.jpg)
  python3 street.py colours       work/street/colours.pkl: wall, upper wall and material of each house, with the light of the photograph taken out

raw/street/houses.pkl holds {name: (ID, year, title, lot)}. The photographs are Steve Jensen's in the Ann Arbor District Library's archive (aadl.org, CC BY-NC-SA); none is published, only the colours read from them."""
import json, pickle, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path[:0] = [str(Path(__file__).resolve().parents[2] / "moco" / "pipeline"), "/mnt/skills/user/invoking-gemini/scripts"]
import cv2, numpy as np
from common import *
SEEN, PIC = WORK / "street", RAW / "street"; MODEL = "gemini-3.5-flash-lite"; PRICE = .30e-6, 2.50e-6
ASK = """This photograph shows one house from the street. Describe the house in the middle of the picture, not its neighbours.
material: what covers most of its outside walls. "boards" is clapboard, vinyl, aluminium, shingle or any other siding; "brick_below" is brick or stone on the ground floor with boards or stucco above.
wall_box: a rectangle [ymin, xmin, ymax, xmax] in thousandths of the picture that holds only plain wall of the main material: no window, trim, plant, porch or roof in it, evenly lit. Make it as large as that allows.
upper_box: the same for the boards or stucco of the upper floor when the material is brick_below, or when the gable or upper floor has a clearly different colour; otherwise an empty list.
trim_box: the same for a piece of white trim (window frame, corner board, porch column) in the same light as wall_box; an empty list when no trim is white.
in_sun: whether wall_box lies in direct sunshine.
paint: the colour of the main wall as a person would name it, in one to three words.
paint_hex: that colour as it would look on a paint card in neutral daylight.
upper_hex: the same for upper_box, or an empty string.
roof_hex: the same for the roof covering, or an empty string if it cannot be seen.
clear: how sure you are, from 0 to 1, that the main house and its wall are plainly visible."""
BOX = dict(type="ARRAY", items=dict(type="INTEGER")); TEXT = dict(type="STRING")
FORM = dict(type="OBJECT", properties=dict(material=dict(type="STRING", enum=["boards", "brick", "brick_below", "stucco", "stone"]), wall_box=BOX, upper_box=BOX, trim_box=BOX, in_sun=dict(type="BOOLEAN"), paint=TEXT, paint_hex=TEXT, upper_hex=TEXT, roof_hex=TEXT, clear=dict(type="NUMBER")),
            required=["material", "wall_box", "upper_box", "trim_box", "in_sun", "paint", "paint_hex", "upper_hex", "roof_hex", "clear"])
def ask(i):
    import gemini_client as G
    for n in range(3):
        try:
            r = G._cf_request(MODEL, G._build_contents(ASK, str(PIC / f"{i}.jpg")), dict(temperature=0, responseMimeType="application/json", responseSchema=FORM, maxOutputTokens=4096), G.get_cf_credentials()); u = r["usageMetadata"]
            return i, json.loads(G._extract_text(r)), (u["promptTokenCount"], u.get("candidatesTokenCount", 0) + u.get("thoughtsTokenCount", 0))
        except Exception as e: err = f"{type(e).__name__}: {str(e)[:100]}"; time.sleep(2 * 2 ** n)
    return i, None, err
def read(limit):
    f = SEEN / "read.json"; D = json.load(open(f)) if f.exists() else {}; todo = [i for i in sorted(p.stem for p in PIC.glob("*.jpg")) if i not in D][:limit]; t = time.time(); used, bad = np.zeros(2), 0
    with ThreadPoolExecutor(8) as ex:
        for n, (i, a, u) in enumerate(ex.map(ask, todo), 1):
            if a is None: bad += 1; print(i, u, flush=True)
            else: D[i] = a; used += u
            if n % 40 == 0 or n == len(todo): json.dump(D, open(f, "w")); print(n, "asked", bad, "failed", f"${used @ PRICE:.3f}", f"{time.time() - t:.0f}s", flush=True)
            if bad > 15: raise SystemExit("too many failures")
if __name__ == "__main__":
    if sys.argv[1] == "read": read(int(sys.argv[2]))
