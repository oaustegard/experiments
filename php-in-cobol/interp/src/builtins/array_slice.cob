>>SOURCE FORMAT IS FREE
*> array_slice(array, offset, length = null, preserve_keys = false)
*> Returns the part of the array from the offset (negative counts from the end)
*> for length elements (null: to the end; negative: stop that many from the end).
*> String keys are always kept; integer keys are renumbered unless preserve_keys.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_slice.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==lc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ns==.
COPY "cell.cpy" REPLACING ==:X:== BY ==pc==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n  BINARY-LONG VALUE 4.
01 ok      BINARY-LONG.
01 h       BINARY-LONG.
01 h2      BINARY-LONG.
01 i       BINARY-LONG.
01 slot    BINARY-LONG.
01 st      BINARY-LONG.
01 flag    BINARY-LONG.
01 n       BINARY-DOUBLE SIGNED.
01 ofs     BINARY-DOUBLE SIGNED.
01 ln      BINARY-DOUBLE SIGNED.
01 sx      BINARY-DOUBLE SIGNED.
01 ex      BINARY-DOUBLE SIGNED.
01 ps      BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n four-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_int" USING BI-CALL two-n ofs
    MOVE a-n(h) TO n

    IF ofs < 0
        COMPUTE sx = n + ofs
        IF sx < 0 MOVE 0 TO sx END-IF
    ELSE
        MOVE ofs TO sx
        IF sx > n MOVE n TO sx END-IF
    END-IF

    CALL "bi_arg" USING BI-CALL three-n lc
    IF lc-t = T-NULL
        MOVE n TO ex
    ELSE
        IF lc-t = T-STRING
            CALL "val_numstr" USING lc ns st
            IF st = 2
                CALL "rt_throw" USING
                    "TypeError\" "array_slice(): Argument #3 ($length) must be of type ?int, string given\"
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
    IF ex < sx MOVE sx TO ex END-IF

    MOVE 0 TO flag
    CALL "bi_arg" USING BI-CALL four-n pc
    IF pc-t NOT = T-NULL
        CALL "val_bool" USING pc flag
    END-IF

    CALL "arr_alloc" USING h2
    MOVE 0 TO ps
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            IF ps >= sx AND ps < ex
                MOVE e-val(slot) TO v
                CALL "arr_share" USING v
                IF e-kt(slot) = 1 AND flag = 0
                    CALL "arr_append" USING h2 v st
                ELSE
                    CALL "arr_key" USING slot kv
                    CALL "arr_set" USING h2 kv v
                END-IF
            END-IF
            ADD 1 TO ps
        END-IF
    END-PERFORM

    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_slice.
