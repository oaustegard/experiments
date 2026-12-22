>>SOURCE FORMAT IS FREE
*> file(path [, flags]): the lines of a file, each with its "\n" unless
*> FILE_IGNORE_NEW_LINES (2); FILE_SKIP_EMPTY_LINES (4) drops empty ones.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_file.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT ln-file ASSIGN TO path-b
        ORGANIZATION IS SEQUENTIAL
        FILE STATUS IS ws-st.
DATA DIVISION.
FILE SECTION.
FD ln-file.
01 ln-rec PIC X.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok      BINARY-LONG.
01 ws-st   PIC XX.
01 path-b  PIC X(1028).
01 kind    BINARY-LONG.
01 info    PIC X(16).
01 flags   BINARY-DOUBLE SIGNED.
01 keep-nl BINARY-LONG.
01 skip-e  BINARY-LONG.
01 q       BINARY-DOUBLE SIGNED.
01 r2      BINARY-LONG.
01 h       BINARY-LONG.
01 st      BINARY-LONG.
01 start-o BINARY-LONG.
01 n       BINARY-LONG.
01 eof-f   BINARY-LONG.
01 msg     PIC X(1100).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n three-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO flags
    IF BI-ARGC >= 2
        CALL "bi_int" USING BI-CALL two-n flags
    END-IF
    DIVIDE flags BY 2 GIVING q
    DIVIDE q BY 2 GIVING q REMAINDER r2
    COMPUTE keep-nl = 1 - r2
    DIVIDE q BY 2 GIVING q REMAINDER skip-e
    CALL "path_stat" USING BI-CALL path-b kind info
    MOVE "23" TO ws-st
    IF kind = 1
        OPEN INPUT ln-file
    END-IF
    IF ws-st NOT = "00"
        MOVE SPACES TO msg
        STRING "file(" FUNCTION TRIM(path-b TRAILING)
            "): Failed to open stream: No such file or directory\"
            DELIMITED BY SIZE INTO msg
        CALL "rt_warn" USING msg
        MOVE T-FALSE TO R-T
        GOBACK
    END-IF
    CALL "arr_alloc" USING h
    MOVE g-htop TO start-o
    MOVE 0 TO eof-f
    PERFORM UNTIL eof-f = 1
        READ ln-file
        IF ws-st NOT = "00"
            MOVE 1 TO eof-f
            IF g-htop > start-o
                PERFORM ADD-LINE
            END-IF
        ELSE
            IF ln-rec = x"0A"
                IF keep-nl = 1
                    MOVE ln-rec TO g-heap(g-htop:1)
                    ADD 1 TO g-htop
                END-IF
                PERFORM ADD-LINE
            ELSE
                MOVE ln-rec TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            END-IF
        END-IF
    END-PERFORM
    CLOSE ln-file
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    MOVE 0 TO R-I
    GOBACK.

ADD-LINE.
    COMPUTE n = g-htop - start-o
    *> a "\r" left before a removed "\n" goes with it
    IF keep-nl = 0 AND n > 0
        IF g-heap(g-htop - 1:1) = x"0D"
            SUBTRACT 1 FROM n
        END-IF
    END-IF
    IF NOT (skip-e = 1 AND n = 0)
        MOVE T-STRING TO v-t
        MOVE start-o TO v-h
        MOVE n TO v-i
        CALL "arr_append" USING h v st
    END-IF
    MOVE g-htop TO start-o.
END PROGRAM bi_file.
