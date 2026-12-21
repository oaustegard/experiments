>>SOURCE FORMAT IS FREE
*> sort_run BI-CALL keepk descd flg: the shared body of sort, rsort and natsort.
*> Sorts the by-ref array argument 1: the entries are put in order in a new
*> array (keys renumbered from 0 unless keepk = 1, then the keys are kept) and
*> the variable is pointed at it. descd = 1 sorts descending.
*> flg: SORT_REGULAR 0, SORT_NUMERIC 1, SORT_STRING 2, SORT_NATURAL 6, plus 8 for
*> SORT_FLAG_CASE. zend_sort on slot numbers (see ZSORT): stable.
IDENTIFICATION DIVISION.
PROGRAM-ID. sort_run.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==av==.
COPY "cell.cpy" REPLACING ==:X:== BY ==bv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ao==.
COPY "cell.cpy" REPLACING ==:X:== BY ==bo==.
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
01 p1    BINARY-LONG.
01 p2    BINARY-LONG.
01 wsc   PIC X.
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
01 zpa   BINARY-LONG.
01 zpb   BINARY-LONG.
01 zoff  BINARY-LONG.
01 zxa   BINARY-LONG.
01 zxb   BINARY-LONG.
01 zsp   BINARY-LONG.
01 zsoff BINARY-LONG OCCURS 100000 TIMES.
01 zsn   BINARY-LONG OCCURS 100000 TIMES.
01 qn    BINARY-LONG.
01 qa    BINARY-LONG.
01 qb    BINARY-LONG.
01 qc    BINARY-LONG.
01 qd    BINARY-LONG.
01 qe    BINARY-LONG.
01 qp    BINARY-LONG.
01 qi    BINARY-LONG.
01 qj    BINARY-LONG.
01 qoff  BINARY-LONG.
01 qpv   BINARY-LONG.
01 qdl   BINARY-LONG.
01 qdone BINARY-LONG.
01 zgt   BINARY-LONG.
01 zi    BINARY-LONG.
01 zj    BINARY-LONG.
01 zk    BINARY-LONG.
01 zfin  BINARY-LONG.
01 ztmp  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
01 keepk BINARY-LONG.
01 descd BINARY-LONG.
01 flg   BINARY-DOUBLE SIGNED.
COPY "cell.cpy" REPLACING ==:X:== BY ==arr==.
PROCEDURE DIVISION USING BI-CALL keepk descd flg.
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
    *> the order of PHP's zend_sort (networks and insertion, see ZSORT)
    PERFORM ZSORT
    *> the new array
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > m
        MOVE ix(i) TO s
        MOVE e-val(s) TO av
        CALL "arr_share" USING av
        IF keepk = 1
            IF e-kt(s) = 1
                MOVE T-INT TO kk-t
            ELSE
                MOVE T-STRING TO kk-t
            END-IF
            MOVE e-kh(s) TO kk-h
            MOVE e-ki(s) TO kk-i
            CALL "arr_set" USING h2 kk av
        ELSE
            CALL "arr_append" USING h2 av st
        END-IF
    END-PERFORM
    MOVE h2 TO arr-h
    CALL "bi_ret_bool" USING BI-CALL tru
    GOBACK.

*> zend_sort (Zend/zend_sort.c) on ix(1..m). Natural order is not transitive,
*> so the exact sequence of comparisons matters: copied step by step.
*> A range is zoff plus relative positions 1..qn. The sub-ranges of a
*> quicksort step are independent, so they go on a stack instead of recursing.
ZSORT.
    MOVE 1 TO zsp
    MOVE 0 TO zsoff(1)
    MOVE m TO zsn(1)
    PERFORM UNTIL zsp = 0
        MOVE zsoff(zsp) TO zoff
        MOVE zsn(zsp) TO qn
        SUBTRACT 1 FROM zsp
        PERFORM ZSMALL
    END-PERFORM.

*> zend_sort on the range: insertion sort up to 16 entries, else one
*> quicksort step whose two parts are pushed
ZSMALL.
    IF qn > 16
        PERFORM ZQUICK
    ELSE
        EVALUATE TRUE
            WHEN qn < 2
                CONTINUE
            WHEN qn = 2
                MOVE 1 TO zpa
                MOVE 2 TO zpb
                PERFORM ZFIX
            WHEN qn = 3
                MOVE 1 TO qa
                MOVE 2 TO qb
                MOVE 3 TO qc
                PERFORM ZS3
            WHEN qn = 4
                MOVE 1 TO qa
                MOVE 2 TO qb
                MOVE 3 TO qc
                MOVE 4 TO qd
                PERFORM ZS4
            WHEN qn = 5
                MOVE 1 TO qa
                MOVE 2 TO qb
                MOVE 3 TO qc
                MOVE 4 TO qd
                MOVE 5 TO qe
                PERFORM ZS5
            WHEN OTHER
                PERFORM ZBIG
        END-EVALUATE
    END-IF.

