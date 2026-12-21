>>SOURCE FORMAT IS FREE
*> array_multisort(array &$a1, [order], [type], array &$a2, ...): sorts the
*> first array, then the others in the same row order. Each array argument may
*> be followed by a sort order (SORT_ASC 4, SORT_DESC 3) and a sort type
*> (SORT_REGULAR 0 .. SORT_NATURAL 6, plus 8 for SORT_FLAG_CASE). Keys: integer
*> keys are renumbered, string keys are kept. Insertion sort on row numbers:
*> stable. Up to 8 arrays and 200000 rows.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_multisort.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==fv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==dv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==av==.
COPY "cell.cpy" REPLACING ==:X:== BY ==bv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ao==.
COPY "cell.cpy" REPLACING ==:X:== BY ==bo==.
COPY "cell.cpy" REPLACING ==:X:== BY ==na==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nb==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sa==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sb==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kk==.
01 tru   BINARY-LONG VALUE 1.
01 st    BINARY-LONG.
01 ok    BINARY-LONG.
01 ncol  BINARY-LONG.
01 nrow  BINARY-LONG.
01 ck    BINARY-LONG.
01 rw    BINARY-LONG.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 t     BINARY-LONG.
01 x     BINARY-LONG.
01 y     BINARY-LONG.
01 xs    BINARY-LONG.
01 ys    BINARY-LONG.
01 s     BINARY-LONG.
01 m     BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 flg   BINARY-DOUBLE SIGNED.
01 base  BINARY-DOUBLE SIGNED.
01 icase BINARY-LONG.
01 cr    BINARY-LONG.
01 ha    BINARY-LONG.
01 hb    BINARY-LONG.
01 la    BINARY-LONG.
01 lb    BINARY-LONG.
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
01 colarg BINARY-LONG OCCURS 8 TIMES.
01 colord BINARY-LONG OCCURS 8 TIMES.
01 coltyp BINARY-LONG OCCURS 8 TIMES.
01 colicase BINARY-LONG OCCURS 8 TIMES.
01 colp   USAGE POINTER OCCURS 8 TIMES.
01 cl.
   05 cl-col OCCURS 8 TIMES.
      10 cl-slot BINARY-LONG OCCURS 200000 TIMES.
