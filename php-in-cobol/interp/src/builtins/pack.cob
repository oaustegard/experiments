>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_pack.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==fo==.
COPY "cell.cpy" REPLACING ==:X:== BY ==va==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 99999.
01 ok     BINARY-LONG.
01 p      BINARY-LONG.
01 fl     BINARY-LONG.
01 o      BINARY-LONG.
01 argn   BINARY-LONG.
01 cnt    BINARY-DOUBLE SIGNED.
01 stp    BINARY-DOUBLE SIGNED.
01 lim    BINARY-DOUBLE SIGNED.
01 kk     BINARY-DOUBLE SIGNED.
01 jj     BINARY-DOUBLE SIGNED.
01 ll     BINARY-DOUBLE SIGNED.
01 ix     BINARY-DOUBLE SIGNED.
01 nb     BINARY-LONG.
01 na     BINARY-LONG.
01 nbb    BINARY-LONG.
01 bv     BINARY-LONG.
01 cd-c   PIC X.
01 fbits  BINARY-DOUBLE UNSIGNED.
01 ub     PIC 9(20).
01 bk     BINARY-LONG.
01 wv     BINARY-DOUBLE SIGNED.
01 sz     BINARY-LONG.
01 bb     BINARY-LONG OCCURS 8.
01 nul-c  PIC X VALUE X"00".
01 dsg   BINARY-DOUBLE SIGNED.
01 dxp   BINARY-DOUBLE SIGNED.
01 dmn   BINARY-DOUBLE SIGNED.
01 dsh   BINARY-DOUBLE SIGNED.
01 dq    BINARY-DOUBLE SIGNED.
01 drm   BINARY-DOUBLE SIGNED.
01 dhf   BINARY-DOUBLE SIGNED.
01 dbe   BINARY-DOUBLE SIGNED.
01 dfl   BINARY-DOUBLE SIGNED.
01 f32   BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n fo
    MOVE fo-i TO fl
    MOVE g-htop TO o
    MOVE 2 TO argn
    MOVE 1 TO p
    PERFORM UNTIL p > fl OR g-halt NOT = 0
        MOVE g-heap(fo-h + p - 1:1) TO cd-c
        ADD 1 TO p
        PERFORM READ-COUNT
        EVALUATE cd-c
            WHEN "a"
            WHEN "A"
            WHEN "Z"
                PERFORM PACK-STR
            WHEN "H"
            WHEN "h"
                PERFORM PACK-HEX
            WHEN "x"
                PERFORM PACK-NUL
            WHEN "C"
            WHEN "c"
                PERFORM PACK-INT
            WHEN "e"
            WHEN "E"
                PERFORM PACK-DBL
            WHEN "n"
            WHEN "v"
            WHEN "N"
            WHEN "V"
            WHEN "i"
            WHEN "I"
            WHEN "l"
            WHEN "L"
            WHEN "s"
            WHEN "S"
                PERFORM PACK-WIDE
            WHEN "g"
            WHEN "G"
                PERFORM PACK-SGL
            WHEN OTHER
                CALL "unsupported" USING "pack format\"
        END-EVALUATE
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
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

*> a, A, Z: one string argument, padded (A with spaces, a and Z with NUL)
PACK-STR.
    CALL "bi_str" USING BI-CALL argn va
    ADD 1 TO argn
    IF cnt < 0
        MOVE va-i TO stp
        IF cd-c = "Z" ADD 1 TO stp END-IF
    ELSE
        MOVE cnt TO stp
    END-IF
    MOVE va-i TO lim
    IF lim > stp MOVE stp TO lim END-IF
    IF cd-c = "Z" AND lim > stp - 1
        COMPUTE lim = stp - 1
    END-IF
    PERFORM VARYING kk FROM 1 BY 1 UNTIL kk > stp
        IF kk <= lim
            MOVE g-heap(va-h + kk - 1:1) TO g-heap(g-htop:1)
        ELSE
            IF cd-c = "A"
                MOVE SPACE TO g-heap(g-htop:1)
            ELSE
                MOVE nul-c TO g-heap(g-htop:1)
            END-IF
        END-IF
        ADD 1 TO g-htop
    END-PERFORM.

