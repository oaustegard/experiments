>>SOURCE FORMAT IS FREE
*> htmlentities(string, flags = ENT_QUOTES|ENT_SUBSTITUTE|ENT_HTML401,
*>   encoding, double_encode = true): escapes & < > and quotes per flags; a
*> non-ASCII code point with a named entity (table ENT-E) becomes &name;.
*> Input is UTF-8 (any charset argument is treated as UTF-8). Invalid UTF-8
*> becomes U+FFFD with ENT_SUBSTITUTE, is dropped with ENT_IGNORE, else the
*> result is "". html-mode "S" (set by bi_htmlspecialchars) skips the named
*> entities for non-ASCII characters.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_htmlentities.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 html-mode PIC X EXTERNAL.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 four-n  BINARY-LONG VALUE 4.
01 ok      BINARY-LONG.
01 fl      BINARY-DOUBLE SIGNED VALUE 11.
01 dbl     BINARY-DOUBLE SIGNED VALUE 1.
01 sq      BINARY-DOUBLE SIGNED.
01 dq      BINARY-DOUBLE SIGNED.
01 ign     BINARY-DOUBLE SIGNED.
01 subb    BINARY-DOUBLE SIGNED.
01 dt      BINARY-DOUBLE SIGNED.
01 t1      BINARY-DOUBLE SIGNED.
01 t2      BINARY-DOUBLE SIGNED.
01 t3      BINARY-DOUBLE SIGNED.
01 t4      BINARY-DOUBLE SIGNED.
01 t5      BINARY-DOUBLE SIGNED.
01 slen    BINARY-DOUBLE SIGNED.
01 o       BINARY-LONG.
01 i       BINARY-DOUBLE SIGNED.
01 j       BINARY-DOUBLE SIGNED.
01 k       BINARY-DOUBLE SIGNED.
01 lk      BINARY-DOUBLE SIGNED.
01 pp      BINARY-DOUBLE SIGNED.
01 chb      PIC X.
01 bt      BINARY-DOUBLE SIGNED.
01 bv      BINARY-DOUBLE SIGNED.
01 cp      BINARY-DOUBLE SIGNED.
01 need    BINARY-DOUBLE SIGNED.
01 cnt     BINARY-DOUBLE SIGNED.
01 sl      BINARY-DOUBLE SIGNED.
01 nst     BINARY-DOUBLE SIGNED.
01 nl      BINARY-DOUBLE SIGNED.
01 hexf    BINARY-LONG.
01 found   BINARY-LONG.
01 bad     BINARY-LONG.
01 took    BINARY-LONG.
01 ix      BINARY-LONG.
01 lit     PIC X(16).
01 dis     BINARY-DOUBLE SIGNED VALUE 0.
01 tq      BINARY-DOUBLE SIGNED.
01 tr      BINARY-DOUBLE SIGNED.
01 cpu     BINARY-DOUBLE SIGNED.
01 alw     BINARY-LONG.
01 skip    BINARY-LONG.
01 ucok   BINARY-LONG.
01 ln      BINARY-DOUBLE SIGNED.
01 nm      PIC X(8).
*> single-byte charset: 0 none (UTF-8), 1 windows-1252, 2 ISO-8859-1
01 cpm     BINARY-LONG.
01 cix     BINARY-LONG.
01 cut     BINARY-DOUBLE SIGNED.
01 cu1     BINARY-DOUBLE SIGNED.
01 cu2     BINARY-DOUBLE SIGNED.
01 cu3     BINARY-DOUBLE SIGNED.
COPY "cell.cpy" REPLACING ==:X:== BY ==cs==.
01 three-n BINARY-LONG VALUE 3.
01 csn     PIC X(16).
01 csl     PIC X(256).
01 csok    BINARY-LONG.
01 wmsg    PIC X(4096).
01 fname   PIC X(16).
01 eucm    BINARY-LONG.
01 nb1     BINARY-DOUBLE SIGNED.
01 nb2     BINARY-DOUBLE SIGNED.
01 adv     BINARY-DOUBLE SIGNED.
01 nsub    BINARY-DOUBLE SIGNED.
01 nsi     BINARY-DOUBLE SIGNED.
01 nmsg    PIC X(256).
01 ENT-DATA.
    05 FILLER PIC X(14) VALUE "amp     000038".
    05 FILLER PIC X(14) VALUE "lt      000060".
    05 FILLER PIC X(14) VALUE "gt      000062".
    05 FILLER PIC X(14) VALUE "quot    000034".
    05 FILLER PIC X(14) VALUE "nbsp    000160".
    05 FILLER PIC X(14) VALUE "iexcl   000161".
    05 FILLER PIC X(14) VALUE "cent    000162".
    05 FILLER PIC X(14) VALUE "pound   000163".
    05 FILLER PIC X(14) VALUE "yen     000165".
    05 FILLER PIC X(14) VALUE "sect    000167".
    05 FILLER PIC X(14) VALUE "copy    000169".
    05 FILLER PIC X(14) VALUE "laquo   000171".
    05 FILLER PIC X(14) VALUE "reg     000174".
    05 FILLER PIC X(14) VALUE "deg     000176".
    05 FILLER PIC X(14) VALUE "plusmn  000177".
    05 FILLER PIC X(14) VALUE "micro   000181".
    05 FILLER PIC X(14) VALUE "para    000182".
    05 FILLER PIC X(14) VALUE "middot  000183".
    05 FILLER PIC X(14) VALUE "raquo   000187".
    05 FILLER PIC X(14) VALUE "frac12  000189".
    05 FILLER PIC X(14) VALUE "iquest  000191".
    05 FILLER PIC X(14) VALUE "times   000215".
    05 FILLER PIC X(14) VALUE "divide  000247".
    05 FILLER PIC X(14) VALUE "ensp    008194".
    05 FILLER PIC X(14) VALUE "emsp    008195".
    05 FILLER PIC X(14) VALUE "thinsp  008201".
    05 FILLER PIC X(14) VALUE "zwnj    008204".
    05 FILLER PIC X(14) VALUE "zwj     008205".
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
    05 FILLER PIC X(14) VALUE "euro    008364".
    05 FILLER PIC X(14) VALUE "trade   008482".
    05 FILLER PIC X(14) VALUE "frasl   008260".
    05 FILLER PIC X(14) VALUE "larr    008592".
    05 FILLER PIC X(14) VALUE "uarr    008593".
    05 FILLER PIC X(14) VALUE "rarr    008594".
    05 FILLER PIC X(14) VALUE "darr    008595".
    05 FILLER PIC X(14) VALUE "harr    008596".
    05 FILLER PIC X(14) VALUE "infin   008734".
    05 FILLER PIC X(14) VALUE "ne      008800".
    05 FILLER PIC X(14) VALUE "le      008804".
    05 FILLER PIC X(14) VALUE "ge      008805".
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
    05 FILLER PIC X(14) VALUE "Yuml    000376".
    05 FILLER PIC X(14) VALUE "fnof    000402".
    05 FILLER PIC X(14) VALUE "circ    000710".
    05 FILLER PIC X(14) VALUE "tilde   000732".
    05 FILLER PIC X(14) VALUE "Scaron  000352".
    05 FILLER PIC X(14) VALUE "scaron  000353".
    05 FILLER PIC X(14) VALUE "OElig   000338".
    05 FILLER PIC X(14) VALUE "oelig   000339".
    05 FILLER PIC X(14) VALUE "Zcaron  000381".
    05 FILLER PIC X(14) VALUE "zcaron  000382".
