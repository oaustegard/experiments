>>SOURCE FORMAT IS FREE
*> mkdir(path [, mode, recursive]). The mode is ignored: CBL_CREATE_DIR uses
*> 0770 less the umask.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_mkdir.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
01 one-n   BINARY-LONG VALUE 1.
01 three-n BINARY-LONG VALUE 3.
01 four-n  BINARY-LONG VALUE 4.
01 ok      BINARY-LONG.
01 path-b  PIC X(1028).
01 part    PIC X(1028).
01 kind    BINARY-LONG.
01 info    PIC X(16).
01 rec-f   BINARY-LONG.
01 l       BINARY-LONG.
01 i       BINARY-LONG.
01 k       BINARY-LONG.
01 flag    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n four-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO rec-f flag
    IF BI-ARGC >= 3
        CALL "bi_arg" USING BI-CALL three-n a
        CALL "val_bool" USING a rec-f
    END-IF
    CALL "path_stat" USING BI-CALL path-b kind info
    IF kind > 0
        CALL "rt_warn" USING "mkdir(): File exists\"
        CALL "bi_ret_bool" USING BI-CALL flag
        GOBACK
    END-IF
    MOVE FUNCTION LENGTH(FUNCTION TRIM(path-b TRAILING)) TO l
    IF path-b = SPACES MOVE 0 TO l END-IF
    IF rec-f = 1
        *> make each missing parent first
        PERFORM VARYING i FROM 2 BY 1 UNTIL i >= l
            IF path-b(i:1) = "/"
                COMPUTE k = i - 1
                MOVE SPACES TO part
                MOVE path-b(1:k) TO part(1:k)
                CALL "path_kind" USING part k kind info
                IF kind = 0
                    CALL "path_sys" USING part
                    CALL "CBL_CREATE_DIR" USING part
                END-IF
            END-IF
        END-PERFORM
    END-IF
    IF l > 0
        CALL "path_sys" USING path-b
        CALL "CBL_CREATE_DIR" USING path-b
        IF RETURN-CODE = 0 MOVE 1 TO flag END-IF
        MOVE 0 TO RETURN-CODE
    END-IF
    IF flag = 0
        CALL "rt_warn" USING "mkdir(): No such file or directory\"
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_mkdir.
