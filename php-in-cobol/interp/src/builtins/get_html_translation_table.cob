>>SOURCE FORMAT IS FREE
*> get_html_translation_table(table, flags, charset): array char => entity.
*> Covers the special characters (&, <, >, and the quotes selected by flags)
*> with the entity names of the doctype (ENT_XML1/ENT_XHTML/ENT_HTML5/HTML 4.01).
*> HTML_ENTITIES does not yet include the named-entity table: it gives the
*> same set as HTML_SPECIALCHARS.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_get_html_translation_table.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==vc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cs==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ta==.
01 latin   BINARY-LONG VALUE 0.
01 one-n   BINARY-LONG VALUE 1.
01 three-n BINARY-LONG VALUE 3.
01 two-n   BINARY-LONG VALUE 2.
01 ok      BINARY-LONG.
01 h       BINARY-LONG.
01 flags   BINARY-DOUBLE SIGNED.
01 q       BINARY-DOUBLE SIGNED.
01 r       BINARY-DOUBLE SIGNED.
01 dt      BINARY-DOUBLE SIGNED.
01 dbl     BINARY-DOUBLE SIGNED.
01 k-s     PIC X(1).
01 k-n     BINARY-LONG.
01 v-s     PIC X(8).
01 v-n     BINARY-LONG.
01 tbl     BINARY-DOUBLE SIGNED.
01 ht-ix   BINARY-LONG.
01 ht-nl   BINARY-LONG.
01 ht-u    BINARY-DOUBLE SIGNED.
01 ht-q    BINARY-DOUBLE SIGNED.
01 ht-b1   BINARY-DOUBLE SIGNED.
01 ht-b2   BINARY-DOUBLE SIGNED.
01 ht-b3   BINARY-DOUBLE SIGNED.
01 ht-r    BINARY-DOUBLE SIGNED.
01 ub      PIC X(3).
01 ulen    BINARY-LONG.
01 vb      PIC X(16).
01 vlen    BINARY-LONG.
01 win      BINARY-LONG VALUE 0.
01 ch-b     BINARY-DOUBLE SIGNED.
01 cp-found BINARY-LONG.
01 cp-k     BINARY-LONG.
01 cs-up    PIC X(32).
*> Windows-1252 bytes 0x80..0x9F: code point of each (0 = undefined byte)
01 CP-DATA.
    05 FILLER PIC X(6) VALUE "008364".
    05 FILLER PIC X(6) VALUE "000000".
    05 FILLER PIC X(6) VALUE "008218".
    05 FILLER PIC X(6) VALUE "000402".
    05 FILLER PIC X(6) VALUE "008222".
    05 FILLER PIC X(6) VALUE "008230".
    05 FILLER PIC X(6) VALUE "008224".
    05 FILLER PIC X(6) VALUE "008225".
    05 FILLER PIC X(6) VALUE "000710".
    05 FILLER PIC X(6) VALUE "008240".
    05 FILLER PIC X(6) VALUE "000352".
    05 FILLER PIC X(6) VALUE "008249".
    05 FILLER PIC X(6) VALUE "000338".
    05 FILLER PIC X(6) VALUE "000000".
    05 FILLER PIC X(6) VALUE "000381".
    05 FILLER PIC X(6) VALUE "000000".
    05 FILLER PIC X(6) VALUE "000000".
    05 FILLER PIC X(6) VALUE "008216".
    05 FILLER PIC X(6) VALUE "008217".
    05 FILLER PIC X(6) VALUE "008220".
    05 FILLER PIC X(6) VALUE "008221".
    05 FILLER PIC X(6) VALUE "008226".
    05 FILLER PIC X(6) VALUE "008211".
    05 FILLER PIC X(6) VALUE "008212".
    05 FILLER PIC X(6) VALUE "000732".
    05 FILLER PIC X(6) VALUE "008482".
    05 FILLER PIC X(6) VALUE "000353".
    05 FILLER PIC X(6) VALUE "008250".
    05 FILLER PIC X(6) VALUE "000339".
    05 FILLER PIC X(6) VALUE "000000".
    05 FILLER PIC X(6) VALUE "000382".
    05 FILLER PIC X(6) VALUE "000376".
