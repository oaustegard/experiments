>>SOURCE FORMAT IS FREE
*> parse_url(url [, component]): splits a URL into an array with the keys
*> scheme, host, port, user, pass, path, query, fragment (only those present).
*> Without a component it returns that array; with one (0..7, in that order)
*> it returns just that part, or null when absent.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_parse_url.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==vc==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 h2    BINARY-LONG.
01 pu-b  BINARY-LONG.
01 pu-n  BINARY-LONG.
01 pu-e  BINARY-LONG.
01 pu-p  BINARY-LONG.
01 pu-k  BINARY-LONG.
01 pu-f  BINARY-LONG.
01 pu-q  BINARY-LONG.
01 pu-sl BINARY-LONG.
01 pu-c  BINARY-LONG.
01 pu-a0 BINARY-LONG.
01 pu-a1 BINARY-LONG.
01 pu-at BINARY-LONG.
01 pu-hs BINARY-LONG.
01 pu-cc BINARY-LONG.
01 pu-j  BINARY-LONG.
01 pu-ok BINARY-LONG.
01 pu-idx BINARY-LONG.
01 pu-sv BINARY-DOUBLE SIGNED.
01 pu-lv BINARY-DOUBLE SIGNED.
01 pu-dig BINARY-DOUBLE SIGNED.
01 pu-port BINARY-DOUBLE SIGNED.
01 pu-x  BINARY-DOUBLE SIGNED.
01 pu-ch  PIC X.
01 pu-ch2 PIC X.
01 pu-cm.
   05 pu-on BINARY-LONG OCCURS 8.
   05 pu-st BINARY-DOUBLE SIGNED OCCURS 8.
   05 pu-ln BINARY-DOUBLE SIGNED OCCURS 8.
01 kn-src.
   05 FILLER PIC X(8) VALUE "scheme  ".
   05 FILLER PIC X(8) VALUE "host    ".
   05 FILLER PIC X(8) VALUE "port    ".
   05 FILLER PIC X(8) VALUE "user    ".
   05 FILLER PIC X(8) VALUE "pass    ".
   05 FILLER PIC X(8) VALUE "path    ".
   05 FILLER PIC X(8) VALUE "query   ".
   05 FILLER PIC X(8) VALUE "fragment".
01 kn-tab REDEFINES kn-src.
   05 kn PIC X(8) OCCURS 8.
01 kl-src.
   05 FILLER BINARY-LONG VALUE 6.
   05 FILLER BINARY-LONG VALUE 4.
   05 FILLER BINARY-LONG VALUE 4.
   05 FILLER BINARY-LONG VALUE 4.
   05 FILLER BINARY-LONG VALUE 4.
   05 FILLER BINARY-LONG VALUE 4.
   05 FILLER BINARY-LONG VALUE 5.
   05 FILLER BINARY-LONG VALUE 8.
