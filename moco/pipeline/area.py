"""Northwest Washington and southern Montgomery County, west to White's Ferry and up to Sugarloaf Mountain."""
EPSG, ORIGIN = 26918, (305000.0, 4325000.0)       # UTM zone 18N
WEB, STORE = "fun-and-games/moco", "maps/moco"
RIDES = True
# The outline, clockwise from White's Ferry: along the north side, down the eastern edge of the county, and then round Northwest Washington to the Mall.
# The river side runs outside the county; blocks that lie wholly in Virginia are dropped below.
OUTLINE = [(-77.535, 39.150), (-77.500, 39.215), (-77.440, 39.285), (-77.370, 39.285), (-77.345, 39.225), (-77.300, 39.190), (-77.240, 39.165), (-77.160, 39.145), (-77.060, 39.130), (-76.965, 39.115), (-76.915, 39.090),
           (-76.975, 39.000), (-77.002, 38.968), (-77.004, 38.884), (-77.055, 38.884), (-77.075, 38.900), (-77.125, 38.930), (-77.180, 38.962), (-77.260, 38.972), (-77.270, 39.020), (-77.345, 39.058), (-77.465, 39.065), (-77.480, 39.110)]
WIDE = (-40000, -34000, 40000, 38000)       # the coarse land around everything
def home(a): return a[(a.subtype == "region") & a.region.isin(["US-MD", "US-DC"]) & (a["class"] == "land")]       # rows of Overture's division areas
Z0 = 480                    # heights in the blocks are counted from here
# ---- surveys
DTM = ("MD_Central_Processing_D24", "MD_Western_2021_D21", "VA_NorthernVA_B22")       # 1 m ground models of USGS 3DEP, the first that has data counts
DTM_NAME = "USGS_1M_18_x{x}y{y}_{s}.tif"
THIRD = ("n40w078", "n40w077", "n39w078", "n39w077")       # sheets of the 1/3 arc-second model
GREEN = ("S2B_18SUJ_20260603_0_L2A", "S2A_18STJ_20260603_1_L2A", "S2A_17SQD_20260603_1_L2A", "S2C_18SUJ_20250603_0_L2A")       # Sentinel-2 scenes in leaf
BARE = ("S2B_18SUJ_20240325_0_L2A", "S2C_18STJ_20250318_0_L2A", "S2C_17SQD_20250318_0_L2A", "S2A_18SUJ_20230224_0_L2A")       # and before the leaves are out
LIDAR = "noaa"              # lidar.py: the county's survey of 2018
HIGH = 110                  # no building outside Washington is higher than this above the ground: what lies above it in the survey is cloud
STEPS = True                # roofs.py: large and tall buildings as flat and tilted parts with walls between them
CITY_DOM = True             # the District has height models of its own
# ---- corrections to the map
SHORT = [(12639, -3602, 22, 16)]      # Grosvenor Lane over the I-270 spur
MAIN = "Washington"         # the name that is shown from farthest away
MODELS = [(16162.5, -4634.1), (15500.3, -13888.4), (21590.4, -13718.3), (13646.7, -5932.2), (17187.5, -18513.2), (17245.7, -18513.5), (18483.0, -18519.6), (18389.6, -17608.0), (18390.4, -17587.3), (16719.6, -17766.5), (20759.9, -18532.5)]       # landmarks.js draws these buildings
