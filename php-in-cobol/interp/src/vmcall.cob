>>SOURCE FORMAT IS FREE
*> Calls: pending-call records, frames, builtins and callbacks.

*> vm_builtin_name name-const prog-name refmask: ask a builtin which of its
*> parameters are by reference
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_builtin_name.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 l     BINARY-LONG.
01 nm    PIC X(64).
LINKAGE SECTION.
01 p-const.
   05 k-ty BINARY-LONG.
   05 k-hd BINARY-LONG.
   05 k-iv BINARY-DOUBLE SIGNED.
01 p-name PIC X(64).
01 p-mask BINARY-LONG.
PROCEDURE DIVISION USING p-const p-name p-mask.
    MOVE k-iv TO l
    IF l > 64 MOVE 64 TO l END-IF
    MOVE SPACES TO nm
    IF l > 0 MOVE FUNCTION LOWER-CASE(g-heap(k-hd:l)) TO nm END-IF
    IF nm(1:1) = "\"
        MOVE nm(2:63) TO p-name
    ELSE
        MOVE nm TO p-name
    END-IF
    CALL "vm_refmask" USING p-name p-mask
    GOBACK.
END PROGRAM vm_builtin_name.

IDENTIFICATION DIVISION.
PROGRAM-ID. vm_refmask.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "bicall.cpy".
01 w-prog PIC X(72).
LINKAGE SECTION.
01 p-name PIC X(64).
01 p-mask BINARY-LONG.
PROCEDURE DIVISION USING p-name p-mask.
    MOVE SPACES TO w-prog
    STRING "bi_" DELIMITED BY SIZE p-name DELIMITED BY SPACE INTO w-prog
    MOVE 1 TO BI-MODE
    MOVE 0 TO BI-REFMASK BI-ARGC BI-BASE
    MOVE p-name TO BI-NAME
    CALL w-prog USING BI-CALL
        ON EXCEPTION MOVE 0 TO BI-REFMASK
    END-CALL
    MOVE BI-REFMASK TO p-mask
    GOBACK.
END PROGRAM vm_refmask.

*> vm_resolve callable kind func closure name: kind 0 when not callable,
*> 1 user function (func), 2 builtin (name), 4 native method (func). The
*> $this, scope and static:: of the call are left in g-rthis, g-rscope,
*> g-rstatic; g-rmgl >= 0 when __call / __callStatic takes the name.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_resolve IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 l     BINARY-LONG.
01 i     BINARY-LONG.
01 h     BINARY-LONG.
01 nm    PIC X(64).
01 tn    PIC X(16).
01 msg   PIC X(128).
01 cls   BINARY-LONG.
01 obj   BINARY-LONG.
01 ofs   BINARY-LONG.
01 len   BINARY-LONG.
01 sep   BINARY-LONG.
01 cofs  BINARY-LONG.
01 clen  BINARY-LONG.
01 mm    BINARY-LONG.
01 magic BINARY-LONG.
01 flag  BINARY-LONG.
01 hasthis BINARY-LONG.
01 slot  BINARY-LONG.
01 n     BINARY-LONG.
01 bx    BINARY-LONG.
01 e1.
   05 e1-t BINARY-LONG.
   05 e1-h BINARY-LONG.
   05 e1-i BINARY-DOUBLE SIGNED.
01 e2.
   05 e2-t BINARY-LONG.
   05 e2-h BINARY-LONG.
   05 e2-i BINARY-DOUBLE SIGNED.
