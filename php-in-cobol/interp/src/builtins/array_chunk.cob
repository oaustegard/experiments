>>SOURCE FORMAT IS FREE
*> array_chunk(array, length, preserve_keys = false): splits an array into
*> chunks of at most length elements. Holes left by unset() are skipped.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_chunk.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==pc==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok      BINARY-LONG.
01 h       BINARY-LONG.
01 oh      BINARY-LONG.
01 cur     BINARY-LONG.
01 cnt     BINARY-LONG.
01 i       BINARY-LONG.
01 slot    BINARY-LONG.
01 st      BINARY-LONG.
01 csz    BINARY-DOUBLE SIGNED.
01 keep    BINARY-LONG.
01 msg     PIC X(160).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_int" USING BI-CALL two-n csz
    IF csz < 1
        CALL "rt_throw" USING "ValueError\" "array_chunk(): Argument #2 ($length) must be greater than 0\"
        GOBACK
    END-IF
    MOVE 0 TO keep
    IF BI-ARGC >= 3
        CALL "bi_arg" USING BI-CALL three-n pc
        CALL "val_bool" USING pc keep
    END-IF
    CALL "arr_alloc" USING oh
    MOVE 0 TO cur
    MOVE 0 TO cnt
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            IF cur = 0 OR cnt >= csz
                CALL "arr_alloc" USING cur
                MOVE T-ARRAY TO cv-t
                MOVE cur TO cv-h
                MOVE 0 TO cv-i
                CALL "arr_append" USING oh cv st
                MOVE 0 TO cnt
            END-IF
            CALL "val_deref" USING e-val(slot) v
            CALL "arr_share" USING v
            IF keep = 1
                CALL "arr_key" USING slot kv
                CALL "arr_set" USING cur kv v
            ELSE
                CALL "arr_append" USING cur v st
            END-IF
            ADD 1 TO cnt
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE oh TO R-H
    GOBACK.
END PROGRAM bi_array_chunk.
