>>SOURCE FORMAT IS FREE
*> ctype_test BI-CALL kind: true when the argument is a non-empty string (or
*> an int taken as a character code) whose bytes are all of the class
IDENTIFICATION DIVISION.
PROGRAM-ID. ctype_test.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 flag  BINARY-LONG.
01 i     BINARY-LONG.
01 bx    PIC X.
01 b     REDEFINES bx BINARY-CHAR UNSIGNED.
01 code-n BINARY-LONG.
01 alpha BINARY-LONG.
01 upper-f BINARY-LONG.
01 lower-f BINARY-LONG.
01 digit BINARY-LONG.
01 msg   PIC X(120).
01 tname PIC X(8).
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-kind BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-kind.
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n a
    MOVE 0 TO flag
    MOVE SPACES TO tname
    EVALUATE a-t
        WHEN T-INT MOVE "int" TO tname
        WHEN T-NULL MOVE "null" TO tname
        WHEN T-TRUE WHEN T-FALSE MOVE "bool" TO tname
        WHEN T-FLOAT MOVE "float" TO tname
        WHEN T-ARRAY MOVE "array" TO tname
    END-EVALUATE
    IF tname NOT = SPACES
        MOVE SPACES TO msg
        STRING BI-NAME DELIMITED BY SPACE "(): Argument of type " DELIMITED BY SIZE
            tname DELIMITED BY SPACE
            " will be interpreted as string in the future\" DELIMITED BY SIZE INTO msg
        CALL "rt_deprecated" USING msg
    END-IF
    EVALUATE TRUE
        WHEN a-t = T-STRING AND a-i > 0
            MOVE 1 TO flag
            PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-i OR flag = 0
                MOVE g-heap(a-h + i:1) TO bx
                PERFORM TEST-BYTE
            END-PERFORM
        WHEN a-t = T-INT AND a-i >= -128 AND a-i <= 255
            MOVE a-i TO code-n
            IF code-n < 0 ADD 256 TO code-n END-IF
            MOVE code-n TO b
            MOVE 1 TO flag
            PERFORM TEST-BYTE
        WHEN a-t = T-INT
            *> any other int is read as its decimal digits
            IF p-kind = 1 OR p-kind = 3
                IF a-i > 0 MOVE 1 TO flag END-IF
            END-IF
    END-EVALUATE
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.

*> kind 1 digit 2 alpha 3 alnum 4 space 5 upper 6 lower 7 punct
TEST-BYTE.
    MOVE 0 TO digit upper-f lower-f
    IF b >= 48 AND b <= 57 MOVE 1 TO digit END-IF
    IF b >= 65 AND b <= 90 MOVE 1 TO upper-f END-IF
    IF b >= 97 AND b <= 122 MOVE 1 TO lower-f END-IF
    EVALUATE p-kind
        WHEN 1 IF digit = 0 MOVE 0 TO flag END-IF
        WHEN 2 IF upper-f = 0 AND lower-f = 0 MOVE 0 TO flag END-IF
        WHEN 3 IF upper-f = 0 AND lower-f = 0 AND digit = 0 MOVE 0 TO flag END-IF
        WHEN 4 IF b NOT = 32 AND (b < 9 OR b > 13) MOVE 0 TO flag END-IF
        WHEN 5 IF upper-f = 0 MOVE 0 TO flag END-IF
        WHEN 6 IF lower-f = 0 MOVE 0 TO flag END-IF
        WHEN 7
            IF b < 33 OR b > 126 OR digit = 1 OR upper-f = 1 OR lower-f = 1
                MOVE 0 TO flag
            END-IF
    END-EVALUATE.
END PROGRAM ctype_test.
