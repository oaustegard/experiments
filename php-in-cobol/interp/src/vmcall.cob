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

*> vm_resolve callable kind func closure name: kind 0 when not callable
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_resolve.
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
    MOVE 0 TO p-kind p-func p-clos
    MOVE SPACES TO p-name
    EVALUATE c-t
        WHEN T-CLOSURE
            MOVE c-h TO h
            MOVE 1 TO p-kind
            MOVE co-func(h) TO p-func
            MOVE h TO p-clos
        WHEN T-STRING
            MOVE c-i TO l
            IF l > 64 MOVE 64 TO l END-IF
            MOVE SPACES TO nm
            IF l > 0 MOVE FUNCTION LOWER-CASE(g-heap(c-h:l)) TO nm END-IF
            IF nm(1:1) = "\"
                MOVE nm(2:63) TO nm
            END-IF
            PERFORM VARYING i FROM 2 BY 1 UNTIL i > g-nfunc
                IF fn-name(i) = nm
                    MOVE 1 TO p-kind
                    MOVE i TO p-func
                    MOVE nm TO p-name
                    GOBACK
                END-IF
            END-PERFORM
            MOVE 2 TO p-kind
            MOVE nm TO p-name
        WHEN OTHER
            CALL "val_typename" USING cell tn
            MOVE SPACES TO msg
            STRING "Value of type " DELIMITED BY SIZE tn DELIMITED BY "\"
                " is not callable\" DELIMITED BY SIZE INTO msg
            CALL "rt_throw" USING "Error\" msg
    END-EVALUATE
    GOBACK.
END PROGRAM vm_resolve.

*> vm_pending callable: open a pending call for a dynamic callee
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_pending.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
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
    IF kind = 1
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
01 gv     PIC X(8).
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
    IF kind NOT = 1
        MOVE basev TO g-sp
        GOBACK
    END-IF
    MOVE cl-func(n) TO fx
    MOVE cl-closure(n) TO clos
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
    EVALUATE sk-t(slot)
        WHEN T-INT MOVE "int" TO gv
        WHEN T-FLOAT MOVE "float" TO gv
        WHEN T-STRING MOVE "string" TO gv
        WHEN T-TRUE MOVE "bool" TO gv
        WHEN T-FALSE MOVE "bool" TO gv
        WHEN T-ARRAY MOVE "array" TO gv
    END-EVALUATE
    IF gv = SPACES EXIT PARAGRAPH END-IF
    MOVE j TO ed1
    MOVE SPACES TO msg
    STRING FUNCTION TRIM(fn-orig(fx)) DELIMITED BY SIZE
        "(): Argument #" DELIMITED BY SIZE
        FUNCTION TRIM(ed1) DELIMITED BY SIZE
        " ($" DELIMITED BY SIZE
        g-heap(vn-off(v):vn-len(v)) DELIMITED BY SIZE
        ") must be of type " DELIMITED BY SIZE
        g-heap(kn-h(vn-tc(v)):kn-i(vn-tc(v))) DELIMITED BY SIZE
        ", " DELIMITED BY SIZE
        FUNCTION TRIM(gv) DELIMITED BY SIZE
        " given\" DELIMITED BY SIZE INTO msg
    MOVE fn-line(fx) TO g-line
    CALL "rt_throw" USING "TypeError\" msg.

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
    IF p-flags = 1
        *> called from a builtin (vm_call): PHP gives no call site
        STRING "Too few arguments to function " DELIMITED BY SIZE
            fn-orig(fx) DELIMITED BY SPACE
            "(), " FUNCTION TRIM(ed1) " passed and " DELIMITED BY SIZE
            FUNCTION TRIM(word) DELIMITED BY SIZE
            " " FUNCTION TRIM(ed2) " expected\" DELIMITED BY SIZE INTO msg
    ELSE
        STRING "Too few arguments to function " DELIMITED BY SIZE
            fn-orig(fx) DELIMITED BY SPACE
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

*> vm_new_exc class argc: new Exception(message, code, previous)
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_new_exc.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 base-v BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 l      BINARY-LONG VALUE 0.
01 code-v BINARY-DOUBLE SIGNED.
01 mcell.
   05 m-t BINARY-LONG.
   05 m-h BINARY-LONG.
   05 m-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-cls  BINARY-LONG.
