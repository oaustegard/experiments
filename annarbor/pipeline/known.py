"""Walls and roofs of well-known buildings, set down by hand from photographs taken in the street (Steve Jensen's collection at the Ann Arbor District Library, 2013-2026) and from the air (the library's Aerial
Updates, 2023). Colours are of a sunlit wall with the pale stone in the same picture taken as (.60, .56, .48). They go before what walls.py reads.

  of(name) -> dict(mat, wall, roof) or None      mat: 1 brick, 2 boards or panels, 4 smooth stone or plaster, 5 rough stone; roof: for the pitched parts"""
import re
import numpy as np
SLATE, TILE = "#6c6e72", "#a2604a"
TABLE = [      # name (whole, a regular expression), material, wall, pitched roof
    (r"Wolverine Village.*", 1, "#8a654f", "#5b5e62"),
    (r"Michigan Union|Michigan League|Betsy Barbour Residence", 1, "#8a5f4f", SLATE),
    (r"(East|West) Quadrangle|Alice Lloyd Hall|Couzens Hall|Haven Hall|Mason Hall|Tisch Hall|School of Education Building|East Hall|School of Social Work|Gerald R\. Ford School.*|Homer A\. Neal Lab|Henry Vaughan.*", 1, "#8c6150", SLATE),
    (r"South Quadrangle|Markley Hall|Weiser Hall|Modern Languages Building|North Quadrangle", 1, "#986a55", None),
    (r"Mosher-Jordan Hall", 1, "#704f43", "#878a8c"), (r"Stockwell|Martha Cook Building|Central Power Plant|Victor Vaughan House", 1, "#7d5747", SLATE),
    (r"Hatcher Graduate Library", 1, "#6f5346", TILE), (r"West Hall", 1, "#8a5c4b", TILE), (r"Randall Lab", 1, "#97776a", TILE), (r"Hill Auditorium", 1, "#5f4236", TILE),
    (r"Lorch Hall", 1, "#6b5043", "#b9bab8"), (r"Tappan Hall", 1, "#96594a", SLATE), (r"Samuel Trask Dana.*|Department of Chemistry Building|Ruthven Building|School of Kinesiology Building", 1, "#84675a", None),
    (r"Yost Ice Arena", 1, "#7b5645", "#c9cac8"), (r"Intramural Sports Building|Sports Coliseum", 1, "#7f5e4f", None), (r"College of Literature, Science.*", 1, "#b87a58", None),
    (r"(Stephen M\. )?Ross School of Business( Building)?|Blau Hall", 2, "#8a4839", None), (r"Biological Sciences Building", 2, "#684239", None),
    (r"Lawyer's Club|Hutchins Hall|Cook Legal Research Library", 5, "#a99c86", "#73767a"), (r"Kelsey Museum of Archaeology", 5, "#85796e", "#5d6166"), (r"Saint Andrew's Episcopal Church", 5, "#867e74", SLATE),
    (r"Angell Hall|University of Michigan Museum of Art|William L\. Clements Library", 4, "#cbc0aa", None), (r"Rackham School of Graduate Studies", 4, "#cbc1ac", "#55585b"),
    (r"President's Residence", 4, "#dcd8cb", "#5c5d5e"), (r"Helen Newberry Residence", 4, "#c0c4c8", "#6d625e"), (r"Detroit Observatory", 4, "#d6d3c4", "#c9cac8"),
    (r"Crisler Lobby", 1, "#a9775e", None)]
FLAT = {r"Wolverine Village.*": "#d9d9d5"}       # their flat roofs were not finished in the pictures
def calm(c): c = np.log(c); return np.exp(c.mean() + (c - c.mean()) * .8)        # the page draws brick in the sun a little redder than it is given
def lin(s): v = np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)]) / 255; return np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4)
UNNAMED = {"eab2c99d": "Crisler Lobby"}        # the first eight signs of a building without a name on the map
def of(name, i=""):
    name = name or UNNAMED.get(i[:8])
    for r, mat, wall, roof in TABLE:
        if name and re.fullmatch(r, name): return dict(mat=mat, wall=calm(lin(wall)), roof=lin(roof) if roof else None, flat=lin(FLAT[r]) if r in FLAT else None)
VIVID, SHOWN = 1.4, 1.15        # haze and skylight wash the hue out: brick that has a red to blue ratio of 2.0 in the street has 1.56 from the air
def vivid(c, k=SHOWN):
    c = np.log(np.maximum(np.asarray(c, float), .004)); m = c.mean(); return np.clip(np.exp(m + (c - m) * k), .012, .82)