01 CP-TAB REDEFINES CP-DATA.
    05 CP-CODE OCCURS 32 TIMES PIC 9(6).
*> HTML 4.01 named entities (without quot, amp, lt, gt: added above)
01 HT-DATA.
    05 FILLER PIC X(14) VALUE "nbsp    000160".
    05 FILLER PIC X(14) VALUE "iexcl   000161".
    05 FILLER PIC X(14) VALUE "cent    000162".
    05 FILLER PIC X(14) VALUE "pound   000163".
    05 FILLER PIC X(14) VALUE "curren  000164".
    05 FILLER PIC X(14) VALUE "yen     000165".
    05 FILLER PIC X(14) VALUE "brvbar  000166".
    05 FILLER PIC X(14) VALUE "sect    000167".
    05 FILLER PIC X(14) VALUE "uml     000168".
    05 FILLER PIC X(14) VALUE "copy    000169".
    05 FILLER PIC X(14) VALUE "ordf    000170".
    05 FILLER PIC X(14) VALUE "laquo   000171".
    05 FILLER PIC X(14) VALUE "not     000172".
    05 FILLER PIC X(14) VALUE "shy     000173".
    05 FILLER PIC X(14) VALUE "reg     000174".
    05 FILLER PIC X(14) VALUE "macr    000175".
    05 FILLER PIC X(14) VALUE "deg     000176".
    05 FILLER PIC X(14) VALUE "plusmn  000177".
    05 FILLER PIC X(14) VALUE "sup2    000178".
    05 FILLER PIC X(14) VALUE "sup3    000179".
    05 FILLER PIC X(14) VALUE "acute   000180".
    05 FILLER PIC X(14) VALUE "micro   000181".
    05 FILLER PIC X(14) VALUE "para    000182".
    05 FILLER PIC X(14) VALUE "middot  000183".
    05 FILLER PIC X(14) VALUE "cedil   000184".
    05 FILLER PIC X(14) VALUE "sup1    000185".
    05 FILLER PIC X(14) VALUE "ordm    000186".
    05 FILLER PIC X(14) VALUE "raquo   000187".
    05 FILLER PIC X(14) VALUE "frac14  000188".
    05 FILLER PIC X(14) VALUE "frac12  000189".
    05 FILLER PIC X(14) VALUE "frac34  000190".
    05 FILLER PIC X(14) VALUE "iquest  000191".
    05 FILLER PIC X(14) VALUE "Agrave  000192".
    05 FILLER PIC X(14) VALUE "Aacute  000193".
    05 FILLER PIC X(14) VALUE "Acirc   000194".
    05 FILLER PIC X(14) VALUE "Atilde  000195".
    05 FILLER PIC X(14) VALUE "Auml    000196".
    05 FILLER PIC X(14) VALUE "Aring   000197".
    05 FILLER PIC X(14) VALUE "AElig   000198".
    05 FILLER PIC X(14) VALUE "Ccedil  000199".
    05 FILLER PIC X(14) VALUE "Egrave  000200".
    05 FILLER PIC X(14) VALUE "Eacute  000201".
    05 FILLER PIC X(14) VALUE "Ecirc   000202".
    05 FILLER PIC X(14) VALUE "Euml    000203".
    05 FILLER PIC X(14) VALUE "Igrave  000204".
    05 FILLER PIC X(14) VALUE "Iacute  000205".
    05 FILLER PIC X(14) VALUE "Icirc   000206".
    05 FILLER PIC X(14) VALUE "Iuml    000207".
    05 FILLER PIC X(14) VALUE "ETH     000208".
    05 FILLER PIC X(14) VALUE "Ntilde  000209".
    05 FILLER PIC X(14) VALUE "Ograve  000210".
    05 FILLER PIC X(14) VALUE "Oacute  000211".
    05 FILLER PIC X(14) VALUE "Ocirc   000212".
    05 FILLER PIC X(14) VALUE "Otilde  000213".
    05 FILLER PIC X(14) VALUE "Ouml    000214".
    05 FILLER PIC X(14) VALUE "times   000215".
    05 FILLER PIC X(14) VALUE "Oslash  000216".
    05 FILLER PIC X(14) VALUE "Ugrave  000217".
    05 FILLER PIC X(14) VALUE "Uacute  000218".
    05 FILLER PIC X(14) VALUE "Ucirc   000219".
    05 FILLER PIC X(14) VALUE "Uuml    000220".
    05 FILLER PIC X(14) VALUE "Yacute  000221".
    05 FILLER PIC X(14) VALUE "THORN   000222".
    05 FILLER PIC X(14) VALUE "szlig   000223".
    05 FILLER PIC X(14) VALUE "agrave  000224".
    05 FILLER PIC X(14) VALUE "aacute  000225".
    05 FILLER PIC X(14) VALUE "acirc   000226".
    05 FILLER PIC X(14) VALUE "atilde  000227".
    05 FILLER PIC X(14) VALUE "auml    000228".
    05 FILLER PIC X(14) VALUE "aring   000229".
    05 FILLER PIC X(14) VALUE "aelig   000230".
    05 FILLER PIC X(14) VALUE "ccedil  000231".
    05 FILLER PIC X(14) VALUE "egrave  000232".
    05 FILLER PIC X(14) VALUE "eacute  000233".
    05 FILLER PIC X(14) VALUE "ecirc   000234".
    05 FILLER PIC X(14) VALUE "euml    000235".
    05 FILLER PIC X(14) VALUE "igrave  000236".
    05 FILLER PIC X(14) VALUE "iacute  000237".
    05 FILLER PIC X(14) VALUE "icirc   000238".
    05 FILLER PIC X(14) VALUE "iuml    000239".
    05 FILLER PIC X(14) VALUE "eth     000240".
    05 FILLER PIC X(14) VALUE "ntilde  000241".
    05 FILLER PIC X(14) VALUE "ograve  000242".
    05 FILLER PIC X(14) VALUE "oacute  000243".
    05 FILLER PIC X(14) VALUE "ocirc   000244".
    05 FILLER PIC X(14) VALUE "otilde  000245".
    05 FILLER PIC X(14) VALUE "ouml    000246".
    05 FILLER PIC X(14) VALUE "divide  000247".
    05 FILLER PIC X(14) VALUE "oslash  000248".
    05 FILLER PIC X(14) VALUE "ugrave  000249".
    05 FILLER PIC X(14) VALUE "uacute  000250".
    05 FILLER PIC X(14) VALUE "ucirc   000251".
    05 FILLER PIC X(14) VALUE "uuml    000252".
    05 FILLER PIC X(14) VALUE "yacute  000253".
    05 FILLER PIC X(14) VALUE "thorn   000254".
    05 FILLER PIC X(14) VALUE "yuml    000255".
    05 FILLER PIC X(14) VALUE "OElig   000338".
    05 FILLER PIC X(14) VALUE "oelig   000339".
    05 FILLER PIC X(14) VALUE "Scaron  000352".
    05 FILLER PIC X(14) VALUE "scaron  000353".
    05 FILLER PIC X(14) VALUE "Yuml    000376".
    05 FILLER PIC X(14) VALUE "fnof    000402".
    05 FILLER PIC X(14) VALUE "circ    000710".
    05 FILLER PIC X(14) VALUE "tilde   000732".
    05 FILLER PIC X(14) VALUE "Alpha   000913".
    05 FILLER PIC X(14) VALUE "Beta    000914".
    05 FILLER PIC X(14) VALUE "Gamma   000915".
    05 FILLER PIC X(14) VALUE "Delta   000916".
    05 FILLER PIC X(14) VALUE "Epsilon 000917".
    05 FILLER PIC X(14) VALUE "Zeta    000918".
    05 FILLER PIC X(14) VALUE "Eta     000919".
    05 FILLER PIC X(14) VALUE "Theta   000920".
    05 FILLER PIC X(14) VALUE "Iota    000921".
    05 FILLER PIC X(14) VALUE "Kappa   000922".
    05 FILLER PIC X(14) VALUE "Lambda  000923".
    05 FILLER PIC X(14) VALUE "Mu      000924".
    05 FILLER PIC X(14) VALUE "Nu      000925".
    05 FILLER PIC X(14) VALUE "Xi      000926".
    05 FILLER PIC X(14) VALUE "Omicron 000927".
    05 FILLER PIC X(14) VALUE "Pi      000928".
    05 FILLER PIC X(14) VALUE "Rho     000929".
    05 FILLER PIC X(14) VALUE "Sigma   000931".
    05 FILLER PIC X(14) VALUE "Tau     000932".
    05 FILLER PIC X(14) VALUE "Upsilon 000933".
    05 FILLER PIC X(14) VALUE "Phi     000934".
    05 FILLER PIC X(14) VALUE "Chi     000935".
    05 FILLER PIC X(14) VALUE "Psi     000936".
    05 FILLER PIC X(14) VALUE "Omega   000937".
    05 FILLER PIC X(14) VALUE "alpha   000945".
    05 FILLER PIC X(14) VALUE "beta    000946".
    05 FILLER PIC X(14) VALUE "gamma   000947".
    05 FILLER PIC X(14) VALUE "delta   000948".
    05 FILLER PIC X(14) VALUE "epsilon 000949".
    05 FILLER PIC X(14) VALUE "zeta    000950".
    05 FILLER PIC X(14) VALUE "eta     000951".
    05 FILLER PIC X(14) VALUE "theta   000952".
    05 FILLER PIC X(14) VALUE "iota    000953".
    05 FILLER PIC X(14) VALUE "kappa   000954".
    05 FILLER PIC X(14) VALUE "lambda  000955".
    05 FILLER PIC X(14) VALUE "mu      000956".
    05 FILLER PIC X(14) VALUE "nu      000957".
    05 FILLER PIC X(14) VALUE "xi      000958".
    05 FILLER PIC X(14) VALUE "omicron 000959".
    05 FILLER PIC X(14) VALUE "pi      000960".
    05 FILLER PIC X(14) VALUE "rho     000961".
    05 FILLER PIC X(14) VALUE "sigmaf  000962".
    05 FILLER PIC X(14) VALUE "sigma   000963".
    05 FILLER PIC X(14) VALUE "tau     000964".
    05 FILLER PIC X(14) VALUE "upsilon 000965".
    05 FILLER PIC X(14) VALUE "phi     000966".
    05 FILLER PIC X(14) VALUE "chi     000967".
    05 FILLER PIC X(14) VALUE "psi     000968".
    05 FILLER PIC X(14) VALUE "omega   000969".
    05 FILLER PIC X(14) VALUE "thetasym000977".
    05 FILLER PIC X(14) VALUE "upsih   000978".
    05 FILLER PIC X(14) VALUE "piv     000982".
    05 FILLER PIC X(14) VALUE "ensp    008194".
    05 FILLER PIC X(14) VALUE "emsp    008195".
    05 FILLER PIC X(14) VALUE "thinsp  008201".
    05 FILLER PIC X(14) VALUE "zwnj    008204".
    05 FILLER PIC X(14) VALUE "zwj     008205".
    05 FILLER PIC X(14) VALUE "lrm     008206".
    05 FILLER PIC X(14) VALUE "rlm     008207".
    05 FILLER PIC X(14) VALUE "ndash   008211".
    05 FILLER PIC X(14) VALUE "mdash   008212".
    05 FILLER PIC X(14) VALUE "lsquo   008216".
    05 FILLER PIC X(14) VALUE "rsquo   008217".
    05 FILLER PIC X(14) VALUE "sbquo   008218".
    05 FILLER PIC X(14) VALUE "ldquo   008220".
    05 FILLER PIC X(14) VALUE "rdquo   008221".
    05 FILLER PIC X(14) VALUE "bdquo   008222".
    05 FILLER PIC X(14) VALUE "dagger  008224".
    05 FILLER PIC X(14) VALUE "Dagger  008225".
    05 FILLER PIC X(14) VALUE "bull    008226".
    05 FILLER PIC X(14) VALUE "hellip  008230".
    05 FILLER PIC X(14) VALUE "permil  008240".
    05 FILLER PIC X(14) VALUE "prime   008242".
    05 FILLER PIC X(14) VALUE "Prime   008243".
    05 FILLER PIC X(14) VALUE "lsaquo  008249".
    05 FILLER PIC X(14) VALUE "rsaquo  008250".
    05 FILLER PIC X(14) VALUE "oline   008254".
    05 FILLER PIC X(14) VALUE "frasl   008260".
    05 FILLER PIC X(14) VALUE "euro    008364".
    05 FILLER PIC X(14) VALUE "image   008465".
    05 FILLER PIC X(14) VALUE "weierp  008472".
    05 FILLER PIC X(14) VALUE "real    008476".
    05 FILLER PIC X(14) VALUE "trade   008482".
    05 FILLER PIC X(14) VALUE "alefsym 008501".
    05 FILLER PIC X(14) VALUE "larr    008592".
    05 FILLER PIC X(14) VALUE "uarr    008593".
    05 FILLER PIC X(14) VALUE "rarr    008594".
    05 FILLER PIC X(14) VALUE "darr    008595".
    05 FILLER PIC X(14) VALUE "harr    008596".
    05 FILLER PIC X(14) VALUE "crarr   008629".
    05 FILLER PIC X(14) VALUE "lArr    008656".
    05 FILLER PIC X(14) VALUE "uArr    008657".
    05 FILLER PIC X(14) VALUE "rArr    008658".
    05 FILLER PIC X(14) VALUE "dArr    008659".
    05 FILLER PIC X(14) VALUE "hArr    008660".
    05 FILLER PIC X(14) VALUE "forall  008704".
    05 FILLER PIC X(14) VALUE "part    008706".
    05 FILLER PIC X(14) VALUE "exist   008707".
    05 FILLER PIC X(14) VALUE "empty   008709".
    05 FILLER PIC X(14) VALUE "nabla   008711".
    05 FILLER PIC X(14) VALUE "isin    008712".
    05 FILLER PIC X(14) VALUE "notin   008713".
    05 FILLER PIC X(14) VALUE "ni      008715".
    05 FILLER PIC X(14) VALUE "prod    008719".
    05 FILLER PIC X(14) VALUE "sum     008721".
    05 FILLER PIC X(14) VALUE "minus   008722".
    05 FILLER PIC X(14) VALUE "lowast  008727".
    05 FILLER PIC X(14) VALUE "radic   008730".
    05 FILLER PIC X(14) VALUE "prop    008733".
    05 FILLER PIC X(14) VALUE "infin   008734".
    05 FILLER PIC X(14) VALUE "ang     008736".
    05 FILLER PIC X(14) VALUE "and     008743".
    05 FILLER PIC X(14) VALUE "or      008744".
    05 FILLER PIC X(14) VALUE "cap     008745".
    05 FILLER PIC X(14) VALUE "cup     008746".
    05 FILLER PIC X(14) VALUE "int     008747".
    05 FILLER PIC X(14) VALUE "there4  008756".
    05 FILLER PIC X(14) VALUE "sim     008764".
    05 FILLER PIC X(14) VALUE "cong    008773".
    05 FILLER PIC X(14) VALUE "asymp   008776".
    05 FILLER PIC X(14) VALUE "ne      008800".
    05 FILLER PIC X(14) VALUE "equiv   008801".
    05 FILLER PIC X(14) VALUE "le      008804".
    05 FILLER PIC X(14) VALUE "ge      008805".
    05 FILLER PIC X(14) VALUE "sub     008834".
    05 FILLER PIC X(14) VALUE "sup     008835".
    05 FILLER PIC X(14) VALUE "nsub    008836".
    05 FILLER PIC X(14) VALUE "sube    008838".
    05 FILLER PIC X(14) VALUE "supe    008839".
    05 FILLER PIC X(14) VALUE "oplus   008853".
    05 FILLER PIC X(14) VALUE "otimes  008855".
    05 FILLER PIC X(14) VALUE "perp    008869".
    05 FILLER PIC X(14) VALUE "sdot    008901".
    05 FILLER PIC X(14) VALUE "lceil   008968".
    05 FILLER PIC X(14) VALUE "rceil   008969".
    05 FILLER PIC X(14) VALUE "lfloor  008970".
    05 FILLER PIC X(14) VALUE "rfloor  008971".
    05 FILLER PIC X(14) VALUE "lang    009001".
    05 FILLER PIC X(14) VALUE "rang    009002".
    05 FILLER PIC X(14) VALUE "loz     009674".
    05 FILLER PIC X(14) VALUE "spades  009824".
    05 FILLER PIC X(14) VALUE "clubs   009827".
    05 FILLER PIC X(14) VALUE "hearts  009829".
    05 FILLER PIC X(14) VALUE "diams   009830".
