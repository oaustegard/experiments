>>SOURCE FORMAT IS FREE
*> opendir path: a directory handle, a stream resource with no contents (state
*> g-stm, sm-dir 1). The path is opened as a file and read once: a directory
*> reports status 30 on the READ, a file does not. A missing path or a file
*> gives false with a warning. Listing the entries (readdir) is not supported.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_opendir.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT dir-file ASSIGN TO ws-path
        ORGANIZATION IS SEQUENTIAL
        FILE STATUS IS ws-st.
DATA DIVISION.
FILE SECTION.
FD dir-file.
01 dir-rec PIC X.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n   BINARY-LONG VALUE 1.
01 ok      BINARY-LONG.
01 ws-st   PIC XX.
01 read-st PIC XX.
01 ws-path PIC X(1024).
01 wmsg    PIC X(1200).
01 sid     BINARY-LONG.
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
    MOVE SPACES TO ws-path
    MOVE g-heap(s-h:s-i) TO ws-path(1:s-i)
    OPEN INPUT dir-file
    IF ws-st NOT = "00"
        MOVE SPACES TO wmsg
        STRING "opendir(" g-heap(s-h:s-i)
               "): Failed to open directory: No such file or directory\"
            DELIMITED BY SIZE INTO wmsg
        CALL "rt_warn" USING wmsg
        GOBACK
    END-IF
    READ dir-file
    MOVE ws-st TO read-st
    CLOSE dir-file
    IF read-st NOT = "30"
        MOVE SPACES TO wmsg
        STRING "opendir(" g-heap(s-h:s-i)
               "): Failed to open directory: Not a directory\"
            DELIMITED BY SIZE INTO wmsg
        CALL "rt_warn" USING wmsg
        GOBACK
    END-IF
    IF g-nstm >= 256
        CALL "unsupported" USING "more than 256 open streams\"
        GOBACK
    END-IF
    ADD 1 TO g-nstm
    MOVE g-nstm TO sid
    MOVE g-htop TO sm-h(sid)
    MOVE 0 TO sm-len(sid) sm-pos(sid) sm-eof(sid)
    MOVE 1 TO sm-open(sid) sm-dir(sid)
    MOVE T-RES TO R-T
    COMPUTE R-H = sid + 4
    MOVE 0 TO R-I
    GOBACK.
END PROGRAM bi_opendir.
