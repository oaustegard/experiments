>>SOURCE FORMAT IS FREE
*> Shared by the mb_ functions. Text is UTF-8: a character starts at every
*> byte that is not a continuation byte.
*> mb_len cell n            number of characters
*> mb_off cell n off        byte offset (0 based) of character n (0 based),
*>                          the length of the string when n is past the end
*> mb_enc BI-CALL argno ok  an encoding argument: only UTF-8 (or none) is known
*> mb_case cell mode        a new string at the heap top: mode 1 upper, 2 lower
IDENTIFICATION DIVISION.
PROGRAM-ID. mb_len.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "state.cpy".
01 i  BINARY-LONG.
01 bx PIC X.
01 b  REDEFINES bx BINARY-CHAR UNSIGNED.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 p-n BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING s p-n.
    MOVE 0 TO p-n
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= s-i
        MOVE g-heap(s-h + i:1) TO bx
        IF b < 128 OR b > 191
            ADD 1 TO p-n
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM mb_len.

IDENTIFICATION DIVISION.
PROGRAM-ID. mb_off.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "state.cpy".
01 i  BINARY-LONG.
01 k  BINARY-DOUBLE SIGNED.
01 bx PIC X.
01 b  REDEFINES bx BINARY-CHAR UNSIGNED.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 p-n BINARY-DOUBLE SIGNED.
01 p-off BINARY-LONG.
PROCEDURE DIVISION USING s p-n p-off.
    MOVE 0 TO k
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= s-i
        MOVE g-heap(s-h + i:1) TO bx
        IF b < 128 OR b > 191
            IF k >= p-n EXIT PERFORM END-IF
            ADD 1 TO k
        END-IF
    END-PERFORM
    MOVE i TO p-off
    GOBACK.
END PROGRAM mb_off.

IDENTIFICATION DIVISION.
PROGRAM-ID. mb_enc.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
01 nm PIC X(8).
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-n  BINARY-LONG.
01 p-ok BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-n p-ok.
    MOVE 1 TO p-ok
    CALL "bi_arg" USING BI-CALL p-n a
    IF a-t = T-NULL GOBACK END-IF
    MOVE SPACES TO nm
    IF a-t = T-STRING AND a-i > 0 AND a-i <= 8
        MOVE FUNCTION UPPER-CASE(g-heap(a-h:a-i)) TO nm
    END-IF
    IF nm NOT = "UTF-8" AND nm NOT = "UTF8"
        MOVE 0 TO p-ok
        CALL "unsupported" USING "mbstring encodings other than UTF-8\"
    END-IF
    GOBACK.
END PROGRAM mb_enc.

*> the Latin, Greek and Cyrillic letters; other characters stay as they are
IDENTIFICATION DIVISION.
PROGRAM-ID. mb_case.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "state.cpy".
01 i   BINARY-LONG.
01 n   BINARY-LONG.
01 k   BINARY-LONG.
01 cp  BINARY-LONG.
01 nc  BINARY-LONG.
01 nc2 BINARY-LONG.
01 odd-f BINARY-LONG.
01 q1  BINARY-LONG.
01 r1  BINARY-LONG.
01 w   BINARY-LONG.
01 bx  PIC X.
01 b   REDEFINES bx BINARY-CHAR UNSIGNED.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 p-mode BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==r==.
PROCEDURE DIVISION USING s p-mode r.
    MOVE g-htop TO w
    MOVE 0 TO i
    PERFORM UNTIL i >= s-i
        MOVE g-heap(s-h + i:1) TO bx
        MOVE 1 TO n
        EVALUATE TRUE
            WHEN b >= 194 AND b <= 223 MOVE 2 TO n COMPUTE cp = b - 192
            WHEN b >= 224 AND b <= 239 MOVE 3 TO n COMPUTE cp = b - 224
            WHEN b >= 240 AND b <= 244 MOVE 4 TO n COMPUTE cp = b - 240
            WHEN OTHER MOVE b TO cp
        END-EVALUATE
        IF i + n > s-i
            MOVE 1 TO n
            MOVE b TO cp
        END-IF
        PERFORM VARYING k FROM 1 BY 1 UNTIL k >= n
            MOVE g-heap(s-h + i + k:1) TO bx
            COMPUTE cp = cp * 64 + b - 128
        END-PERFORM
        MOVE cp TO nc
        MOVE 0 TO nc2
        IF n > 1 OR cp < 128
            IF p-mode = 1 PERFORM TO-UPPER ELSE PERFORM TO-LOWER END-IF
        END-IF
        IF nc = cp AND nc2 = 0
            MOVE g-heap(s-h + i:n) TO g-heap(g-htop:n)
            ADD n TO g-htop
        ELSE
            PERFORM PUT-CP
            IF nc2 > 0
                MOVE nc2 TO nc
                PERFORM PUT-CP
            END-IF
        END-IF
        ADD n TO i
    END-PERFORM
    MOVE 6 TO r-t
    MOVE w TO r-h
    COMPUTE r-i = g-htop - w
    GOBACK.

