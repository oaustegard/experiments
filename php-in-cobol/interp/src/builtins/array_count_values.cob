>>SOURCE FORMAT IS FREE
*> array_count_values(array): counts occurrences of each int and string value.
*> Other values are skipped with a warning.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_count_values.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cnt==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nk==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 s2    BINARY-LONG.
01 st    BINARY-LONG.
01 msg   PIC X(160).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "val_deref" USING e-val(slot) v
            IF v-t = T-INT OR v-t = T-STRING
                CALL "arr_norm_key" USING v nk st
                IF st = 0
                    CALL "arr_find" USING h2 nk s2
                    IF s2 = 0
                        MOVE T-INT TO cnt-t
                        MOVE 0 TO cnt-h
                        MOVE 1 TO cnt-i
                    ELSE
                        MOVE e-val(s2) TO cnt
                        ADD 1 TO cnt-i
                    END-IF
                    CALL "arr_set" USING h2 nk cnt
                END-IF
            ELSE
                MOVE SPACES TO msg
                STRING "array_count_values(): Can only count string and integer values, entry skipped\" DELIMITED BY SIZE INTO msg
                CALL "rt_warn" USING msg
            END-IF
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_count_values.