01 inv   PIC X(8) VALUE "__invoke".
01 l8    BINARY-LONG VALUE 8.
LINKAGE SECTION.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
01 p-kind BINARY-LONG.
01 p-func BINARY-LONG.
01 p-clos BINARY-LONG.
01 p-name PIC X(64).
PROCEDURE DIVISION USING cell p-kind p-func p-clos p-name.
MAIN.
    MOVE 0 TO p-kind p-func p-clos g-rthis g-rscope g-rstatic g-rmgh
    MOVE -1 TO g-rmgl
    MOVE SPACES TO p-name
    EVALUATE c-t
        WHEN T-CLOSURE
            MOVE c-h TO h
            IF co-func(h) = 0
                *> made by (...) from a builtin or a magic method
                IF a-n(co-bound(h)) = 1
                    MOVE e-val(a-base(co-bound(h))) TO e1
                    MOVE e1-h TO ofs
                    MOVE e1-i TO len
                    PERFORM PLAIN-FUNCTION
                ELSE
                    MOVE co-bound(h) TO e1-h
                    MOVE e1-h TO h
                    PERFORM PAIR-OF
                END-IF
                GOBACK
            END-IF
            MOVE 1 TO p-kind
            MOVE co-func(h) TO p-func
            MOVE h TO p-clos
            MOVE co-this(h) TO g-rthis
            MOVE co-scope(h) TO g-rscope
            MOVE co-stat(h) TO g-rstatic
        WHEN T-STRING
            MOVE c-h TO ofs
            MOVE c-i TO len
            PERFORM FIND-SEP
            IF sep > 0
                MOVE ofs TO cofs
                COMPUTE clen = sep - 1
                COMPUTE ofs = ofs + sep + 1
                COMPUTE len = len - sep - 1
                CALL "cls_named" USING cofs clen cls
                IF cls = 0 GOBACK END-IF
                PERFORM STATIC-METHOD
            ELSE
                PERFORM PLAIN-FUNCTION
            END-IF
        WHEN T-ARRAY
            PERFORM PAIR
        WHEN T-UOBJ
            MOVE c-h TO obj
            MOVE uo-cls(obj) TO cls
            MOVE inv TO g-heap(g-kscr + 48:8)
            COMPUTE ofs = g-kscr + 48
            CALL "cls_meth" USING cls ofs l8 mm
            IF mm = 0
                PERFORM NOT-CALLABLE
            ELSE
                MOVE obj TO g-rthis
                MOVE cls TO g-rstatic
                PERFORM TAKE-METHOD
            END-IF
        WHEN OTHER
            PERFORM NOT-CALLABLE
    END-EVALUATE
    GOBACK.

NOT-CALLABLE.
    CALL "val_typename" USING cell tn
    MOVE SPACES TO msg
    STRING "Value of type " DELIMITED BY SIZE tn DELIMITED BY "\"
        " is not callable\" DELIMITED BY SIZE INTO msg
    CALL "rt_throw" USING "Error\" msg.

*> sep = offset of "::" in the name at off, len (0 none)
FIND-SEP.
    MOVE 0 TO sep
    PERFORM VARYING i FROM 1 BY 1 UNTIL i + 1 >= len OR sep > 0
        IF g-heap(ofs + i:2) = "::"
            MOVE i TO sep
        END-IF
    END-PERFORM.

PLAIN-FUNCTION.
    MOVE len TO l
    IF l > 64 MOVE 64 TO l END-IF
    MOVE SPACES TO nm
    IF l > 0 MOVE FUNCTION LOWER-CASE(g-heap(ofs:l)) TO nm END-IF
    IF nm(1:1) = "\"
        MOVE nm(2:63) TO nm
    END-IF
    PERFORM VARYING i FROM 2 BY 1 UNTIL i > g-nfunc
        IF fn-name(i) = nm
            MOVE 1 TO p-kind
            MOVE i TO p-func
            MOVE nm TO p-name
            EXIT PARAGRAPH
        END-IF
    END-PERFORM
    MOVE 2 TO p-kind
    MOVE nm TO p-name.

*> [object or class name, method name]
PAIR.
    MOVE c-h TO h
    PERFORM PAIR-OF.

PAIR-OF.
    MOVE T-NULL TO e1-t e2-t
    IF a-n(h) = 2
        MOVE 0 TO n
        PERFORM VARYING slot FROM 0 BY 1 UNTIL slot >= a-used(h)
            IF e-kt(a-base(h) + slot) NOT = 0
                ADD 1 TO n
                IF n = 1
                    CALL "val_deref" USING e-val(a-base(h) + slot) e1
                ELSE
                    CALL "val_deref" USING e-val(a-base(h) + slot) e2
                END-IF
            END-IF
        END-PERFORM
    END-IF
    IF e2-t NOT = T-STRING OR (e1-t NOT = T-UOBJ AND e1-t NOT = T-STRING)
        CALL "rt_throw" USING "Error\" "Array callback must have exactly two elements\"
        EXIT PARAGRAPH
    END-IF
    IF e1-t = T-UOBJ
        MOVE e1-h TO obj
        MOVE uo-cls(obj) TO cls
    ELSE
        MOVE e1-i TO clen
        CALL "cls_named" USING e1-h clen cls
        IF cls = 0 EXIT PARAGRAPH END-IF
    END-IF
    MOVE e2-h TO ofs
    MOVE e2-i TO len
    PERFORM FIND-SEP
    IF sep > 0
        MOVE ofs TO cofs
        COMPUTE clen = sep - 1
        COMPUTE ofs = ofs + sep + 1
        COMPUTE len = len - sep - 1
        CALL "cls_named" USING cofs clen cls
        IF cls = 0 EXIT PARAGRAPH END-IF
    END-IF
    IF e1-t = T-UOBJ
        MOVE 1 TO hasthis
        CALL "meth_resolve" USING cls ofs len hasthis mm magic
        IF mm = 0 OR g-halt NOT = 0 EXIT PARAGRAPH END-IF
        MOVE obj TO g-rthis
        MOVE uo-cls(obj) TO g-rstatic
        PERFORM TAKE-METHOD
        IF FUNCTION MOD(FUNCTION INTEGER(mm-flags(mm) / MF-STATIC), 2) = 1
            MOVE 0 TO g-rthis
        END-IF
    ELSE
        PERFORM STATIC-METHOD
    END-IF.

