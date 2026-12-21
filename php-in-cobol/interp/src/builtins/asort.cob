>>SOURCE FORMAT IS FREE
*> asort(array &$a, flags = SORT_REGULAR): stable sort by value, keys kept.
*> flags: 0 SORT_REGULAR, 1 SORT_NUMERIC, 2 SORT_STRING, +8 SORT_FLAG_CASE.
*> SORT_NATURAL (6) and SORT_LOCALE_STRING (5) compare as SORT_REGULAR.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_asort.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==fc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ca==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cb==.
COPY "cell.cpy" REPLACING ==:X:== BY ==da==.
COPY "cell.cpy" REPLACING ==:X:== BY ==db==.
COPY "cell.cpy" REPLACING ==:X:== BY ==na==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nb==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ta==.
COPY "cell.cpy" REPLACING ==:X:== BY ==tb==.
COPY "cell.cpy" REPLACING ==:X:== BY ==vv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kk==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 st    BINARY-LONG.
01 p     USAGE POINTER.
01 h     BINARY-LONG.
01 nh    BINARY-LONG.
01 fl    BINARY-LONG VALUE 0.
01 as-base BINARY-LONG.
01 as-case BINARY-LONG.
01 as-n    BINARY-LONG.
01 as-i    BINARY-LONG.
01 as-k    BINARY-LONG.
01 as-slot BINARY-LONG.
01 as-width BINARY-LONG.
01 as-lo    BINARY-LONG.
01 as-mid   BINARY-LONG.
01 as-hi    BINARY-LONG.
01 as-p     BINARY-LONG.
01 as-q     BINARY-LONG.
01 as-o     BINARY-LONG.
01 slt-a    BINARY-LONG.
01 slt-b    BINARY-LONG.
01 cres     BINARY-LONG.
01 mn       BINARY-LONG.
01 sk       BINARY-LONG.
01 nat-ia   BINARY-LONG.
01 nat-ib   BINARY-LONG.
01 nat-ea   BINARY-LONG.
01 nat-eb   BINARY-LONG.
01 nat-sa   BINARY-LONG.
01 nat-sb   BINARY-LONG.
01 nat-la   BINARY-LONG.
01 nat-lb   BINARY-LONG.
01 nat-k    BINARY-LONG.
01 c1       PIC X.
01 c2       PIC X.
01 sx-tab.
   05 sx-ix BINARY-LONG OCCURS 200000 TIMES.
01 sx-tmp.
   05 sx-tm BINARY-LONG OCCURS 200000 TIMES.
LINKAGE SECTION.
COPY "bicall.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==arr==.
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_ref_array" USING BI-CALL one-n p ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO fl
    IF BI-ARGC >= 2
        CALL "bi_arg" USING BI-CALL two-n fc
        IF fc-t = T-INT MOVE fc-i TO fl END-IF
    END-IF
    MOVE 0 TO as-case
    MOVE 0 TO as-base
    IF fl >= 8
        MOVE 1 TO as-case
        COMPUTE as-base = fl - 8
    ELSE
        MOVE fl TO as-base
    END-IF
    SET ADDRESS OF arr TO p
    MOVE arr-h TO h
    MOVE 0 TO as-n
    PERFORM VARYING as-i FROM 0 BY 1 UNTIL as-i >= a-used(h)
        COMPUTE as-slot = a-base(h) + as-i
        IF e-kt(as-slot) NOT = 0
            ADD 1 TO as-n
            MOVE as-slot TO sx-ix(as-n)
        END-IF
    END-PERFORM
    MOVE 1 TO as-width
    PERFORM UNTIL as-width >= as-n
        MOVE 1 TO as-lo
        PERFORM UNTIL as-lo > as-n
            COMPUTE as-mid = as-lo + as-width - 1
            IF as-mid > as-n MOVE as-n TO as-mid END-IF
            COMPUTE as-hi = as-lo + 2 * as-width - 1
            IF as-hi > as-n MOVE as-n TO as-hi END-IF
            PERFORM MERGE-RUN
            COMPUTE as-lo = as-lo + 2 * as-width
        END-PERFORM
        PERFORM VARYING as-k FROM 1 BY 1 UNTIL as-k > as-n
            MOVE sx-tm(as-k) TO sx-ix(as-k)
        END-PERFORM
        COMPUTE as-width = as-width * 2
    END-PERFORM
    CALL "arr_alloc" USING nh
    PERFORM VARYING as-k FROM 1 BY 1 UNTIL as-k > as-n
        MOVE sx-ix(as-k) TO as-slot
        CALL "arr_key" USING as-slot kk
        MOVE e-val(as-slot) TO vv
        CALL "arr_share" USING vv
        CALL "arr_set" USING nh kk vv
    END-PERFORM
    MOVE nh TO arr-h
    CALL "bi_ret_bool" USING BI-CALL one-n
    GOBACK.

