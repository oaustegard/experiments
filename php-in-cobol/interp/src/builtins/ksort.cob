>>SOURCE FORMAT IS FREE
*> ksort(array &$array, flags = SORT_REGULAR): sorts by key, keeps the keys,
*> returns true. ksort_run BI-CALL descd flg is the shared body of ksort and
*> krsort (descd = 1). Stable insertion sort on slot numbers, like sort_run.
*> flags: 0 SORT_REGULAR, 1 SORT_NUMERIC, 2 SORT_STRING, +8 SORT_FLAG_CASE.
*> SORT_NATURAL (6) compares digit runs by value (as sort.cob does).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ksort.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==fv==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 fl    BINARY-DOUBLE SIGNED.
01 descz BINARY-LONG VALUE 0.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO fl
    IF BI-ARGC >= 2
        CALL "bi_arg" USING BI-CALL two-n fv
        CALL "val_int" USING fv fl
    END-IF
    CALL "ksort_run" USING BI-CALL descz fl
    GOBACK.
END PROGRAM bi_ksort.

>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. ksort_run.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==av==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ka==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kb==.
COPY "cell.cpy" REPLACING ==:X:== BY ==na==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nb==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sa==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sb==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kk==.
01 one-n BINARY-LONG VALUE 1.
01 tru   BINARY-LONG VALUE 1.
01 st    BINARY-LONG.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 m     BINARY-LONG.
01 s     BINARY-LONG.
01 t     BINARY-LONG.
01 xs    BINARY-LONG.
01 ys    BINARY-LONG.
01 cr    BINARY-LONG.
01 base  BINARY-DOUBLE SIGNED.
01 icase BINARY-LONG.
01 ha    BINARY-LONG.
01 hb    BINARY-LONG.
01 la    BINARY-LONG.
01 lb    BINARY-LONG.
01 mn    BINARY-LONG.
01 sk    BINARY-LONG.
01 c1    PIC X.
01 c2    PIC X.
01 wsc   PIC X.
01 p1    BINARY-LONG.
01 p2    BINARY-LONG.
01 e1    BINARY-LONG.
01 e2    BINARY-LONG.
01 s1    BINARY-LONG.
01 s2    BINARY-LONG.
01 l1    BINARY-LONG.
01 l2    BINARY-LONG.
01 q     BINARY-LONG.
01 ga    PIC X.
01 gb    PIC X.
01 gc    PIC X.
01 gd    PIC X.
01 p     USAGE POINTER.
01 ix    BINARY-LONG OCCURS 1000000 TIMES.
LINKAGE SECTION.
COPY "bicall.cpy".
01 descd BINARY-LONG.
01 flg   BINARY-DOUBLE SIGNED.
COPY "cell.cpy" REPLACING ==:X:== BY ==arr==.
PROCEDURE DIVISION USING BI-CALL descd flg.
    CALL "bi_ref_array" USING BI-CALL one-n p ok
    IF ok = 0 GOBACK END-IF
    SET ADDRESS OF arr TO p
    MOVE 0 TO icase
    MOVE flg TO base
    IF base >= 8
        SUBTRACT 8 FROM base
        MOVE 1 TO icase
    END-IF
    MOVE arr-h TO h
    *> the live slots, in order
    MOVE 0 TO m
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE s = a-base(h) + i
        IF e-kt(s) NOT = 0
            ADD 1 TO m
            MOVE s TO ix(m)
        END-IF
    END-PERFORM
    *> insertion sort of the slots by key
    PERFORM VARYING i FROM 2 BY 1 UNTIL i > m
        MOVE ix(i) TO t
        COMPUTE j = i - 1
        PERFORM UNTIL j < 1
            MOVE ix(j) TO xs
            MOVE t TO ys
            PERFORM CMP-KEYS
            IF descd = 1
                COMPUTE cr = 0 - cr
            END-IF
            IF cr <= 0
                EXIT PERFORM
            END-IF
            MOVE ix(j) TO ix(j + 1)
            SUBTRACT 1 FROM j
        END-PERFORM
        MOVE t TO ix(j + 1)
    END-PERFORM
    *> the new array, keys kept
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > m
        MOVE ix(i) TO s
        MOVE e-val(s) TO av
        CALL "arr_share" USING av
        CALL "arr_key" USING s kk
        CALL "arr_set" USING h2 kk av
    END-PERFORM
    MOVE h2 TO arr-h
    CALL "bi_ret_bool" USING BI-CALL tru
    GOBACK.

