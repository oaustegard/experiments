>>SOURCE FORMAT IS FREE
*> file_get_contents path: the whole file as a string (copied into the heap),
*> or false with a warning when it cannot be read
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_file_get_contents.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT gc-file ASSIGN TO ws-path
        ORGANIZATION IS SEQUENTIAL
        FILE STATUS IS ws-st.
DATA DIVISION.
FILE SECTION.
FD gc-file.
01 gc-rec PIC X.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "web.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n   BINARY-LONG VALUE 1.
01 ok      BINARY-LONG.
01 ws-st   PIC XX.
01 ws-path PIC X(1024).
01 wmsg    PIC X(1200).
01 hoff    BINARY-LONG.
01 hlen    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE T-FALSE TO R-T
    IF s-i < 1 OR s-i > 1024
        GOBACK
    END-IF
    IF s-i = 11
        IF g-heap(s-h:11) = "php://input"
            MOVE T-STRING TO R-T
            MOVE 1 TO R-H
            MOVE 0 TO R-I
            IF wb-bodylen > 0
                CALL "str_make" USING g-webreq(wb-bodyoff:wb-bodylen) wb-bodylen BI-RESULT
            END-IF
            GOBACK
        END-IF
    END-IF
    MOVE SPACES TO ws-path
    MOVE g-heap(s-h:s-i) TO ws-path(1:s-i)
    OPEN INPUT gc-file
    IF ws-st NOT = "00"
        MOVE SPACES TO wmsg
        STRING "file_get_contents(" g-heap(s-h:s-i)
               "): Failed to open stream: No such file or directory\"
            DELIMITED BY SIZE INTO wmsg
        CALL "rt_warn" USING wmsg
        GOBACK
    END-IF
    MOVE g-htop TO hoff
    MOVE 0 TO hlen
    PERFORM UNTIL ws-st NOT = "00"
        READ gc-file
        IF ws-st = "00"
            MOVE gc-rec TO g-heap(g-htop:1)
            ADD 1 TO g-htop
            ADD 1 TO hlen
        END-IF
    END-PERFORM
    CLOSE gc-file
    MOVE T-STRING TO R-T
    MOVE hoff TO R-H
    MOVE hlen TO R-I
    GOBACK.
END PROGRAM bi_file_get_contents.
