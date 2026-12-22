>>SOURCE FORMAT IS FREE
*> ini_get(name): the value of an ini setting as a string. Only "precision"
*> is kept (see bi_ini_set); any other name is unsupported and stops the run.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ini_get.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==nm==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cur==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n nm
    MOVE 0 TO ok
    IF nm-i = 9
        IF g-heap(nm-h:9) = "precision"
            MOVE 1 TO ok
        END-IF
    END-IF
    IF nm-i = 14
        IF g-heap(nm-h:14) = "zend.enable_gc"
            MOVE T-INT TO cur-t
            MOVE 0 TO cur-h
            MOVE g-gcon TO cur-i
            CALL "val_str" USING cur res
            MOVE res-t TO R-T
            MOVE res-h TO R-H
            MOVE res-i TO R-I
            GOBACK
        END-IF
    END-IF
    IF ok = 0
        CALL "unsupported" USING "ini_get of this setting\"
        GOBACK
    END-IF
    MOVE T-INT TO cur-t
    MOVE 0 TO cur-h
    MOVE g-prec TO cur-i
    CALL "val_str" USING cur res
    MOVE res-t TO R-T
    MOVE res-h TO R-H
    MOVE res-i TO R-I
    GOBACK.
END PROGRAM bi_ini_get.