*> compares the keys of slots xs and ys: cr -1, 0 or 1
CMP-KEYS.
    CALL "arr_key" USING xs ka
    CALL "arr_key" USING ys kb
    MOVE 0 TO cr
    EVALUATE base
        WHEN 0
            CALL "val_cmp" USING ka kb cr
        WHEN 1
            CALL "val_num" USING ka na st
            CALL "val_num" USING kb nb st
            CALL "val_cmp" USING na nb cr
        WHEN OTHER
            CALL "val_str" USING ka sa
            CALL "val_str" USING kb sb
            MOVE sa-h TO ha
            MOVE sb-h TO hb
            MOVE sa-i TO la
            MOVE sb-i TO lb
            IF base = 6
                PERFORM CMP-NAT
            ELSE
                PERFORM CMP-STR
            END-IF
    END-EVALUATE
    IF cr > 0
        MOVE 1 TO cr
    ELSE
        IF cr < 0
            MOVE -1 TO cr
        END-IF
    END-IF.

*> byte comparison of the strings at ha/la and hb/lb (case folded when icase = 1)
CMP-STR.
    MOVE 0 TO cr
    IF la < lb
        MOVE la TO mn
    ELSE
        MOVE lb TO mn
    END-IF
    PERFORM VARYING sk FROM 1 BY 1 UNTIL sk > mn OR cr NOT = 0
        MOVE g-heap(ha + sk - 1:1) TO c1
        MOVE g-heap(hb + sk - 1:1) TO c2
        IF icase = 1
            MOVE FUNCTION UPPER-CASE(c1) TO c1
            MOVE FUNCTION UPPER-CASE(c2) TO c2
        END-IF
        IF c1 < c2
            MOVE -1 TO cr
        ELSE
            IF c1 > c2 MOVE 1 TO cr END-IF
        END-IF
    END-PERFORM
    IF cr = 0
        IF la < lb
            MOVE -1 TO cr
        ELSE
            IF la > lb MOVE 1 TO cr END-IF
        END-IF
    END-IF.

*> natural order comparison (digit runs compare by value)
CMP-NAT.
    MOVE 0 TO cr
    MOVE 1 TO p1
    MOVE 1 TO p2
    PERFORM UNTIL cr NOT = 0
        *> whitespace is skipped on both sides before each step (as strnatcmp does)
        PERFORM UNTIL p1 > la
            MOVE g-heap(ha + p1 - 1:1) TO wsc
            IF wsc = " " OR (wsc >= X"09" AND wsc <= X"0D")
                ADD 1 TO p1
            ELSE
                EXIT PERFORM
            END-IF
        END-PERFORM
        PERFORM UNTIL p2 > lb
            MOVE g-heap(hb + p2 - 1:1) TO wsc
            IF wsc = " " OR (wsc >= X"09" AND wsc <= X"0D")
                ADD 1 TO p2
            ELSE
                EXIT PERFORM
            END-IF
        END-PERFORM
        IF p1 > la OR p2 > lb
            EXIT PERFORM
        END-IF
        MOVE g-heap(ha + p1 - 1:1) TO ga
        MOVE g-heap(hb + p2 - 1:1) TO gb
        IF ga >= "0" AND ga <= "9" AND gb >= "0" AND gb <= "9"
            PERFORM CMP-DIGITS
        ELSE
            IF icase = 1
                MOVE FUNCTION UPPER-CASE(ga) TO ga
                MOVE FUNCTION UPPER-CASE(gb) TO gb
            END-IF
            IF ga < gb
                MOVE -1 TO cr
            ELSE
                IF ga > gb
                    MOVE 1 TO cr
                END-IF
            END-IF
            IF cr = 0
                ADD 1 TO p1
                ADD 1 TO p2
            END-IF
        END-IF
    END-PERFORM
    IF cr = 0
        IF p1 <= la
            MOVE 1 TO cr
        ELSE
            IF p2 <= lb
                MOVE -1 TO cr
            END-IF
        END-IF
    END-IF.