01 ENT-TAB REDEFINES ENT-DATA.
    05 ENT-E OCCURS 77 TIMES.
        10 ENT-NAME PIC X(8).
        10 ENT-CP   PIC 9(6).
01 CP-DATA.
    05 FILLER PIC 9(6) VALUE 008364.
    05 FILLER PIC 9(6) VALUE 000129.
    05 FILLER PIC 9(6) VALUE 008218.
    05 FILLER PIC 9(6) VALUE 000402.
    05 FILLER PIC 9(6) VALUE 008222.
    05 FILLER PIC 9(6) VALUE 008230.
    05 FILLER PIC 9(6) VALUE 008224.
    05 FILLER PIC 9(6) VALUE 008225.
    05 FILLER PIC 9(6) VALUE 000710.
    05 FILLER PIC 9(6) VALUE 008240.
    05 FILLER PIC 9(6) VALUE 000352.
    05 FILLER PIC 9(6) VALUE 008249.
    05 FILLER PIC 9(6) VALUE 000338.
    05 FILLER PIC 9(6) VALUE 000141.
    05 FILLER PIC 9(6) VALUE 000381.
    05 FILLER PIC 9(6) VALUE 000143.
    05 FILLER PIC 9(6) VALUE 000144.
    05 FILLER PIC 9(6) VALUE 008216.
    05 FILLER PIC 9(6) VALUE 008217.
    05 FILLER PIC 9(6) VALUE 008220.
    05 FILLER PIC 9(6) VALUE 008221.
    05 FILLER PIC 9(6) VALUE 008226.
    05 FILLER PIC 9(6) VALUE 008211.
    05 FILLER PIC 9(6) VALUE 008212.
    05 FILLER PIC 9(6) VALUE 000732.
    05 FILLER PIC 9(6) VALUE 008482.
    05 FILLER PIC 9(6) VALUE 000353.
    05 FILLER PIC 9(6) VALUE 008250.
    05 FILLER PIC 9(6) VALUE 000339.
    05 FILLER PIC 9(6) VALUE 000157.
    05 FILLER PIC 9(6) VALUE 000382.
    05 FILLER PIC 9(6) VALUE 000376.
