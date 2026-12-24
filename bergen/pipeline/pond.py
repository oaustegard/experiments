"""Skøytedammen, the dammed pond in the hills of Flatøy, from the laser survey at half a metre. Run with AREA=flatoy after rough.py. Writes data/flatoy/pond.bin.gz.
The survey sees the surface of the water, so the bed is made up: it gets deeper evenly from the shore, to .85 m. `ring` is the outline, `loops` are the rounds of the skaters."""
import cv2, numpy as np
from scipy import ndimage as ni
from common import *
from export import pack
from rough import survey
BOX, LEVEL = (-2650, 16770, -2495, 16925), 15.6
DAM = [(-2514.2, 16798.4), (-2516.6, 16793.6), (-2519.6, 16788.6)]      # along the crest between the pond and the gully below it
SILL = [(-2622, 16840.3), (-2615.5, 16838.6)]                          # the end of the arm to the south-west, where the ground is as low as the water
def main():
    g = survey("Prosjekt_DTM", "dtm"); c0, r0 = round((BOX[0] - CORE[0]) * 2), round((CORE[3] - BOX[3]) * 2); w, h = (BOX[2] - BOX[0]) * 2, (BOX[3] - BOX[1]) * 2
    a = ni.median_filter(g[r0:r0 + h, c0:c0 + w], 3); px = lambda q: (round((q[0] - BOX[0]) * 2 - .5), round((BOX[3] - q[1]) * 2 - .5)); X = BOX[0] + (np.arange(w) + .5) / 2; Y = BOX[3] - (np.arange(h) + .5) / 2; XX, YY = np.meshgrid(X, Y)
    def line(q, t): m = np.zeros((h, w), "u1"); [cv2.line(m, px(p), px(s), 1, t) for p, s in zip(q, q[1:])]; return m > 0
    neck = (XX > -2592) & (XX < -2572) & (YY > 16840) & (YY < 16857); bar = line(DAM, 3) | line(SILL, 4)
    lab, _ = ni.label((a < np.where(neck, 15.8, 15.68)) & ~bar); at = lambda x, y: lab[px((x, y))[1], px((x, y))[0]]; m = np.isin(lab, [at(-2600, 16870), at(-2550, 16820)]); assert at(-2600, 16870) == at(-2550, 16820), "the two basins are not connected"
    m = cv2.GaussianBlur(ni.binary_fill_holes(m).astype("f4"), (0, 0), 1.6) > .5; m &= ~line(DAM, 1); lab, n = ni.label(m); m = lab == 1 + np.argmax(ni.sum(m, lab, range(1, n + 1)))
    d = ni.distance_transform_edt(m) / 2; out = ni.distance_transform_edt(~m) / 2; low = line([(-2512, 16800), (-2513.6, 16792), (-2517, 16787)], 9)
    z = np.where(m, LEVEL - np.minimum(.85, .1 + .14 * d), np.where(low, a, np.maximum(a, LEVEL + np.minimum(.12, .04 + .05 * out)))); z = np.where(line(SILL, 3), np.maximum(z, LEVEL + .14), z); z = ni.gaussian_filter(z, .7); z[out > 5] = np.nan
    zz = z.reshape(h // 2, 2, w // 2, 2); k = np.isfinite(zz).all(axis=(1, 3)); q = np.where(k, np.round(np.nan_to_num(zz.mean(axis=(1, 3))) * 100), -32768).astype("<i2")
    def rings(mask, tol=.35):
        u = cv2.resize(mask.astype("f4"), None, fx=2, fy=2, interpolation=cv2.INTER_LINEAR); C, _ = cv2.findContours((cv2.GaussianBlur(u, (0, 0), 2) > .5).astype("u1"), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        return [[[round(BOX[0] + (p[0] + .5) / 4, 1), round(BOX[3] - (p[1] + .5) / 4, 1)] for p in cv2.approxPolyDP(c, tol * 4, True)[:, 0]] for c in C if cv2.contourArea(c) > 16 * 12]
    beyond = ni.binary_dilation(m, iterations=2) & ~low | m; ring = rings(beyond)[0]; loops = [r for e in (2.4, 4.6, 7) for r in rings(d > e, .2)]
    raw = q.view("u1").reshape(-1, 2).T.copy(); pack("pond", {"z": raw}, {"box": BOX, "w": w // 2, "h": h // 2, "level": LEVEL, "dam": DAM, "ring": ring, "loops": loops})
    print("pond: %d m2, %d corners, rounds of %s m, widest %.0f m" % (m.sum() / 4, len(ring), [round(sum(np.hypot(*(np.array(p) - s)) for p, s in zip(r, r[1:] + r[:1]))) for r in loops], d.max() * 2))
    v = cv2.cvtColor(np.clip((z - 14.5) * 100, 0, 255).astype("u1"), cv2.COLOR_GRAY2BGR); v = cv2.resize(v, None, fx=3, fy=3, interpolation=cv2.INTER_NEAREST)
    for r, c in [(ring, (0, 0, 255))] + [(r, (0, 220, 255)) for r in loops] + [(DAM, (0, 255, 0)), (SILL, (0, 255, 0))]: cv2.polylines(v, [np.array([[(p[0] - BOX[0]) * 6, (BOX[3] - p[1]) * 6] for p in r], int)], r not in (DAM, SILL), c, 1)
    cv2.imwrite(str(WORK / "pond.png"), v)
if __name__ == "__main__": main()