01 p-argc BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-argc.
    COMPUTE base-v = g-sp - p-argc + 1
    MOVE T-STRING TO m-t
    MOVE 1 TO m-h
    MOVE 0 TO m-i code-v
    IF p-argc >= 1
        CALL "val_str" USING g-stk(base-v) mcell
    END-IF
    IF p-argc >= 2
        COMPUTE i = base-v + 1
        CALL "val_int" USING g-stk(i) code-v
    END-IF
    IF g-halt NOT = 0 GOBACK END-IF
    CALL "exc_new" USING p-cls mcell code-v h
    IF p-argc >= 3
        COMPUTE i = base-v + 2
        IF sk-t(i) = T-OBJECT MOVE sk-h(i) TO x-prev(h) END-IF
    END-IF
    MOVE base-v TO g-sp
    MOVE T-OBJECT TO sk-t(g-sp)
    MOVE h TO sk-h(g-sp)
    MOVE 0 TO sk-i(g-sp)
    GOBACK.
END PROGRAM vm_new_exc.

*> vm_method name-const argc: call a method on the object below the arguments
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_method.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 base-v BINARY-LONG.
01 bx     BINARY-LONG.
01 h      BINARY-LONG.
01 ok     BINARY-LONG.
01 l      BINARY-LONG.
01 nm     PIC X(48).
01 tn     PIC X(16).
01 msg    PIC X(160).
01 res    PIC X(16).
01 mfx    BINARY-LONG.
01 lnm    PIC X(48).
01 zero-v BINARY-LONG VALUE 0.
LINKAGE SECTION.
01 p-name BINARY-LONG.
01 p-argc BINARY-LONG.
PROCEDURE DIVISION USING p-name p-argc.
    COMPUTE base-v = g-sp - p-argc
    IF sk-t(base-v) = T-REF
        MOVE sk-h(base-v) TO bx
        MOVE g-box(bx) TO g-stk(base-v)
    END-IF
    MOVE SPACES TO nm
    MOVE FUNCTION MIN(kn-i(p-name), 48) TO l
    IF l > 0 MOVE g-heap(kn-h(p-name):l) TO nm(1:l) END-IF
    IF sk-t(base-v) = T-UOBJ
        PERFORM UOBJ-METHOD
        GOBACK
    END-IF
    IF sk-t(base-v) NOT = T-OBJECT
        CALL "val_typename" USING g-stk(base-v) tn
        MOVE SPACES TO msg
        STRING "Call to a member function " DELIMITED BY SIZE
            nm DELIMITED BY SPACE "() on " DELIMITED BY SIZE
            tn DELIMITED BY "\" "\" DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "Error\" msg
        GOBACK
    END-IF
    MOVE sk-h(base-v) TO h
    CALL "exc_method" USING h nm res ok
    IF ok = 0
        CALL "unsupported" USING "exception method\"
        GOBACK
    END-IF
    MOVE base-v TO g-sp
    MOVE res TO g-stk(g-sp)
    GOBACK.

*> $obj->name(args) on a user class object: the object is the cell just below
*> the arguments (base-v), and it becomes $this, the method's first parameter.
*> The pending call starts at base-v and vm_invoke enters the method.
UOBJ-METHOD.
    MOVE FUNCTION LOWER-CASE(nm) TO lnm
    MOVE sk-h(base-v) TO h
    CALL "meth_find" USING uo-cls(h) lnm mfx
    IF mfx = 0
        MOVE SPACES TO msg
        STRING "Call to undefined method " DELIMITED BY SIZE
            uc-name(uo-cls(h)) DELIMITED BY SPACE "::" DELIMITED BY SIZE
            nm DELIMITED BY SPACE "()" DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "Error\" msg
        GOBACK
    END-IF
    IF fn-refmask(mfx) NOT = 0
        CALL "unsupported" USING "a method with by-reference parameters\"
        GOBACK
    END-IF
    IF g-ncl >= 4999
        CALL "rt_fatal_msg" USING "Call stack too deep\"
        GOBACK
    END-IF
    ADD 1 TO g-ncl
    MOVE g-ncl TO bx
    COMPUTE cl-base(bx) = base-v
    MOVE 1 TO cl-kind(bx)
    MOVE mfx TO cl-func(bx)
    MOVE 0 TO cl-closure(bx) cl-refmask(bx) cl-argc(bx)
    MOVE g-fp TO cl-fp(bx)
    MOVE g-line TO cl-line(bx)
    MOVE nm TO cl-name(bx)
    CALL "vm_invoke" USING zero-v.
END PROGRAM vm_method.
