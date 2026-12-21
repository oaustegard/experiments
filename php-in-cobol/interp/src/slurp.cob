>>SOURCE FORMAT IS FREE
*> file_slurp name hoff hlen ok: reads the whole file named by the string cell
*> name into the string heap at hoff (1-based, hlen bytes). ok is 0 when the
*> file cannot be opened (the caller warns). Read one byte per record, as fopen.
IDENTIFICATION DIVISION.
PROGRAM-ID. file_slurp.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT slurp-file ASSIGN TO ws-path
        ORGANIZATION IS SEQUENTIAL
        FILE STATUS IS ws-st.
DATA DIVISION.
FILE SECTION.
FD slurp-file.
01 slurp-rec PIC X.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 ws-st    PIC XX.
01 ws-path  PIC X(1024).
LINKAGE SECTION.
01 l-name.
   05 l-nt BINARY-LONG.
   05 l-nh BINARY-LONG.
   05 l-ni BINARY-DOUBLE SIGNED.
01 l-hoff BINARY-LONG.
01 l-hlen BINARY-LONG.
01 l-ok   BINARY-LONG.
PROCEDURE DIVISION USING l-name l-hoff l-hlen l-ok.
    MOVE 0 TO l-ok l-hlen
    MOVE g-htop TO l-hoff
    IF l-ni < 1 OR l-ni > 1024
        GOBACK
    END-IF
    MOVE SPACES TO ws-path
    MOVE g-heap(l-nh:l-ni) TO ws-path(1:l-ni)
    OPEN INPUT slurp-file
    IF ws-st NOT = "00"
        GOBACK
    END-IF
    MOVE 1 TO l-ok
    PERFORM UNTIL ws-st NOT = "00"
        READ slurp-file
        IF ws-st = "00"
            MOVE slurp-rec TO g-heap(g-htop:1)
            ADD 1 TO g-htop
            ADD 1 TO l-hlen
        END-IF
    END-PERFORM
    CLOSE slurp-file
    GOBACK.
END PROGRAM file_slurp.