*> cls::name at off, len
STATIC-METHOD.
    MOVE 0 TO hasthis obj
    IF fr-this(g-fp) NOT = 0
        CALL "cls_isa" USING uo-cls(fr-this(g-fp)) cls flag
        IF flag = 1
            MOVE fr-this(g-fp) TO obj
            MOVE 1 TO hasthis
        END-IF
    END-IF
    CALL "meth_resolve" USING cls ofs len hasthis mm magic
    IF mm = 0 OR g-halt NOT = 0 EXIT PARAGRAPH END-IF
    MOVE cls TO g-rstatic
    IF FUNCTION MOD(FUNCTION INTEGER(mm-flags(mm) / MF-STATIC), 2) = 0 OR (magic = 1 AND hasthis = 1)
        IF obj = 0 AND magic = 0
            MOVE SPACES TO msg
            STRING "Non-static method " uc-name(mm-cls(mm))(1:uc-nlen(mm-cls(mm))) "::"
                FUNCTION TRIM(mm-name(mm)) "() cannot be called statically\"
                DELIMITED BY SIZE INTO msg
            CALL "rt_throw" USING "Error\" msg
            EXIT PARAGRAPH
        END-IF
        MOVE obj TO g-rthis
        IF obj NOT = 0 MOVE uo-cls(obj) TO g-rstatic END-IF
    END-IF
    PERFORM TAKE-METHOD.

TAKE-METHOD.
    MOVE mm-cls(mm) TO g-rscope
    EVALUATE TRUE
        WHEN mm-fn(mm) > 0
            MOVE 1 TO p-kind
            MOVE mm-fn(mm) TO p-func
        WHEN mm-fn(mm) < 0
            MOVE 4 TO p-kind
            COMPUTE p-func = 0 - mm-fn(mm)
        WHEN OTHER
            CALL "rt_throw" USING "Error\" "Cannot call abstract method\"
    END-EVALUATE
    MOVE mm-name(mm) TO p-name
    IF magic = 1
        MOVE ofs TO g-rmgh
        MOVE len TO g-rmgl
    END-IF.
END PROGRAM vm_resolve.

*> vm_pending callable: open a pending call for a dynamic callee
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_pending IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 kind  BINARY-LONG.
01 fx    BINARY-LONG.
01 clos  BINARY-LONG.
01 nm    PIC X(64).
01 n     BINARY-LONG.
LINKAGE SECTION.
01 cell.
   05 filler PIC X(16).
PROCEDURE DIVISION USING cell.
    IF g-ncl >= 4999
        CALL "rt_fatal_msg" USING "Call stack too deep\"
        GOBACK
    END-IF
    CALL "vm_resolve" USING cell kind fx clos nm
    ADD 1 TO g-ncl
    MOVE g-ncl TO n
    COMPUTE cl-base(n) = g-sp + 1
    MOVE kind TO cl-kind(n)
    MOVE fx TO cl-func(n)
    MOVE clos TO cl-closure(n)
    MOVE nm TO cl-name(n)
    MOVE 0 TO cl-refmask(n)
    MOVE g-fp TO cl-fp(n)
    MOVE g-line TO cl-line(n)
    MOVE 0 TO cl-argc(n)
    MOVE g-rthis TO cl-this(n)
    MOVE g-rscope TO cl-scope(n)
    MOVE g-rstatic TO cl-static(n)
    MOVE g-rmgh TO cl-mgh(n)
    MOVE g-rmgl TO cl-mgl(n)
    IF kind = 1 AND cl-mgl(n) < 0
        MOVE fn-refmask(fx) TO cl-refmask(n)
    END-IF
    IF kind = 2
        CALL "vm_refmask" USING cl-name(n) cl-refmask(n)
    END-IF
    GOBACK.
