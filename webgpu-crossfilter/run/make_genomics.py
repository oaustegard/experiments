"""Builds the page's three genomics samples.

    python3 run/make_genomics.py RAW_DIR OUT_DIR        (needs the duckdb package; 8 GB of memory and 10 GB of disk)

clinvar.parquet        one row for each variant in NCBI's ClinVar VCF (GRCh38), with the AlphaMissense score where the variant is one
                       letter of DNA that changes one amino acid
alphamissense.parquet  every such change in the genes of chromosomes 1, 13 and 17, scored by AlphaMissense, with the
                       ClinVar verdict where there is one
alphamissense-all.parquet  the same for every chromosome, with fewer columns

OUT_DIR/small gets 60,000 random rows of each, for run/check.mjs.

RAW_DIR is filled from the publishers' servers when a file is missing. ClinVar is replaced every week, so a rebuild gives other counts.
ClinVar and HGNC (gene names) are free to reuse. AlphaMissense's predictions are CC BY 4.0 by its repository and Zenodo record
10813168; the header inside the file still names the licence of 2023, CC BY-NC-SA 4.0.
"""
import sys, urllib.request
from pathlib import Path
import duckdb

FILES = {
    "variant_summary.txt.gz": "https://ftp.ncbi.nlm.nih.gov/pub/clinvar/tab_delimited/variant_summary.txt.gz",
    "clinvar.vcf.gz": "https://ftp.ncbi.nlm.nih.gov/pub/clinvar/vcf_GRCh38/clinvar.vcf.gz",
    "am.tsv.gz": "https://storage.googleapis.com/dm_alphamissense/AlphaMissense_hg38.tsv.gz",
    "hgnc.tsv": "https://storage.googleapis.com/public-download-files/hgnc/tsv/tsv/hgnc_complete_set.txt",
}
raw, out = Path(sys.argv[1]), Path(sys.argv[2])
raw.mkdir(parents=True, exist_ok=True); out.mkdir(parents=True, exist_ok=True)
for name, url in FILES.items():
    if not (raw / name).exists(): urllib.request.urlretrieve(url, raw / name)
work = out / "work.duckdb"; work.unlink(missing_ok=True)
con = duckdb.connect(str(work))                             # on disk, because the 72 million scores do not fit in memory
con.execute(f"SET memory_limit = '8GB'; SET temp_directory = '{out / 'tmp'}'")
tsv = lambda name, more: f"read_csv('{raw / name}', delim = '\t', quote = '', all_varchar = true, {more})"

# The most severe of a variant's consequences, which ClinVar lists for every transcript.
SEVERITY = [("nonsense", "Stop gained"), ("frameshift_variant", "Frameshift"), ("splice_donor_variant", "Splice site"), ("splice_acceptor_variant", "Splice site"),
            ("initiator_codon_variant", "Start lost"), ("stop_lost", "Stop lost"), ("missense_variant", "Missense"), ("inframe_", "In-frame change"),
            ("synonymous_variant", "Synonymous"), ("UTR_variant", "Untranslated region"), ("intron_variant", "Intron"), ("non-coding_transcript", "Non-coding RNA")]
consequence = "CASE " + " ".join(f"WHEN contains(mc, '{k}') THEN '{v}'" for k, v in SEVERITY) + " WHEN mc = '' THEN NULL ELSE 'Other' END"
con.execute(f"""CREATE TABLE clinvar AS
WITH vcf AS (SELECT id::INT AS id, chr, pos::INT AS pos, ref, alt, regexp_extract(info, '(?:^|;)MC=([^;]+)', 1) AS mc,
       coalesce(nullif(regexp_extract(info, 'AF_EXAC=([^;]+)', 1), ''), nullif(regexp_extract(info, 'AF_TGP=([^;]+)', 1), ''), nullif(regexp_extract(info, 'AF_ESP=([^;]+)', 1), ''))::DOUBLE AS af
     FROM {tsv("clinvar.vcf.gz", "header = false, comment = '#', names = ['chr', 'pos', 'id', 'ref', 'alt', 'qual', 'filter', 'info']")}),
s AS (SELECT "VariationID"::INT AS id, "Type" AS type, "Name" AS name, "GeneSymbol" AS gene, "ClinicalSignificance" AS sig, "LastEvaluated" AS day, "ReviewStatus" AS review,
       "NumberSubmitters"::INT AS submitters, "PhenotypeList" AS conditions
     FROM {tsv("variant_summary.txt.gz", "header = true")} WHERE "Assembly" = 'GRCh38' QUALIFY row_number() OVER (PARTITION BY "VariationID" ORDER BY "#AlleleID"::INT) = 1)
SELECT vcf.chr, pos, ref, alt, af,
  coalesce(nullif(regexp_extract(name, '^[^(:]+\\(([^)]+)\\):', 1), ''), CASE WHEN gene NOT SIMILAR TO '.*[;: ].*|-' THEN gene END) AS gene,
  CASE type WHEN 'single nucleotide variant' THEN 'One letter' ELSE type END AS type, {consequence} AS consequence,
  CASE WHEN sig IN ('Pathogenic', 'Likely pathogenic', 'Pathogenic/Likely pathogenic', 'Benign', 'Likely benign', 'Benign/Likely benign') THEN sig
       WHEN sig = 'Uncertain significance' THEN 'Uncertain' WHEN sig = 'Conflicting classifications of pathogenicity' THEN 'Conflicting'
       WHEN sig IS NULL OR sig IN ('-', 'not provided') THEN 'None given' ELSE 'Other' END AS verdict,
  CASE review WHEN 'practice guideline' THEN 4 WHEN 'reviewed by expert panel' THEN 3 WHEN 'criteria provided, multiple submitters, no conflicts' THEN 2
       WHEN 'criteria provided, single submitter' THEN 1 WHEN 'criteria provided, conflicting classifications' THEN 1 ELSE 0 END::UTINYINT AS stars,
  submitters, try_strptime(day, '%b %d, %Y')::DATE AS last_reviewed,
  split_part(list_filter(string_split(conditions, '|'), lambda x: lower(split_part(x, ';', 1)) NOT IN ('not provided', 'not specified', 'see cases', '-', '') AND NOT regexp_matches(x, '^[0-9]+ conditions'))[1], ';', 1) AS condition,
  try_cast(nullif(regexp_extract(name, '\\(p\\.\\(?[A-Z][a-z][a-z]([0-9]+)', 1), '') AS INT) AS protein_position
FROM vcf LEFT JOIN s USING (id)""")
con.execute(f"""CREATE TABLE am AS SELECT chr[4:] AS chr, pos::INT AS pos, ref, alt, uid, change, score::DOUBLE AS score
FROM {tsv("am.tsv.gz", "header = false, comment = '#', names = ['chr', 'pos', 'ref', 'alt', 'genome', 'uid', 'transcript', 'change', 'score', 'class']")}""")