01 kl-tab REDEFINES kl-src.
   05 kl BINARY-LONG OCCURS 8.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-h TO pu-b
    MOVE s-i TO pu-n
    PERFORM VARYING pu-idx FROM 1 BY 1 UNTIL pu-idx > 8
        MOVE 0 TO pu-on(pu-idx)
        MOVE 0 TO pu-st(pu-idx)
        MOVE 0 TO pu-ln(pu-idx)
    END-PERFORM
    MOVE pu-n TO pu-e

    *> fragment: from the first '#'
    MOVE -1 TO pu-f
    PERFORM VARYING pu-k FROM 0 BY 1 UNTIL pu-k >= pu-n OR pu-f >= 0
        MOVE g-heap(pu-b + pu-k : 1) TO pu-ch
        IF pu-ch = "#" MOVE pu-k TO pu-f END-IF
    END-PERFORM
    IF pu-f >= 0
        MOVE 8 TO pu-idx
        COMPUTE pu-sv = pu-f + 1
        COMPUTE pu-lv = pu-n - pu-f - 1
        PERFORM ADDCOMP
        MOVE pu-f TO pu-e
    END-IF

    *> query: from the first '?' before the fragment
    MOVE -1 TO pu-q
    PERFORM VARYING pu-k FROM 0 BY 1 UNTIL pu-k >= pu-e OR pu-q >= 0
        MOVE g-heap(pu-b + pu-k : 1) TO pu-ch
        IF pu-ch = "?" MOVE pu-k TO pu-q END-IF
    END-PERFORM
    IF pu-q >= 0
        MOVE 7 TO pu-idx
        COMPUTE pu-sv = pu-q + 1
        COMPUTE pu-lv = pu-e - pu-q - 1
        PERFORM ADDCOMP
        MOVE pu-q TO pu-e
    END-IF

    *> first '/' (sl = e when none)
    MOVE pu-e TO pu-sl
    PERFORM VARYING pu-k FROM 0 BY 1 UNTIL pu-k >= pu-e OR pu-sl < pu-e
        MOVE g-heap(pu-b + pu-k : 1) TO pu-ch
        IF pu-ch = "/" MOVE pu-k TO pu-sl END-IF
    END-PERFORM

    *> first ':' before the first '/'
    MOVE -1 TO pu-c
    PERFORM VARYING pu-k FROM 0 BY 1 UNTIL pu-k >= pu-sl OR pu-c >= 0
        MOVE g-heap(pu-b + pu-k : 1) TO pu-ch
        IF pu-ch = ":" MOVE pu-k TO pu-c END-IF
    END-PERFORM

    MOVE 0 TO pu-p
    IF pu-c > 0
        *> "host:port" when only digits follow the colon
        MOVE 1 TO pu-ok
        COMPUTE pu-j = pu-c + 1
        MOVE 0 TO pu-port
        PERFORM VARYING pu-k FROM pu-j BY 1 UNTIL pu-k >= pu-sl
            MOVE g-heap(pu-b + pu-k : 1) TO pu-ch
            IF pu-ch >= "0" AND pu-ch <= "9"
                COMPUTE pu-dig = FUNCTION ORD(pu-ch) - FUNCTION ORD("0")
                COMPUTE pu-port = pu-port * 10 + pu-dig
            ELSE
                MOVE 0 TO pu-ok
            END-IF
        END-PERFORM
        IF pu-ok = 1 AND pu-c + 1 < pu-sl AND pu-sl - pu-c - 1 <= 5
            MOVE 2 TO pu-idx
            MOVE 0 TO pu-sv
            COMPUTE pu-lv = pu-c
            PERFORM ADDCOMP
            MOVE 3 TO pu-idx
            MOVE 1 TO pu-on(3)
            MOVE pu-port TO pu-st(3)
            MOVE pu-sl TO pu-p
        ELSE
            *> scheme: letter, then letters, digits, '+', '-', '.'
            PERFORM CHK-SCHEME
            IF pu-ok = 1
                MOVE 1 TO pu-idx
                MOVE 0 TO pu-sv
                COMPUTE pu-lv = pu-c
                PERFORM ADDCOMP
                COMPUTE pu-p = pu-c + 1
            END-IF
        END-IF
    END-IF

    *> authority "//user:pass@host:port"
    IF pu-on(2) = 0 AND pu-e - pu-p >= 2
        MOVE g-heap(pu-b + pu-p : 1) TO pu-ch
        MOVE g-heap(pu-b + pu-p + 1 : 1) TO pu-ch2
        IF pu-ch = "/" AND pu-ch2 = "/"
            COMPUTE pu-a0 = pu-p + 2
            MOVE pu-e TO pu-a1
            PERFORM VARYING pu-k FROM pu-a0 BY 1 UNTIL pu-k >= pu-e OR pu-a1 < pu-e
                MOVE g-heap(pu-b + pu-k : 1) TO pu-ch
                IF pu-ch = "/" MOVE pu-k TO pu-a1 END-IF
            END-PERFORM
            *> last '@' in the authority
            MOVE -1 TO pu-at
            PERFORM VARYING pu-k FROM pu-a0 BY 1 UNTIL pu-k >= pu-a1
                MOVE g-heap(pu-b + pu-k : 1) TO pu-ch
                IF pu-ch = "@" MOVE pu-k TO pu-at END-IF
            END-PERFORM
            MOVE pu-a0 TO pu-hs
            IF pu-at >= 0
                *> user and pass, split at the first ':'
                MOVE -1 TO pu-cc
                PERFORM VARYING pu-k FROM pu-a0 BY 1 UNTIL pu-k >= pu-at OR pu-cc >= 0
                    MOVE g-heap(pu-b + pu-k : 1) TO pu-ch
                    IF pu-ch = ":" MOVE pu-k TO pu-cc END-IF
                END-PERFORM
                IF pu-cc >= 0
                    MOVE 4 TO pu-idx
                    MOVE pu-a0 TO pu-sv
                    COMPUTE pu-lv = pu-cc - pu-a0
                    PERFORM ADDCOMP
                    MOVE 5 TO pu-idx
                    COMPUTE pu-sv = pu-cc + 1
                    COMPUTE pu-lv = pu-at - pu-cc - 1
                    PERFORM ADDCOMP
                ELSE
                    MOVE 4 TO pu-idx
                    MOVE pu-a0 TO pu-sv
                    COMPUTE pu-lv = pu-at - pu-a0
                    PERFORM ADDCOMP
                END-IF
                COMPUTE pu-hs = pu-at + 1
            END-IF
            *> host and port, split at the last ':'
            MOVE -1 TO pu-cc
            PERFORM VARYING pu-k FROM pu-hs BY 1 UNTIL pu-k >= pu-a1
                MOVE g-heap(pu-b + pu-k : 1) TO pu-ch
                IF pu-ch = ":" MOVE pu-k TO pu-cc END-IF
            END-PERFORM
            IF pu-cc >= 0
                MOVE 1 TO pu-ok
                MOVE 0 TO pu-port
                COMPUTE pu-j = pu-cc + 1
                PERFORM VARYING pu-k FROM pu-j BY 1 UNTIL pu-k >= pu-a1
                    MOVE g-heap(pu-b + pu-k : 1) TO pu-ch
                    IF pu-ch >= "0" AND pu-ch <= "9"
                        COMPUTE pu-dig = FUNCTION ORD(pu-ch) - FUNCTION ORD("0")
                        COMPUTE pu-port = pu-port * 10 + pu-dig
                    ELSE
                        MOVE 0 TO pu-ok
                    END-IF
                END-PERFORM
                IF pu-ok = 1 AND pu-cc + 1 < pu-a1
                    MOVE 1 TO pu-on(3)
                    MOVE pu-port TO pu-st(3)
                END-IF
                MOVE pu-cc TO pu-j
            ELSE
                MOVE pu-a1 TO pu-j
            END-IF
            IF pu-j > pu-hs
                MOVE 2 TO pu-idx
                MOVE pu-hs TO pu-sv
                COMPUTE pu-lv = pu-j - pu-hs
                PERFORM ADDCOMP
            END-IF
            MOVE pu-a1 TO pu-p
        END-IF
    END-IF

    *> path: what is left
    IF pu-e > pu-p
        MOVE 6 TO pu-idx
        MOVE pu-p TO pu-sv
        COMPUTE pu-lv = pu-e - pu-p
        PERFORM ADDCOMP
    END-IF

    *> nothing found at all: the path is the empty string
    MOVE 0 TO pu-ok
    PERFORM VARYING pu-idx FROM 1 BY 1 UNTIL pu-idx > 8
        IF pu-on(pu-idx) = 1 MOVE 1 TO pu-ok END-IF
    END-PERFORM
    IF pu-ok = 0
        MOVE 6 TO pu-idx
        MOVE 0 TO pu-sv
        MOVE 0 TO pu-lv
        PERFORM ADDCOMP
    END-IF

    IF BI-ARGC >= 2
        CALL "bi_int" USING BI-CALL two-n pu-x
        IF pu-x >= 0 AND pu-x <= 7
            COMPUTE pu-idx = pu-x + 1
            IF pu-on(pu-idx) = 1
                PERFORM MAKEVAL
                MOVE vc-t TO R-T
                MOVE vc-h TO R-H
                MOVE vc-i TO R-I
            END-IF
        END-IF
        GOBACK
    END-IF

    CALL "arr_alloc" USING h2
    PERFORM VARYING pu-idx FROM 1 BY 1 UNTIL pu-idx > 8
        IF pu-on(pu-idx) = 1
            PERFORM MAKEVAL
            CALL "str_make" USING kn(pu-idx) kl(pu-idx) kc
            CALL "arr_set" USING h2 kc vc
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.