END PROGRAM vm_pending.

*> vm_invoke flags: run the newest pending call. Builtins complete here;
*> user functions get a frame and g-pc is moved to their entry.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_invoke IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 n      BINARY-LONG.
01 fx     BINARY-LONG.
01 basev  BINARY-LONG.
01 argc   BINARY-LONG.
01 np     BINARY-LONG.
01 nl     BINARY-LONG.
01 i      BINARY-LONG.
01 j      BINARY-LONG.
01 h      BINARY-LONG.
01 st     BINARY-LONG.
01 clos   BINARY-LONG.
01 bound  BINARY-LONG.
01 slot   BINARY-LONG.
01 v      BINARY-LONG.
01 l      BINARY-LONG.
01 kind   BINARY-LONG.
01 nm     PIC X(64).
01 msg    PIC X(512).
01 ed1    PIC Z(8)9.
01 ed2    PIC Z(8)9.
01 ed3    PIC Z(8)9.
01 word   PIC X(10).
01 gv     PIC X(48).
01 gvl    BINARY-LONG.
01 obj    BINARY-LONG.
01 scope  BINARY-LONG.
01 stat   BINARY-LONG.
01 mgl    BINARY-LONG.
01 mgh    BINARY-LONG.
01 tcls   BINARY-LONG.
01 tnm    PIC X(48).
01 tnl    BINARY-LONG.
01 flag   BINARY-LONG.
01 fname  PIC X(128).
01 flen   BINARY-LONG.
01 zero-n BINARY-LONG VALUE 0.
01 cn     PIC X(48).
01 cnl    BINARY-LONG.
01 kc     BINARY-LONG.
LOCAL-STORAGE SECTION.
01 mine   BINARY-LONG.   *> this activation's call entry (vm_invoke recurses)
LINKAGE SECTION.
01 p-flags BINARY-LONG.
PROCEDURE DIVISION USING p-flags.
    IF g-ncl <= 0 GOBACK END-IF
    MOVE g-ncl TO n
    MOVE cl-kind(n) TO kind
    MOVE cl-base(n) TO basev
    COMPUTE argc = g-sp - basev + 1
    IF kind = 2
        *> the builtin's entry stays on the call stack while it runs, so
        *> that a stack trace can show it
        MOVE argc TO cl-argc(n)
        MOVE cl-name(n) TO nm
        MOVE n TO mine
        CALL "vm_builtin" USING basev argc nm
        IF g-ncl = mine SUBTRACT 1 FROM g-ncl END-IF
        GOBACK
    END-IF
    SUBTRACT 1 FROM g-ncl
    MOVE cl-func(n) TO fx
    MOVE cl-closure(n) TO clos
    MOVE cl-this(n) TO obj
    MOVE cl-scope(n) TO scope
    MOVE cl-static(n) TO stat
    MOVE cl-mgl(n) TO mgl
    MOVE cl-mgh(n) TO mgh
    IF mgl >= 0
        PERFORM PACK-MAGIC
    END-IF
    IF kind = 3
        *> no constructor: the arguments are dropped
        MOVE basev TO g-sp
        MOVE T-NULL TO sk-t(g-sp)
        MOVE 0 TO sk-h(g-sp) sk-i(g-sp)
        GOBACK
    END-IF
    IF kind = 4
        IF obj = 0 AND clos = 0
            MOVE stat TO clos
        END-IF
        CALL "vm_native" USING BY CONTENT fx obj basev argc clos
        GOBACK
    END-IF
    IF kind NOT = 1
        MOVE basev TO g-sp
        GOBACK
    END-IF
    MOVE fn-nparams(fx) TO np
    MOVE fn-nlocals(fx) TO nl
    IF argc < fn-nreq(fx)
        PERFORM TOO-FEW
        MOVE basev TO g-sp
        GOBACK
    END-IF
    IF g-fp >= 9999
        CALL "rt_fatal_msg" USING "Allowed memory size exhausted (call depth)\"
        GOBACK
    END-IF
    IF basev + nl + argc + 1000 > 1000000
        CALL "rt_fatal_msg" USING "Allowed memory size exhausted (stack)\"
        GOBACK
    END-IF
    ADD 1 TO g-fp
    MOVE fx TO fr-func(g-fp)
    MOVE g-pc TO fr-retpc(g-fp)
    MOVE basev TO fr-base(g-fp)
    MOVE argc TO fr-argc(g-fp)
    MOVE 0 TO fr-extra(g-fp) fr-dyn(g-fp)
    MOVE g-line TO fr-line(g-fp)
    MOVE p-flags TO fr-flags(g-fp)
    MOVE clos TO fr-closure(g-fp)
    MOVE nl TO fr-nl(g-fp)
    MOVE obj TO fr-this(g-fp)
    MOVE scope TO fr-class(g-fp)
    MOVE stat TO fr-static(g-fp)
    MOVE 0 TO fr-gen(g-fp)
    IF fn-variad(fx) = 1
        *> the last parameter collects the remaining arguments
        CALL "arr_alloc" USING h
        PERFORM VARYING i FROM np BY 1 UNTIL i > argc
            COMPUTE j = basev + i - 1
            CALL "arr_append" USING h g-stk(j) st
        END-PERFORM
        COMPUTE j = basev + np - 1
        MOVE T-ARRAY TO sk-t(j)
        MOVE h TO sk-h(j)
        MOVE 0 TO sk-i(j)
        COMPUTE i = np + 1
        IF argc + 1 < np
            COMPUTE i = argc + 1
            PERFORM UNTIL i >= np
                COMPUTE j = basev + i - 1
                MOVE T-UNDEF TO sk-t(j)
                MOVE 0 TO sk-h(j) sk-i(j)
                ADD 1 TO i
            END-PERFORM
            COMPUTE i = np + 1
        END-IF
    ELSE
        IF argc > np
            CALL "arr_alloc" USING h
            COMPUTE i = np + 1
            PERFORM VARYING i FROM i BY 1 UNTIL i > argc
                COMPUTE j = basev + i - 1
                CALL "arr_append" USING h g-stk(j) st
            END-PERFORM
            MOVE h TO fr-extra(g-fp)
            COMPUTE i = np + 1
        ELSE
            COMPUTE i = argc + 1
        END-IF
    END-IF
    PERFORM VARYING i FROM i BY 1 UNTIL i > nl
        COMPUTE j = basev + i - 1
        MOVE T-UNDEF TO sk-t(j)
        MOVE 0 TO sk-h(j) sk-i(j)
    END-PERFORM
    IF clos NOT = 0
        PERFORM BIND-CLOSURE
    END-IF
    IF fn-this(fx) > 0 AND obj NOT = 0
        COMPUTE j = basev + fn-this(fx) - 1
        MOVE T-UOBJ TO sk-t(j)
        MOVE obj TO sk-h(j)
        MOVE 0 TO sk-i(j)
    END-IF
    *> a scalar passed to a class-typed parameter is a TypeError (the frame
    *> is already pushed, so the trace shows this function)
    PERFORM VARYING j FROM 1 BY 1 UNTIL j > np OR g-halt NOT = 0
        COMPUTE v = fn-vars(fx) + j - 1
        IF vn-tc(v) > 0 AND (fn-variad(fx) = 0 OR j < np)
            COMPUTE slot = basev + j - 1
            PERFORM TYPE-CHECK
        END-IF
    END-PERFORM
    IF g-halt NOT = 0
        GOBACK
    END-IF
    COMPUTE g-sp = basev + nl - 1
    MOVE fn-entry(fx) TO g-pc
    GOBACK.

