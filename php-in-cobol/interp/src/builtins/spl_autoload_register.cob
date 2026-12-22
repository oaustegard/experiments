>>SOURCE FORMAT IS FREE
*> spl_autoload_register(callable): remember the callable; cls_autoload runs
*> the remembered callables, in order, when a class name is not found.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_spl_autoload_register IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 g-autoload EXTERNAL.
   05 al-n    BINARY-LONG.
   05 al-cell OCCURS 16 TIMES.
      10 al-t BINARY-LONG.
      10 al-h BINARY-LONG.
      10 al-i BINARY-DOUBLE SIGNED.
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
COPY "cell.cpy" REPLACING ==:X:== BY ==g==.
01 one-n BINARY-LONG VALUE 1.
01 three-n BINARY-LONG VALUE 3.
01 ok    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n three-n ok
    IF ok = 0 GOBACK END-IF
    IF BI-ARGC >= 1
        CALL "bi_arg" USING BI-CALL one-n f
        CALL "val_deref" USING f g
        IF al-n < 16
            ADD 1 TO al-n
            MOVE g-t TO al-t(al-n)
            MOVE g-h TO al-h(al-n)
            MOVE g-i TO al-i(al-n)
            IF g-t = T-ARRAY
                CALL "arr_share" USING g
            END-IF
        END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL one-n
    GOBACK.
END PROGRAM bi_spl_autoload_register.

*> cls_autoload soff len cls: the name at g-heap(soff:len) is not a known class.
*> Run each registered autoloader with the name until the class exists.
*> cls is 0 when none defined it.
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_autoload IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 g-autoload EXTERNAL.
   05 al-n    BINARY-LONG.
   05 al-cell OCCURS 16 TIMES.
      10 al-t BINARY-LONG.
      10 al-h BINARY-LONG.
      10 al-i BINARY-DOUBLE SIGNED.
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nm==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
01 args.
   05 arg OCCURS 1 TIMES.
      10 filler PIC X(16).
01 one-n BINARY-LONG VALUE 1.
01 k     BINARY-LONG.
01 soff   BINARY-LONG.
01 len   BINARY-LONG.
LINKAGE SECTION.
01 p-soff BINARY-LONG.
01 p-len BINARY-LONG.
01 p-cls BINARY-LONG.
PROCEDURE DIVISION USING p-soff p-len p-cls.
    MOVE p-soff TO soff
    MOVE p-len TO len
    MOVE 0 TO p-cls
    MOVE T-STRING TO nm-t
    MOVE soff TO nm-h
    MOVE len TO nm-i
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > al-n OR g-halt NOT = 0
        MOVE al-t(k) TO f-t
        MOVE al-h(k) TO f-h
        MOVE al-i(k) TO f-i
        MOVE nm TO arg(1)
        CALL "vm_call" USING f one-n args res
        IF g-halt NOT = 0 GOBACK END-IF
        CALL "cls_findk" USING soff len p-cls
        IF p-cls NOT = 0 GOBACK END-IF
    END-PERFORM
    GOBACK.
END PROGRAM cls_autoload.
