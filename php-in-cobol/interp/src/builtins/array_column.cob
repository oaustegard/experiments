>>SOURCE FORMAT IS FREE
*> array_column(array, column_key, index_key = null): the values of one column
*> of each row (an array). A null column_key gives the whole row. A non-null
*> index_key uses that column's value as the key of the result. Rows without
*> the column are skipped. An object row gives its (visible or magic) property.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_column.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==cv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ic==.
COPY "cell.cpy" REPLACING ==:X:== BY ==rv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==vv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nk==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nk2==.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 rw-h  BINARY-LONG.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 s     BINARY-LONG.
01 st    BINARY-LONG.
01 fnd   BINARY-LONG.
01 has-idx BINARY-LONG.
01 kset  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL two-n cv
    MOVE 0 TO has-idx
    IF BI-ARGC >= 3
        CALL "bi_arg" USING BI-CALL three-n ic
        IF ic-t NOT = T-NULL
            MOVE 1 TO has-idx
        END-IF
    END-IF
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "val_deref" USING e-val(slot) rv
            IF rv-t = T-UOBJ
                CALL "acol_obj" USING rv cv has-idx ic vv fnd nk2 kset
                IF g-halt NOT = 0 GOBACK END-IF
                IF fnd = 1
                    IF kset = 1
                        CALL "arr_set" USING h2 nk2 vv
                    ELSE
                        CALL "arr_append" USING h2 vv st
                    END-IF
                END-IF
            END-IF
            IF rv-t = T-ARRAY
                MOVE rv-h TO rw-h
                MOVE 0 TO fnd
                IF cv-t = T-NULL
                    MOVE rv TO vv
                    CALL "arr_share" USING vv
                    MOVE 1 TO fnd
                ELSE
                    CALL "arr_norm_key" USING cv nk st
                    IF st = 0
                        CALL "arr_find" USING rw-h nk s
                        IF s NOT = 0
                            CALL "val_deref" USING e-val(s) vv
                            CALL "arr_share" USING vv
                            MOVE 1 TO fnd
                        END-IF
                    END-IF
                END-IF
                IF fnd = 1
                    MOVE 0 TO st
                    IF has-idx = 1
                        CALL "arr_norm_key" USING ic nk2 st
                        IF st = 0
                            CALL "arr_find" USING rw-h nk2 s
                            IF s NOT = 0
                                CALL "val_deref" USING e-val(s) nk
                                IF nk-t = T-INT OR nk-t = T-STRING
                                    CALL "arr_norm_key" USING nk nk2 st
                                ELSE
                                    MOVE 1 TO st
                                END-IF
                            ELSE
                                MOVE 1 TO st
                            END-IF
                        END-IF
                        IF st = 0
                            CALL "arr_set" USING h2 nk2 vv
                        ELSE
                            CALL "arr_append" USING h2 vv st
                        END-IF
                    ELSE
                        CALL "arr_append" USING h2 vv st
                    END-IF
                END-IF
            END-IF
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_column.

*> acol_obj row col has icol val found key kset: array_column's read of an
*> object row. A null column gives the object; otherwise the property named
*> col (found 0 when it is not set). key/kset: the index key from icol when
*> it is an int or string.
IDENTIFICATION DIVISION.
PROGRAM-ID. acol_obj IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==nm==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
01 st BINARY-LONG.
01 kf BINARY-LONG.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-row==.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-col==.
01 p-has BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-icol==.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-val==.
01 p-fnd BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-key==.
01 p-kset BINARY-LONG.
PROCEDURE DIVISION USING p-row p-col p-has p-icol p-val p-fnd p-key p-kset.
MAIN.
    MOVE 0 TO p-fnd p-kset
    IF p-col-t = T-NULL
        MOVE p-row TO p-val
        MOVE 1 TO p-fnd
    ELSE
        IF p-col-t = T-STRING
            MOVE p-col TO nm
        ELSE
            CALL "val_str" USING p-col nm
        END-IF
        IF g-halt NOT = 0 GOBACK END-IF
        CALL "acol_fetch" USING p-row-h nm p-val p-fnd
    END-IF
    IF g-halt NOT = 0 GOBACK END-IF
    IF p-fnd = 1 AND p-has = 1
        IF p-icol-t = T-STRING
            MOVE p-icol TO nm
        ELSE
            CALL "val_str" USING p-icol nm
        END-IF
        IF g-halt NOT = 0 GOBACK END-IF
        CALL "acol_fetch" USING p-row-h nm kv kf
        IF g-halt NOT = 0 GOBACK END-IF
        IF kf = 1 AND (kv-t = T-INT OR kv-t = T-STRING)
            CALL "arr_norm_key" USING kv p-key st
            IF st = 0
                MOVE 1 TO p-kset
            END-IF
        END-IF
    END-IF
    IF p-fnd = 1 AND p-val-t = T-ARRAY
        CALL "arr_share" USING p-val
    END-IF
    GOBACK.
END PROGRAM acol_obj.

*> acol_fetch obj name found: the value of property name of object obj as the
*> calling scope sees it (declared, dynamic, or through __isset and __get).
*> found 0 when there is none; out is then null.
IDENTIFICATION DIVISION.
PROGRAM-ID. acol_fetch IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 zero-n BINARY-LONG VALUE 0.
01 one-n  BINARY-LONG VALUE 1.
LOCAL-STORAGE SECTION.
01 scope BINARY-LONG.
01 res   BINARY-LONG.
01 pp    BINARY-LONG.
01 slot  BINARY-LONG.
01 k.
   05 k-ty BINARY-LONG.
   05 k-hd BINARY-LONG.
   05 k-iv BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-obj BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-name==.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-out==.
01 p-found BINARY-LONG.
PROCEDURE DIVISION USING p-obj p-name p-out p-found.
MAIN.
    MOVE 0 TO p-found
    MOVE fr-class(g-fp) TO scope
    CALL "prop_find" USING p-obj p-name scope res pp k
    MOVE 0 TO slot
    IF res >= 0 AND uo-props(p-obj) NOT = 0
        CALL "arr_find" USING uo-props(p-obj) k slot
    END-IF
    IF slot NOT = 0 AND e-t(slot) NOT = T-UNDEF
        CALL "prop_read" USING p-obj p-name zero-n p-out
        MOVE 1 TO p-found
    ELSE
        CALL "prop_read" USING p-obj p-name one-n p-out
        IF p-out-t NOT = T-NULL
            MOVE 1 TO p-found
        END-IF
    END-IF
    GOBACK.
END PROGRAM acol_fetch.