TYPE-CHECK.
    MOVE SPACES TO gv
    MOVE 0 TO flag
    *> only a plain class or interface name is checked
    MOVE kn-i(vn-tc(v)) TO tnl
    CALL "cls_findk" USING kn-h(vn-tc(v)) tnl tcls
    IF tcls = 0 EXIT PARAGRAPH END-IF
    EVALUATE sk-t(slot)
        WHEN T-INT MOVE "int" TO gv
        WHEN T-FLOAT MOVE "float" TO gv
        WHEN T-STRING MOVE "string" TO gv
        WHEN T-TRUE MOVE "bool" TO gv
        WHEN T-FALSE MOVE "bool" TO gv
        WHEN T-ARRAY MOVE "array" TO gv
        WHEN T-UOBJ
            *> an object for a class-typed parameter: it must be an instance
            CALL "cls_isa" USING uo-cls(sk-h(slot)) tcls flag
            IF flag = 0
                CALL "obj_class_name" USING sk-h(slot) gv gvl
            END-IF
    END-EVALUATE
    IF gv = SPACES EXIT PARAGRAPH END-IF
    CALL "fn_display" USING fx scope obj fname flen
    MOVE j TO ed1
    MOVE g-line TO ed3
    MOVE SPACES TO msg
    MOVE 1 TO l
    STRING fname(1:flen) "(): Argument #" FUNCTION TRIM(ed1) " ($"
        g-heap(vn-off(v):vn-len(v)) ") must be of type "
        g-heap(kn-h(vn-tc(v)):kn-i(vn-tc(v))) ", " DELIMITED BY SIZE
        gv DELIMITED BY SPACE
        " given" DELIMITED BY SIZE INTO msg WITH POINTER l
    IF p-flags NOT = 1
        STRING ", called in " g-filepath(1:g-filelen) " on line " FUNCTION TRIM(ed3)
            DELIMITED BY SIZE INTO msg WITH POINTER l
    END-IF
    STRING "\" DELIMITED BY SIZE INTO msg WITH POINTER l
    MOVE fn-line(fx) TO g-line
    CALL "rt_throw" USING "TypeError\" msg.

