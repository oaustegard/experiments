>>SOURCE FORMAT IS FREE
*> array_pad(array, size, value): copies array, padding it with value to |size|
*> entries (on the right if size > 0, on the left if size < 0). Integer keys are
*> renumbered, string keys kept. Throws if the padding is absurdly large.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_pad.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==pv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok      BINARY-LONG.
01 h       BINARY-LONG.
01 oh      BINARY-LONG.
01 slot    BINARY-LONG.
01 st      BINARY-LONG.
01 i       BINARY-DOUBLE SIGNED.
01 k       BINARY-DOUBLE SIGNED.
01 sz      BINARY-DOUBLE SIGNED.
01 nn      BINARY-DOUBLE SIGNED.
01 padn    BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL three-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_int" USING BI-CALL two-n sz
    CALL "bi_arg" USING BI-CALL three-n pv
    MOVE a-n(h) TO nn
    IF sz > nn + 1048576 OR sz < 0 - nn - 1048576
        CALL "rt_throw" USING "ValueError\" "array_pad(): Argument #2 ($length) must not exceed the maximum allowed array size\"
        GOBACK
    END-IF
    IF sz > 0
        COMPUTE padn = sz - nn
    ELSE
        COMPUTE padn = 0 - sz - nn
    END-IF
    IF padn < 0 MOVE 0 TO padn END-IF
    CALL "arr_alloc" USING oh
    IF sz < 0
        PERFORM VARYING k FROM 1 BY 1 UNTIL k > padn
            CALL "arr_share" USING pv
            CALL "arr_append" USING oh pv st
        END-PERFORM
    END-IF
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "val_deref" USING e-val(slot) v
            CALL "arr_share" USING v
            IF e-kt(slot) = 2
                CALL "arr_key" USING slot kv
                CALL "arr_set" USING oh kv v
            ELSE
                CALL "arr_append" USING oh v st
            END-IF
        END-IF
    END-PERFORM
    IF sz > 0
        PERFORM VARYING k FROM 1 BY 1 UNTIL k > padn
            CALL "arr_share" USING pv
            CALL "arr_append" USING oh pv st
        END-PERFORM
    END-IF
    MOVE T-ARRAY TO R-T
    MOVE oh TO R-H
    GOBACK.
END PROGRAM bi_array_pad.
