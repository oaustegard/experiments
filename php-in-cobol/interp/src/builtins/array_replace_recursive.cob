>>SOURCE FORMAT IS FREE
*> array_replace_recursive(array ...): like array_replace, but when a key holds
*> arrays in both the base and the replacement, those arrays are replaced
*> recursively. Keys are kept (no renumbering). References are dereferenced.
*> ars_into dst src: copy the entries of src into dst (recursive).
IDENTIFICATION DIVISION.
PROGRAM-ID. ars_into IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 ars-depth BINARY-LONG VALUE 0.
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==k==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ex==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ck==.
COPY "cell.cpy" REPLACING ==:X:== BY ==na==.
01 i     BINARY-LONG.
01 ci    BINARY-LONG.
01 slot  BINARY-LONG.
01 cs    BINARY-LONG.
01 s     BINARY-LONG.
01 nh    BINARY-LONG.
01 rep   BINARY-LONG.
LINKAGE SECTION.
01 dst BINARY-LONG.
01 src BINARY-LONG.
PROCEDURE DIVISION USING dst src.
    IF ars-depth >= 64
        GOBACK
    END-IF
    ADD 1 TO ars-depth
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(src) OR g-halt NOT = 0
        COMPUTE slot = a-base(src) + i
        IF e-kt(slot) NOT = 0
            CALL "val_deref" USING e-val(slot) v
            CALL "arr_share" USING v
            CALL "arr_key" USING slot k
            CALL "arr_find" USING dst k s
            MOVE 0 TO nh
            MOVE 0 TO rep
            IF v-t = T-ARRAY AND s NOT = 0
                CALL "val_deref" USING e-val(s) ex
                IF ex-t = T-ARRAY
                    *> copy the existing array, then replace into the copy
                    CALL "arr_alloc" USING nh
                    PERFORM VARYING ci FROM 0 BY 1 UNTIL ci >= a-used(ex-h)
                        COMPUTE cs = a-base(ex-h) + ci
                        IF e-kt(cs) NOT = 0
                            CALL "val_deref" USING e-val(cs) cv
                            CALL "arr_share" USING cv
                            CALL "arr_key" USING cs ck
                            CALL "arr_set" USING nh ck cv
                        END-IF
                    END-PERFORM
                    IF a-next(ex-h) > a-next(nh)
                        MOVE a-next(ex-h) TO a-next(nh)
                    END-IF
                    CALL "ars_into" USING nh v-h
                    MOVE T-ARRAY TO na-t
                    MOVE nh TO na-h
                    MOVE 0 TO na-i
                    CALL "arr_set" USING dst k na
                    MOVE 1 TO rep
                END-IF
            END-IF
            IF rep = 0
                CALL "arr_set" USING dst k v
            END-IF
        END-IF
    END-PERFORM
    SUBTRACT 1 FROM ars-depth
    GOBACK.
END PROGRAM ars_into.

>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_replace_recursive.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 ok    BINARY-LONG.
01 n     BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 max-n BINARY-LONG VALUE 255.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "arr_alloc" USING h2
    PERFORM VARYING n FROM 1 BY 1 UNTIL n > BI-ARGC
        CALL "bi_array_arg" USING BI-CALL n h ok
        IF ok = 0 GOBACK END-IF
        CALL "ars_into" USING h2 h
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_replace_recursive.