# How long each protein is: the last position AlphaMissense scored. A gene with several proteins gets its longest.
con.execute("CREATE TABLE lengths AS SELECT uid, max(change[2:-2]::INT) AS length FROM am GROUP BY uid")
con.execute(f"""CREATE TABLE genes AS SELECT uid, min(symbol) AS gene FROM (SELECT symbol, unnest(string_split(trim(uniprot_ids, '"'), '|')) AS uid FROM {tsv("hgnc.tsv", "header = true")} WHERE uniprot_ids IS NOT NULL) GROUP BY uid""")
percent = lambda at, length: f"CASE WHEN {at} <= {length} THEN round(100 * {at} / {length}, 1) END AS percent_along_protein"

def save(name, sql):
    f = out / f"{name}.parquet"
    con.execute(f"COPY ({sql}) TO '{f}' (FORMAT parquet, COMPRESSION zstd, COMPRESSION_LEVEL 12, ROW_GROUP_SIZE 250000)")
    (out / "small").mkdir(exist_ok=True)
    con.execute(f"COPY (SELECT * FROM '{f}' USING SAMPLE 60000 ROWS (reservoir, 7)) TO '{out / 'small' / f.name}' (FORMAT parquet)")
    print(name, f"{con.execute(f'SELECT count(*) FROM {chr(39)}{f}{chr(39)}').fetchone()[0]:,} rows", round(f.stat().st_size / 1e6, 1), "MB")

# Phones chart the first eight columns, so those come first.
save("clinvar", f"""
SELECT c.verdict, a.score AS alphamissense, c.gene, c.consequence, {percent('c.protein_position', 'l.length')}, c.last_reviewed, c.stars, c.condition, c.protein_position,
       round(log10(nullif(c.af, 0)), 2) AS log10_frequency, c.submitters::USMALLINT AS submitters, c.type, CASE WHEN length(c.chr) <= 2 THEN c.chr ELSE 'Unplaced' END AS chromosome, c.pos AS position,
       CASE WHEN regexp_matches(c.ref || c.alt, '^[ACGT]{{2}}$') THEN c.ref || ' to ' || c.alt END AS dna_change
FROM clinvar c LEFT JOIN (SELECT chr, pos, ref, alt, max(score) AS score FROM am GROUP BY ALL) a USING (chr, pos, ref, alt)
LEFT JOIN (SELECT gene, max(length) AS length FROM genes JOIN lengths USING (uid) GROUP BY gene) l USING (gene)
ORDER BY try_cast(c.chr AS INT) NULLS LAST, c.chr, c.pos""")

AMINO = dict(zip("ARNDCQEGHILKMFPSTWYV", "Alanine Arginine Asparagine Aspartate Cysteine Glutamine Glutamate Glycine Histidine Isoleucine Leucine Lysine Methionine Phenylalanine Proline Serine Threonine Tryptophan Tyrosine Valine".split()))
names = "MAP {" + ", ".join(f"'{k}': '{v}'" for k, v in AMINO.items()) + "}"
scored = lambda more, where, order: f"""
WITH v AS (SELECT chr, pos, ref, alt, any_value(verdict) AS verdict, any_value(stars) AS stars, any_value(last_reviewed) AS last_reviewed FROM clinvar GROUP BY ALL)
SELECT coalesce(v.verdict, 'Not in ClinVar') AS verdict, a.score AS alphamissense, coalesce(g.gene, a.uid) AS gene, {percent('a.change[2:-2]::INT', 'l.length')},{more[0]}
       {names}[a.change[1]] AS amino_acid, {names}[a.change[-1]] AS becomes, a.ref || ' to ' || a.alt AS dna_change, a.chr AS chromosome, a.pos AS position{more[1]}
FROM am a LEFT JOIN v USING (chr, pos, ref, alt) LEFT JOIN genes g USING (uid) LEFT JOIN lengths l USING (uid) {where} ORDER BY {order}"""
save("alphamissense", scored((" a.change[2:-2]::INT AS protein_position,", ", v.stars, v.last_reviewed"), "WHERE a.chr IN ('1', '13', '17')", "a.chr::INT, a.pos"))
save("alphamissense-all", scored(("", ""), "", "try_cast(a.chr AS INT) NULLS LAST, a.chr, a.pos, a.ref, a.alt, a.uid"))
con.close(); work.unlink()
