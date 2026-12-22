>>SOURCE FORMAT IS FREE
*> array_replace(array ...): the first array is copied (keys kept, its next free
*> index kept), then each later array's entries replace the entries with the same
*> key, in order. No renumbering; references are dereferenced.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_replace.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==k==.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 ok    BINARY-LONG.
01 n     BINARY-LONG.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 max-n BINARY-LONG VALUE 255.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "arr_alloc" USING h2
    PERFORM VARYING n FROM 1 BY 1 UNTIL n > BI-ARGC OR g-halt NOT = 0
        CALL "bi_array_arg" USING BI-CALL n h ok
        IF ok = 0 GOBACK END-IF
        IF n = 1 AND a-next(h) > a-next(h2)
            MOVE a-next(h) TO a-next(h2)
        END-IF
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR g-halt NOT = 0
            COMPUTE slot = a-base(h) + i
            IF e-kt(slot) NOT = 0
                CALL "val_deref" USING e-val(slot) v
                CALL "arr_share" USING v
                CALL "arr_key" USING slot k
                CALL "arr_set" USING h2 k v
            END-IF
        END-PERFORM
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_replace.