*> __call / __callStatic get the called name and the arguments as an array
PACK-MAGIC.
    CALL "arr_alloc" USING h
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > argc
        COMPUTE j = basev + i - 1
        CALL "arr_append" USING h g-stk(j) st
    END-PERFORM
    MOVE T-STRING TO sk-t(basev)
    MOVE mgh TO sk-h(basev)
    MOVE mgl TO sk-i(basev)
    MOVE T-ARRAY TO sk-t(basev + 1)
    MOVE h TO sk-h(basev + 1)
    MOVE 0 TO sk-i(basev + 1)
    COMPUTE g-sp = basev + 1
    MOVE 2 TO argc.

BIND-CLOSURE.
    MOVE co-bound(clos) TO bound
    IF bound = 0 EXIT PARAGRAPH END-IF
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(bound)
        COMPUTE slot = a-base(bound) + i
        IF e-kt(slot) = 2
            MOVE e-ki(slot) TO l
            PERFORM VARYING j FROM 1 BY 1 UNTIL j > nl
                COMPUTE v = fn-vars(fx) + j - 1
                IF vn-len(v) = l
                    IF g-heap(vn-off(v):l) = g-heap(e-kh(slot):l)
                        COMPUTE v = basev + j - 1
                        *> a parameter keeps the value that was passed
                        IF j > np
                            MOVE e-val(slot) TO g-stk(v)
                            IF sk-t(v) = T-ARRAY
                                CALL "arr_share" USING g-stk(v)
                            END-IF
                        END-IF
                        EXIT PERFORM
                    END-IF
                END-IF
            END-PERFORM
        END-IF
    END-PERFORM.

TOO-FEW.
    MOVE argc TO ed1
    MOVE fn-nreq(fx) TO ed2
    MOVE g-line TO ed3
    IF fn-nreq(fx) = fn-nparams(fx) AND fn-variad(fx) = 0
        MOVE "exactly" TO word
    ELSE
        MOVE "at least" TO word
    END-IF
    MOVE SPACES TO msg
    CALL "fn_display" USING fx scope obj fname flen
    IF p-flags = 1
        *> called from a builtin (vm_call): PHP gives no call site
        STRING "Too few arguments to function " DELIMITED BY SIZE
            fname(1:flen) DELIMITED BY SIZE
            "(), " FUNCTION TRIM(ed1) " passed and " DELIMITED BY SIZE
            FUNCTION TRIM(word) DELIMITED BY SIZE
            " " FUNCTION TRIM(ed2) " expected\" DELIMITED BY SIZE INTO msg
    ELSE
        STRING "Too few arguments to function " DELIMITED BY SIZE
            fname(1:flen) DELIMITED BY SIZE
            "(), " FUNCTION TRIM(ed1) " passed in " g-filepath(1:g-filelen)
            " on line " FUNCTION TRIM(ed3) " and " DELIMITED BY SIZE
            FUNCTION TRIM(word) DELIMITED BY SIZE
            " " FUNCTION TRIM(ed2) " expected\" DELIMITED BY SIZE INTO msg
    END-IF
    MOVE fn-line(fx) TO g-line
    CALL "rt_throw" USING "ArgumentCountError\" msg.
END PROGRAM vm_invoke.

