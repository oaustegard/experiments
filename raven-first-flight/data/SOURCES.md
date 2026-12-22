# Sources for the raven-first-flight dataset

This file and `morphology.json` contain no measured wingbeat or airspeed values. Those are only in
`measured_SEALED.json`.

## State of the dataset

- 27 species with morphology and airspeed, all from one source (below).
- No wingbeat frequency for any species. `wingbeat_hz` is `null` throughout and means **not obtained**,
  not "no published value". See "Sources not read".

## Source used

Alerstam, T., Rosén, M., Bäckman, J., Ericson, P. G. P. & Hellgren, O. (2007). Flight speeds among bird
species: allometric and phylogenetic effects. *PLoS Biology* 5(8): e197. doi:10.1371/journal.pbio.0050197.
Open access.

- Article: https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197
- Species table, Protocol S1: https://journals.plos.org/plosbiology/article/file?type=supplementary&id=10.1371/journal.pbio.0050197.sd001
  (4-page PDF; the table is on pp. 3 and 4).

### Extraction

The chosen rows were read twice by program, with `pdftotext -layout` and with PyMuPDF word coordinates,
and the two had to agree on every value in the row. Pages 3 and 4 were also rendered to images and read
against the output. Numbers are as printed; nothing was averaged, converted or filled in.

### Definitions, as Protocol S1 states them (pp. 1-2)

- Mass: total body mass of a fresh-killed or live bird, kg.
- Span `b`: maximum wingtip to wingtip distance on a bird in the hand, m.
- Area `S`: projected area of both wings when fully stretched, including the body area between them, m2.
  This is Pennycuick's definition.
- Airspeed: mean equivalent airspeed `Ue`, that is, reduced to sea-level air density. A simulation compared
  with it should run at sea-level density. It was measured by tracking radar on migrating birds, with wind
  subtracted.

### Airspeed row choice

Some species have two printed rows: the Lund University radar data, and a row marked with a bullet that
reprints Bruderer & Boldt 2001. `airspeed_ms` is the row with the larger number of tracks. The other row is
quoted in `airspeed_note`.

- Bruderer & Boldt row used: *Hirundo rustica*, *Fringilla coelebs*, *Apus apus*, *Sturnus vulgaris*,
  *Ardea cinerea*.
- Lund row used where both exist: *Carduelis spinus*, *Corvus monedula*, *Corvus frugilegus*,
  *Columba palumbus*, *Grus grus*.

The article itself instead combines shared species as a mean weighted by number of tracks.

### Mismatches and limits

- Morphology and airspeed are **not from the same birds**. Biometry is a weighted average over compilations
  and unpublished measurements: Dunning 1993, Magnan 1922, Bruderer & Boldt 2001, Pennycuick 1999,
  Greenewalt 1962, Hedenström, Strandberg, Cramp et al. and Rosén. The table does not say which source fed
  which species.
- Mass, span and area have separate sample sizes, given per species in `morphology.json`. For *Corvus corax*
  they are mass n=10, span n=2, **area n=1**. For *Parus ater*, span and area are n=1 each.
- Greenewalt's wing areas were adjusted upward by the authors to match the definition above.
- Latin names are as printed (2007 taxonomy). Common names were added here; the table has none.

## Flight mode

`flight_mode` in `morphology.json` states its basis in brackets.

- "Alerstam 2007 group statement": the article (p. 1660) says the authors assigned species, from their field
  experience, to continuous flapping ("e.g., shorebirds and ducks"), intermittent flapping with short glides
  ("raptors, swifts, and swallows") and bounding ("many but not all passerines"). It does not list each
  species' category in the text.
- "general knowledge": assigned here, **not from a source**. This includes the raven and every bounding
  species.
- Protocol S1 opens by calling all 138 species "in continuous flapping flight", which sits awkwardly with the
  article's intermittent and bounding categories. Read it as flapping rather than soaring tracks.

## Sources not read

None of the values in the dataset come from reading these directly.

| Source | What happened |
|---|---|
| Pennycuick 1990, J Exp Biol 150:171 (doi:10.1242/jeb.150.1.171) | publisher PDF returned 403 with a bot check |
| Pennycuick 1996, J Exp Biol 199:1613 (doi:10.1242/jeb.199.7.1613) | PDF 403 with a bot check; article page shows a paywall notice; no PMC copy |
| Pennycuick 2001, J Exp Biol 204:3283 (doi:10.1242/jeb.204.19.3283) | seaturtle.org mirror shows a browser check; article page shows a paywall notice; no PMC copy |
| Bruderer et al. 2010, Ibis 152:272 (doi:10.1111/j.1474-919X.2010.01014.x) | OpenAlex lists it as closed, with no repository copy; publisher page not tried |
| Bruderer & Boldt 2001, Ibis 143:178 (doi:10.1111/j.1474-919X.2001.tb04475.x) | closed; Zenodo record restricted. Only its subset reprinted in Protocol S1 was used |

A Wayback Machine lookup for archived free copies of the J Exp Biol papers and the seaturtle.org mirrors was
then denied by the Claude Code auto mode classifier, reason "[Unauthorized Access]". No literature was
fetched after that denial.