*> x: NUL bytes (count; '*' gives none)
PACK-NUL.
    IF cnt < 0
        MOVE 0 TO stp
    ELSE
        MOVE cnt TO stp
    END-IF
    PERFORM VARYING kk FROM 1 BY 1 UNTIL kk > stp
        MOVE nul-c TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM.

*> C, c: one byte per integer argument (value modulo 256); '*' takes the rest
PACK-INT.
    IF cnt < 0
        COMPUTE stp = BI-ARGC - argn + 1
    ELSE
        MOVE cnt TO stp
    END-IF
    IF argn + stp - 1 > BI-ARGC
        IF cd-c = "C"
            CALL "rt_throw" USING "ValueError\" "Type C: too few arguments\"
        ELSE
            CALL "rt_throw" USING "ValueError\" "Type c: too few arguments\"
        END-IF
        GOBACK
    END-IF
    PERFORM VARYING jj FROM 1 BY 1 UNTIL jj > stp
        CALL "bi_int" USING BI-CALL argn ix
        ADD 1 TO argn
        COMPUTE bv = FUNCTION MOD(ix, 256)
        MOVE FUNCTION CHAR(bv + 1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM.

*> n, v (16 bit) and N, V (32 bit): integer per argument; big (n, N) or little (v, V) endian
PACK-WIDE.
    IF cnt < 0
        COMPUTE stp = BI-ARGC - argn + 1
    ELSE
        MOVE cnt TO stp
    END-IF
    IF cd-c = "n" OR cd-c = "v" OR cd-c = "s" OR cd-c = "S"
        MOVE 2 TO sz
    ELSE
        MOVE 4 TO sz
    END-IF
    IF argn + stp - 1 > BI-ARGC
        CALL "rt_throw" USING "ValueError\" "Type X: too few arguments\"
        GOBACK
    END-IF
    PERFORM VARYING jj FROM 1 BY 1 UNTIL jj > stp
        CALL "bi_int" USING BI-CALL argn ix
        ADD 1 TO argn
        MOVE ix TO wv
        PERFORM VARYING bk FROM 1 BY 1 UNTIL bk > sz
            COMPUTE bb(bk) = FUNCTION MOD(wv, 256)
            COMPUTE wv = (wv - bb(bk)) / 256
        END-PERFORM
        IF cd-c NOT = "n" AND cd-c NOT = "N"
            PERFORM VARYING bk FROM 1 BY 1 UNTIL bk > sz
                MOVE FUNCTION CHAR(bb(bk) + 1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            END-PERFORM
        ELSE
            PERFORM VARYING bk FROM sz BY -1 UNTIL bk < 1
                MOVE FUNCTION CHAR(bb(bk) + 1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            END-PERFORM
        END-IF
    END-PERFORM.

*> e, E: IEEE double per argument, little (e) or big (E) endian
PACK-DBL.
    IF cnt < 0
        COMPUTE stp = BI-ARGC - argn + 1
    ELSE
        MOVE cnt TO stp
    END-IF
    IF argn + stp - 1 > BI-ARGC
        IF cd-c = "e"
            CALL "rt_throw" USING "ValueError\" "Type e: too few arguments\"
        ELSE
            CALL "rt_throw" USING "ValueError\" "Type E: too few arguments\"
        END-IF
        GOBACK
    END-IF
    PERFORM VARYING jj FROM 1 BY 1 UNTIL jj > stp
        CALL "bi_arg" USING BI-CALL argn va
        CALL "val_float" USING va fbits
        ADD 1 TO argn
        MOVE fbits TO ub
        PERFORM VARYING bk FROM 1 BY 1 UNTIL bk > 8
            COMPUTE bb(bk) = FUNCTION MOD(ub, 256)
            DIVIDE ub BY 256 GIVING ub
        END-PERFORM
        IF cd-c = "e"
            PERFORM VARYING bk FROM 1 BY 1 UNTIL bk > 8
                MOVE FUNCTION CHAR(bb(bk) + 1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            END-PERFORM
        ELSE
            PERFORM VARYING bk FROM 8 BY -1 UNTIL bk < 1
                MOVE FUNCTION CHAR(bb(bk) + 1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            END-PERFORM
        END-IF
    END-PERFORM.

*> g, G: IEEE single per argument, little (g) or big (G) endian
PACK-SGL.
    IF cnt < 0
        COMPUTE stp = BI-ARGC - argn + 1
    ELSE
        MOVE cnt TO stp
    END-IF
    IF argn + stp - 1 > BI-ARGC
        IF cd-c = "g"
            CALL "rt_throw" USING "ValueError\" "Type g: too few arguments\"
        ELSE
            CALL "rt_throw" USING "ValueError\" "Type G: too few arguments\"
        END-IF
        GOBACK
    END-IF
    PERFORM VARYING jj FROM 1 BY 1 UNTIL jj > stp
        CALL "bi_arg" USING BI-CALL argn va
        CALL "val_float" USING va fbits
        ADD 1 TO argn
        PERFORM D-TO-F32
        MOVE f32 TO wv
        PERFORM VARYING bk FROM 1 BY 1 UNTIL bk > 4
            COMPUTE bb(bk) = FUNCTION MOD(wv, 256)
            COMPUTE wv = (wv - bb(bk)) / 256
        END-PERFORM
        IF cd-c = "g"
            PERFORM VARYING bk FROM 1 BY 1 UNTIL bk > 4
                MOVE FUNCTION CHAR(bb(bk) + 1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            END-PERFORM
        ELSE
            PERFORM VARYING bk FROM 4 BY -1 UNTIL bk < 1
                MOVE FUNCTION CHAR(bb(bk) + 1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            END-PERFORM
        END-IF
    END-PERFORM.

*> round the double in fbits to single precision bits in f32 (half to even)
D-TO-F32.
    IF fbits >= 9223372036854775808
        MOVE 1 TO dsg
        COMPUTE dfl = fbits - 9223372036854775808
    ELSE
        MOVE 0 TO dsg
        MOVE fbits TO dfl
    END-IF
    DIVIDE dfl BY 4503599627370496 GIVING dxp REMAINDER dmn
    EVALUATE TRUE
        WHEN dxp = 2047 AND dmn = 0
            MOVE 2139095040 TO f32
        WHEN dxp = 2047
            MOVE 2143289344 TO f32
        WHEN OTHER
            IF dxp > 0
                COMPUTE dmn = dmn + 4503599627370496
            END-IF
            COMPUTE dbe = dxp - 896
            MOVE 29 TO dsh
            IF dbe < 1
                COMPUTE dsh = 29 + 1 - dbe
                IF dsh > 60
                    MOVE 60 TO dsh
                END-IF
            END-IF
            COMPUTE dq = dmn / (2 ** dsh)
            COMPUTE drm = dmn - dq * (2 ** dsh)
            COMPUTE dhf = 2 ** (dsh - 1)
            IF drm > dhf OR (drm = dhf AND FUNCTION MOD(dq, 2) = 1)
                ADD 1 TO dq
            END-IF
            IF dbe >= 1
                COMPUTE f32 = (dbe - 1) * 8388608 + dq
            ELSE
                MOVE dq TO f32
            END-IF
            IF f32 >= 2139095040
                MOVE 2139095040 TO f32
            END-IF
    END-EVALUATE
    IF dsg = 1
        ADD 2147483648 TO f32
    END-IF.

*> H, h: hex digits of the string, two per byte (H: high nibble first)
PACK-HEX.
    CALL "bi_str" USING BI-CALL argn va
    ADD 1 TO argn
    IF cnt < 0
        MOVE va-i TO stp
    ELSE
        MOVE cnt TO stp
    END-IF
    PERFORM VARYING jj FROM 0 BY 2 UNTIL jj >= stp
        MOVE jj TO ix
        PERFORM NIBBLE
        MOVE nb TO na
        COMPUTE ix = jj + 1
        PERFORM NIBBLE
        MOVE nb TO nbb
        IF jj + 1 >= stp
            MOVE 0 TO nbb
        END-IF
        IF cd-c = "H"
            COMPUTE bv = na * 16 + nbb
        ELSE
            COMPUTE bv = na + nbb * 16
        END-IF
        MOVE FUNCTION CHAR(bv + 1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM.

*> nibble value of the character at index ix of the argument (0 past its end)
NIBBLE.
    MOVE 0 TO nb
    IF ix < va-i
        COMPUTE bv = FUNCTION ORD(g-heap(va-h + ix:1)) - 1
        IF bv >= 48 AND bv <= 57
            COMPUTE nb = bv - 48
        ELSE
            COMPUTE nb = FUNCTION MOD(bv, 8) + 9
        END-IF
    END-IF.

END PROGRAM bi_pack.
