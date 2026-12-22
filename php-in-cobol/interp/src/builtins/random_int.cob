>>SOURCE FORMAT IS FREE
*> rnd_bytes4 u: four bytes from /dev/urandom. random_int(min, max): uniform,
*> from the system's secure source (no fallback to the seeded generator).

IDENTIFICATION DIVISION.
PROGRAM-ID. rnd_bytes4.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT rnd-file ASSIGN TO "/dev/urandom"
        ORGANIZATION IS SEQUENTIAL
        FILE STATUS IS ws-st.
DATA DIVISION.
FILE SECTION.
FD rnd-file.
01 rnd-rec PIC X.
WORKING-STORAGE SECTION.
01 ws-st  PIC XX.
01 i      BINARY-LONG.
01 b      BINARY-CHAR UNSIGNED.
01 bx     REDEFINES b PIC X.
LINKAGE SECTION.
01 p-u BINARY-LONG UNSIGNED.
PROCEDURE DIVISION USING p-u.
    MOVE 0 TO p-u
    OPEN INPUT rnd-file
    IF ws-st NOT = "00"
        CALL "unsupported" USING "random numbers without /dev/urandom\"
        GOBACK
    END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > 4
        READ rnd-file
        MOVE rnd-rec TO bx
        COMPUTE p-u = p-u * 256 + b
    END-PERFORM
    CLOSE rnd-file
    GOBACK.
END PROGRAM rnd_bytes4.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_random_int.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 2.
01 max-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.

01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 lo    BINARY-DOUBLE SIGNED.
01 hi    BINARY-DOUBLE SIGNED.
01 x     BINARY-DOUBLE SIGNED.
01 w1    BINARY-LONG UNSIGNED.
01 w2    BINARY-LONG UNSIGNED.
01 v     PIC 9(20).
01 span  PIC 9(20).
01 q     PIC 9(20).
01 rm    PIC 9(20).
01 lim   PIC 9(20).
01 sres  PIC S9(20).
01 done-f BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF

    CALL "bi_int" USING BI-CALL one-n lo
    CALL "bi_int" USING BI-CALL two-n hi
    IF hi < lo
        CALL "rt_throw" USING "ValueError\" "random_int(): Argument #1 ($min) must be less than or equal to argument #2 ($max)\"
        GOBACK
    END-IF
    COMPUTE sres = hi - lo + 1
    MOVE sres TO span
    DIVIDE 18446744073709551616 BY span GIVING q REMAINDER rm
    COMPUTE lim = 18446744073709551616 - rm
    MOVE 0 TO done-f
    PERFORM UNTIL done-f = 1 OR g-halt NOT = 0
        CALL "rnd_bytes4" USING w1
        CALL "rnd_bytes4" USING w2
        COMPUTE v = w1 * 4294967296 + w2
        IF rm = 0 OR v < lim MOVE 1 TO done-f END-IF
    END-PERFORM
    DIVIDE v BY span GIVING q REMAINDER v
    COMPUTE sres = lo + v
    MOVE sres TO x
    CALL "bi_ret_int" USING BI-CALL x
    GOBACK.
END PROGRAM bi_random_int.
