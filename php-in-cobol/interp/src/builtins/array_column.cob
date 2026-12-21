>>SOURCE FORMAT IS FREE
*> array_column(array, column_key, index_key = null): the values of one column
*> of each row (an array). A null column_key gives the whole row. A non-null
*> index_key uses that column's value as the key of the result. Rows without
*> the column are skipped. Objects as rows are skipped.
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
