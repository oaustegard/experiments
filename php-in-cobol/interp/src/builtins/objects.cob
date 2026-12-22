>>SOURCE FORMAT IS FREE
*> Functions on objects and classes.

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
01 dmsg  PIC X(120).
01 zcls  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    IF BI-ARGC = 0
        *> no argument: the class of the calling scope (deprecated in PHP 8.3)
        MOVE fr-class(g-fp) TO zcls
        IF zcls = 0
            CALL "rt_throw" USING "Error\" "get_class() without arguments must be called from within a class\"
            GOBACK
        END-IF
        MOVE SPACES TO dmsg
        STRING "Calling get_class() without arguments is deprecated\" DELIMITED BY SIZE INTO dmsg
        CALL "rt_deprecated" USING dmsg
        IF g-halt NOT = 0 GOBACK END-IF
        CALL "str_make" USING uc-name(zcls) uc-nlen(zcls) BI-RESULT
        GOBACK
    END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    EVALUATE v-t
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
