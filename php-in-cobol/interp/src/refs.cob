>>SOURCE FORMAT IS FREE
*> Reference holders. A reference is a box (g-box) reached through T-REF
*> cells. PHP prints "&" before an array element only while its reference
*> has more than one holder, so var_dump asks how many holders a box has.
*> Holders are the T-REF cells reachable from the roots: the value stack
*> below the var_dump arguments, the statics, and the active frames' extra
*> and dynamic arrays and closures. Arrays and closures are walked once per
*> scan (mk-arr, mk-clos), so a shared array counts its elements once.
*>
*> rc_begin base: a var_dump call starts; base is the stack index of its
*>   first argument. Arguments are not holders (PHP passes them by value).
*> rc_holders box n: n = holders of box. The scan runs once per var_dump,
*>   the first time a holder count is asked for.
*> rc_cell cell hold: walk one cell; hold 1 counts a T-REF cell as a holder.

IDENTIFICATION DIVISION.
PROGRAM-ID. rc_begin.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 p-base BINARY-LONG.
PROCEDURE DIVISION USING p-base.
    MOVE p-base TO mk-base
    MOVE 0 TO mk-ready
    GOBACK.
END PROGRAM rc_begin.

IDENTIFICATION DIVISION.
PROGRAM-ID. rc_holders.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i       BINARY-LONG.
01 one-n   BINARY-LONG VALUE 1.
01 zero-n  BINARY-LONG VALUE 0.
01 tmp.
   05 tmp-t BINARY-LONG.
   05 tmp-h BINARY-LONG.
   05 tmp-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-box   BINARY-LONG.
01 p-count BINARY-LONG.
PROCEDURE DIVISION USING p-box p-count.
    IF mk-ready = 0
        PERFORM SCAN-ROOTS
        MOVE 1 TO mk-ready
    END-IF
    MOVE 0 TO p-count
    IF mk-bgen(p-box) = mk-gen
        MOVE mk-cnt(p-box) TO p-count
    END-IF
    GOBACK.

SCAN-ROOTS.
    ADD 1 TO mk-gen
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > g-sp
        IF i >= mk-base
            CALL "rc_cell" USING g-stk(i) zero-n
        ELSE
            CALL "rc_cell" USING g-stk(i) one-n
        END-IF
    END-PERFORM
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > g-nstc
        IF stc-box(i) NOT = 0
            MOVE T-REF TO tmp-t
            MOVE stc-box(i) TO tmp-h
            MOVE 0 TO tmp-i
            CALL "rc_cell" USING tmp one-n
        END-IF
    END-PERFORM
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > g-fp
        IF fr-extra(i) NOT = 0
            MOVE T-ARRAY TO tmp-t
            MOVE fr-extra(i) TO tmp-h
            MOVE 0 TO tmp-i
            CALL "rc_cell" USING tmp one-n
        END-IF
        IF fr-dyn(i) NOT = 0
            MOVE T-ARRAY TO tmp-t
            MOVE fr-dyn(i) TO tmp-h
            MOVE 0 TO tmp-i
            CALL "rc_cell" USING tmp one-n
        END-IF
        IF fr-closure(i) NOT = 0
            MOVE T-CLOSURE TO tmp-t
            MOVE fr-closure(i) TO tmp-h
            MOVE 0 TO tmp-i
            CALL "rc_cell" USING tmp one-n
        END-IF
    END-PERFORM.
END PROGRAM rc_holders.

IDENTIFICATION DIVISION.
PROGRAM-ID. rc_cell IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n  BINARY-LONG VALUE 1.
LOCAL-STORAGE SECTION.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 slot   BINARY-LONG.
01 tmp.
   05 tmp-t BINARY-LONG.
   05 tmp-h BINARY-LONG.
   05 tmp-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==p==.
01 p-hold BINARY-LONG.
PROCEDURE DIVISION USING p p-hold.
    EVALUATE p-t
        WHEN T-REF
            MOVE p-h TO h
            IF mk-bgen(h) NOT = mk-gen
                *> first visit: count from zero and walk the box's value
                MOVE mk-gen TO mk-bgen(h)
                MOVE 0 TO mk-cnt(h)
                CALL "rc_cell" USING g-box(h) one-n
            END-IF
            IF p-hold = 1
                ADD 1 TO mk-cnt(h)
            END-IF
        WHEN T-ARRAY
            MOVE p-h TO h
            IF mk-arr(h) NOT = mk-gen
                MOVE mk-gen TO mk-arr(h)
                PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
                    COMPUTE slot = a-base(h) + i
                    IF e-kt(slot) NOT = 0
                        CALL "rc_cell" USING e-val(slot) one-n
                    END-IF
                END-PERFORM
            END-IF
        WHEN T-UOBJ
            *> an object's properties are an array: walk it as one
            IF uo-props(p-h) NOT = 0
                MOVE T-ARRAY TO tmp-t
                MOVE uo-props(p-h) TO tmp-h
                MOVE 0 TO tmp-i
                CALL "rc_cell" USING tmp one-n
            END-IF
        WHEN T-CLOSURE
            MOVE p-h TO h
            IF mk-clos(h) NOT = mk-gen
                MOVE mk-gen TO mk-clos(h)
                IF co-bound(h) NOT = 0
                    MOVE T-ARRAY TO tmp-t
                    MOVE co-bound(h) TO tmp-h
                    MOVE 0 TO tmp-i
                    CALL "rc_cell" USING tmp one-n
                END-IF
            END-IF
    END-EVALUATE
    GOBACK.
END PROGRAM rc_cell.
