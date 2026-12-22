>>SOURCE FORMAT IS FREE
*> url_decode cell plus out: percent decoding into a new string (plus 1: "+"
*> is a space). url_encode_raw cell raw: appends the encoding of the string at
*> the heap top; raw 1 is RFC 3986 (space %20, "~" kept), 0 as urlencode.
IDENTIFICATION DIVISION.
PROGRAM-ID. url_decode.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i  BINARY-LONG.
01 o  BINARY-LONG.
01 h1 BINARY-LONG.
01 h2 BINARY-LONG.
01 hv BINARY-LONG.
01 bx PIC X.
01 b  REDEFINES bx BINARY-CHAR UNSIGNED.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 p-plus BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==r==.
PROCEDURE DIVISION USING s p-plus r.
    MOVE g-htop TO o
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= s-i
        MOVE g-heap(s-h + i:1) TO bx
        IF bx = "+" AND p-plus = 1
            MOVE " " TO bx
        END-IF
        IF bx = "%" AND i + 2 < s-i
            MOVE g-heap(s-h + i + 1:1) TO bx
            PERFORM HEXVAL
            MOVE hv TO h1
            MOVE g-heap(s-h + i + 2:1) TO bx
            PERFORM HEXVAL
            MOVE hv TO h2
            IF h1 >= 0 AND h2 >= 0
                COMPUTE b = h1 * 16 + h2
                ADD 2 TO i
            ELSE
                MOVE "%" TO bx
            END-IF
        END-IF
        MOVE bx TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    MOVE T-STRING TO r-t
    MOVE o TO r-h
    COMPUTE r-i = g-htop - o
    GOBACK.

HEXVAL.
    EVALUATE TRUE
        WHEN bx >= "0" AND bx <= "9" COMPUTE hv = b - 48
        WHEN bx >= "a" AND bx <= "f" COMPUTE hv = b - 87
        WHEN bx >= "A" AND bx <= "F" COMPUTE hv = b - 55
        WHEN OTHER MOVE -1 TO hv
    END-EVALUATE.
END PROGRAM url_decode.

IDENTIFICATION DIVISION.
PROGRAM-ID. url_encode_raw.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i  BINARY-LONG.
01 h1 BINARY-LONG.
01 h2 BINARY-LONG.
01 bx PIC X.
01 b  REDEFINES bx BINARY-CHAR UNSIGNED.
01 hexd PIC X(16) VALUE "0123456789ABCDEF".
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 p-raw BINARY-LONG.
PROCEDURE DIVISION USING s p-raw.
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= s-i
        MOVE g-heap(s-h + i:1) TO bx
        EVALUATE TRUE
            WHEN (bx >= "a" AND bx <= "z") OR (bx >= "A" AND bx <= "Z")
                    OR (bx >= "0" AND bx <= "9")
                    OR bx = "-" OR bx = "_" OR bx = "." OR (bx = "~" AND p-raw = 1)
                MOVE bx TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            WHEN bx = " " AND p-raw = 0
                MOVE "+" TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            WHEN OTHER
                DIVIDE b BY 16 GIVING h1 REMAINDER h2
                MOVE "%" TO g-heap(g-htop:1)
                MOVE hexd(h1 + 1:1) TO g-heap(g-htop + 1:1)
                MOVE hexd(h2 + 1:1) TO g-heap(g-htop + 2:1)
                ADD 3 TO g-htop
        END-EVALUATE
    END-PERFORM
    GOBACK.
END PROGRAM url_encode_raw.