*> vm_builtin base argc name: run bi_<name> on the arguments; leave the
*> result at base and make it the top of stack
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_builtin IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "bicall.cpy".
01 w-prog PIC X(72).
01 msg    PIC X(128).
01 miss   BINARY-LONG.
01 my-base BINARY-LONG.
LINKAGE SECTION.
01 p-base BINARY-LONG.
01 p-argc BINARY-LONG.
01 p-name PIC X(64).
PROCEDURE DIVISION USING p-base p-argc p-name.
    *> the caller may pass its own storage, which a callback overwrites
    MOVE p-base TO my-base
    MOVE SPACES TO w-prog
    STRING "bi_" DELIMITED BY SIZE p-name DELIMITED BY SPACE INTO w-prog
    MOVE 0 TO BI-MODE BI-REFMASK miss
    MOVE p-argc TO BI-ARGC
    MOVE p-base TO BI-BASE
    MOVE p-name TO BI-NAME
    MOVE T-NULL TO R-T
    MOVE 0 TO R-H R-I
    CALL w-prog USING BI-CALL
        ON EXCEPTION MOVE 1 TO miss
    END-CALL
    IF miss = 1
        DISPLAY "UNSUPPORTED: function " FUNCTION TRIM(p-name) UPON SYSERR
        MOVE SPACES TO msg
        STRING "Call to undefined function " DELIMITED BY SIZE
            p-name DELIMITED BY SPACE "()\" DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "Error\" msg
    END-IF
    MOVE BI-BASE TO my-base
    MOVE BI-RESULT TO g-stk(my-base)
    MOVE my-base TO g-sp
    GOBACK.
END PROGRAM vm_builtin.

*> vm_call callable argc args result: call a callback from a builtin.
*> args is a table of argc value cells (copied onto the stack).
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_call IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
LOCAL-STORAGE SECTION.
01 i      BINARY-LONG.
01 kind   BINARY-LONG.
01 save-line BINARY-LONG.
01 bn     BINARY-LONG.
01 bk     BINARY-LONG.
01 bf     BINARY-LONG.
LINKAGE SECTION.
01 p-callable.
   05 filler PIC X(16).
01 p-argc BINARY-LONG.
01 p-args.
   05 p-arg OCCURS 16 TIMES.
      10 filler PIC X(16).
01 p-result.
   05 r-t BINARY-LONG.
   05 r-h BINARY-LONG.
   05 r-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-callable p-argc p-args p-result.
    MOVE T-NULL TO r-t
    MOVE 0 TO r-h r-i
    IF g-halt NOT = 0 GOBACK END-IF
    MOVE g-line TO save-line
    CALL "vm_pending" USING p-callable
    IF g-halt NOT = 0 GOBACK END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > p-argc
        ADD 1 TO g-sp
        *> a reference argument reaches a by-value parameter as its value;
        *> a by-reference parameter (or one past bit 31) keeps the reference
        MOVE 1 TO bf
        IF i <= 31
            COMPUTE bn = 2 ** (i - 1)
            DIVIDE cl-refmask(g-ncl) BY bn GIVING bk
            DIVIDE bk BY 2 GIVING bk REMAINDER bf
        END-IF
        IF bf = 1
            MOVE p-arg(i) TO g-stk(g-sp)
        ELSE
            CALL "val_deref" USING p-arg(i) g-stk(g-sp)
        END-IF
        CALL "arr_share" USING g-stk(g-sp)
    END-PERFORM
    MOVE cl-kind(g-ncl) TO kind
    CALL "vm_invoke" USING one-n
    IF kind = 1 AND g-halt = 0
        ADD 1 TO g-vmdepth
        CALL "vm_run"
        SUBTRACT 1 FROM g-vmdepth
    END-IF
    IF g-halt = 0
        MOVE g-stk(g-sp) TO p-result
        SUBTRACT 1 FROM g-sp
    END-IF
    MOVE save-line TO g-line
    GOBACK.
END PROGRAM vm_call.

*> vm_send_spread: replace the array on top with its elements
*> va = argument number of the first element; vb = 0: by value.
*> vb >= 1000: the top is a T-REF to the array (spread of a variable into a
*> function with by-reference parameters); vb - 1000 = variadic parameter
*> number (0 if none). By-reference positions get their elements boxed.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_send_spread.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 h    BINARY-LONG.
01 i    BINARY-LONG.
01 slot BINARY-LONG.
01 bx   BINARY-LONG.
01 pz   BINARY-LONG.
01 q    BINARY-LONG.
01 n    BINARY-LONG.
01 k    BINARY-LONG.
01 flag BINARY-LONG.
LINKAGE SECTION.
01 p-va BINARY-LONG.
01 p-vb BINARY-LONG.
PROCEDURE DIVISION USING p-va p-vb.
    IF p-vb >= 1000
        PERFORM SEND-SPREAD-REF
        GOBACK
    END-IF
    IF sk-t(g-sp) NOT = T-ARRAY
        CALL "rt_throw" USING "Error\" "Only arrays and Traversables can be unpacked\"
        GOBACK
    END-IF
    MOVE sk-h(g-sp) TO h
    SUBTRACT 1 FROM g-sp
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            ADD 1 TO g-sp
            CALL "val_deref" USING e-val(slot) g-stk(g-sp)
            CALL "arr_share" USING g-stk(g-sp)
        END-IF
    END-PERFORM
    GOBACK.

