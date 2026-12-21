>>SOURCE FORMAT IS FREE
*> uasort(array &$array, callable $cmp) sorts by value and uksort(array &$array,
*> callable $cmp) sorts by key; both keep the keys and return true. The sort is
*> a stable bottom-up merge sort over the array's slots; the callback's int
*> result decides the order (compare <= 0 keeps the left element first).
*> array_usort does the work: p-mode 1 compares values, 2 compares keys.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_uasort.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
01 val-mode BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "array_usort" USING BI-CALL val-mode
    GOBACK.
END PROGRAM bi_uasort.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_uksort.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
01 key-mode BINARY-LONG VALUE 2.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "array_usort" USING BI-CALL key-mode
    GOBACK.
END PROGRAM bi_uksort.

IDENTIFICATION DIVISION.
PROGRAM-ID. array_usort IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
COPY "cell.cpy" REPLACING ==:X:== BY ==x1==.
COPY "cell.cpy" REPLACING ==:X:== BY ==x2==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res2==.
01 dep-done BINARY-LONG VALUE 0.
01 bmsg PIC X(200).
*> the callback, resolved once per sort: its kind, function, name and refmask
01 chk-done BINARY-LONG VALUE 0.
01 rkind BINARY-LONG.
01 rfunc BINARY-LONG.
01 rclos BINARY-LONG.
01 rname PIC X(64).
01 rmask BINARY-LONG.
01 rhalf BINARY-LONG.
01 rq    BINARY-LONG.
01 rb1   BINARY-LONG.
01 rb2   BINARY-LONG.
01 bj-n  BINARY-LONG.
01 bv    BINARY-LONG.
01 bnl   BINARY-LONG.
01 bfn   PIC X(64).
01 bname PIC X(64).
01 pname PIC X(16).
01 pnl   BINARY-LONG.
01 pdef  PIC X(8).
01 pdl   BINARY-LONG.
01 pok   BINARY-LONG.
01 ed1   PIC Z(4)9.
01 args.
   05 arg OCCURS 16 TIMES.
      10 filler PIC X(16).
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 i     BINARY-LONG.
01 n     BINARY-LONG.
01 slot  BINARY-LONG.
01 sa    BINARY-LONG.
01 sb    BINARY-LONG.
01 width BINARY-LONG.
01 lo    BINARY-LONG.
01 mid   BINARY-LONG.
01 hi    BINARY-LONG.
01 li    BINARY-LONG.
01 ri    BINARY-LONG.
01 dst   BINARY-LONG.
01 cmpv  BINARY-DOUBLE SIGNED.
01 rv    BINARY-DOUBLE SIGNED.
01 p     USAGE POINTER.
01 ord-tab.
   05 ord-s BINARY-LONG OCCURS 100000 TIMES.
01 tmp-tab.
   05 tmp-s BINARY-LONG OCCURS 100000 TIMES.
*> snapshot of the live entries (key and value cells), taken before sorting:
*> the callback may unset elements, which would kill their slots mid-sort
01 snk-tab.
   05 snk OCCURS 100000 TIMES.
      10 snk-t BINARY-LONG.
      10 snk-h BINARY-LONG.
      10 snk-i BINARY-DOUBLE SIGNED.
01 snv-tab.
   05 snv OCCURS 100000 TIMES.
      10 snv-t BINARY-LONG.
      10 snv-h BINARY-LONG.
      10 snv-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-mode BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==arr==.
PROCEDURE DIVISION USING BI-CALL p-mode.
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_ref_array" USING BI-CALL one-n p ok
    IF ok = 0 GOBACK END-IF
    SET ADDRESS OF arr TO p
    MOVE arr-h TO h
    CALL "bi_arg" USING BI-CALL two-n f
    IF a-used(h) > 100000
        CALL "unsupported" USING "sorting an array of more than 100000 slots\"
        GOBACK
    END-IF
    *> collect the live slots in their current order
    MOVE 0 TO n
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            ADD 1 TO n
            MOVE n TO ord-s(n)
            CALL "arr_key" USING slot kv
            MOVE kv TO snk(n)
            MOVE e-val(slot) TO snv(n)
        END-IF
    END-PERFORM
    *> bottom-up merge sort of ord-s, stable
    MOVE 1 TO width
    PERFORM UNTIL width >= n OR g-halt NOT = 0
        MOVE 1 TO lo
        PERFORM UNTIL lo > n OR g-halt NOT = 0
            COMPUTE mid = lo + width
            IF mid > n + 1 MOVE n TO mid ADD 1 TO mid END-IF
            COMPUTE hi = lo + 2 * width
            IF hi > n + 1 MOVE n TO hi ADD 1 TO hi END-IF
            MOVE lo TO li
            MOVE mid TO ri
            MOVE lo TO dst
            PERFORM UNTIL dst >= hi OR g-halt NOT = 0
                IF li < mid AND ri < hi
                    PERFORM cmp-pair
                    IF cmpv <= 0
                        MOVE ord-s(li) TO tmp-s(dst)
                        ADD 1 TO li
                    ELSE
                        MOVE ord-s(ri) TO tmp-s(dst)
                        ADD 1 TO ri
                    END-IF
                ELSE
                    IF li < mid
                        MOVE ord-s(li) TO tmp-s(dst)
                        ADD 1 TO li
                    ELSE
                        MOVE ord-s(ri) TO tmp-s(dst)
                        ADD 1 TO ri
                    END-IF
                END-IF
                ADD 1 TO dst
            END-PERFORM
            COMPUTE lo = lo + 2 * width
        END-PERFORM
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > n
            MOVE tmp-s(i) TO ord-s(i)
        END-PERFORM
        COMPUTE width = width * 2
    END-PERFORM
    IF g-halt NOT = 0 GOBACK END-IF
    *> rebuild the array in sorted order, keys kept
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > n
        MOVE ord-s(i) TO sa
        MOVE snk(sa) TO kv
        MOVE snv(sa) TO v
        CALL "arr_share" USING v
        CALL "arr_set" USING h2 kv v
    END-PERFORM
    MOVE h2 TO arr-h
    MOVE T-TRUE TO R-T
    GOBACK.

