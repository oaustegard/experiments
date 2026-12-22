"""Sentinel-2 L2A true-colour mosaic (20 May 2025, cloud-free) resampled to the FAR box at 10 m."""
import numpy as np, rasterio, json, urllib.request, cv2
from rasterio.merge import merge
from rasterio.vrt import WarpedVRT
from common import *
B = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/32/V/{t}/2025/5/{i}/{b}.tif"
IDS = {"KM": "S2C_32VKM_20250520_0_L2A", "KN": "S2C_32VKN_20250520_0_L2A", "LM": "S2C_32VLM_20250520_0_L2A", "LN": "S2C_32VLN_20250520_0_L2A"}
def main():
    b = (ORIGIN[0]+FAR[0], ORIGIN[1]+FAR[1], ORIGIN[0]+FAR[2], ORIGIN[1]+FAR[3])
    out = []
    for band in ("B04", "B03", "B02", "B08"):
        ds = [rasterio.open("/vsicurl/" + B.format(t=k, i=v, b=band)) for k, v in IDS.items()]
        a, _ = merge(ds, bounds=b, res=10, nodata=0); out.append(a[0]); print(band, a.shape, np.percentile(a[0], [1, 50, 99]), flush=True)
    a = np.stack(out, -1); np.save(RAW / "s2.npy", a)
    rgb = np.clip((a[..., :3].astype("f4") - 0) / 1800, 0, 1) ** (1/2.2)
    cv2.imwrite(str(WORK / "s2.jpg"), cv2.resize((rgb[..., ::-1] * 255).astype("u1"), (1400, 1400), interpolation=cv2.INTER_AREA))
    c = a[1300:2700, 1400:2900]; rgb = np.clip(c[..., :3].astype("f4") / 1800, 0, 1) ** (1/2.2)
    cv2.imwrite(str(WORK / "s2c.jpg"), (rgb[..., ::-1] * 255).astype("u1"))
if __name__ == "__main__": main()
