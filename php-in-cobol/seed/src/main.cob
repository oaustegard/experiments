>>SOURCE FORMAT IS FREE
*> PHP interpreter written in COBOL: entry program.
*> Usage: phpcob <file.php>. Currently reads the file and prints nothing.
IDENTIFICATION DIVISION.
PROGRAM-ID. phpcob.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT php-file ASSIGN TO ws-path
        ORGANIZATION IS LINE SEQUENTIAL
        FILE STATUS IS ws-status.
DATA DIVISION.
FILE SECTION.
FD php-file.
01 php-line PIC X(1000).
WORKING-STORAGE SECTION.
01 ws-path   PIC X(500).
01 ws-status PIC XX.
01 ws-eof    PIC X VALUE "N".
PROCEDURE DIVISION.
    ACCEPT ws-path FROM ARGUMENT-VALUE
    OPEN INPUT php-file
    IF ws-status NOT = "00"
        DISPLAY "cannot open " FUNCTION TRIM(ws-path) UPON SYSERR
        STOP RUN RETURNING 1
    END-IF
    PERFORM UNTIL ws-eof = "Y"
        READ php-file
            AT END MOVE "Y" TO ws-eof
        END-READ
    END-PERFORM
    CLOSE php-file
    STOP RUN.
