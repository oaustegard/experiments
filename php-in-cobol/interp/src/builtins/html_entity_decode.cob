>>SOURCE FORMAT IS FREE
*> html_entity_decode(string, flags = ENT_QUOTES, encoding): numeric entities
*> (&#38; &#x26;) and a table of common named entities, output as UTF-8.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_html_entity_decode.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n   BINARY-LONG VALUE 1.
01 three-n BINARY-LONG VALUE 3.
01 two-n   BINARY-LONG VALUE 2.
01 ok      BINARY-LONG.
01 fl      BINARY-DOUBLE SIGNED VALUE 3.
01 flv     BINARY-DOUBLE SIGNED.
01 i       BINARY-DOUBLE SIGNED.
01 j       BINARY-DOUBLE SIGNED.
01 k       BINARY-DOUBLE SIGNED.
01 lim     BINARY-DOUBLE SIGNED.
01 semi    BINARY-DOUBLE SIGNED.
01 nlen    BINARY-DOUBLE SIGNED.
01 cp      BINARY-DOUBLE SIGNED.
01 cp2     BINARY-DOUBLE SIGNED.
01 ekey    PIC X(32).
01 base    BINARY-DOUBLE SIGNED.
01 p       BINARY-DOUBLE SIGNED.
01 dv      BINARY-DOUBLE SIGNED.
01 bad     BINARY-LONG.
01 dok     BINARY-LONG.
01 done    BINARY-LONG.
01 o       BINARY-LONG.
01 bv      BINARY-DOUBLE SIGNED.
01 chx      PIC X.
01 cc      PIC X.
01 nm      PIC X(32).
01 ob      PIC X(1).
01 koi    BINARY-LONG VALUE 0.
01 w51    BINARY-LONG VALUE 0.
01 iso    BINARY-LONG VALUE 0.
01 mac    BINARY-LONG VALUE 0.
01 lat1   BINARY-LONG VALUE 0.
01 win    BINARY-LONG VALUE 0.
01 kk     BINARY-DOUBLE SIGNED.
01 kfound BINARY-DOUBLE SIGNED.
01 csl     PIC X(256).
01 csok    BINARY-LONG.
01 wmsg    PIC X(4096).
COPY "cell.cpy" REPLACING ==:X:== BY ==s2==.
*> KOI8-R upper half (bytes 128..255) as 5-digit Unicode code points
01 koi-tab-data.
    05 FILLER PIC X(80) VALUE "09472094740948409488094920949609500095080951609524095320960009604096080961209616".
    05 FILLER PIC X(80) VALUE "09617096180961908992096320872908730087760880408805001600899300176001780018300247".
    05 FILLER PIC X(80) VALUE "09552095530955401105095550955609557095580955909560095610956209563095640956509566".
    05 FILLER PIC X(80) VALUE "09567095680956901025095700957109572095730957409575095760957709578095790958000169".
    05 FILLER PIC X(80) VALUE "01102010720107301094010760107701092010750109301080010810108201083010840108501086".
    05 FILLER PIC X(80) VALUE "01087011030108801089010900109101078010740110001099010790109601101010970109501098".
    05 FILLER PIC X(80) VALUE "01070010400104101062010440104501060010430106101048010490105001051010520105301054".
    05 FILLER PIC X(80) VALUE "01055010710105601057010580105901046010420106801067010470106401069010650106301066".
01 koi-tab REDEFINES koi-tab-data.
    05 koi-cp PIC 9(5) OCCURS 128 TIMES.
*> MacRoman upper half (bytes 128..255) as 5-digit Unicode code points
01 mac-tab-data.
    05 FILLER PIC X(80) VALUE "00196001970019900201002090021400220002250022400226002280022700229002310023300232".
    05 FILLER PIC X(80) VALUE "00234002350023700236002380023900241002430024200244002460024500250002490025100252".
    05 FILLER PIC X(80) VALUE "08224001760016200163001670822600182002230017400169084820018000168088000019800216".
    05 FILLER PIC X(80) VALUE "08734001770880408805001650018108706087210871900960087470017000186009370023000248".
    05 FILLER PIC X(80) VALUE "00191001610017208730004020877608710001710018708230001600019200195002130033800339".
    05 FILLER PIC X(80) VALUE "08211082120822008221082160821700247096740025500376082600836408249082506425764258".
    05 FILLER PIC X(80) VALUE "08225001830821808222082400019400202001930020300200002050020600207002040021100212".
    05 FILLER PIC X(80) VALUE "63743002100021800219002170030500710007320017500728007290073000184007330073100711".
01 mac-tab REDEFINES mac-tab-data.
    05 mac-cp PIC 9(5) OCCURS 128 TIMES.
01 h4k BINARY-DOUBLE SIGNED.
01 H4-DATA.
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
01 H4-TAB REDEFINES H4-DATA.
    05 H4-E OCCURS 248 TIMES.
        10 H4-NAME PIC X(8).
        10 H4-CP   PIC 9(6).
*> WINDOWS-1251 upper half (bytes 128..255) as Unicode code points; 0 = undefined
01 win-tab-data.
    05 FILLER PIC X(80) VALUE "01026010270821801107082220823008224082250836408240010330824901034010360103501039".
    05 FILLER PIC X(80) VALUE "01106082160821708220082210822608211082120000008482011130825001114011160111501119".
    05 FILLER PIC X(80) VALUE "00160010380111801032001640116800166001670102500169010280017100172001730017401031".
    05 FILLER PIC X(80) VALUE "00176001770103001110011690018100182001830110508470011080018701112010290110901111".
    05 FILLER PIC X(80) VALUE "01040010410104201043010440104501046010470104801049010500105101052010530105401055".
    05 FILLER PIC X(80) VALUE "01056010570105801059010600106101062010630106401065010660106701068010690107001071".
    05 FILLER PIC X(80) VALUE "01072010730107401075010760107701078010790108001081010820108301084010850108601087".
    05 FILLER PIC X(80) VALUE "01088010890109001091010920109301094010950109601097010980109901100011010110201103".
01 win-tab REDEFINES win-tab-data.
    05 win-cp PIC 9(5) OCCURS 128 TIMES.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE 3 TO fl
    IF BI-ARGC >= 2
        CALL "bi_int" USING BI-CALL two-n flv
        MOVE flv TO fl
    END-IF
    *> charset KOI8-R: numeric entities become single KOI8-R bytes
    MOVE 0 TO koi
    MOVE 0 TO iso
    MOVE 0 TO mac
    MOVE 0 TO lat1
    MOVE 0 TO win
    IF BI-ARGC >= 3
        CALL "bi_str" USING BI-CALL three-n s2
        IF s2-i = 6 AND s2-h > 0
            IF FUNCTION UPPER-CASE(g-heap(s2-h:6)) = "KOI8-R"
                MOVE 1 TO koi
            END-IF
            IF FUNCTION UPPER-CASE(g-heap(s2-h:6)) = "CP1252"
                MOVE 1 TO win
            END-IF
        END-IF
        *> charset WINDOWS-1252: single bytes, Latin-1 plus the 0x80-0x9F block
        IF s2-i = 12 AND s2-h > 0
            IF FUNCTION UPPER-CASE(g-heap(s2-h:12)) = "WINDOWS-1252"
                MOVE 1 TO win
            END-IF
        END-IF
        IF (s2-i = 12 AND s2-h > 0)
            IF FUNCTION UPPER-CASE(g-heap(s2-h:12)) = "WINDOWS-1251"
                MOVE 1 TO w51
            END-IF
        END-IF
        IF (s2-i = 6 AND s2-h > 0)
            IF FUNCTION UPPER-CASE(g-heap(s2-h:6)) = "CP1251"
                MOVE 1 TO w51
            END-IF
        END-IF
        *> charset ISO-8859-15: single bytes, Latin-1 except the 8 remapped positions
        *> charset MacRoman: single bytes, Unicode code points from mac-tab
        IF s2-i = 8 AND s2-h > 0
            IF FUNCTION UPPER-CASE(g-heap(s2-h:8)) = "MACROMAN"
                MOVE 1 TO mac
            END-IF
        END-IF
        *> charset ISO-8859-1: code points 0..255 are single bytes, larger ones stay as text
        IF s2-i = 10 AND s2-h > 0
            IF FUNCTION UPPER-CASE(g-heap(s2-h:10)) = "ISO-8859-1"
                MOVE 1 TO lat1
            END-IF
        END-IF
        IF s2-i = 11 AND s2-h > 0
            IF FUNCTION UPPER-CASE(g-heap(s2-h:11)) = "ISO-8859-15"
                MOVE 1 TO iso
            END-IF
        END-IF
        *> a charset not in the list below is a warning; the text is UTF-8 anyway
        IF s2-i > 0
            MOVE FUNCTION UPPER-CASE(g-heap(s2-h:s2-i)) TO csl
            MOVE 0 TO csok
            IF csl = "UTF-8" OR csl = "UTF8" OR csl = "ISO-8859-1" OR csl = "ISO8859-1"
               OR csl = "ISO-8859-15" OR csl = "ISO8859-15" OR csl = "ISO-8859-5"
               OR csl = "ISO8859-5" OR csl = "CP866" OR csl = "IBM866" OR csl = "866"
               OR csl = "CP1251" OR csl = "WINDOWS-1251" OR csl = "1251"
               OR csl = "CP1252" OR csl = "WINDOWS-1252" OR csl = "1252"
               OR csl = "KOI8-R" OR csl = "KOI8R" OR csl = "BIG5" OR csl = "950"
               OR csl = "GB2312" OR csl = "936" OR csl = "BIG5-HKSCS"
               OR csl = "SJIS" OR csl = "SHIFT_JIS" OR csl = "SJIS-WIN" OR csl = "CP932"
               OR csl(1:3) = "EUC" OR csl = "MACROMAN"
                MOVE 1 TO csok
            END-IF
            IF csok = 0 AND g-silence = 0
                MOVE SPACES TO wmsg
                STRING "html_entity_decode(): Charset """ DELIMITED BY SIZE
                       g-heap(s2-h:s2-i) DELIMITED BY SIZE
                       """ is not supported, assuming UTF-8\" DELIMITED BY SIZE
                    INTO wmsg
                END-STRING
                CALL "rt_warn" USING wmsg
            END-IF
        END-IF
    END-IF
    MOVE g-htop TO o
    MOVE 1 TO i
    PERFORM UNTIL i > s-i
        MOVE g-heap(s-h + i - 1:1) TO chx
        MOVE 0 TO done
        IF chx = "&"
            PERFORM TRY-ENT
        END-IF
        IF done = 0
            MOVE chx TO g-heap(g-htop:1)
            ADD 1 TO g-htop
        END-IF
        ADD 1 TO i
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.

*> Try to decode the entity starting at i (the "&"). On success sets done=1,
*> emits the character and moves i to the ";".
TRY-ENT.
    COMPUTE j = i + 1
    MOVE 0 TO semi
    COMPUTE lim = i + 33
    IF lim > s-i MOVE s-i TO lim END-IF
    PERFORM VARYING k FROM j BY 1 UNTIL k > lim OR semi > 0
        IF g-heap(s-h + k - 1:1) = ";" MOVE k TO semi END-IF
    END-PERFORM
    IF semi > 0
        COMPUTE nlen = semi - j
        IF nlen >= 1 AND nlen <= 32
            MOVE SPACES TO nm
            MOVE g-heap(s-h + j - 1:nlen) TO nm(1:nlen)
            MOVE 0 TO cp
            MOVE 0 TO cp2
            IF nm(1:1) = "#"
                PERFORM PARSE-NUM
            ELSE
                PERFORM NAMED-ENT
            END-IF
            *> quote characters are only decoded when their flag is set
            IF cp = 34 AND FUNCTION MOD(fl, 4) < 2 MOVE 0 TO cp END-IF
            IF cp = 39 AND FUNCTION MOD(fl, 2) = 0 MOVE 0 TO cp END-IF
            IF koi = 1
                MOVE 0 TO cp2
                IF cp >= 128 PERFORM KOI-MAP END-IF
            END-IF
            IF w51 = 1
                MOVE 0 TO cp2
                IF cp >= 128 PERFORM W51-MAP END-IF
            END-IF
            IF iso = 1
                MOVE 0 TO cp2
                IF cp >= 128 PERFORM ISO-MAP END-IF
            END-IF
            IF win = 1
                MOVE 0 TO cp2
                IF cp >= 128 PERFORM WIN-MAP END-IF
            END-IF
            *> MacRoman: U+007F is not encodable; U+0080..U+00FF only via mac-tab
            IF mac = 1
                MOVE 0 TO cp2
                IF cp = 127 MOVE 0 TO cp END-IF
                IF cp >= 128 PERFORM MAC-MAP END-IF
            END-IF
            IF lat1 = 1 AND cp > 255
                MOVE 0 TO cp
            END-IF
            IF cp > 0
                PERFORM PUT-CP
                IF cp2 > 0
                    MOVE cp2 TO cp
                    PERFORM PUT-CP
                END-IF
                MOVE semi TO i
                MOVE 1 TO done
            END-IF
        END-IF
    END-IF.

*> Map Unicode cp (>= 128) to its KOI8-R byte; cp becomes 0 if not encodable.
KOI-MAP.
    MOVE 0 TO kfound
    PERFORM VARYING kk FROM 1 BY 1 UNTIL kk > 128 OR kfound > 0
        IF koi-cp(kk) = cp MOVE kk TO kfound END-IF
    END-PERFORM
    IF kfound > 0
        COMPUTE cp = kfound + 127
    ELSE
        MOVE 0 TO cp
    END-IF.

*> Map Unicode cp (>= 128) to its MacRoman byte; cp becomes 0 if not encodable.
MAC-MAP.
    MOVE 0 TO kfound
    PERFORM VARYING kk FROM 1 BY 1 UNTIL kk > 128 OR kfound > 0
        IF mac-cp(kk) = cp MOVE kk TO kfound END-IF
    END-PERFORM
    IF kfound > 0
        COMPUTE cp = kfound + 127
    ELSE
        MOVE 0 TO cp
    END-IF.

*> Map Unicode cp (>= 128) to its WINDOWS-1251 byte; cp becomes 0 if not encodable.
W51-MAP.
    MOVE 0 TO kfound
    PERFORM VARYING kk FROM 1 BY 1 UNTIL kk > 128 OR kfound > 0
        IF win-cp(kk) = cp MOVE kk TO kfound END-IF
    END-PERFORM
    IF kfound > 0
        COMPUTE cp = kfound + 127
    ELSE
        MOVE 0 TO cp
    END-IF.

*> Map Unicode cp (>= 128) to its ISO-8859-15 byte; cp becomes 0 if not encodable.
ISO-MAP.
    EVALUATE cp
        WHEN 8364 MOVE 164 TO cp
        WHEN 352  MOVE 166 TO cp
        WHEN 353  MOVE 168 TO cp
        WHEN 381  MOVE 180 TO cp
        WHEN 382  MOVE 184 TO cp
        WHEN 338  MOVE 188 TO cp
        WHEN 339  MOVE 189 TO cp
        WHEN 376  MOVE 190 TO cp
        WHEN 164  WHEN 166  WHEN 168  WHEN 180
        WHEN 184  WHEN 188  WHEN 189  WHEN 190
            MOVE 0 TO cp
        WHEN 128 THRU 255
            CONTINUE
        WHEN OTHER
            MOVE 0 TO cp
    END-EVALUATE.

*> Map Unicode cp (>= 128) to its WINDOWS-1252 byte; cp becomes 0 if not encodable.
*> U+0081, U+008D, U+008F, U+0090, U+009D are undefined and stay undecoded.
WIN-MAP.
    EVALUATE cp
        WHEN 8364 MOVE 128 TO cp
        WHEN 8218 MOVE 130 TO cp
        WHEN 402  MOVE 131 TO cp
        WHEN 8222 MOVE 132 TO cp
        WHEN 8230 MOVE 133 TO cp
        WHEN 8224 MOVE 134 TO cp
        WHEN 8225 MOVE 135 TO cp
        WHEN 710  MOVE 136 TO cp
        WHEN 8240 MOVE 137 TO cp
        WHEN 352  MOVE 138 TO cp
        WHEN 8249 MOVE 139 TO cp
        WHEN 338  MOVE 140 TO cp
        WHEN 381  MOVE 142 TO cp
        WHEN 8216 MOVE 145 TO cp
        WHEN 8217 MOVE 146 TO cp
        WHEN 8220 MOVE 147 TO cp
        WHEN 8221 MOVE 148 TO cp
        WHEN 8226 MOVE 149 TO cp
        WHEN 8211 MOVE 150 TO cp
        WHEN 8212 MOVE 151 TO cp
        WHEN 732  MOVE 152 TO cp
        WHEN 8482 MOVE 153 TO cp
        WHEN 353  MOVE 154 TO cp
        WHEN 8250 MOVE 155 TO cp
        WHEN 339  MOVE 156 TO cp
        WHEN 382  MOVE 158 TO cp
        WHEN 376  MOVE 159 TO cp
        WHEN 160 THRU 255
            CONTINUE
        WHEN OTHER
            MOVE 0 TO cp
    END-EVALUATE.

PARSE-NUM.
    MOVE 10 TO base
    MOVE 2 TO p
    MOVE 0 TO bad
    IF nm(2:1) = "x" OR nm(2:1) = "X"
        MOVE 16 TO base
        MOVE 3 TO p
    END-IF
    IF nlen < p MOVE 1 TO bad END-IF
    PERFORM UNTIL p > nlen OR bad = 1
        PERFORM DIGIT-VAL
        IF dok = 0
            MOVE 1 TO bad
        ELSE
            COMPUTE cp = cp * base + dv
            IF cp > 1114111 MOVE 1 TO bad END-IF
        END-IF
        ADD 1 TO p
    END-PERFORM
    IF bad = 1 MOVE 0 TO cp END-IF
    IF cp >= 55296 AND cp <= 57343 MOVE 0 TO cp END-IF.

DIGIT-VAL.
    MOVE 0 TO dok
    MOVE nm(p:1) TO cc
    MOVE FUNCTION UPPER-CASE(cc) TO cc
    IF cc >= "0" AND cc <= "9"
        COMPUTE dv = FUNCTION ORD(cc) - FUNCTION ORD("0")
        MOVE 1 TO dok
    ELSE
        IF base = 16 AND cc >= "A" AND cc <= "F"
            COMPUTE dv = FUNCTION ORD(cc) - FUNCTION ORD("A") + 10
            MOVE 1 TO dok
        END-IF
    END-IF.

NAMED-ENT.
    MOVE 0 TO cp2
    *> ENT_HTML5 (both doctype bits set): the full HTML 5 table
    IF FUNCTION MOD(FUNCTION INTEGER-PART(fl / 16), 4) = 3
        IF nlen <= 31
            MOVE SPACES TO ekey
            MOVE nm(1:nlen) TO ekey(1:nlen)
            MOVE ";" TO ekey(nlen + 1:1)
            CALL "html5_ent" USING ekey cp cp2
        END-IF
    ELSE
        PERFORM NAMED-ENT-HTML401
    END-IF.

NAMED-ENT-HTML401.
    EVALUATE nm
        WHEN "amp" MOVE 38 TO cp
        WHEN "lt" MOVE 60 TO cp
        WHEN "gt" MOVE 62 TO cp
        WHEN "quot" MOVE 34 TO cp
        *> &apos; is not an HTML 4.01 entity: decoded only for XML1, XHTML, HTML5
        WHEN "apos"
            IF FUNCTION MOD(FUNCTION INTEGER-PART(fl / 16), 4) > 0
                MOVE 39 TO cp
            ELSE
                MOVE 0 TO cp
            END-IF
        WHEN "nbsp" MOVE 160 TO cp
        WHEN "iexcl" MOVE 161 TO cp
        WHEN "cent" MOVE 162 TO cp
        WHEN "pound" MOVE 163 TO cp
        WHEN "yen" MOVE 165 TO cp
        WHEN "sect" MOVE 167 TO cp
        WHEN "copy" MOVE 169 TO cp
        WHEN "laquo" MOVE 171 TO cp
        WHEN "reg" MOVE 174 TO cp
        WHEN "deg" MOVE 176 TO cp
        WHEN "plusmn" MOVE 177 TO cp
        WHEN "micro" MOVE 181 TO cp
        WHEN "para" MOVE 182 TO cp
        WHEN "middot" MOVE 183 TO cp
        WHEN "raquo" MOVE 187 TO cp
        WHEN "frac12" MOVE 189 TO cp
        WHEN "iquest" MOVE 191 TO cp
        WHEN "times" MOVE 215 TO cp
        WHEN "divide" MOVE 247 TO cp
        WHEN "ensp" MOVE 8194 TO cp
        WHEN "emsp" MOVE 8195 TO cp
        WHEN "thinsp" MOVE 8201 TO cp
        WHEN "zwnj" MOVE 8204 TO cp
        WHEN "zwj" MOVE 8205 TO cp
        WHEN "ndash" MOVE 8211 TO cp
        WHEN "mdash" MOVE 8212 TO cp
        WHEN "lsquo" MOVE 8216 TO cp
        WHEN "rsquo" MOVE 8217 TO cp
        WHEN "sbquo" MOVE 8218 TO cp
        WHEN "ldquo" MOVE 8220 TO cp
        WHEN "rdquo" MOVE 8221 TO cp
        WHEN "bdquo" MOVE 8222 TO cp
        WHEN "dagger" MOVE 8224 TO cp
        WHEN "Dagger" MOVE 8225 TO cp
        WHEN "bull" MOVE 8226 TO cp
        WHEN "hellip" MOVE 8230 TO cp
        WHEN "permil" MOVE 8240 TO cp
        WHEN "prime" MOVE 8242 TO cp
        WHEN "Prime" MOVE 8243 TO cp
        WHEN "lsaquo" MOVE 8249 TO cp
        WHEN "rsaquo" MOVE 8250 TO cp
        WHEN "euro" MOVE 8364 TO cp
        WHEN "trade" MOVE 8482 TO cp
        WHEN "frasl" MOVE 8260 TO cp
        WHEN "larr" MOVE 8592 TO cp
        WHEN "uarr" MOVE 8593 TO cp
        WHEN "rarr" MOVE 8594 TO cp
        WHEN "darr" MOVE 8595 TO cp
        WHEN "harr" MOVE 8596 TO cp
        WHEN "infin" MOVE 8734 TO cp
        WHEN "ne" MOVE 8800 TO cp
        WHEN "le" MOVE 8804 TO cp
        WHEN "ge" MOVE 8805 TO cp
        WHEN "oplus" MOVE 8853 TO cp
        WHEN "otimes" MOVE 8855 TO cp
        WHEN "perp" MOVE 8869 TO cp
        WHEN "sdot" MOVE 8901 TO cp
        WHEN "lceil" MOVE 8968 TO cp
        WHEN "rceil" MOVE 8969 TO cp
        WHEN "lfloor" MOVE 8970 TO cp
        WHEN "rfloor" MOVE 8971 TO cp
        WHEN "lang" MOVE 9001 TO cp
        WHEN "rang" MOVE 9002 TO cp
        WHEN OTHER PERFORM H4-LOOKUP
    END-EVALUATE.

*> Look up a name in the HTML 4.01 table (H4-TAB); cp stays 0 if absent.
H4-LOOKUP.
    MOVE 0 TO cp
    PERFORM VARYING h4k FROM 1 BY 1 UNTIL h4k > 248 OR cp > 0
        IF FUNCTION TRIM(H4-NAME(h4k)) = FUNCTION TRIM(nm)
            MOVE H4-CP(h4k) TO cp
        END-IF
    END-PERFORM.

*> Emit code point cp as UTF-8 at the heap top.
PUT-CP.
    IF cp < 128
        MOVE FUNCTION CHAR(cp + 1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-IF
    IF (koi = 1 OR iso = 1 OR win = 1 OR w51 = 1 OR mac = 1 OR lat1 = 1) AND cp >= 128
        MOVE cp TO bv
        PERFORM EMIT-BYTE
    END-IF
    IF cp >= 128 AND cp < 2048 AND koi = 0 AND iso = 0 AND win = 0 AND w51 = 0 AND mac = 0 AND lat1 = 0
        COMPUTE bv = 192 + FUNCTION INTEGER-PART(cp / 64)
        PERFORM EMIT-BYTE
        COMPUTE bv = 128 + FUNCTION MOD(cp, 64)
        PERFORM EMIT-BYTE
    END-IF
    IF cp >= 2048 AND cp < 65536
        COMPUTE bv = 224 + FUNCTION INTEGER-PART(cp / 4096)
        PERFORM EMIT-BYTE
        COMPUTE bv = 128 + FUNCTION MOD(FUNCTION INTEGER-PART(cp / 64), 64)
        PERFORM EMIT-BYTE
        COMPUTE bv = 128 + FUNCTION MOD(cp, 64)
        PERFORM EMIT-BYTE
    END-IF
    IF cp >= 65536
        COMPUTE bv = 240 + FUNCTION INTEGER-PART(cp / 262144)
        PERFORM EMIT-BYTE
        COMPUTE bv = 128 + FUNCTION MOD(FUNCTION INTEGER-PART(cp / 4096), 64)
        PERFORM EMIT-BYTE
        COMPUTE bv = 128 + FUNCTION MOD(FUNCTION INTEGER-PART(cp / 64), 64)
        PERFORM EMIT-BYTE
        COMPUTE bv = 128 + FUNCTION MOD(cp, 64)
        PERFORM EMIT-BYTE
    END-IF.

EMIT-BYTE.
    MOVE FUNCTION CHAR(bv + 1) TO g-heap(g-htop:1)
    ADD 1 TO g-htop.

END PROGRAM bi_html_entity_decode.
