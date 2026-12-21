>>SOURCE FORMAT IS FREE
*> array_splice(&array, offset, length = null, replacement = []): removes the
*> part of the by-reference array and returns the removed values (renumbered).
*> The replacement goes in its place; the kept string keys are preserved.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_splice.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==lc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ns==.
COPY "cell.cpy" REPLACING ==:X:== BY ==rc==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n  BINARY-LONG VALUE 4.
01 ok      BINARY-LONG.
01 h       BINARY-LONG.
01 h2      BINARY-LONG.
01 hr      BINARY-LONG.
01 i       BINARY-LONG.
01 slot    BINARY-LONG.
01 st      BINARY-LONG.
01 ins     BINARY-LONG.
01 tg      BINARY-LONG.
01 rj      BINARY-LONG.
01 rk      BINARY-LONG.
01 p       USAGE POINTER.
01 n       BINARY-DOUBLE SIGNED.
01 ofs     BINARY-DOUBLE SIGNED.
01 ln      BINARY-DOUBLE SIGNED.
01 sx      BINARY-DOUBLE SIGNED.
01 ex      BINARY-DOUBLE SIGNED.
01 ps      BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==arr==.
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "bi_argc" USING BI-CALL two-n four-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_ref_array" USING BI-CALL one-n p ok
    IF ok = 0 GOBACK END-IF
    SET ADDRESS OF arr TO p
    MOVE arr-h TO h
    CALL "bi_int" USING BI-CALL two-n ofs
    MOVE a-n(h) TO n

    IF ofs < 0
        COMPUTE sx = n + ofs
        IF sx < 0 MOVE 0 TO sx END-IF
    ELSE
        MOVE ofs TO sx
        IF sx > n MOVE n TO sx END-IF
    END-IF

    MOVE n TO ex
    IF BI-ARGC >= 3
        CALL "bi_arg" USING BI-CALL three-n lc
        IF lc-t NOT = T-NULL
            IF lc-t = T-STRING
                CALL "val_numstr" USING lc ns st
                IF st = 2
                    CALL "rt_throw" USING
                        "TypeError\" "array_splice(): Argument #3 ($length) must be of type ?int, string given\"
                    GOBACK
                END-IF
                MOVE ns TO lc
            END-IF
            CALL "val_int" USING lc ln
            IF ln < 0
                IF n + ln < sx
                    MOVE sx TO ex
                ELSE
                    COMPUTE ex = n + ln
                END-IF
            ELSE
                IF ln > n - sx
                    MOVE n TO ex
                ELSE
                    COMPUTE ex = sx + ln
                END-IF
            END-IF
        END-IF
    END-IF
    IF ex < sx MOVE sx TO ex END-IF

    CALL "arr_alloc" USING h2
    CALL "arr_alloc" USING hr
    MOVE 0 TO ins
    MOVE 0 TO ps
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            IF ps = sx AND ins = 0
                PERFORM INSERT-REPLACEMENT
            END-IF
            MOVE e-val(slot) TO v
            CALL "arr_share" USING v
            IF ps >= sx AND ps < ex
                MOVE hr TO tg
            ELSE
                MOVE h2 TO tg
            END-IF
            IF e-kt(slot) = 1
                CALL "arr_append" USING tg v st
            ELSE
                CALL "arr_key" USING slot kv
                CALL "arr_set" USING tg kv v
            END-IF
            ADD 1 TO ps
        END-IF
    END-PERFORM
    IF ins = 0
        PERFORM INSERT-REPLACEMENT
    END-IF

    MOVE h2 TO arr-h
    MOVE T-ARRAY TO R-T
    MOVE hr TO R-H
    GOBACK.

INSERT-REPLACEMENT.
    MOVE 1 TO ins
    IF BI-ARGC >= 4
        CALL "bi_arg" USING BI-CALL four-n rc
        IF rc-t = T-ARRAY
            PERFORM VARYING rj FROM 0 BY 1 UNTIL rj >= a-used(rc-h)
                COMPUTE rk = a-base(rc-h) + rj
                IF e-kt(rk) NOT = 0
                    MOVE e-val(rk) TO v
                    CALL "arr_share" USING v
                    CALL "arr_append" USING h2 v st
                END-IF
            END-PERFORM
        ELSE
            IF rc-t NOT = T-NULL
                MOVE rc TO v
                CALL "arr_share" USING v
                CALL "arr_append" USING h2 v st
            END-IF
        END-IF
    END-IF.

END PROGRAM bi_array_splice.