*> adds component pu-idx starting at pu-sv (relative) with length pu-lv
ADDCOMP.
    MOVE 1 TO pu-on(pu-idx)
    MOVE pu-sv TO pu-st(pu-idx)
    MOVE pu-lv TO pu-ln(pu-idx).

*> builds the value cell vc for component pu-idx
MAKEVAL.
    IF pu-idx = 3
        MOVE T-INT TO vc-t
        MOVE 0 TO vc-h
        MOVE pu-st(3) TO vc-i
    ELSE
        MOVE T-STRING TO vc-t
        IF pu-ln(pu-idx) > 0
            COMPUTE vc-h = s-h + pu-st(pu-idx)
        ELSE
            MOVE 0 TO vc-h
        END-IF
        MOVE pu-ln(pu-idx) TO vc-i
    END-IF.

*> pu-ok = 1 when the first pu-c bytes form a scheme
CHK-SCHEME.
    MOVE 1 TO pu-ok
    MOVE g-heap(pu-b : 1) TO pu-ch
    IF NOT ((pu-ch >= "a" AND pu-ch <= "z") OR (pu-ch >= "A" AND pu-ch <= "Z"))
        MOVE 0 TO pu-ok
    END-IF
    PERFORM VARYING pu-k FROM 1 BY 1 UNTIL pu-k >= pu-c OR pu-ok = 0
        MOVE g-heap(pu-b + pu-k : 1) TO pu-ch
        IF NOT ((pu-ch >= "a" AND pu-ch <= "z") OR (pu-ch >= "A" AND pu-ch <= "Z")
           OR (pu-ch >= "0" AND pu-ch <= "9") OR pu-ch = "+" OR pu-ch = "-" OR pu-ch = ".")
            MOVE 0 TO pu-ok
        END-IF
    END-PERFORM.

END PROGRAM bi_parse_url.
