>>SOURCE FORMAT IS FREE
*> file_put_contents(filename, data [, flags]): writes a string to a file,
*> creating or truncating it. FILE_APPEND (8) appends; LOCK_EX (2) is accepted
*> (there is one writer). Returns the byte count, or false when the file cannot
*> be opened (with a warning). Array data, a stream context and other flags are
*> unsupported. The file is written one byte per record (as fopen reads it).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_file_put_contents.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT fpc-file ASSIGN TO ws-path
        ORGANIZATION IS SEQUENTIAL
        FILE STATUS IS ws-st.
DATA DIVISION.
FILE SECTION.
FD fpc-file.
01 fpc-rec PIC X.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==fnm==.
COPY "cell.cpy" REPLACING ==:X:== BY ==fdat==.
01 one-n    BINARY-LONG VALUE 1.
01 two-n    BINARY-LONG VALUE 2.
01 three-n  BINARY-LONG VALUE 3.
01 four-n   BINARY-LONG VALUE 4.
01 ok       BINARY-LONG.
01 ws-st    PIC XX.
01 ws-path  PIC X(1024).
01 wmsg     PIC X(1200).
01 fl       BINARY-DOUBLE SIGNED.
01 append-f BINARY-LONG.
01 i        BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n four-n ok
    IF ok = 0 GOBACK END-IF
    IF BI-ARGC >= 4
        CALL "unsupported" USING "file_put_contents with a stream context\"
        GOBACK
    END-IF
    CALL "bi_arg" USING BI-CALL two-n fdat
    IF fdat-t = T-ARRAY
        CALL "unsupported" USING "file_put_contents with an array as data\"
        GOBACK
    END-IF
    MOVE 0 TO fl
    IF BI-ARGC >= 3
        CALL "bi_int" USING BI-CALL three-n fl
    END-IF
    IF NOT (fl = 0 OR fl = 2 OR fl = 8 OR fl = 10)
        CALL "unsupported" USING "file_put_contents with flags other than FILE_APPEND\"
        GOBACK
    END-IF
    IF fl = 8 OR fl = 10
        MOVE 1 TO append-f
    ELSE
        MOVE 0 TO append-f
    END-IF
    CALL "bi_str" USING BI-CALL one-n fnm
    CALL "bi_str" USING BI-CALL two-n fdat
    MOVE T-FALSE TO R-T
    MOVE 0 TO R-H R-I
    IF fnm-i < 1 OR fnm-i > 1024
        GOBACK
    END-IF
    MOVE SPACES TO ws-path
    MOVE g-heap(fnm-h:fnm-i) TO ws-path(1:fnm-i)
    IF append-f = 1
        OPEN EXTEND fpc-file
        IF ws-st = "35"
            *> no such file yet: append creates it, as PHP does
            OPEN OUTPUT fpc-file
        END-IF
    ELSE
        OPEN OUTPUT fpc-file
    END-IF
    IF ws-st NOT = "00"
        MOVE SPACES TO wmsg
        STRING "file_put_contents(" g-heap(fnm-h:fnm-i)
               "): Failed to open stream: No such file or directory\"
            DELIMITED BY SIZE INTO wmsg
        CALL "rt_warn" USING wmsg
        GOBACK
    END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > fdat-i
        MOVE g-heap(fdat-h + i - 1:1) TO fpc-rec
        WRITE fpc-rec
    END-PERFORM
    CLOSE fpc-file
    MOVE T-INT TO R-T
    MOVE 0 TO R-H
    MOVE fdat-i TO R-I
    GOBACK.
END PROGRAM bi_file_put_contents.
