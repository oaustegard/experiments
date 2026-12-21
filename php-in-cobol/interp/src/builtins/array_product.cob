>>SOURCE FORMAT IS FREE
*> array_product(array): product of the values, multiplied with the *
*> operator (so an integer overflow becomes a float). Starts from int 1.
*> Arrays and objects are skipped with a warning.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_product.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==acc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
COPY "cell.cpy" REPLACING ==:X:== BY ==num==.
01 st    BINARY-LONG.
01 nm    PIC X(48).
01 nl    BINARY-LONG.
01 msg   PIC X(160).
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    MOVE T-INT TO acc-t
    MOVE 0 TO acc-h
    MOVE 1 TO acc-i
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "val_deref" USING e-val(slot) v
            IF v-t = T-STRING
                CALL "val_numstr" USING v num st
                IF st = 2
                    MOVE "string" TO nm
                    PERFORM WARN-TYPE
                ELSE
                    CALL "op_binary" USING B-MUL acc num res
                    MOVE res TO acc
                END-IF
            ELSE IF v-t = T-UOBJ
                CALL "obj_class_name" USING v-h nm nl
                PERFORM WARN-TYPE
            ELSE IF v-t = T-RES
                *> warned, then multiplied as the resource's number
                MOVE "resource" TO nm
                PERFORM WARN-TYPE
                MOVE T-INT TO num-t
                MOVE 0 TO num-h
                MOVE v-h TO num-i
                CALL "op_binary" USING B-MUL acc num res
                MOVE res TO acc
            ELSE IF v-t = T-ARRAY OR v-t = T-OBJECT OR v-t = T-CLOSURE
                MOVE "array" TO nm
                IF v-t = T-CLOSURE MOVE "Closure" TO nm END-IF
                IF v-t = T-OBJECT MOVE "object" TO nm END-IF
                PERFORM WARN-TYPE
            ELSE
                CALL "op_binary" USING B-MUL acc v res
                MOVE res TO acc
            END-IF
            END-IF
            END-IF
            END-IF
        END-IF
    END-PERFORM
    MOVE acc-t TO R-T
    MOVE acc-h TO R-H
    MOVE acc-i TO R-I
    GOBACK.

WARN-TYPE.
    MOVE SPACES TO msg
    STRING "array_product(): Multiplication is not supported on type " DELIMITED BY SIZE
        nm DELIMITED BY SPACE "\" DELIMITED BY SIZE INTO msg
    CALL "rt_warn" USING msg.
END PROGRAM bi_array_product.
