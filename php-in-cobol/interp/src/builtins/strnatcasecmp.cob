>>SOURCE FORMAT IS FREE
*> strnatcasecmp(string a, string b): natural order comparison, case insensitive.
*> Follows PHP's strnatcmp_ex: skip whitespace, runs starting with 0 compare
*> left-aligned, other digit runs compare by length then digit by digit.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_strnatcasecmp.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==sa==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sb==.
01 two-n   BINARY-LONG VALUE 2.
01 one-n   BINARY-LONG VALUE 1.
01 ok      BINARY-LONG.
01 na      BINARY-LONG.
01 nb      BINARY-LONG.
01 pa      BINARY-LONG.
01 pb      BINARY-LONG.
01 ca      PIC X.
01 cb      PIC X.
01 dga     BINARY-LONG.
01 dgb     BINARY-LONG.
01 sn-ws   BINARY-LONG.
01 sn-go   BINARY-LONG.
01 sn-cr   BINARY-LONG.
01 sn-bias BINARY-LONG.
01 sn-res  BINARY-DOUBLE SIGNED.
01 sn-done BINARY-LONG.
01 sn-first BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n sa
    CALL "bi_str" USING BI-CALL two-n sb
    MOVE sa-i TO na
    MOVE sb-i TO nb
    MOVE 1 TO pa
    MOVE 1 TO pb
    MOVE 0 TO sn-done
    MOVE 0 TO sn-res
    MOVE 1 TO sn-first
    PERFORM UNTIL sn-done = 1
        *> PHP checks for an exhausted string right after each step, before
        *> the next whitespace skip ("acc " vs "acc" is 1)
        IF sn-first = 0 AND (pa > na OR pb > nb)
            IF pa > na
                IF pb > nb
                    MOVE 0 TO sn-res
                ELSE
                    MOVE -1 TO sn-res
                END-IF
            ELSE
                MOVE 1 TO sn-res
            END-IF
            MOVE 1 TO sn-done
        END-IF
        MOVE 0 TO sn-first
        IF sn-done = 0
            PERFORM SN-SKIP-A
            PERFORM SN-SKIP-B
            IF pa > na
                IF pb > nb
                    MOVE 0 TO sn-res
                ELSE
                    MOVE -1 TO sn-res
                END-IF
                MOVE 1 TO sn-done
            ELSE
                IF pb > nb
                    MOVE 1 TO sn-res
                    MOVE 1 TO sn-done
                ELSE
                    PERFORM SN-STEP
                END-IF
            END-IF
        END-IF
    END-PERFORM
    CALL "bi_ret_int" USING BI-CALL sn-res
    GOBACK.

*> advance pa over whitespace in a
SN-SKIP-A.
    MOVE 1 TO sn-ws
    PERFORM UNTIL pa > na OR sn-ws = 0
        MOVE g-heap(sa-h + pa - 1:1) TO ca
        INSPECT ca CONVERTING "ABCDEFGHIJKLMNOPQRSTUVWXYZ" TO "abcdefghijklmnopqrstuvwxyz"
        MOVE 0 TO sn-ws
        IF ca = " " OR ca = X"09" OR ca = X"0A" OR ca = X"0B" OR ca = X"0C" OR ca = X"0D"
            MOVE 1 TO sn-ws
        END-IF
        IF sn-ws = 1
            ADD 1 TO pa
        END-IF
    END-PERFORM.

*> advance pb over whitespace in b
SN-SKIP-B.
    MOVE 1 TO sn-ws
    PERFORM UNTIL pb > nb OR sn-ws = 0
        MOVE g-heap(sb-h + pb - 1:1) TO cb
        INSPECT cb CONVERTING "ABCDEFGHIJKLMNOPQRSTUVWXYZ" TO "abcdefghijklmnopqrstuvwxyz"
        MOVE 0 TO sn-ws
        IF cb = " " OR cb = X"09" OR cb = X"0A" OR cb = X"0B" OR cb = X"0C" OR cb = X"0D"
            MOVE 1 TO sn-ws
        END-IF
        IF sn-ws = 1
            ADD 1 TO pb
        END-IF
    END-PERFORM.

