>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_unpack.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==fo==.
COPY "cell.cpy" REPLACING ==:X:== BY ==da==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==vc==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 99999.
01 ok     BINARY-LONG.
01 h2     BINARY-LONG.
01 p      BINARY-LONG.
01 fl     BINARY-LONG.
01 dl     BINARY-LONG.
01 dpos   BINARY-DOUBLE SIGNED.
01 el     BINARY-DOUBLE SIGNED.
01 cnt    BINARY-DOUBLE SIGNED.
01 nn     BINARY-DOUBLE SIGNED.
01 used   BINARY-DOUBLE SIGNED.
01 o2     BINARY-LONG.
01 kk     BINARY-DOUBLE SIGNED.
01 ix2    BINARY-DOUBLE SIGNED.
01 bv     BINARY-LONG.
01 hi     BINARY-LONG.
01 lo     BINARY-LONG.
01 nib    BINARY-LONG.
01 cd-c   PIC X.
01 nm-buf PIC X(256).
01 nm-len BINARY-DOUBLE SIGNED.
01 multi  BINARY-LONG.
01 sub    BINARY-DOUBLE SIGNED.
01 ko     BINARY-LONG.
01 sz     BINARY-LONG.
01 acc    BINARY-DOUBLE SIGNED.
01 le-f   BINARY-LONG.
01 bj     BINARY-DOUBLE SIGNED.
01 bidx   BINARY-DOUBLE SIGNED.
01 dd     PIC 9(9).
01 dd-x REDEFINES dd PIC X(9).
01 dstart BINARY-LONG.
01 hexdigits PIC X(16) VALUE "0123456789abcdef".
01 msg    PIC X(128).
01 need-ed PIC Z(9)9.
01 have-ed PIC Z(9)9.
01 have-n BINARY-DOUBLE SIGNED.
01 fb    BINARY-DOUBLE UNSIGNED.
01 fdb   BINARY-DOUBLE UNSIGNED.
01 fsv   BINARY-DOUBLE SIGNED.
01 fsg   BINARY-DOUBLE SIGNED.
01 fxe   BINARY-DOUBLE SIGNED.
01 ffr   BINARY-DOUBLE SIGNED.
01 flb   BINARY-DOUBLE SIGNED.
01 fdl   BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n fo
    CALL "bi_str" USING BI-CALL two-n da
    MOVE fo-i TO fl
    MOVE da-i TO dl
    MOVE 0 TO dpos
    MOVE 0 TO el
    CALL "arr_alloc" USING h2
    MOVE 1 TO p
    PERFORM UNTIL p > fl OR g-halt NOT = 0
        MOVE g-heap(fo-h + p - 1:1) TO cd-c
        ADD 1 TO p
        PERFORM READ-COUNT
        IF cnt > 2147483647
            MOVE SPACES TO msg
            STRING "unpack(): Type " cd-c ": integer overflow\" DELIMITED BY SIZE INTO msg
            CALL "rt_warn" USING msg
            GOBACK
        END-IF
        PERFORM READ-NAME
        EVALUATE cd-c
            WHEN "a"
            WHEN "A"
            WHEN "Z"
                PERFORM UNPACK-STR
            WHEN "H"
            WHEN "h"
                PERFORM UNPACK-HEX
            WHEN "X"
                PERFORM UNPACK-BACK
            WHEN "C"
            WHEN "c"
                MOVE 1 TO sz
                PERFORM UNPACK-INT
            WHEN "n"
            WHEN "v"
                MOVE 2 TO sz
                PERFORM UNPACK-INT
            WHEN "N"
            WHEN "V"
                MOVE 4 TO sz
                PERFORM UNPACK-INT
            WHEN "e"
            WHEN "E"
                MOVE 8 TO sz
                PERFORM UNPACK-FLT
            WHEN "g"
            WHEN "G"
                MOVE 4 TO sz
                PERFORM UNPACK-FLT
            WHEN OTHER
                MOVE SPACES TO msg
                STRING "Invalid format type " cd-c "\" DELIMITED BY SIZE INTO msg
                CALL "rt_throw" USING "ValueError\" msg
                GOBACK
        END-EVALUATE
    END-PERFORM
    IF g-halt NOT = 0 GOBACK END-IF
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.

*> the repeater after a format code: cnt = number, -1 for '*', 1 when absent
READ-COUNT.
    MOVE 1 TO cnt
    IF p <= fl
        IF g-heap(fo-h + p - 1:1) = "*"
            MOVE -1 TO cnt
            ADD 1 TO p
        ELSE
            IF g-heap(fo-h + p - 1:1) >= "0" AND g-heap(fo-h + p - 1:1) <= "9"
                MOVE 0 TO cnt
                PERFORM UNTIL p > fl
                    IF g-heap(fo-h + p - 1:1) < "0" OR g-heap(fo-h + p - 1:1) > "9"
                        EXIT PERFORM
                    END-IF
                    COMPUTE cnt = cnt * 10 + FUNCTION ORD(g-heap(fo-h + p - 1:1)) - 49
                    ADD 1 TO p
                END-PERFORM
            END-IF
        END-IF
    END-IF.