TO-UPPER.
    DIVIDE cp BY 2 GIVING q1 REMAINDER odd-f
    EVALUATE TRUE
        WHEN cp >= 97 AND cp <= 122 SUBTRACT 32 FROM nc
        WHEN cp < 181 CONTINUE
        WHEN cp = 181 MOVE 924 TO nc
        WHEN cp = 223 MOVE 83 TO nc MOVE 83 TO nc2
        WHEN cp >= 224 AND cp <= 254 AND cp NOT = 247 SUBTRACT 32 FROM nc
        WHEN cp = 255 MOVE 376 TO nc
        WHEN cp = 305 MOVE 73 TO nc
        WHEN cp = 383 MOVE 83 TO nc
        WHEN cp = 453 OR cp = 456 OR cp = 459 OR cp = 498 SUBTRACT 1 FROM nc
        WHEN cp = 454 OR cp = 457 OR cp = 460 OR cp = 499 SUBTRACT 2 FROM nc
        WHEN (cp >= 256 AND cp <= 311) OR (cp >= 330 AND cp <= 375)
            IF odd-f = 1 SUBTRACT 1 FROM nc END-IF
        WHEN (cp >= 313 AND cp <= 328) OR (cp >= 377 AND cp <= 382)
            IF odd-f = 0 SUBTRACT 1 FROM nc END-IF
        WHEN cp = 940 MOVE 902 TO nc
        WHEN cp >= 941 AND cp <= 943 SUBTRACT 37 FROM nc
        WHEN cp = 962 MOVE 931 TO nc
        WHEN cp >= 945 AND cp <= 971 SUBTRACT 32 FROM nc
        WHEN cp = 972 MOVE 908 TO nc
        WHEN cp = 973 OR cp = 974 SUBTRACT 63 FROM nc
        WHEN cp >= 1072 AND cp <= 1103 SUBTRACT 32 FROM nc
        WHEN cp >= 1104 AND cp <= 1119 SUBTRACT 80 FROM nc
        WHEN (cp >= 1120 AND cp <= 1153) OR (cp >= 1162 AND cp <= 1215)
            IF odd-f = 1 SUBTRACT 1 FROM nc END-IF
    END-EVALUATE.

TO-LOWER.
    DIVIDE cp BY 2 GIVING q1 REMAINDER odd-f
    EVALUATE TRUE
        WHEN cp >= 65 AND cp <= 90 ADD 32 TO nc
        WHEN cp < 192 CONTINUE
        WHEN cp >= 192 AND cp <= 222 AND cp NOT = 215 ADD 32 TO nc
        WHEN cp = 304 MOVE 105 TO nc MOVE 775 TO nc2
        WHEN (cp >= 256 AND cp <= 311) OR (cp >= 330 AND cp <= 375)
            IF odd-f = 0 ADD 1 TO nc END-IF
        WHEN (cp >= 313 AND cp <= 328) OR (cp >= 377 AND cp <= 382)
            IF odd-f = 1 ADD 1 TO nc END-IF
        WHEN cp = 376 MOVE 255 TO nc
        WHEN cp = 452 OR cp = 455 OR cp = 458 OR cp = 497 ADD 2 TO nc
        WHEN cp = 453 OR cp = 456 OR cp = 459 OR cp = 498 ADD 1 TO nc
        WHEN cp = 902 MOVE 940 TO nc
        WHEN cp >= 904 AND cp <= 906 ADD 37 TO nc
        WHEN cp = 908 MOVE 972 TO nc
        WHEN cp = 910 OR cp = 911 ADD 63 TO nc
        WHEN cp >= 913 AND cp <= 939 AND cp NOT = 930 ADD 32 TO nc
        WHEN cp >= 1024 AND cp <= 1039 ADD 80 TO nc
        WHEN cp >= 1040 AND cp <= 1071 ADD 32 TO nc
        WHEN (cp >= 1120 AND cp <= 1153) OR (cp >= 1162 AND cp <= 1215)
            IF odd-f = 0 ADD 1 TO nc END-IF
    END-EVALUATE.

PUT-CP.
    EVALUATE TRUE
        WHEN nc < 128
            MOVE nc TO b
            PERFORM PUT-BYTE
        WHEN nc < 2048
            DIVIDE nc BY 64 GIVING q1 REMAINDER r1
            COMPUTE b = 192 + q1
            PERFORM PUT-BYTE
            COMPUTE b = 128 + r1
            PERFORM PUT-BYTE
        WHEN OTHER
            DIVIDE nc BY 4096 GIVING q1 REMAINDER r1
            COMPUTE b = 224 + q1
            PERFORM PUT-BYTE
            DIVIDE r1 BY 64 GIVING q1 REMAINDER r1
            COMPUTE b = 128 + q1
            PERFORM PUT-BYTE
            COMPUTE b = 128 + r1
            PERFORM PUT-BYTE
    END-EVALUATE.

PUT-BYTE.
    MOVE bx TO g-heap(g-htop:1)
    ADD 1 TO g-htop.
END PROGRAM mb_case.