01 CP-TAB REDEFINES CP-DATA.
    05 CP-E OCCURS 32 TIMES PIC 9(6).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n four-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 11 TO fl
    IF BI-ARGC >= two-n
        CALL "bi_int" USING BI-CALL two-n fl
    END-IF
    MOVE 1 TO dbl
    IF BI-ARGC >= four-n
        CALL "bi_int" USING BI-CALL four-n dbl
    END-IF
    *> a EUC-JP charset: bytes are read as EUC-JP, see EUC-CHAR
    MOVE 0 TO eucm
    IF BI-ARGC >= three-n
        CALL "bi_str" USING BI-CALL three-n cs
        IF cs-i > 0
            MOVE FUNCTION UPPER-CASE(g-heap(cs-h:cs-i)) TO csn
            IF csn(1:3) = "EUC"
                MOVE 1 TO eucm
            END-IF
            *> a charset not in the list below is a warning; the text is UTF-8 anyway
            MOVE FUNCTION UPPER-CASE(g-heap(cs-h:cs-i)) TO csl
            MOVE 0 TO csok
            IF csl = "UTF-8" OR csl = "UTF8" OR csl = "ISO-8859-1" OR csl = "ISO8859-1"
               OR csl = "ISO-8859-15" OR csl = "ISO8859-15" OR csl = "ISO-8859-5"
               OR csl = "ISO8859-5" OR csl = "CP866" OR csl = "IBM866" OR csl = "866"
               OR csl = "CP1251" OR csl = "WINDOWS-1251" OR csl = "1251"
               OR csl = "CP1252" OR csl = "WINDOWS-1252" OR csl = "1252"
               OR csl = "KOI8-R" OR csl = "KOI8R" OR csl = "BIG5" OR csl = "950"
               OR csl = "GB2312" OR csl = "936" OR csl = "BIG5-HKSCS"
               OR csl = "SJIS" OR csl = "SHIFT_JIS" OR csl = "SJIS-WIN" OR csl = "CP932"
               OR csl(1:3) = "EUC"
                MOVE 1 TO csok
            END-IF
            IF csok = 0 AND g-silence = 0
                MOVE SPACES TO wmsg
                IF html-mode = "S"
                    MOVE "htmlspecialchars" TO fname
                ELSE
                    MOVE "htmlentities" TO fname
                END-IF
                STRING FUNCTION TRIM(fname) DELIMITED BY SIZE
                       "(): Charset """ DELIMITED BY SIZE
                       g-heap(cs-h:cs-i) DELIMITED BY SIZE
                       """ is not supported, assuming UTF-8\" DELIMITED BY SIZE
                    INTO wmsg
                END-STRING
                CALL "rt_warn" USING wmsg
            END-IF
        END-IF
    END-IF
    *> windows-1252 / ISO-8859-1 bytes map to code points, see SBCS-CHAR
    MOVE 0 TO cpm
    IF BI-ARGC >= three-n AND cs-i > 0 AND html-mode NOT = "S"
        IF csn(1:6) = "CP1252" OR csn(1:12) = "WINDOWS-1252"
            MOVE 1 TO cpm
        END-IF
        IF csn(1:10) = "ISO-8859-1" OR csn(1:6) = "LATIN1"
            MOVE 2 TO cpm
        END-IF
    END-IF
    IF eucm = 1 AND html-mode NOT = "S" AND g-silence = 0
        MOVE SPACES TO nmsg
        STRING "htmlentities(): Only basic entities substitution is supported "
               DELIMITED BY SIZE
               "for multi-byte encodings other than UTF-8; functionality is equivalent to htmlspecialchars\"
               DELIMITED BY SIZE
            INTO nmsg
        END-STRING
        CALL "rt_message" USING "Notice\" nmsg g-line
    END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO slen
    *> flag bits: 1 single quote, 2 double quote, 4 ignore, 8 substitute
    DIVIDE fl BY 2 GIVING t1 REMAINDER sq
    DIVIDE t1 BY 2 GIVING t2 REMAINDER dq
    DIVIDE t2 BY 2 GIVING t3 REMAINDER ign
    DIVIDE t3 BY 2 GIVING t4 REMAINDER subb
    *> doctype: 0 HTML 4.01, 1 XML 1.0, 2 XHTML, 3 HTML 5
    DIVIDE fl BY 16 GIVING t5
    DIVIDE t5 BY 4 GIVING t1 REMAINDER dt
    *> ENT_DISALLOWED (128): forbidden code points become U+FFFD
    DIVIDE fl BY 128 GIVING tq REMAINDER tr
    DIVIDE tq BY 2 GIVING tr REMAINDER dis
    MOVE g-htop TO o
    MOVE 0 TO bad
    MOVE 1 TO i
    PERFORM UNTIL i > slen OR bad = 1
        MOVE s-h TO pp
        COMPUTE pp = s-h + i - 1
        MOVE g-heap(pp:1) TO chb
        COMPUTE bt = FUNCTION ORD(chb) - 1
        MOVE 0 TO took
        IF bt = 38 AND dbl = 0
            PERFORM CHECK-ENT
            IF sl > 0
                PERFORM VARYING k FROM 0 BY 1 UNTIL k >= sl
                    COMPUTE j = s-h + i + k - 1
                    MOVE g-heap(j:1) TO chb
                    PERFORM EMIT-EC
                END-PERFORM
                ADD sl TO i
                MOVE 1 TO took
            END-IF
        END-IF
        IF took = 0
            IF bt < 128
                PERFORM ASCII-CHAR
            ELSE
                IF eucm = 1
                    PERFORM EUC-CHAR
                ELSE
                    IF cpm > 0
                        PERFORM SBCS-CHAR
                    ELSE
                        PERFORM UTF8-CHAR
                    END-IF
                END-IF
            END-IF
        END-IF
    END-PERFORM
    IF bad = 1
        MOVE o TO g-htop
        MOVE T-STRING TO R-T
        MOVE o TO R-H
        MOVE 0 TO R-I
        GOBACK
    END-IF
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.

*> one ASCII byte at position i (bt)
ASCII-CHAR.
    MOVE bt TO cpu
    PERFORM CHECK-DIS
    IF skip = 0
        PERFORM ASCII-EVAL
    END-IF
    ADD 1 TO i.

ASCII-EVAL.
    EVALUATE bt
        WHEN 9
            IF dt = 3 AND html-mode NOT = "S"
                MOVE "&Tab;" TO lit
                MOVE 5 TO ln
                PERFORM EMIT-LIT
            ELSE
                PERFORM EMIT-EC
            END-IF
        WHEN 10
            IF dt = 3 AND html-mode NOT = "S"
                MOVE "&NewLine;" TO lit
                MOVE 9 TO ln
                PERFORM EMIT-LIT
            ELSE
                PERFORM EMIT-EC
            END-IF
        WHEN 38
            MOVE "&amp;" TO lit
            MOVE 5 TO ln
            PERFORM EMIT-LIT
        WHEN 60
            MOVE "&lt;" TO lit
            MOVE 4 TO ln
            PERFORM EMIT-LIT
        WHEN 62
            MOVE "&gt;" TO lit
            MOVE 4 TO ln
            PERFORM EMIT-LIT
        WHEN 34
            IF dq = 1
                MOVE "&quot;" TO lit
                MOVE 6 TO ln
                PERFORM EMIT-LIT
            ELSE
                PERFORM EMIT-EC
            END-IF
        WHEN 39
            IF sq = 1
                IF dt = 1 OR dt = 3
                    MOVE "&apos;" TO lit
                    MOVE 6 TO ln
                ELSE
                    MOVE "&#039;" TO lit
                    MOVE 6 TO ln
                END-IF
                PERFORM EMIT-LIT
            ELSE
                PERFORM EMIT-EC
            END-IF
        WHEN OTHER
            PERFORM EMIT-EC
    END-EVALUATE.

*> with ENT_DISALLOWED, a code point cpu the doctype forbids is written as
*> U+FFFD; sets skip to 1 then
CHECK-DIS.
    MOVE 0 TO skip
    IF dis = 1
        PERFORM CP-OK
        IF alw = 0
            MOVE x"EFBFBD" TO lit
            MOVE 3 TO ln
            PERFORM EMIT-LIT
            MOVE 1 TO skip
        END-IF
    END-IF.

*> alw = 1 when cpu may appear in a document of type dt
CP-OK.
    MOVE 0 TO alw
    IF cpu = 9 OR cpu = 10 OR cpu = 13
        MOVE 1 TO alw
    END-IF
    IF dt = 3 AND cpu = 12
        MOVE 1 TO alw
    END-IF
    IF cpu >= 32 AND cpu <= 126
        MOVE 1 TO alw
    END-IF
    IF (dt = 1 OR dt = 2) AND cpu >= 127 AND cpu <= 55295
        MOVE 1 TO alw
    END-IF
    IF cpu >= 160 AND cpu <= 55295
        MOVE 1 TO alw
    END-IF
    IF cpu >= 57344 AND cpu <= 1114111
        MOVE 1 TO alw
        IF (dt = 1 OR dt = 2) AND (cpu = 65534 OR cpu = 65535)
            MOVE 0 TO alw
        END-IF
        IF dt = 3
            IF (cpu >= 64976 AND cpu <= 65007) OR FUNCTION MOD(cpu, 65536) >= 65534
                MOVE 0 TO alw
            END-IF
        END-IF
    END-IF.

*> a UTF-8 sequence starting at position i (bt >= 128)
UTF8-CHAR.
    MOVE 0 TO need
    MOVE 0 TO cp
    IF bt >= 194 AND bt <= 223
        MOVE 2 TO need
        COMPUTE cp = bt - 192
    END-IF
    IF bt >= 224 AND bt <= 239
        MOVE 3 TO need
        COMPUTE cp = bt - 224
    END-IF
    IF bt >= 240 AND bt <= 244
        MOVE 4 TO need
        COMPUTE cp = bt - 240
    END-IF
    *> count the lead byte and the continuation bytes that follow it
    MOVE 1 TO cnt
    IF need > 0
        PERFORM VARYING k FROM 1 BY 1 UNTIL k >= need
            IF i + k <= slen
                COMPUTE j = s-h + i + k - 1
                MOVE g-heap(j:1) TO chb
                COMPUTE bv = FUNCTION ORD(chb) - 1
                IF bv >= 128 AND bv <= 191 AND cnt = k
                    ADD 1 TO cnt
                    COMPUTE cp = cp * 64 + (bv - 128)
                END-IF
            END-IF
        END-PERFORM
    END-IF
    MOVE 0 TO ucok
    IF need > 0 AND cnt = need
        IF NOT (cp >= 55296 AND cp <= 57343)
            MOVE 1 TO ucok
        END-IF
    END-IF
    IF ucok = 1
        MOVE cp TO cpu
        PERFORM CHECK-DIS
        IF skip = 0
            IF html-mode = "S"
                PERFORM EMIT-RAW-SEQ
            ELSE
                MOVE 0 TO found
                IF dt <> 1
                    PERFORM FIND-NAME
                END-IF
                IF found = 1
                    MOVE "&" TO lit
                    MOVE 1 TO ln
                    PERFORM EMIT-LIT
                    PERFORM VARYING lk FROM 1 BY 1 UNTIL lk > nl
                        MOVE nm(lk:1) TO chb
                        PERFORM EMIT-EC
                    END-PERFORM
                    MOVE ";" TO lit
                    MOVE 1 TO ln
                    PERFORM EMIT-LIT
                ELSE
                    PERFORM EMIT-RAW-SEQ
                END-IF
            END-IF
        END-IF
        ADD need TO i
    ELSE
        IF subb = 1
            MOVE x"EFBFBD" TO lit
            MOVE 3 TO ln
            PERFORM EMIT-LIT
        ELSE
            IF ign = 0
                MOVE 1 TO bad
            END-IF
        END-IF
        ADD cnt TO i
    END-IF.

*> a single-byte charset byte >= 128 at position i (bt): cp is its code point
*> (windows-1252 0x80..0x9F through CP-E, else the byte itself), then it is
*> written as &name; when named, else as UTF-8
SBCS-CHAR.
    MOVE bt TO cp
    IF cpm = 1 AND bt >= 128 AND bt <= 159
        COMPUTE cix = bt - 127
        MOVE CP-E(cix) TO cp
    END-IF
    MOVE cp TO cpu
    PERFORM CHECK-DIS
    IF skip = 0
        MOVE 0 TO found
        IF dt <> 1
            PERFORM FIND-NAME
        END-IF
        IF found = 1
            MOVE "&" TO lit
            MOVE 1 TO ln
            PERFORM EMIT-LIT
            PERFORM VARYING lk FROM 1 BY 1 UNTIL lk > nl
                MOVE nm(lk:1) TO chb
                PERFORM EMIT-EC
            END-PERFORM
            MOVE ";" TO lit
            MOVE 1 TO ln
            PERFORM EMIT-LIT
        ELSE
            PERFORM EMIT-UTF8-CP
        END-IF
    END-IF
    ADD 1 TO i.

*> write the code point cp (below 65536, at least 128) as UTF-8
EMIT-UTF8-CP.
    IF cp < 2048
        COMPUTE cu1 = 192 + cp / 64
        COMPUTE cu2 = 128 + FUNCTION MOD(cp, 64)
        MOVE FUNCTION CHAR(cu1 + 1) TO chb
        PERFORM EMIT-EC
        MOVE FUNCTION CHAR(cu2 + 1) TO chb
        PERFORM EMIT-EC
    ELSE
        COMPUTE cut = cp / 64
        COMPUTE cu1 = 224 + cut / 64
        COMPUTE cu2 = 128 + FUNCTION MOD(cut, 64)
        COMPUTE cu3 = 128 + FUNCTION MOD(cp, 64)
        MOVE FUNCTION CHAR(cu1 + 1) TO chb
        PERFORM EMIT-EC
        MOVE FUNCTION CHAR(cu2 + 1) TO chb
        PERFORM EMIT-EC
        MOVE FUNCTION CHAR(cu3 + 1) TO chb
        PERFORM EMIT-EC
    END-IF.

*> a EUC-JP byte >= 128 at position i (bt). A valid 2- or 3-byte character is
*> copied; otherwise each error writes &#xFFFD; (nsub times) and i moves on
*> by adv: a high byte after a lead byte is consumed with it, an ASCII byte is
*> read again. nb1/nb2 hold the next bytes (0 when there are none)
EUC-CHAR.
    MOVE 0 TO nb1
    MOVE 0 TO nb2
    MOVE 0 TO need
    MOVE 1 TO adv
    MOVE 1 TO nsub
    IF i + 1 <= slen
        COMPUTE j = s-h + i
        MOVE g-heap(j:1) TO chb
        COMPUTE nb1 = FUNCTION ORD(chb) - 1
    END-IF
    IF i + 2 <= slen
        COMPUTE j = s-h + i + 1
        MOVE g-heap(j:1) TO chb
        COMPUTE nb2 = FUNCTION ORD(chb) - 1
    END-IF
    EVALUATE TRUE
        WHEN bt = 142
            *> SS2 + katakana
            IF nb1 >= 161 AND nb1 <= 223
                MOVE 2 TO need
            END-IF
        WHEN bt = 143
            *> SS3 + two bytes A1..FE
            IF nb1 >= 161 AND nb1 <= 254
                IF nb2 >= 161 AND nb2 <= 254
                    MOVE 3 TO need
                ELSE
                    MOVE 2 TO nsub
                    IF nb2 >= 128
                        MOVE 3 TO adv
                    ELSE
                        MOVE 2 TO adv
                    END-IF
                END-IF
            ELSE
                IF nb1 >= 128
                    MOVE 2 TO adv
                END-IF
            END-IF
        WHEN bt >= 161 AND bt <= 254
            IF nb1 >= 161 AND nb1 <= 254
                MOVE 2 TO need
            ELSE
                IF nb1 >= 128
                    MOVE 2 TO adv
                END-IF
            END-IF
        WHEN OTHER
            CONTINUE
    END-EVALUATE
    IF need > 0
        PERFORM EMIT-RAW-SEQ
        ADD need TO i
    ELSE
        PERFORM VARYING nsi FROM 1 BY 1 UNTIL nsi > nsub
            MOVE "&#xFFFD;" TO lit
            MOVE 8 TO ln
            PERFORM EMIT-LIT
        END-PERFORM
        ADD adv TO i
    END-IF.

*> copy the need bytes at position i to the output
EMIT-RAW-SEQ.
    PERFORM VARYING lk FROM 0 BY 1 UNTIL lk >= need
        COMPUTE j = s-h + i + lk - 1
        MOVE g-heap(j:1) TO chb
        PERFORM EMIT-EC
    END-PERFORM.

*> the code point cp: sets found and nm/nl when it has a named entity
FIND-NAME.
    MOVE 0 TO found
    MOVE 0 TO nl
    PERFORM VARYING ix FROM 1 BY 1 UNTIL ix > 77 OR found = 1
        IF ENT-CP(ix) = cp
            MOVE ENT-NAME(ix) TO nm
            MOVE 1 TO found
            MOVE 0 TO nl
            INSPECT nm TALLYING nl FOR CHARACTERS BEFORE INITIAL " "
        END-IF
    END-PERFORM.

*> if the text at position i is a ucok entity reference (&name; or &#..;
*> or &#x..;), sets sl to its length in bytes, else 0
CHECK-ENT.
    MOVE 0 TO sl
    COMPUTE j = i + 1
    IF j <= slen
        COMPUTE pp = s-h + j - 1
        MOVE g-heap(pp:1) TO chb
        COMPUTE bv = FUNCTION ORD(chb) - 1
        IF bv = 35
            *> numeric
            ADD 1 TO j
            MOVE 0 TO hexf
            IF j <= slen
                COMPUTE pp = s-h + j - 1
                MOVE g-heap(pp:1) TO chb
                COMPUTE bv = FUNCTION ORD(chb) - 1
                IF bv = 120 OR bv = 88
                    MOVE 1 TO hexf
                    ADD 1 TO j
                END-IF
            END-IF
            MOVE j TO nst
            PERFORM UNTIL j > slen
                COMPUTE pp = s-h + j - 1
                MOVE g-heap(pp:1) TO chb
                COMPUTE bv = FUNCTION ORD(chb) - 1
                IF (bv >= 48 AND bv <= 57)
                    OR (hexf = 1 AND ((bv >= 65 AND bv <= 70) OR (bv >= 97 AND bv <= 102)))
                    ADD 1 TO j
                ELSE
                    EXIT PERFORM
                END-IF
            END-PERFORM
            IF j > nst AND j <= slen
                COMPUTE pp = s-h + j - 1
                MOVE g-heap(pp:1) TO chb
                IF chb = ";"
                    COMPUTE sl = j - i + 1
                END-IF
            END-IF
        ELSE
            *> named: letters and digits, at most 8, then ;
            MOVE j TO nst
            PERFORM UNTIL j > slen OR j - nst >= 8
                COMPUTE pp = s-h + j - 1
                MOVE g-heap(pp:1) TO chb
                COMPUTE bv = FUNCTION ORD(chb) - 1
                IF (bv >= 48 AND bv <= 57) OR (bv >= 65 AND bv <= 90) OR (bv >= 97 AND bv <= 122)
                    ADD 1 TO j
                ELSE
                    EXIT PERFORM
                END-IF
            END-PERFORM
            COMPUTE nl = j - nst
            IF nl >= 1 AND j <= slen
                COMPUTE pp = s-h + j - 1
                MOVE g-heap(pp:1) TO chb
                IF chb = ";"
                    MOVE SPACES TO nm
                    MOVE g-heap(s-h + nst - 1 : nl) TO nm(1:nl)
                    MOVE 0 TO found
                    PERFORM VARYING ix FROM 1 BY 1 UNTIL ix > 77 OR found = 1
                        IF ENT-NAME(ix) = nm
                            MOVE 1 TO found
                        END-IF
                    END-PERFORM
                    IF found = 1
                        COMPUTE sl = j - i + 1
                    END-IF
                END-IF
            END-IF
        END-IF
    END-IF.

*> write the literal lit(1:ln)
EMIT-LIT.
    PERFORM VARYING lk FROM 1 BY 1 UNTIL lk > ln
        MOVE lit(lk:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM.

*> write the byte chb
EMIT-EC.
    MOVE chb TO g-heap(g-htop:1)
    ADD 1 TO g-htop.

END PROGRAM bi_htmlentities.