*> merge the sorted runs sx-ix(lo..mid) and sx-ix(mid+1..hi) into sx-tm
MERGE-RUN.
    MOVE as-lo TO as-p
    COMPUTE as-q = as-mid + 1
    MOVE as-lo TO as-o
    PERFORM UNTIL as-p > as-mid AND as-q > as-hi
        EVALUATE TRUE
            WHEN as-p > as-mid
                MOVE sx-ix(as-q) TO sx-tm(as-o)
                ADD 1 TO as-q
            WHEN as-q > as-hi
                MOVE sx-ix(as-p) TO sx-tm(as-o)
                ADD 1 TO as-p
            WHEN OTHER
                MOVE sx-ix(as-p) TO slt-a
                MOVE sx-ix(as-q) TO slt-b
                PERFORM CMP-SLOTS
                IF cres <= 0
                    MOVE sx-ix(as-p) TO sx-tm(as-o)
                    ADD 1 TO as-p
                ELSE
                    MOVE sx-ix(as-q) TO sx-tm(as-o)
                    ADD 1 TO as-q
                END-IF
        END-EVALUATE
        ADD 1 TO as-o
    END-PERFORM.

*> compare the values in slots slt-a and slt-b; cres is -1, 0 or 1
CMP-SLOTS.
    MOVE e-val(slt-a) TO ca
    MOVE e-val(slt-b) TO cb
    IF ca-t = T-REF
        CALL "val_deref" USING ca da
    ELSE
        MOVE ca TO da
    END-IF
    IF cb-t = T-REF
        CALL "val_deref" USING cb db
    ELSE
        MOVE cb TO db
    END-IF
    EVALUATE as-base
        WHEN 1
            CALL "val_num" USING da na st
            CALL "val_num" USING db nb st
            CALL "val_cmp" USING na nb cres
        WHEN 2
            PERFORM STR-PREP
            PERFORM CMP-STR
        WHEN 6
            PERFORM STR-PREP
            PERFORM CMP-NAT
        WHEN OTHER
            CALL "val_cmp" USING da db cres
    END-EVALUATE.

STR-PREP.
    CALL "val_str" USING da ta
    CALL "val_str" USING db tb.

*> natural order: runs of digits compare by numeric value, the rest by byte
CMP-NAT.
    MOVE 0 TO cres
    MOVE 1 TO nat-ia
    MOVE 1 TO nat-ib
    PERFORM UNTIL nat-ia > ta-i OR nat-ib > tb-i OR cres NOT = 0
        MOVE g-heap(ta-h + nat-ia - 1:1) TO c1
        MOVE g-heap(tb-h + nat-ib - 1:1) TO c2
        IF as-case = 1
            MOVE FUNCTION UPPER-CASE(c1) TO c1
            MOVE FUNCTION UPPER-CASE(c2) TO c2
        END-IF
        IF c1 >= "0" AND c1 <= "9" AND c2 >= "0" AND c2 <= "9"
            PERFORM NAT-DIGITS
        ELSE
            IF c1 < c2
                MOVE -1 TO cres
            ELSE
                IF c1 > c2 MOVE 1 TO cres END-IF
            END-IF
            ADD 1 TO nat-ia
            ADD 1 TO nat-ib
        END-IF
    END-PERFORM
    IF cres = 0
        IF nat-ia <= ta-i
            MOVE 1 TO cres
        ELSE
            IF nat-ib <= tb-i MOVE -1 TO cres END-IF
        END-IF
    END-IF.