01 HT-TAB REDEFINES HT-DATA.
    05 HT-E OCCURS 248 TIMES.
        10 HT-NAME PIC X(8).
        10 HT-CP   PIC 9(6).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n three-n ok
    IF ok = 0 GOBACK END-IF
    IF BI-ARGC >= one-n
        CALL "bi_arg" USING BI-CALL one-n ta
        IF ta-t = T-FLOAT
            CALL "rt_throw" USING
                "TypeError\" "get_html_translation_table(): Argument #1 ($table) must be of type int, float given\"
            GOBACK
        END-IF
    END-IF
    MOVE 11 TO flags
    IF BI-ARGC >= two-n
        CALL "bi_int" USING BI-CALL two-n flags
    END-IF
    *> doctype: 0 HTML 4.01, 1 XML 1.0, 2 XHTML, 3 HTML 5
    DIVIDE flags BY 16 GIVING q REMAINDER r
    DIVIDE q BY 4 GIVING r REMAINDER dt
    CALL "arr_alloc" USING h
    *> &amp; &lt; &gt; always
    MOVE "&" TO k-s
    MOVE 1 TO k-n
    MOVE "&amp;" TO v-s
    MOVE 5 TO v-n
    PERFORM ADD-PAIR
    MOVE "<" TO k-s
    MOVE "&lt;" TO v-s
    MOVE 4 TO v-n
    PERFORM ADD-PAIR
    MOVE ">" TO k-s
    MOVE "&gt;" TO v-s
    MOVE 4 TO v-n
    PERFORM ADD-PAIR
    *> bit 0 (ENT_HTML_QUOTE_SINGLE): single quote
    *> bit 1 (ENT_HTML_QUOTE_DOUBLE, ENT_COMPAT): double quote
    DIVIDE flags BY 2 GIVING q REMAINDER r
    IF r = 1
        MOVE "'" TO k-s
        MOVE 1 TO k-n
        IF dt = 1 OR dt = 3
            MOVE "&apos;" TO v-s
            MOVE 6 TO v-n
        ELSE
            MOVE "&#039;" TO v-s
            MOVE 6 TO v-n
        END-IF
        PERFORM ADD-PAIR
    END-IF
    DIVIDE q BY 2 GIVING r REMAINDER dbl
    IF dbl = 1
        MOVE x"22" TO k-s
        MOVE 1 TO k-n
        MOVE "&quot;" TO v-s
        MOVE 6 TO v-n
        PERFORM ADD-PAIR
    END-IF
    *> table arg 1 = HTML_ENTITIES (1): HTML 4.01 named entities
    MOVE 0 TO tbl
    IF BI-ARGC >= one-n
        CALL "bi_int" USING BI-CALL one-n tbl
    END-IF
    *> charset arg 3 ISO-8859-1: single-byte keys, only code points up to 255
    MOVE 0 TO latin
    MOVE 0 TO win
    IF BI-ARGC >= three-n
        CALL "bi_str" USING BI-CALL three-n cs
        IF cs-t = T-STRING AND cs-i > 0 AND cs-i <= 32
            MOVE FUNCTION UPPER-CASE(g-heap(cs-h:cs-i)) TO cs-up
            IF cs-i = 10 AND cs-up(1:10) = "ISO-8859-1"
                MOVE 1 TO latin
            END-IF
            IF cs-i = 12 AND cs-up(1:12) = "WINDOWS-1252"
                MOVE 1 TO win
            END-IF
            IF cs-i = 6 AND cs-up(1:6) = "CP1252"
                MOVE 1 TO win
            END-IF
        END-IF
    END-IF
    IF tbl = 1 AND dt = 0
        PERFORM VARYING ht-ix FROM 1 BY 1 UNTIL ht-ix > 248
            PERFORM ADD-NAMED
        END-PERFORM
    END-IF
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    GOBACK.

