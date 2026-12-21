>>SOURCE FORMAT IS FREE
*> Functions on objects. The only objects so far are built-in exceptions.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_get_class.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 nm    PIC X(48).
01 l     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    EVALUATE v-t
        WHEN T-OBJECT
            CALL "exc_name" USING x-class(v-h) nm l
        WHEN T-UOBJ
            CALL "obj_class_name" USING v-h nm l
        WHEN T-CLOSURE
            MOVE "Closure" TO nm
            MOVE 7 TO l
        WHEN OTHER
            CALL "rt_throw" USING "TypeError\" "get_class(): Argument #1 ($object) must be of type object\"
            GOBACK
    END-EVALUATE
    CALL "str_make" USING nm l BI-RESULT
    GOBACK.
END PROGRAM bi_get_class.
