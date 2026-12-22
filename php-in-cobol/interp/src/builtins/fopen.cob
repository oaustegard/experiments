>>SOURCE FORMAT IS FREE
*> fopen path mode: a stream on a file. Read mode (r): the file is read whole
*> into the string heap (state g-stm). Write modes (w: truncate, a: append)
*> create or truncate the file now; each later write (fwrite, fprintf,
*> vfprintf, see stream_put) appends to it. The b and t flags are ignored.
*> The handle is a stream resource whose id is the stream number plus 4
*> (stream_id in streams.cob maps it back); a file that cannot be opened gives
*> false.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_fopen.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT stm-file ASSIGN TO ws-path
        ORGANIZATION IS SEQUENTIAL
        FILE STATUS IS ws-st.
DATA DIVISION.
FILE SECTION.
FD stm-file.
01 stm-rec PIC X.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==md==.
COPY "cell.cpy" REPLACING ==:X:== BY ==wr==.
01 wflag   BINARY-LONG.
01 two-n   BINARY-LONG VALUE 2.
01 one-n   BINARY-LONG VALUE 1.
01 ok      BINARY-LONG.
01 ws-st   PIC XX.
01 ws-path PIC X(1024).
01 wmsg    PIC X(1200).
01 hoff    BINARY-LONG.
01 hlen    BINARY-LONG.
01 sid     BINARY-LONG.
01 pmem    BINARY-LONG.
01 sid-i   BINARY-DOUBLE SIGNED.
01 mi      BINARY-LONG.
01 mn      BINARY-LONG.
01 mc      PIC X.
01 mch     PIC X.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_str" USING BI-CALL two-n md
    MOVE T-FALSE TO R-T
    *> "scheme://" of a user stream wrapper (stream_wrapper_register)
    CALL "wrap_open" USING BY CONTENT s md BY REFERENCE wr wflag
    IF wflag = 1
        MOVE wr-t TO R-T
        MOVE wr-h TO R-H
        MOVE wr-i TO R-I
        GOBACK
    END-IF
    *> php://memory and php://temp: an empty stream with no file behind it
    MOVE 0 TO pmem
    IF s-i = 10 OR s-i = 12
        IF g-heap(s-h:s-i) = "php://temp" OR g-heap(s-h:s-i) = "php://memory"
            MOVE 1 TO pmem
        END-IF
    END-IF
    IF pmem = 1
        PERFORM OPEN-MEMORY
        GOBACK
    END-IF
    *> the mode is one letter r, w or a, with b and t ignored
    MOVE 0 TO mn
    MOVE SPACE TO mc
    PERFORM VARYING mi FROM 1 BY 1 UNTIL mi > md-i
        MOVE g-heap(md-h + mi - 1:1) TO mch
        IF mch NOT = "b" AND mch NOT = "t"
            ADD 1 TO mn
            MOVE mch TO mc
        END-IF
    END-PERFORM
    IF mn NOT = 1 OR (mc NOT = "r" AND mc NOT = "w" AND mc NOT = "a")
        CALL "unsupported" USING "fopen with a mode other than r, w or a\"
        GOBACK
    END-IF
    IF s-i < 1 OR s-i > 1024
        GOBACK
    END-IF
    IF g-nstm >= 256
        CALL "unsupported" USING "more than 256 open streams\"
        GOBACK
    END-IF
    MOVE SPACES TO ws-path
    MOVE g-heap(s-h:s-i) TO ws-path(1:s-i)
    IF mc = "r"
        PERFORM OPEN-READ
    ELSE
        PERFORM OPEN-WRITE
    END-IF
    IF g-halt NOT = 0 GOBACK END-IF
    IF ws-st NOT = "00" AND ws-st NOT = "05"
        MOVE SPACES TO wmsg
        STRING "fopen(" g-heap(s-h:s-i)
               "): Failed to open stream: No such file or directory\"
            DELIMITED BY SIZE INTO wmsg
        CALL "rt_warn" USING wmsg
        GOBACK
    END-IF
    ADD 1 TO g-nstm
    MOVE g-nstm TO sid
    MOVE 0 TO sm-pos(sid) sm-eof(sid)
    MOVE 1 TO sm-open(sid)
    IF mc = "r"
        MOVE hoff TO sm-h(sid)
        MOVE hlen TO sm-len(sid)
        MOVE 0 TO sm-write(sid)
    ELSE
        *> the path is kept in the heap for the writes
        MOVE g-htop TO sm-ph(sid)
        MOVE s-i TO sm-plen(sid)
        MOVE g-heap(s-h:s-i) TO g-heap(g-htop:s-i)
        ADD s-i TO g-htop
        MOVE 0 TO sm-h(sid) sm-len(sid)
        MOVE 1 TO sm-write(sid)
    END-IF
    MOVE T-RES TO R-T
    COMPUTE R-H = sid + 4
    MOVE 0 TO R-I
    GOBACK.

*> read the whole file into the heap at hoff, length hlen
OPEN-READ.
    OPEN INPUT stm-file
    IF ws-st NOT = "00"
        EXIT PARAGRAPH
    END-IF
    MOVE g-htop TO hoff
    MOVE 0 TO hlen
    PERFORM UNTIL ws-st NOT = "00"
        READ stm-file
        IF ws-st = "00"
            MOVE stm-rec TO g-heap(g-htop:1)
            ADD 1 TO g-htop
            ADD 1 TO hlen
        END-IF
    END-PERFORM
    CLOSE stm-file
    MOVE "00" TO ws-st.

*> php://memory and php://temp: a stream with no contents (reads hit EOF)
OPEN-MEMORY.
    IF g-nstm >= 256
        CALL "unsupported" USING "more than 256 open streams\"
        EXIT PARAGRAPH
    END-IF
    ADD 1 TO g-nstm
    MOVE g-nstm TO sid
    MOVE 0 TO sm-pos(sid) sm-eof(sid) sm-h(sid) sm-len(sid)
    MOVE 0 TO sm-dir(sid) sm-write(sid) sm-ph(sid) sm-plen(sid)
    MOVE 1 TO sm-open(sid)
    MOVE T-RES TO R-T
    COMPUTE R-H = sid + 4
    MOVE 0 TO R-I.

*> create or truncate the file (w), or create it for appending (a)
OPEN-WRITE.
    IF mc = "w"
        OPEN OUTPUT stm-file
    ELSE
        OPEN EXTEND stm-file
    END-IF
    IF ws-st = "00" OR ws-st = "05"
        CLOSE stm-file
    END-IF.

END PROGRAM bi_fopen.