*> the top is a T-REF to the array: separate it, then push its elements,
*> boxing each element whose parameter is by reference
SEND-SPREAD-REF.
    MOVE sk-h(g-sp) TO bx
    SUBTRACT 1 FROM g-sp
    IF bx-t(bx) NOT = T-ARRAY
        CALL "rt_throw" USING "Error\" "Only arrays and Traversables can be unpacked\"
        GOBACK
    END-IF
    CALL "arr_sep" USING g-box(bx)
    MOVE bx-h(bx) TO h
    MOVE p-va TO pz
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            MOVE pz TO q
            IF p-vb - 1000 > 0 AND q > p-vb - 1000
                COMPUTE q = p-vb - 1000
            END-IF
            MOVE 0 TO flag
            IF q >= 1 AND q <= 31
                COMPUTE n = 2 ** (q - 1)
                DIVIDE cl-refmask(g-ncl) BY n GIVING k
                DIVIDE k BY 2 GIVING k REMAINDER flag
            END-IF
            ADD 1 TO g-sp
            IF flag = 1
                CALL "vm_box" USING e-val(slot)
                MOVE e-val(slot) TO g-stk(g-sp)
            ELSE
                CALL "val_deref" USING e-val(slot) g-stk(g-sp)
                CALL "arr_share" USING g-stk(g-sp)
            END-IF
            ADD 1 TO pz
        END-IF
    END-PERFORM.
END PROGRAM vm_send_spread.

*> fn_display func scope this name len: the name PHP gives a function in
*> messages and traces: C::m for a method (ArgumentCountError), C->m handled
*> by exc_trace
IDENTIFICATION DIVISION.
PROGRAM-ID. fn_display.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 cno BINARY-LONG.
01 p BINARY-LONG.
LINKAGE SECTION.
01 p-fx    BINARY-LONG.
01 p-scope BINARY-LONG.
01 p-this  BINARY-LONG.
01 p-name  PIC X(128).
01 p-len   BINARY-LONG.
PROCEDURE DIVISION USING p-fx p-scope p-this p-name p-len.
    MOVE SPACES TO p-name
    MOVE 1 TO p
    MOVE p-scope TO cno
    IF cno NOT = 0
        IF fn-cls(p-fx) NOT = 0 AND uc-kind(fn-cls(p-fx)) NOT = CK-TRAIT
            MOVE fn-cls(p-fx) TO cno
        END-IF
        STRING uc-name(cno)(1:uc-nlen(cno)) "::" DELIMITED BY SIZE INTO p-name WITH POINTER p
    END-IF
    STRING fn-orig(p-fx) DELIMITED BY SPACE INTO p-name WITH POINTER p
    COMPUTE p-len = p - 1
    GOBACK.
END PROGRAM fn_display.

*> vm_push kind func this scope static: a new pending call whose arguments
*> start above the current stack top
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_push.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 n BINARY-LONG.
LINKAGE SECTION.
01 p-kind   BINARY-LONG.
01 p-func   BINARY-LONG.
01 p-this   BINARY-LONG.
01 p-scope  BINARY-LONG.
01 p-static BINARY-LONG.
PROCEDURE DIVISION USING p-kind p-func p-this p-scope p-static.
    IF g-ncl >= 4999
        CALL "rt_fatal_msg" USING "Call stack too deep\"
        GOBACK
    END-IF
    ADD 1 TO g-ncl
    MOVE g-ncl TO n
    COMPUTE cl-base(n) = g-sp + 1
    MOVE p-kind TO cl-kind(n)
    MOVE p-func TO cl-func(n)
    MOVE p-this TO cl-this(n)
    MOVE p-scope TO cl-scope(n)
    MOVE p-static TO cl-static(n)
    MOVE -1 TO cl-mgl(n)
    MOVE 0 TO cl-mgh(n) cl-closure(n) cl-refmask(n) cl-argc(n)
    MOVE g-fp TO cl-fp(n)
    MOVE g-line TO cl-line(n)
    MOVE SPACES TO cl-name(n)
    IF p-kind = 1
        MOVE fn-refmask(p-func) TO cl-refmask(n)
    END-IF
    GOBACK.
END PROGRAM vm_push.