ADD-NAMED.
    MOVE HT-CP(ht-ix) TO ht-u
    IF win = 1
        *> Windows-1252: Latin-1 range is the byte; 0x80..0x9F come from CP-TAB
        IF ht-u >= 160 AND ht-u < 256
            MOVE ht-u TO ch-b
            MOVE 1 TO cp-found
        ELSE
            PERFORM WIN-BYTE
        END-IF
        IF cp-found = 0
            EXIT PARAGRAPH
        END-IF
        MOVE 1 TO ulen
        MOVE FUNCTION CHAR(ch-b + 1) TO ub(1:1)
    ELSE
    IF latin = 1
        IF ht-u > 255
            EXIT PARAGRAPH
        END-IF
        *> ISO-8859-1: the code point is the single byte
        MOVE 1 TO ulen
        MOVE FUNCTION CHAR(ht-u + 1) TO ub(1:1)
    ELSE
    *> UTF-8 bytes of the code point
    IF ht-u < 2048
        DIVIDE ht-u BY 64 GIVING ht-q REMAINDER ht-r
        COMPUTE ht-b1 = 192 + ht-q
        COMPUTE ht-b2 = 128 + ht-r
        MOVE 2 TO ulen
        MOVE FUNCTION CHAR(ht-b1 + 1) TO ub(1:1)
        MOVE FUNCTION CHAR(ht-b2 + 1) TO ub(2:1)
    ELSE
        DIVIDE ht-u BY 64 GIVING ht-q REMAINDER ht-r
        COMPUTE ht-b3 = 128 + ht-r
        DIVIDE ht-q BY 64 GIVING ht-q REMAINDER ht-r
        COMPUTE ht-b2 = 128 + ht-r
        COMPUTE ht-b1 = 224 + ht-q
        MOVE 3 TO ulen
        MOVE FUNCTION CHAR(ht-b1 + 1) TO ub(1:1)
        MOVE FUNCTION CHAR(ht-b2 + 1) TO ub(2:1)
        MOVE FUNCTION CHAR(ht-b3 + 1) TO ub(3:1)
    END-IF
    END-IF
    END-IF
    *> key: the character; value: &name;
    MOVE FUNCTION LENGTH(FUNCTION TRIM(HT-NAME(ht-ix))) TO ht-nl
    MOVE SPACES TO vb
    MOVE "&" TO vb(1:1)
    MOVE HT-NAME(ht-ix)(1:ht-nl) TO vb(2:ht-nl)
    COMPUTE vlen = ht-nl + 2
    MOVE ";" TO vb(vlen:1)
    CALL "str_make" USING ub ulen kc
    CALL "str_make" USING vb vlen vc
    CALL "arr_set" USING h kc vc.

WIN-BYTE.
    MOVE 0 TO cp-found
    PERFORM VARYING cp-k FROM 1 BY 1 UNTIL cp-k > 32 OR cp-found = 1
        IF CP-CODE(cp-k) = ht-u
            MOVE 1 TO cp-found
            COMPUTE ch-b = 127 + cp-k
        END-IF
    END-PERFORM.

ADD-PAIR.
    MOVE 1 TO k-n
    CALL "str_make" USING k-s k-n kc
    CALL "str_make" USING v-s v-n vc
    CALL "arr_set" USING h kc vc.
END PROGRAM bi_get_html_translation_table.