*> the name after a format: the bytes up to "/" or the end; then skip the "/"
READ-NAME.
    MOVE 0 TO nm-len
    PERFORM UNTIL p > fl OR g-heap(fo-h + p - 1:1) = "/"
        IF nm-len < 256
            ADD 1 TO nm-len
            MOVE g-heap(fo-h + p - 1:1) TO nm-buf(nm-len:1)
        END-IF
        ADD 1 TO p
    END-PERFORM
    IF p <= fl
        ADD 1 TO p
    END-IF.

*> key of the element: its name (with its 1-based index when the code repeats), or el when unnamed
BUILD-KEY.
    IF nm-len = 0
        MOVE T-INT TO kc-t
        MOVE 0 TO kc-h
        MOVE el TO kc-i
    ELSE
        MOVE g-htop TO ko
        PERFORM VARYING bj FROM 1 BY 1 UNTIL bj > nm-len
            MOVE nm-buf(bj:1) TO g-heap(g-htop:1)
            ADD 1 TO g-htop
        END-PERFORM
        IF multi = 1
            COMPUTE dd = sub + 1
            MOVE 1 TO dstart
            PERFORM UNTIL dstart >= 9 OR dd-x(dstart:1) NOT = "0"
                ADD 1 TO dstart
            END-PERFORM
            PERFORM VARYING bj FROM dstart BY 1 UNTIL bj > 9
                MOVE dd-x(bj:1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            END-PERFORM
        END-IF
        MOVE T-STRING TO kc-t
        MOVE ko TO kc-h
        COMPUTE kc-i = g-htop - ko
    END-IF.

*> X: step back cnt bytes
UNPACK-BACK.
    IF cnt < 0
        MOVE 0 TO nn
    ELSE
        MOVE cnt TO nn
    END-IF
    COMPUTE dpos = dpos - nn
    IF dpos < 0
        MOVE 0 TO dpos
    END-IF.

*> C c n v N V: sz bytes per integer (n, N big endian; v, V little endian; c signed)
UNPACK-INT.
    IF cnt < 0
        COMPUTE nn = (dl - dpos) / sz
    ELSE
        MOVE cnt TO nn
        IF dpos + nn * sz > dl
            COMPUTE nn = (dl - dpos) / sz
        END-IF
    END-IF
    MOVE 0 TO multi
    IF cnt < 0 OR cnt > 1
        MOVE 1 TO multi
    END-IF
    MOVE 0 TO le-f
    IF cd-c = "V" OR cd-c = "v"
        MOVE 1 TO le-f
    END-IF
    PERFORM VARYING sub FROM 0 BY 1 UNTIL sub >= nn
        MOVE 0 TO acc
        PERFORM VARYING bj FROM 0 BY 1 UNTIL bj >= sz
            IF le-f = 1
                COMPUTE bidx = sz - 1 - bj
            ELSE
                MOVE bj TO bidx
            END-IF
            COMPUTE acc = acc * 256 + FUNCTION ORD(g-heap(da-h + dpos + bidx:1)) - 1
        END-PERFORM
        IF cd-c = "c" AND acc >= 128
            SUBTRACT 256 FROM acc
        END-IF
        ADD sz TO dpos
        ADD 1 TO el
        PERFORM BUILD-KEY
        MOVE T-INT TO vc-t
        MOVE 0 TO vc-h
        MOVE acc TO vc-i
        CALL "arr_set" USING h2 kc vc
    END-PERFORM.

*> e, E (doubles) and g, G (singles): sz bytes each, little (e, g) or big (E, G) endian
UNPACK-FLT.
    IF cnt < 0
        COMPUTE nn = (dl - dpos) / sz
    ELSE
        MOVE cnt TO nn
        IF dpos + nn * sz > dl
            COMPUTE nn = (dl - dpos) / sz
        END-IF
    END-IF
    MOVE 0 TO multi
    IF cnt < 0 OR cnt > 1
        MOVE 1 TO multi
    END-IF
    MOVE 0 TO le-f
    IF cd-c = "e" OR cd-c = "g"
        MOVE 1 TO le-f
    END-IF
    PERFORM VARYING sub FROM 0 BY 1 UNTIL sub >= nn
        MOVE 0 TO fb
        PERFORM VARYING bj FROM 0 BY 1 UNTIL bj >= sz
            IF le-f = 1
                COMPUTE bidx = sz - 1 - bj
            ELSE
                MOVE bj TO bidx
            END-IF
            COMPUTE fb = fb * 256 + FUNCTION ORD(g-heap(da-h + dpos + bidx:1)) - 1
        END-PERFORM
        ADD sz TO dpos
        ADD 1 TO el
        IF sz = 4
            PERFORM F32-TO-F64
        ELSE
            MOVE fb TO fdb
        END-IF
        IF fdb >= 9223372036854775808
            COMPUTE fsv = fdb - 18446744073709551616
        ELSE
            MOVE fdb TO fsv
        END-IF
        PERFORM BUILD-KEY
        MOVE T-FLOAT TO vc-t
        MOVE 0 TO vc-h
        MOVE fsv TO vc-i
        CALL "arr_set" USING h2 kc vc
    END-PERFORM.

*> widen the single in fb to double bits in fdb (exact)
F32-TO-F64.
    IF fb >= 2147483648
        MOVE 1 TO fsg
        COMPUTE ffr = fb - 2147483648
    ELSE
        MOVE 0 TO fsg
        MOVE fb TO ffr
    END-IF
    DIVIDE ffr BY 8388608 GIVING fxe REMAINDER flb
    EVALUATE TRUE
        WHEN fxe = 255
            COMPUTE fdb = 2047 * 4503599627370496 + flb * 536870912
        WHEN fxe = 0 AND flb = 0
            MOVE 0 TO fdb
        WHEN fxe = 0
            MOVE 0 TO fdl
            MOVE flb TO ffr
            PERFORM UNTIL ffr < 2
                DIVIDE ffr BY 2 GIVING ffr
                ADD 1 TO fdl
            END-PERFORM
            COMPUTE fdb = (fdl + 874) * 4503599627370496
                + (flb - 2 ** fdl) * 2 ** (52 - fdl)
        WHEN OTHER
            COMPUTE fdb = (fxe + 896) * 4503599627370496 + flb * 536870912
    END-EVALUATE
    IF fsg = 1
        ADD 9223372036854775808 TO fdb
    END-IF.

*> store the element just built (heap string at o2, length used) under its key
STORE-ELEM.
    ADD 1 TO el
    MOVE 0 TO multi
    MOVE 0 TO sub
    PERFORM BUILD-KEY
    MOVE T-STRING TO vc-t
    MOVE o2 TO vc-h
    MOVE used TO vc-i
    CALL "arr_set" USING h2 kc vc.

*> a, A, Z: count bytes (star: the rest); A strips trailing blanks and NULs, Z stops at NUL
UNPACK-STR.
    IF cnt >= 0 AND dpos + cnt > dl
        MOVE cnt TO need-ed
        COMPUTE have-n = dl - dpos
        MOVE have-n TO have-ed
        MOVE SPACES TO msg
        IF have-n = 1
            STRING "unpack(): Type " cd-c ": not enough input values, need "
                FUNCTION TRIM(need-ed) " values but only "
                FUNCTION TRIM(have-ed) " was provided\" DELIMITED BY SIZE INTO msg
        ELSE
            STRING "unpack(): Type " cd-c ": not enough input values, need "
                FUNCTION TRIM(need-ed) " values but only "
                FUNCTION TRIM(have-ed) " were provided\" DELIMITED BY SIZE INTO msg
        END-IF
        CALL "rt_warn" USING msg
        MOVE T-FALSE TO R-T
        GOBACK
    END-IF
    IF cnt < 0
        COMPUTE nn = dl - dpos
    ELSE
        MOVE cnt TO nn
        IF dpos + nn > dl
            COMPUTE nn = dl - dpos
        END-IF
    END-IF
    MOVE nn TO used
    IF cd-c = "A"
        PERFORM UNTIL used = 0
            COMPUTE bv = FUNCTION ORD(g-heap(da-h + dpos + used - 1:1)) - 1
            IF bv = 0 OR bv = 9 OR bv = 10 OR bv = 13 OR bv = 32
                SUBTRACT 1 FROM used
            ELSE
                EXIT PERFORM
            END-IF
        END-PERFORM
    END-IF
    IF cd-c = "Z"
        PERFORM VARYING kk FROM 0 BY 1 UNTIL kk >= nn
            IF FUNCTION ORD(g-heap(da-h + dpos + kk:1)) = 1
                MOVE kk TO used
                EXIT PERFORM
            END-IF
        END-PERFORM
    END-IF
    MOVE g-htop TO o2
    PERFORM VARYING kk FROM 0 BY 1 UNTIL kk >= used
        MOVE g-heap(da-h + dpos + kk:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    ADD nn TO dpos
    PERFORM STORE-ELEM.

*> H, h: one hex digit per character; count is the number of digits (star: all of the rest)
UNPACK-HEX.
    IF cnt < 0
        COMPUTE nn = (dl - dpos) * 2
    ELSE
        MOVE cnt TO nn
        IF (dpos * 2) + nn > dl * 2
            COMPUTE nn = (dl - dpos) * 2
        END-IF
    END-IF
    MOVE nn TO used
    MOVE g-htop TO o2
    PERFORM VARYING kk FROM 0 BY 1 UNTIL kk >= nn
        DIVIDE kk BY 2 GIVING ix2
        COMPUTE bv = FUNCTION ORD(g-heap(da-h + dpos + ix2:1)) - 1
        DIVIDE bv BY 16 GIVING hi REMAINDER lo
        IF (cd-c = "H" AND FUNCTION MOD(kk, 2) = 0)
           OR (cd-c = "h" AND FUNCTION MOD(kk, 2) = 1)
            MOVE hi TO nib
        ELSE
            MOVE lo TO nib
        END-IF
        MOVE hexdigits(nib + 1:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    COMPUTE dpos = dpos + (nn + 1) / 2
    PERFORM STORE-ELEM.

END PROGRAM bi_unpack.