01 ix    BINARY-LONG OCCURS 200000 TIMES.
LINKAGE SECTION.
COPY "bicall.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==arr==.
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 2147483647 TO BI-REFMASK
        MOVE 1 TO BI-PREFER
        GOBACK
    END-IF
    MOVE 0 TO ncol
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > BI-ARGC
        CALL "bi_arg" USING BI-CALL i fv
        CALL "val_deref" USING fv dv
        IF dv-t = T-ARRAY
            IF ncol >= 8
                CALL "unsupported" USING "array_multisort with more than 8 arrays\"
                GOBACK
            END-IF
            ADD 1 TO ncol
            MOVE i TO colarg(ncol)
            MOVE 4 TO colord(ncol)
            MOVE 0 TO coltyp(ncol)
            MOVE 0 TO colicase(ncol)
        ELSE
            IF dv-t NOT = T-INT OR ncol = 0
                CALL "rt_throw" USING "TypeError\" "array_multisort(): Argument must be an array or a sort flag\"
                GOBACK
            END-IF
            MOVE dv-i TO flg
            IF flg = 3 OR flg = 4
                MOVE flg TO colord(ncol)
            ELSE
                IF flg >= 8
                    MOVE 1 TO colicase(ncol)
                    SUBTRACT 8 FROM flg
                END-IF
                MOVE flg TO coltyp(ncol)
            END-IF
        END-IF
    END-PERFORM
    IF ncol = 0
        CALL "bi_ret_bool" USING BI-CALL tru
        GOBACK
    END-IF
    *> the arrays (by reference, separated) and their live slots
    PERFORM VARYING ck FROM 1 BY 1 UNTIL ck > ncol
        CALL "bi_ref_array" USING BI-CALL colarg(ck) colp(ck) ok
        IF ok = 0 GOBACK END-IF
        SET ADDRESS OF arr TO colp(ck)
        MOVE arr-h TO h
        MOVE 0 TO m
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
            COMPUTE s = a-base(h) + i
            IF e-kt(s) NOT = 0
                ADD 1 TO m
                IF m > 200000
                    CALL "unsupported" USING "array_multisort with more than 200000 rows\"
                    GOBACK
                END-IF
                MOVE s TO cl-slot(ck, m)
            END-IF
        END-PERFORM
        IF ck = 1
            MOVE m TO nrow
        ELSE
            IF m NOT = nrow
                CALL "rt_throw" USING "ValueError\" "Array sizes are inconsistent\"
                GOBACK
            END-IF
        END-IF
    END-PERFORM
    *> insertion sort of the row numbers
    PERFORM VARYING rw FROM 1 BY 1 UNTIL rw > nrow
        MOVE rw TO ix(rw)
    END-PERFORM
    PERFORM VARYING i FROM 2 BY 1 UNTIL i > nrow
        MOVE ix(i) TO t
        COMPUTE j = i - 1
        PERFORM UNTIL j < 1
            MOVE ix(j) TO x
            MOVE t TO y
            PERFORM CMP-ROWS
            IF cr <= 0
                EXIT PERFORM
            END-IF
            MOVE ix(j) TO ix(j + 1)
            SUBTRACT 1 FROM j
        END-PERFORM
        MOVE t TO ix(j + 1)
    END-PERFORM
    *> write each array back, in the new row order
    PERFORM VARYING ck FROM 1 BY 1 UNTIL ck > ncol
        SET ADDRESS OF arr TO colp(ck)
        CALL "arr_alloc" USING h2
        PERFORM VARYING rw FROM 1 BY 1 UNTIL rw > nrow
            MOVE cl-slot(ck, ix(rw)) TO s
            MOVE e-val(s) TO av
            CALL "arr_share" USING av
            IF e-kt(s) = 1
                CALL "arr_append" USING h2 av st
            ELSE
                MOVE T-STRING TO kk-t
                MOVE e-kh(s) TO kk-h
                MOVE e-ki(s) TO kk-i
                CALL "arr_set" USING h2 kk av
            END-IF
        END-PERFORM
        MOVE h2 TO arr-h
    END-PERFORM
    CALL "bi_ret_bool" USING BI-CALL tru
    GOBACK.

*> compares row x against row y over the arrays in order: cr -1, 0 or 1
CMP-ROWS.
    MOVE 0 TO cr
    PERFORM VARYING ck FROM 1 BY 1 UNTIL ck > ncol OR cr NOT = 0
        MOVE cl-slot(ck, x) TO xs
        MOVE cl-slot(ck, y) TO ys
        MOVE e-val(xs) TO av
        MOVE e-val(ys) TO bv
        CALL "val_deref" USING av ao
        CALL "val_deref" USING bv bo
        MOVE coltyp(ck) TO base
        MOVE colicase(ck) TO icase
        PERFORM CMP-VALS
        IF colord(ck) = 3
            COMPUTE cr = 0 - cr
        END-IF
    END-PERFORM.

*> compares the dereferenced values ao and bo by the type base: cr -1, 0 or 1
CMP-VALS.
    MOVE 0 TO cr
    EVALUATE base
        WHEN 0
            CALL "val_cmp" USING ao bo cr
        WHEN 1
            CALL "val_num" USING ao na st
            CALL "val_num" USING bo nb st
            CALL "val_cmp" USING na nb cr
        WHEN OTHER
            CALL "val_str" USING ao sa
            CALL "val_str" USING bo sb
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

*> byte-wise comparison of the strings ha/la and hb/lb
CMP-STR.
    MOVE 0 TO cr
    MOVE 1 TO q
    PERFORM UNTIL q > la OR q > lb OR cr NOT = 0
        MOVE g-heap(ha + q - 1:1) TO ga
        MOVE g-heap(hb + q - 1:1) TO gb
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
        ADD 1 TO q
    END-PERFORM
    IF cr = 0
        IF la < lb
            MOVE -1 TO cr
        ELSE
            IF la > lb
                MOVE 1 TO cr
            END-IF
        END-IF
    END-IF.

*> natural order comparison (digit runs compare by value)
CMP-NAT.
    MOVE 0 TO cr
    MOVE 1 TO p1
    MOVE 1 TO p2
    PERFORM UNTIL cr NOT = 0 OR p1 > la OR p2 > lb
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
END PROGRAM bi_array_multisort.