*> compare the digit runs starting at nat-ia (in ta) and nat-ib (in tb)
NAT-DIGITS.
    MOVE nat-ia TO nat-ea
    PERFORM UNTIL nat-ea > ta-i
        MOVE g-heap(ta-h + nat-ea - 1:1) TO c1
        IF c1 < "0" OR c1 > "9" EXIT PERFORM END-IF
        ADD 1 TO nat-ea
    END-PERFORM
    MOVE nat-ib TO nat-eb
    PERFORM UNTIL nat-eb > tb-i
        MOVE g-heap(tb-h + nat-eb - 1:1) TO c2
        IF c2 < "0" OR c2 > "9" EXIT PERFORM END-IF
        ADD 1 TO nat-eb
    END-PERFORM
    MOVE nat-ia TO nat-sa
    PERFORM UNTIL nat-sa >= nat-ea
        MOVE g-heap(ta-h + nat-sa - 1:1) TO c1
        IF c1 NOT = "0" EXIT PERFORM END-IF
        ADD 1 TO nat-sa
    END-PERFORM
    MOVE nat-ib TO nat-sb
    PERFORM UNTIL nat-sb >= nat-eb
        MOVE g-heap(tb-h + nat-sb - 1:1) TO c2
        IF c2 NOT = "0" EXIT PERFORM END-IF
        ADD 1 TO nat-sb
    END-PERFORM
    COMPUTE nat-la = nat-ea - nat-sa
    COMPUTE nat-lb = nat-eb - nat-sb
    IF nat-la < nat-lb
        MOVE -1 TO cres
    ELSE
        IF nat-la > nat-lb MOVE 1 TO cres END-IF
    END-IF
    MOVE 0 TO nat-k
    PERFORM UNTIL cres NOT = 0 OR nat-k >= nat-la
        MOVE g-heap(ta-h + nat-sa + nat-k - 1:1) TO c1
        MOVE g-heap(tb-h + nat-sb + nat-k - 1:1) TO c2
        IF c1 < c2
            MOVE -1 TO cres
        ELSE
            IF c1 > c2 MOVE 1 TO cres END-IF
        END-IF
        ADD 1 TO nat-k
    END-PERFORM
    IF cres = 0
        MOVE nat-ea TO nat-ia
        MOVE nat-eb TO nat-ib
    END-IF.

*> byte comparison of the strings ta and tb (case folded when as-case = 1)
CMP-STR.
    MOVE 0 TO cres
    IF ta-i < tb-i
        MOVE ta-i TO mn
    ELSE
        MOVE tb-i TO mn
    END-IF
    PERFORM VARYING sk FROM 1 BY 1 UNTIL sk > mn OR cres NOT = 0
        MOVE g-heap(ta-h + sk - 1:1) TO c1
        MOVE g-heap(tb-h + sk - 1:1) TO c2
        IF as-case = 1
            MOVE FUNCTION UPPER-CASE(c1) TO c1
            MOVE FUNCTION UPPER-CASE(c2) TO c2
        END-IF
        IF c1 < c2
            MOVE -1 TO cres
        ELSE
            IF c1 > c2 MOVE 1 TO cres END-IF
        END-IF
    END-PERFORM
    IF cres = 0
        IF ta-i < tb-i
            MOVE -1 TO cres
        ELSE
            IF ta-i > tb-i MOVE 1 TO cres END-IF
        END-IF
    END-IF.

END PROGRAM bi_asort.