*> cmpv = the callback's result for the pair at ord-s(li), ord-s(ri)
cmp-pair.
    MOVE ord-s(li) TO sa
    MOVE ord-s(ri) TO sb
    IF p-mode = 1
        CALL "val_deref" USING snv(sa) x1
        CALL "val_deref" USING snv(sb) x2
    ELSE
        MOVE snk(sa) TO x1
        MOVE snk(sb) TO x2
    END-IF
    MOVE x1 TO arg(1)
    MOVE x2 TO arg(2)
    PERFORM check-byref
    IF g-halt NOT = 0 EXIT PARAGRAPH END-IF
    CALL "vm_call" USING f two-n args res
    IF res-t = T-TRUE OR res-t = T-FALSE
        PERFORM bool-cmp
    ELSE
        CALL "val_int" USING res rv
        MOVE rv TO cmpv
    END-IF.

*> a callback returning bool (PHP 8): deprecated, once per sort. true means
*> 1; false is retried with the operands swapped: true there means -1, else 0
bool-cmp.
    IF dep-done = 0
        MOVE 1 TO dep-done
        MOVE SPACES TO bmsg
        STRING BI-NAME DELIMITED BY SPACE
            "(): Returning bool from comparison function is deprecated, "
            "return an integer less than, equal to, or greater than zero\"
            DELIMITED BY SIZE INTO bmsg
        CALL "rt_deprecated" USING bmsg
    END-IF
    IF res-t = T-TRUE
        MOVE 1 TO cmpv
    ELSE
        MOVE x2 TO arg(1)
        MOVE x1 TO arg(2)
        PERFORM check-byref
        IF g-halt NOT = 0 EXIT PARAGRAPH END-IF
        CALL "vm_call" USING f two-n args res2
        CALL "val_bool" USING res2 ok
        IF ok NOT = 0 MOVE -1 TO cmpv ELSE MOVE 0 TO cmpv END-IF
    END-IF.

*> PHP calls the callback with a value for each by-reference parameter, which
*> warns "must be passed by reference, value given" (checked for the first two
*> parameters, which the two operands fill). The callable is resolved once.
check-byref.
    IF chk-done = 0
        MOVE 1 TO chk-done
        CALL "vm_resolve" USING f rkind rfunc rclos rname
        MOVE 0 TO rmask
        IF rkind = 1 MOVE fn-refmask(rfunc) TO rmask END-IF
        IF rkind = 2 CALL "vm_refmask" USING rname rmask END-IF
    END-IF
    IF rmask = 0 OR g-halt NOT = 0 EXIT PARAGRAPH END-IF
    DIVIDE rmask BY 2 GIVING rhalf REMAINDER rb1
    DIVIDE rhalf BY 2 GIVING rq REMAINDER rb2
    IF rb1 = 1
        MOVE 1 TO bj-n
        PERFORM warn-byref
    END-IF
    IF rb2 = 1
        MOVE 2 TO bj-n
        PERFORM warn-byref
    END-IF.

*> the warning for parameter bj-n: its name comes from the user function's
*> variables, or from the builtin's parameter table
warn-byref.
    MOVE 0 TO bnl
    MOVE SPACES TO bname
    IF rkind = 1
        MOVE fn-orig(rfunc) TO bfn
        IF fn-nparams(rfunc) >= bj-n
            COMPUTE bv = fn-vars(rfunc) + bj-n - 1
            MOVE vn-len(bv) TO bnl
            IF bnl > 64 MOVE 64 TO bnl END-IF
            MOVE g-heap(vn-off(bv):bnl) TO bname
        END-IF
    ELSE
        MOVE rname TO bfn
        CALL "np_lookup" USING rname bj-n pname pnl pdef pdl pok
        IF pok NOT = 0 AND pnl > 0
            MOVE pnl TO bnl
            MOVE pname(1:pnl) TO bname
        END-IF
    END-IF
    IF bnl = 0 EXIT PARAGRAPH END-IF
    MOVE bj-n TO ed1
    MOVE SPACES TO bmsg
    STRING FUNCTION TRIM(bfn) DELIMITED BY SIZE
        "(): Argument #" DELIMITED BY SIZE
        FUNCTION TRIM(ed1) DELIMITED BY SIZE
        " ($" DELIMITED BY SIZE
        bname(1:bnl) DELIMITED BY SIZE
        ") must be passed by reference, value given\" DELIMITED BY SIZE
        INTO bmsg
    CALL "rt_warn" USING bmsg.

END PROGRAM array_usort.
