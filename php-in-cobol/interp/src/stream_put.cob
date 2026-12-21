>>SOURCE FORMAT IS FREE
*> stream_put sid src-h src-len ok: appends src-len bytes of the heap at src-h
*> to the file of write stream sid (opened by fopen with w or a). ok is 1 when
*> they are written. The file is opened and closed for each call.
IDENTIFICATION DIVISION.
PROGRAM-ID. stream_put.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT put-file ASSIGN TO ws-path
        ORGANIZATION IS SEQUENTIAL
        FILE STATUS IS ws-st.
DATA DIVISION.
FILE SECTION.
FD put-file.
01 put-rec PIC X.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 ws-path PIC X(1024).
01 ws-st   PIC XX.
01 k       BINARY-LONG.
LINKAGE SECTION.
01 sid     BINARY-LONG.
01 src-h   BINARY-LONG.
01 src-len BINARY-LONG.
01 ok      BINARY-LONG.
PROCEDURE DIVISION USING sid src-h src-len ok.
    MOVE 0 TO ok
    IF sid < 1 OR sid > g-nstm GOBACK END-IF
    IF sm-open(sid) NOT = 1 OR sm-write(sid) NOT = 1 GOBACK END-IF
    IF src-len < 1
        MOVE 1 TO ok
        GOBACK
    END-IF
    MOVE SPACES TO ws-path
    MOVE g-heap(sm-ph(sid):sm-plen(sid)) TO ws-path(1:sm-plen(sid))
    OPEN EXTEND put-file
    IF ws-st NOT = "00" AND ws-st NOT = "05" GOBACK END-IF
    PERFORM VARYING k FROM 0 BY 1 UNTIL k >= src-len
        MOVE g-heap(src-h + k:1) TO put-rec
        WRITE put-rec
    END-PERFORM
    CLOSE put-file
    MOVE 1 TO ok
    GOBACK.
END PROGRAM stream_put.