*> both pa and pb are inside their strings: compare one character or digit run
SN-STEP.
    MOVE g-heap(sa-h + pa - 1:1) TO ca
    INSPECT ca CONVERTING "ABCDEFGHIJKLMNOPQRSTUVWXYZ" TO "abcdefghijklmnopqrstuvwxyz"
    MOVE g-heap(sb-h + pb - 1:1) TO cb
    INSPECT cb CONVERTING "ABCDEFGHIJKLMNOPQRSTUVWXYZ" TO "abcdefghijklmnopqrstuvwxyz"
    IF ca >= "0" AND ca <= "9" AND cb >= "0" AND cb <= "9"
        MOVE 0 TO sn-cr
        IF ca = "0" OR cb = "0"
            PERFORM SN-LEFT
        ELSE
            PERFORM SN-RIGHT
        END-IF
        IF sn-cr NOT = 0
            MOVE sn-cr TO sn-res
            MOVE 1 TO sn-done
        END-IF
    ELSE
        IF ca < cb
            MOVE -1 TO sn-res
            MOVE 1 TO sn-done
        ELSE
            IF ca > cb
                MOVE 1 TO sn-res
                MOVE 1 TO sn-done
            ELSE
                ADD 1 TO pa
                ADD 1 TO pb
            END-IF
        END-IF
    END-IF.

*> load ca/dga from a and cb/dgb from b (dg = 1 when the position holds a digit)
SN-GETCH.
    MOVE 0 TO dga
    MOVE 0 TO dgb
    IF pa <= na
        MOVE g-heap(sa-h + pa - 1:1) TO ca
        INSPECT ca CONVERTING "ABCDEFGHIJKLMNOPQRSTUVWXYZ" TO "abcdefghijklmnopqrstuvwxyz"
        IF ca >= "0" AND ca <= "9"
            MOVE 1 TO dga
        END-IF
    END-IF
    IF pb <= nb
        MOVE g-heap(sb-h + pb - 1:1) TO cb
        INSPECT cb CONVERTING "ABCDEFGHIJKLMNOPQRSTUVWXYZ" TO "abcdefghijklmnopqrstuvwxyz"
        IF cb >= "0" AND cb <= "9"
            MOVE 1 TO dgb
        END-IF
    END-IF.

*> left-aligned digit runs: the first difference decides, a run that ends first is smaller
SN-LEFT.
    MOVE 1 TO sn-go
    PERFORM UNTIL sn-go = 0
        PERFORM SN-GETCH
        IF dga = 0 AND dgb = 0
            MOVE 0 TO sn-cr
            MOVE 0 TO sn-go
        ELSE
            IF dga = 0
                MOVE -1 TO sn-cr
                MOVE 0 TO sn-go
            ELSE
                IF dgb = 0
                    MOVE 1 TO sn-cr
                    MOVE 0 TO sn-go
                ELSE
                    IF ca < cb
                        MOVE -1 TO sn-cr
                        MOVE 0 TO sn-go
                    ELSE
                        IF ca > cb
                            MOVE 1 TO sn-cr
                            MOVE 0 TO sn-go
                        END-IF
                    END-IF
                END-IF
            END-IF
        END-IF
        IF sn-go = 1
            ADD 1 TO pa
            ADD 1 TO pb
        END-IF
    END-PERFORM.

*> right-aligned digit runs: the longer run is larger, else the first difference
SN-RIGHT.
    MOVE 0 TO sn-bias
    MOVE 1 TO sn-go
    PERFORM UNTIL sn-go = 0
        PERFORM SN-GETCH
        IF dga = 0 AND dgb = 0
            MOVE sn-bias TO sn-cr
            MOVE 0 TO sn-go
        ELSE
            IF dga = 0
                MOVE -1 TO sn-cr
                MOVE 0 TO sn-go
            ELSE
                IF dgb = 0
                    MOVE 1 TO sn-cr
                    MOVE 0 TO sn-go
                ELSE
                    IF ca < cb
                        IF sn-bias = 0
                            MOVE -1 TO sn-bias
                        END-IF
                    ELSE
                        IF ca > cb
                            IF sn-bias = 0
                                MOVE 1 TO sn-bias
                            END-IF
                        END-IF
                    END-IF
                END-IF
            END-IF
        END-IF
        IF sn-go = 1
            ADD 1 TO pa
            ADD 1 TO pb
        END-IF
    END-PERFORM.

END PROGRAM bi_strnatcasecmp.
