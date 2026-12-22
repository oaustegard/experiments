>>SOURCE FORMAT IS FREE
*> unlink path: deletes a file; true, or false with a warning
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_unlink.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n   BINARY-LONG VALUE 1.
01 ok      BINARY-LONG.
01 ws-path PIC X(1024).
01 rc      BINARY-LONG.
01 flag    BINARY-LONG.
01 wmsg    PIC X(1200).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE 0 TO flag
    IF s-i >= 1 AND s-i <= 1024
        MOVE SPACES TO ws-path
        MOVE g-heap(s-h:s-i) TO ws-path(1:s-i)
        CALL "path_sys" USING ws-path
        CALL "CBL_DELETE_FILE" USING ws-path
        MOVE RETURN-CODE TO rc
        IF rc = 0
            MOVE 1 TO flag
        ELSE
            MOVE SPACES TO wmsg
            STRING "unlink(" g-heap(s-h:s-i)
                   "): No such file or directory\"
                DELIMITED BY SIZE INTO wmsg
            CALL "rt_warn" USING wmsg
        END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_unlink.
