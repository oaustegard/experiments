>>SOURCE FORMAT IS FREE
*> number_format(num, decimals = 0, dec_point = ".", thousands_sep = ",")
*> Rounds half away from zero at the decimals (scaled by 10**decimals), then
*> prints fixed notation with fp_fixed and inserts the separators.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_number_format.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==pa==.

COPY "cell.cpy" REPLACING ==:X:== BY ==pc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==pd==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n BINARY-LONG VALUE 4.
01 ok     BINARY-LONG.
01 fv     BINARY-DOUBLE UNSIGNED.
01 pw     BINARY-DOUBLE UNSIGNED.
01 sc     BINARY-DOUBLE UNSIGNED.
01 rnd     BINARY-DOUBLE UNSIGNED.
01 ten    BINARY-DOUBLE UNSIGNED VALUE 4621819117588971520.
01 one-f  BINARY-DOUBLE UNSIGNED VALUE 4607182418800017408.
01 mode-r BINARY-LONG VALUE 3.
01 places BINARY-DOUBLE SIGNED.
01 dn     BINARY-LONG.
01 rexp   BINARY-LONG.
01 i      BINARY-LONG.
01 j      BINARY-LONG.
01 us     BINARY-LONG.
01 ue     BINARY-LONG.
01 um     BINARY-DOUBLE UNSIGNED.
01 fx     PIC X(2600).
01 fl     BINARY-LONG.
01 st     BINARY-LONG.
01 dpos   BINARY-LONG.
01 il     BINARY-LONG.
01 rem    BINARY-LONG.
01 dsep   PIC X(256).
01 dsepl   BINARY-LONG.
01 tsep   PIC X(256).
01 tsepl   BINARY-LONG.
01 outb   PIC X(4000).
01 ol     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n four-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n pa
    CALL "val_float" USING pa fv
    MOVE 0 TO places
    IF BI-ARGC >= 2 CALL "bi_int" USING BI-CALL two-n places END-IF
    IF places < -2100 MOVE -2100 TO places END-IF
    IF places > 2100 MOVE 2100 TO places END-IF
    *> negative decimals round to tens, hundreds...; printed with no decimals
    IF places < 0
        COMPUTE rexp = 0 - places
        MOVE 0 TO dn
    ELSE
        MOVE places TO rexp
        MOVE places TO dn
    END-IF

    *> decimal point and thousands separator; null or absent means the default
    MOVE "." TO dsep
    MOVE 1 TO dsepl
    IF BI-ARGC >= 3
        CALL "bi_arg" USING BI-CALL three-n pc
        IF pc-t NOT = T-NULL
            CALL "bi_str" USING BI-CALL three-n pc
            MOVE 0 TO dsepl
            IF pc-i > 0 AND pc-i <= 256
                MOVE pc-i TO dsepl
                MOVE g-heap(pc-h:pc-i) TO dsep
            END-IF
        END-IF
    END-IF
    MOVE "," TO tsep
    MOVE 1 TO tsepl
    IF BI-ARGC >= 4
        CALL "bi_arg" USING BI-CALL four-n pd
        IF pd-t NOT = T-NULL
            CALL "bi_str" USING BI-CALL four-n pd
            MOVE 0 TO tsepl
            IF pd-i > 0 AND pd-i <= 256
                MOVE pd-i TO tsepl
                MOVE g-heap(pd-h:pd-i) TO tsep
            END-IF
        END-IF
    END-IF

    *> pw = 10**places; rnd = round(fv * pw) / pw, half away from zero
    MOVE one-f TO pw
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > rexp
        CALL "fp_mul" USING pw ten pw
    END-PERFORM
    IF places < 0
        CALL "fp_div" USING fv pw sc
    ELSE
        CALL "fp_mul" USING fv pw sc
    END-IF
    CALL "fp_unpack" USING sc us ue um
    IF ue < 2047
        CALL "fp_trunc_floor" USING sc mode-r rnd
        IF places < 0
            CALL "fp_mul" USING rnd pw rnd
        ELSE
            CALL "fp_div" USING rnd pw rnd
        END-IF
    ELSE
        MOVE fv TO rnd
    END-IF

    CALL "fp_fixed" USING rnd dn fx fl

    *> insert separators into the integer digits, then the decimal part
    MOVE 1 TO st
    MOVE 0 TO ol
    IF fx(1:1) = "-"
        MOVE 2 TO st
        ADD 1 TO ol
        MOVE "-" TO outb(ol:1)
    END-IF
    MOVE st TO dpos
    PERFORM UNTIL dpos > fl OR fx(dpos:1) = "."
        ADD 1 TO dpos
    END-PERFORM
    COMPUTE il = dpos - st
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= il
        ADD 1 TO ol
        MOVE fx(st + i:1) TO outb(ol:1)
        COMPUTE rem = il - 1 - i
        IF rem > 0 AND FUNCTION MOD(rem, 3) = 0 AND tsepl > 0
            PERFORM VARYING j FROM 1 BY 1 UNTIL j > tsepl
                ADD 1 TO ol
                MOVE tsep(j:1) TO outb(ol:1)
            END-PERFORM
        END-IF
    END-PERFORM
    IF dn > 0
        PERFORM VARYING j FROM 1 BY 1 UNTIL j > dsepl
            ADD 1 TO ol
            MOVE dsep(j:1) TO outb(ol:1)
        END-PERFORM
        PERFORM VARYING i FROM dpos BY 1 UNTIL i >= fl
            ADD 1 TO ol
            MOVE fx(i + 1:1) TO outb(ol:1)
        END-PERFORM
    END-IF

    IF ol > 0
        CALL "str_make" USING outb ol BI-RESULT
    ELSE
        CALL "str_make" USING outb 0 BI-RESULT
    END-IF
    GOBACK.
END PROGRAM bi_number_format.