*> one quicksort step on qn entries (zend_sort for more than 16): pivot
*> chosen from 3 entries (5 when qn >= 1024), partition, push both parts
ZQUICK.
    COMPUTE qoff = qn / 2
    COMPUTE qpv = qoff + 1
    IF qn >= 1024
        COMPUTE qdl = qoff / 2
        MOVE 1 TO qa
        COMPUTE qb = 1 + qdl
        MOVE qpv TO qc
        COMPUTE qd = qpv + qdl
        MOVE qn TO qe
        PERFORM ZS5
    ELSE
        MOVE 1 TO qa
        MOVE qpv TO qb
        MOVE qn TO qc
        PERFORM ZS3
    END-IF
    MOVE 2 TO zpa
    MOVE qpv TO zpb
    PERFORM ZSW
    MOVE 2 TO qp
    MOVE 3 TO qi
    MOVE qn TO qj
    MOVE 0 TO qdone
    PERFORM UNTIL qdone = 1
        PERFORM UNTIL qdone = 1
            MOVE qp TO zpa
            MOVE qi TO zpb
            PERFORM ZCMP
            IF zgt NOT = 1
                EXIT PERFORM
            END-IF
            ADD 1 TO qi
            IF qi = qj
                MOVE 1 TO qdone
            END-IF
        END-PERFORM
        IF qdone = 0
            SUBTRACT 1 FROM qj
            IF qj = qi
                MOVE 1 TO qdone
            END-IF
        END-IF
        IF qdone = 0
            PERFORM UNTIL qdone = 1
                MOVE qj TO zpa
                MOVE qp TO zpb
                PERFORM ZCMP
                IF zgt NOT = 1
                    EXIT PERFORM
                END-IF
                SUBTRACT 1 FROM qj
                IF qj = qi
                    MOVE 1 TO qdone
                END-IF
            END-PERFORM
        END-IF
        IF qdone = 0
            MOVE qi TO zpa
            MOVE qj TO zpb
            PERFORM ZSW
            ADD 1 TO qi
            IF qi = qj
                MOVE 1 TO qdone
            END-IF
        END-IF
    END-PERFORM
    MOVE qp TO zpa
    COMPUTE zpb = qi - 1
    PERFORM ZSW
    ADD 1 TO zsp
    MOVE zoff TO zsoff(zsp)
    COMPUTE zsn(zsp) = qi - 2
    ADD 1 TO zsp
    COMPUTE zsoff(zsp) = zoff + qi - 1
    COMPUTE zsn(zsp) = qn - qi + 1.

*> zend_sort_3 on relative positions qa, qb, qc
ZS3.
    MOVE qa TO zpa
    MOVE qb TO zpb
    PERFORM ZCMP
    IF zgt = 0
        MOVE qb TO zpa
        MOVE qc TO zpb
        PERFORM ZCMP
        IF zgt = 1
            MOVE qb TO zpa
            MOVE qc TO zpb
            PERFORM ZSW
            MOVE qa TO zpa
            MOVE qb TO zpb
            PERFORM ZFIX
        END-IF
    ELSE
        MOVE qc TO zpa
        MOVE qb TO zpb
        PERFORM ZCMP
        IF zgt = 0
            MOVE qa TO zpa
            MOVE qc TO zpb
            PERFORM ZSW
        ELSE
            MOVE qa TO zpa
            MOVE qb TO zpb
            PERFORM ZSW
            MOVE qb TO zpa
            MOVE qc TO zpb
            PERFORM ZFIX
        END-IF
    END-IF.

*> zend_sort_4 on qa..qd
ZS4.
    PERFORM ZS3
    MOVE qc TO zpa
    MOVE qd TO zpb
    PERFORM ZCMP
    IF zgt = 1
        PERFORM ZSW
        MOVE qb TO zpa
        MOVE qc TO zpb
        PERFORM ZCMP
        IF zgt = 1
            PERFORM ZSW
            MOVE qa TO zpa
            MOVE qb TO zpb
            PERFORM ZFIX
        END-IF
    END-IF.

*> zend_sort_5 on qa..qe
ZS5.
    PERFORM ZS4
    MOVE qd TO zpa
    MOVE qe TO zpb
    PERFORM ZCMP
    IF zgt = 1
        PERFORM ZSW
        MOVE qc TO zpa
        MOVE qd TO zpb
        PERFORM ZCMP
        IF zgt = 1
            PERFORM ZSW
            MOVE qb TO zpa
            MOVE qc TO zpb
            PERFORM ZCMP
            IF zgt = 1
                PERFORM ZSW
                MOVE qa TO zpa
                MOVE qb TO zpb
                PERFORM ZFIX
            END-IF
        END-IF
    END-IF.