*> the digit runs starting at p1 (in a) and p2 (in b): leading zeros skipped,
*> the longer run is the larger, equal lengths compare digit by digit
CMP-DIGITS.
    MOVE p1 TO e1
    PERFORM UNTIL e1 > la
        MOVE g-heap(ha + e1 - 1:1) TO gc
        IF gc < "0" OR gc > "9"
            EXIT PERFORM
        END-IF
        ADD 1 TO e1
    END-PERFORM
    MOVE p2 TO e2
    PERFORM UNTIL e2 > lb
        MOVE g-heap(hb + e2 - 1:1) TO gd
        IF gd < "0" OR gd > "9"
            EXIT PERFORM
        END-IF
        ADD 1 TO e2
    END-PERFORM
    *> a run starting with 0 is compared left-aligned, digit by digit (as PHP does)
    MOVE g-heap(ha + p1 - 1:1) TO gc
    MOVE g-heap(hb + p2 - 1:1) TO gd
    IF gc = "0" OR gd = "0"
        PERFORM CMP-LEFT
        MOVE e1 TO p1
        MOVE e2 TO p2
        EXIT PARAGRAPH
    END-IF
    MOVE p1 TO s1
    PERFORM UNTIL s1 >= e1
        MOVE g-heap(ha + s1 - 1:1) TO gc
        IF gc NOT = "0"
            EXIT PERFORM
        END-IF
        ADD 1 TO s1
    END-PERFORM
    MOVE p2 TO s2
    PERFORM UNTIL s2 >= e2
        MOVE g-heap(hb + s2 - 1:1) TO gd
        IF gd NOT = "0"
            EXIT PERFORM
        END-IF
        ADD 1 TO s2
    END-PERFORM
    COMPUTE l1 = e1 - s1
    COMPUTE l2 = e2 - s2
    IF l1 NOT = l2
        IF l1 > l2
            MOVE 1 TO cr
        ELSE
            MOVE -1 TO cr
        END-IF
    ELSE
        MOVE 0 TO q
        PERFORM UNTIL q >= l1 OR cr NOT = 0
            MOVE g-heap(ha + s1 + q - 1:1) TO gc
            MOVE g-heap(hb + s2 + q - 1:1) TO gd
            IF gc < gd
                MOVE -1 TO cr
            ELSE
                IF gc > gd
                    MOVE 1 TO cr
                END-IF
            END-IF
            ADD 1 TO q
        END-PERFORM
    END-IF
    MOVE e1 TO p1
    MOVE e2 TO p2.

*> left-aligned digit runs from p1 (a) and p2 (b): first differing digit decides,
*> then the longer run is the larger
CMP-LEFT.
    COMPUTE l1 = e1 - p1
    COMPUTE l2 = e2 - p2
    MOVE 0 TO cr
    MOVE 0 TO q
    PERFORM UNTIL q >= l1 OR q >= l2 OR cr NOT = 0
        MOVE g-heap(ha + p1 + q - 1:1) TO gc
        MOVE g-heap(hb + p2 + q - 1:1) TO gd
        IF gc < gd
            MOVE -1 TO cr
        ELSE
            IF gc > gd
                MOVE 1 TO cr
            END-IF
        END-IF
        ADD 1 TO q
    END-PERFORM
    IF cr = 0
        IF l1 > l2
            MOVE 1 TO cr
        ELSE
            IF l1 < l2
                MOVE -1 TO cr
            END-IF
        END-IF
    END-IF.

END PROGRAM ksort_run.