*> zend_insert_sort for 6 or more: plain insertion for the first six, then
*> binary insertion
ZBIG.
    PERFORM VARYING zi FROM 2 BY 1 UNTIL zi > 6
        COMPUTE zj = zi - 1
        MOVE zj TO zpa
        MOVE zi TO zpb
        PERFORM ZCMP
        IF zgt = 1
            PERFORM UNTIL zj = 1
                SUBTRACT 1 FROM zj
                MOVE zj TO zpa
                MOVE zi TO zpb
                PERFORM ZCMP
                IF zgt = 0
                    ADD 1 TO zj
                    EXIT PERFORM
                END-IF
            END-PERFORM
            PERFORM ZROT
        END-IF
    END-PERFORM
    PERFORM VARYING zi FROM 7 BY 1 UNTIL zi > qn
        COMPUTE zj = zi - 1
        MOVE zj TO zpa
        MOVE zi TO zpb
        PERFORM ZCMP
        IF zgt = 1
            MOVE 0 TO zfin
            PERFORM UNTIL zfin = 1
                SUBTRACT 2 FROM zj
                MOVE zj TO zpa
                MOVE zi TO zpb
                PERFORM ZCMP
                IF zgt = 0
                    ADD 1 TO zj
                    MOVE zj TO zpa
                    PERFORM ZCMP
                    IF zgt = 0
                        ADD 1 TO zj
                    END-IF
                    MOVE 1 TO zfin
                ELSE
                    IF zj = 1
                        MOVE 1 TO zfin
                    ELSE
                        IF zj = 2
                            SUBTRACT 1 FROM zj
                            MOVE zi TO zpa
                            MOVE zj TO zpb
                            PERFORM ZCMP
                            IF zgt = 1
                                ADD 1 TO zj
                            END-IF
                            MOVE 1 TO zfin
                        END-IF
                    END-IF
                END-IF
            END-PERFORM
            PERFORM ZROT
        END-IF
    END-PERFORM.

*> move the entry at zi to position zj (shifting the others up)
ZROT.
    PERFORM VARYING zk FROM zi BY -1 UNTIL zk <= zj
        MOVE zk TO zpa
        COMPUTE zpb = zk - 1
        PERFORM ZSW
    END-PERFORM.

*> swap entries zpa and zpb if the one at zpa is greater
ZFIX.
    PERFORM ZCMP
    IF zgt = 1
        PERFORM ZSW
    END-IF.

*> zgt = 1 when entry zpa is greater than entry zpb (stable: ties by slot order)
ZCMP.
    COMPUTE zxa = zoff + zpa
    COMPUTE zxb = zoff + zpb
    MOVE ix(zxa) TO xs
    MOVE ix(zxb) TO ys
    PERFORM CMP-SLOTS
    IF descd = 1
        COMPUTE cr = 0 - cr
    END-IF
    MOVE 0 TO zgt
    IF cr > 0
        MOVE 1 TO zgt
    ELSE
        IF cr = 0 AND xs > ys
            MOVE 1 TO zgt
        END-IF
    END-IF.

ZSW.
    COMPUTE zxa = zoff + zpa
    COMPUTE zxb = zoff + zpb
    MOVE ix(zxa) TO ztmp
    MOVE ix(zxb) TO ix(zxa)
    MOVE ztmp TO ix(zxb).

*> compares the values of slots xs and ys: cr -1, 0 or 1
CMP-SLOTS.
    MOVE e-val(xs) TO av
    MOVE e-val(ys) TO bv
    CALL "val_deref" USING av ao
    CALL "val_deref" USING bv bo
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
    *> as strnatcmp_ex: zeros at the start of each string are skipped while a digit follows
    PERFORM UNTIL p1 >= la
        MOVE g-heap(ha + p1 - 1:1) TO gc
        MOVE g-heap(ha + p1:1) TO gd
        IF gc NOT = "0" OR gd < "0" OR gd > "9"
            EXIT PERFORM
        END-IF
        ADD 1 TO p1
    END-PERFORM
    PERFORM UNTIL p2 >= lb
        MOVE g-heap(hb + p2 - 1:1) TO gc
        MOVE g-heap(hb + p2:1) TO gd
        IF gc NOT = "0" OR gd < "0" OR gd > "9"
            EXIT PERFORM
        END-IF
        ADD 1 TO p2
    END-PERFORM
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
END PROGRAM sort_run.

*> sort(array &$array, int $flags = SORT_REGULAR): values in ascending order,
*> keys renumbered from 0. Returns true.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_sort.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==fv==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 fl    BINARY-DOUBLE SIGNED.
01 keepz BINARY-LONG VALUE 0.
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
    CALL "sort_run" USING BI-CALL keepz descz fl
    GOBACK.
END PROGRAM bi_sort.
