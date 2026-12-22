>>SOURCE FORMAT IS FREE
*> Generators. A function containing yield starts with OP-GENSTART (after its
*> parameters are bound): the frame is saved and the call returns a Generator
*> object whose uo-ts is the gn record. A saved generator holds the frame's
*> slice of g-stk (locals, then the evaluation stack with foreach iterators),
*> its pending calls (cl-base relative to the frame) and its try handlers
*> (hn-sp and hn-ncl relative), in a block of g-gpool. Resuming pushes a frame
*> on top of the stack, copies the state back and runs vm_run recursively;
*> yield or return leaves that vm_run.

*> gen_block gn size: make gn's block hold size bytes. Blocks are 2**class
*> bytes; a freed block keeps the offset of the next free one at its start.
IDENTIFICATION DIVISION.
PROGRAM-ID. gen_block.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 cls  BINARY-LONG.
01 cap  BINARY-LONG.
01 nxt  BINARY-LONG.
LINKAGE SECTION.
01 p-gn   BINARY-LONG.
01 p-size BINARY-LONG.
PROCEDURE DIVISION USING p-gn p-size.
    MOVE 6 TO cls
    MOVE 64 TO cap
    PERFORM UNTIL cap >= p-size
        MULTIPLY 2 BY cap
        ADD 1 TO cls
    END-PERFORM
    IF gn-off(p-gn) NOT = 0
        IF gn-class(p-gn) >= cls GOBACK END-IF
        CALL "gen_free" USING p-gn
    END-IF
    IF cls <= 24 AND g-gfree(cls) NOT = 0
        MOVE g-gfree(cls) TO gn-off(p-gn)
        MOVE FUNCTION NUMVAL(g-gpool(g-gfree(cls):10)) TO nxt
        MOVE nxt TO g-gfree(cls)
    ELSE
        IF cls > 24 OR g-gtop + cap > LENGTH OF g-gpool
            CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
            GOBACK
        END-IF
        COMPUTE gn-off(p-gn) = g-gtop + 1
        ADD cap TO g-gtop
    END-IF
    MOVE cls TO gn-class(p-gn)
    GOBACK.
END PROGRAM gen_block.

*> gen_free gn: give the saved block back
IDENTIFICATION DIVISION.
PROGRAM-ID. gen_free.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 cls  BINARY-LONG.
01 ed   PIC 9(10).
LINKAGE SECTION.
01 p-gn BINARY-LONG.
PROCEDURE DIVISION USING p-gn.
    IF gn-off(p-gn) = 0 GOBACK END-IF
    MOVE gn-class(p-gn) TO cls
    MOVE g-gfree(cls) TO ed
    MOVE ed TO g-gpool(gn-off(p-gn):10)
    MOVE gn-off(p-gn) TO g-gfree(cls)
    MOVE 0 TO gn-off(p-gn)
    GOBACK.
END PROGRAM gen_free.

*> gen_save gn: move the top frame's state (locals and stack, pending calls,
*> handlers) into gn's block and drop them. g-sp is left below the frame.
IDENTIFICATION DIVISION.
PROGRAM-ID. gen_save.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 base-v BINARY-LONG.
01 ncell  BINARY-LONG.
01 ncall  BINARY-LONG.
01 nhnd   BINARY-LONG.
01 ncl0   BINARY-LONG.
01 size-v BINARY-LONG.
01 p      BINARY-LONG.
01 i      BINARY-LONG.
01 j      BINARY-LONG.
01 l      BINARY-LONG.
LINKAGE SECTION.
01 p-gn BINARY-LONG.
PROCEDURE DIVISION USING p-gn.
    MOVE fr-base(g-fp) TO base-v
    COMPUTE ncell = g-sp - base-v + 1
    MOVE 0 TO ncall nhnd
    MOVE g-ncl TO i
    PERFORM UNTIL i = 0
        IF cl-fp(i) < g-fp EXIT PERFORM END-IF
        ADD 1 TO ncall
        SUBTRACT 1 FROM i
    END-PERFORM
    COMPUTE ncl0 = g-ncl - ncall
    MOVE g-nhnd TO i
    PERFORM UNTIL i = 0
        IF hn-fp(i) < g-fp EXIT PERFORM END-IF
        ADD 1 TO nhnd
        SUBTRACT 1 FROM i
    END-PERFORM
    COMPUTE size-v = ncell * 16 + ncall * LENGTH OF g-call(1)
        + nhnd * LENGTH OF g-hnd(1)
    CALL "gen_block" USING p-gn size-v
    IF g-halt NOT = 0 GOBACK END-IF
    MOVE gn-off(p-gn) TO p
    COMPUTE l = ncell * 16
    IF l > 0
        MOVE g-stack(((base-v - 1) * 16) + 1:l) TO g-gpool(p:l)
        ADD l TO p
    END-IF
    MOVE LENGTH OF g-call(1) TO l
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > ncall
        COMPUTE j = ncl0 + i
        SUBTRACT base-v FROM cl-base(j)
        MOVE g-call(j) TO g-gpool(p:l)
        ADD l TO p
    END-PERFORM
    MOVE LENGTH OF g-hnd(1) TO l
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > nhnd
        COMPUTE j = g-nhnd - nhnd + i
        SUBTRACT base-v FROM hn-sp(j)
        SUBTRACT ncl0 FROM hn-ncl(j)
        MOVE g-hnd(j) TO g-gpool(p:l)
        ADD l TO p
    END-PERFORM
    MOVE ncell TO gn-ncell(p-gn)
    MOVE ncall TO gn-ncall(p-gn)
    MOVE nhnd TO gn-nhnd(p-gn)
    SUBTRACT ncall FROM g-ncl
    SUBTRACT nhnd FROM g-nhnd
    COMPUTE g-sp = base-v - 1
    GOBACK.
END PROGRAM gen_save.

*> gen_load gn: the reverse of gen_save into the frame just pushed (g-fp)
IDENTIFICATION DIVISION.
PROGRAM-ID. gen_load.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 base-v BINARY-LONG.
01 ncl0   BINARY-LONG.
01 p      BINARY-LONG.
01 i      BINARY-LONG.
01 j      BINARY-LONG.
01 l      BINARY-LONG.
LINKAGE SECTION.
01 p-gn BINARY-LONG.
PROCEDURE DIVISION USING p-gn.
    MOVE fr-base(g-fp) TO base-v
    MOVE g-ncl TO ncl0
    MOVE gn-off(p-gn) TO p
    COMPUTE l = gn-ncell(p-gn) * 16
    IF l > 0
        MOVE g-gpool(p:l) TO g-stack(((base-v - 1) * 16) + 1:l)
        ADD l TO p
    END-IF
    COMPUTE g-sp = base-v + gn-ncell(p-gn) - 1
    MOVE LENGTH OF g-call(1) TO l
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > gn-ncall(p-gn)
        ADD 1 TO g-ncl
        MOVE g-gpool(p:l) TO g-call(g-ncl)
        ADD l TO p
        ADD base-v TO cl-base(g-ncl)
        MOVE g-fp TO cl-fp(g-ncl)
    END-PERFORM
    MOVE LENGTH OF g-hnd(1) TO l
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > gn-nhnd(p-gn)
        ADD 1 TO g-nhnd
        MOVE g-gpool(p:l) TO g-hnd(g-nhnd)
        ADD l TO p
        ADD base-v TO hn-sp(g-nhnd)
        ADD ncl0 TO hn-ncl(g-nhnd)
        MOVE g-fp TO hn-fp(g-nhnd)
        COMPUTE hn-depth(g-nhnd) = g-vmdepth + 1
    END-PERFORM
    GOBACK.
END PROGRAM gen_load.

*> gen_create: the frame at OP-GENSTART becomes a suspended generator; the
*> Generator object is pushed, for the RET that follows
IDENTIFICATION DIVISION.
PROGRAM-ID. gen_create IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 gn  BINARY-LONG.
01 h   BINARY-LONG.
01 cls BINARY-LONG.
01 sp0 BINARY-LONG.
PROCEDURE DIVISION.
    IF g-ngen >= 30000
        CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
        GOBACK
    END-IF
    ADD 1 TO g-ngen
    MOVE g-ngen TO gn
    INITIALIZE g-gn(gn)
    MOVE GS-CREATED TO gn-state(gn)
    MOVE fr-func(g-fp) TO gn-func(gn)
    MOVE g-pc TO gn-pc(gn)
    MOVE fr-nl(g-fp) TO gn-nl(gn)
    MOVE fr-argc(g-fp) TO gn-argc(gn)
    MOVE fr-extra(g-fp) TO gn-extra(gn)
    MOVE fr-dyn(g-fp) TO gn-dyn(gn)
    MOVE fr-closure(g-fp) TO gn-closure(gn)
    MOVE fr-this(g-fp) TO gn-this(gn)
    MOVE fr-class(g-fp) TO gn-scope(gn)
    MOVE fr-static(g-fp) TO gn-static(gn)
    MOVE T-NULL TO gk-t(gn) gv-t(gn) gr-t(gn)
    MOVE fr-base(g-fp) TO sp0
    MOVE CLS-GENERATOR TO cls
    CALL "obj_new" USING cls h
    MOVE h TO gn-obj(gn)
    MOVE gn TO uo-ts(h)
    CALL "gen_save" USING gn
    MOVE sp0 TO g-sp
    MOVE T-UOBJ TO sk-t(g-sp)
    MOVE h TO sk-h(g-sp)
    MOVE 0 TO sk-i(g-sp)
    GOBACK.
END PROGRAM gen_create.

*> gen_suspend gn: save the frame and pop it; the vm_run of the resume ends
IDENTIFICATION DIVISION.
PROGRAM-ID. gen_suspend.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 p-gn BINARY-LONG.
PROCEDURE DIVISION USING p-gn.
    MOVE g-pc TO gn-pc(p-gn)
    MOVE fr-dyn(g-fp) TO gn-dyn(p-gn)
    CALL "gen_save" USING p-gn
    MOVE GS-SUSPENDED TO gn-state(p-gn)
    SUBTRACT 1 FROM g-fp
    GOBACK.
END PROGRAM gen_suspend.

*> gen_yield haskey: yield [key] value
IDENTIFICATION DIVISION.
PROGRAM-ID. gen_yield IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 gn BINARY-LONG.
LINKAGE SECTION.
01 p-haskey BINARY-LONG.
PROCEDURE DIVISION USING p-haskey.
    MOVE fr-gen(g-fp) TO gn
    CALL "val_deref" USING g-stk(g-sp) gn-val(gn)
    IF gv-t(gn) = T-ARRAY CALL "arr_share" USING gn-val(gn) END-IF
    SUBTRACT 1 FROM g-sp
    IF p-haskey = 1
        CALL "val_deref" USING g-stk(g-sp) gn-key(gn)
        SUBTRACT 1 FROM g-sp
        IF gk-t(gn) = T-INT AND gk-i(gn) >= gn-auto(gn)
            COMPUTE gn-auto(gn) = gk-i(gn) + 1
        END-IF
    ELSE
        MOVE T-INT TO gk-t(gn)
        MOVE 0 TO gk-h(gn)
        MOVE gn-auto(gn) TO gk-i(gn)
        ADD 1 TO gn-auto(gn)
    END-IF
    MOVE 0 TO gn-yf(gn)
    CALL "gen_suspend" USING gn
    GOBACK.
END PROGRAM gen_yield.

*> gen_return value: the body returned
IDENTIFICATION DIVISION.
PROGRAM-ID. gen_return.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 gn BINARY-LONG.
LINKAGE SECTION.
01 p-val PIC X(16).
PROCEDURE DIVISION USING p-val.
    MOVE fr-gen(g-fp) TO gn
    MOVE p-val TO gn-ret(gn)
    MOVE GS-DONE TO gn-state(gn)
    MOVE T-NULL TO gk-t(gn) gv-t(gn)
    MOVE 0 TO gk-h(gn) gv-h(gn) gk-i(gn) gv-i(gn)
    CALL "gen_free" USING gn
    COMPUTE g-sp = fr-base(g-fp) - 1
    SUBTRACT 1 FROM g-fp
    GOBACK.
END PROGRAM gen_return.

*> gen_resume gn mode value: run the generator to its next yield or its end.
*> mode 0: value is what the yield expression evaluates to; 1: value is a
*> Throwable thrown at the yield
IDENTIFICATION DIVISION.
PROGRAM-ID. gen_resume IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 gn     BINARY-LONG.
01 save-pc BINARY-LONG.
01 save-line BINARY-LONG.
01 save-fp BINARY-LONG.
01 save-sp BINARY-LONG.
01 save-ncl BINARY-LONG.
01 save-nhnd BINARY-LONG.
01 was    BINARY-LONG.
01 h      BINARY-LONG.
LINKAGE SECTION.
01 p-gn   BINARY-LONG.
01 p-mode BINARY-LONG.
01 p-val.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-gn p-mode p-val.
    MOVE p-gn TO gn
    IF g-halt NOT = 0 GOBACK END-IF
    IF gn-state(gn) = GS-DONE
        IF p-mode = 1
            MOVE v-h TO h
            CALL "vm_throw" USING h
        END-IF
        GOBACK
    END-IF
    IF gn-state(gn) = GS-RUNNING
        CALL "rt_throw" USING "Error\" "Cannot resume an already running generator\"
        GOBACK
    END-IF
    IF g-fp >= 9999
        CALL "rt_fatal_msg" USING "Call stack too deep\"
        GOBACK
    END-IF
    MOVE gn-state(gn) TO was
    MOVE g-pc TO save-pc
    MOVE g-line TO save-line
    MOVE g-fp TO save-fp
    MOVE g-sp TO save-sp
    MOVE g-ncl TO save-ncl
    MOVE g-nhnd TO save-nhnd
    ADD 1 TO g-fp
    MOVE gn-func(gn) TO fr-func(g-fp)
    MOVE save-pc TO fr-retpc(g-fp)
    MOVE save-line TO fr-line(g-fp)
    COMPUTE fr-base(g-fp) = g-sp + 1
    MOVE gn-argc(gn) TO fr-argc(g-fp)
    MOVE gn-extra(gn) TO fr-extra(g-fp)
    MOVE gn-dyn(gn) TO fr-dyn(g-fp)
    MOVE 4 TO fr-flags(g-fp)
    MOVE gn-closure(gn) TO fr-closure(g-fp)
    MOVE gn-nl(gn) TO fr-nl(g-fp)
    MOVE gn-this(gn) TO fr-this(g-fp)
    MOVE gn-scope(gn) TO fr-class(g-fp)
    MOVE gn-static(gn) TO fr-static(g-fp)
    MOVE gn TO fr-gen(g-fp)
    CALL "gen_load" USING gn
    MOVE gn-pc(gn) TO g-pc
    MOVE GS-RUNNING TO gn-state(gn)
    IF was = GS-SUSPENDED
        ADD 1 TO gn-yields(gn)
        IF p-mode = 0
            ADD 1 TO g-sp
            MOVE p-val TO g-stk(g-sp)
        ELSE
            IF gn-yf(gn) = 1
                *> yield from passes it on to the delegate
                ADD 1 TO g-sp
                MOVE T-THUNK TO sk-t(g-sp)
                MOVE v-h TO sk-h(g-sp)
                MOVE 0 TO sk-i(g-sp)
            END-IF
        END-IF
    END-IF
    ADD 1 TO g-vmdepth
    IF p-mode = 1 AND gn-yf(gn) = 0
        MOVE v-h TO h
        CALL "vm_throw" USING h
    END-IF
    CALL "vm_run"
    SUBTRACT 1 FROM g-vmdepth
    IF g-halt NOT = 0 AND gn-state(gn) = GS-RUNNING
        MOVE GS-DONE TO gn-state(gn)
        MOVE T-NULL TO gk-t(gn) gv-t(gn)
        CALL "gen_free" USING gn
        IF g-halt = 2
            MOVE save-fp TO g-fp
            MOVE save-sp TO g-sp
            MOVE save-ncl TO g-ncl
            MOVE save-nhnd TO g-nhnd
        END-IF
    END-IF
    IF g-halt = 0
        MOVE save-pc TO g-pc
        MOVE save-line TO g-line
    END-IF
    GOBACK.
END PROGRAM gen_resume.

*> gen_start gn: run a new generator to its first yield
IDENTIFICATION DIVISION.
PROGRAM-ID. gen_start IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 zero-n BINARY-LONG VALUE 0.
01 nul.
   05 nul-t BINARY-LONG VALUE 0.
   05 nul-h BINARY-LONG VALUE 0.
   05 nul-i BINARY-DOUBLE SIGNED VALUE 0.
LINKAGE SECTION.
01 p-gn BINARY-LONG.
PROCEDURE DIVISION USING p-gn.
    IF gn-state(p-gn) = GS-CREATED
        MOVE T-NULL TO nul-t
        CALL "gen_resume" USING p-gn zero-n nul
    END-IF
    GOBACK.
END PROGRAM gen_start.

*> gen_method method obj basev argc: the methods of Generator. The result
*> goes to g-stk(basev), which is left as the top of the stack.
IDENTIFICATION DIVISION.
PROGRAM-ID. gen_method IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 zero-n BINARY-LONG VALUE 0.
01 one-n  BINARY-LONG VALUE 1.
01 xl     BINARY-LONG.
LOCAL-STORAGE SECTION.
01 gn   BINARY-LONG.
01 j    BINARY-LONG.
01 h    BINARY-LONG.
01 kt   BINARY-LONG.
01 flag BINARY-LONG.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 r.
   05 r-t BINARY-LONG.
   05 r-h BINARY-LONG.
   05 r-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-fx    BINARY-LONG.
01 p-obj   BINARY-LONG.
01 p-basev BINARY-LONG.
01 p-argc  BINARY-LONG.
PROCEDURE DIVISION USING p-fx p-obj p-basev p-argc.
    MOVE uo-ts(p-obj) TO gn
    MOVE T-NULL TO a-t r-t
    MOVE 0 TO a-h a-i r-h r-i
    IF p-argc >= 1
        CALL "val_deref" USING g-stk(p-basev) a
    END-IF
    COMPUTE g-sp = p-basev + p-argc - 1
    IF p-fx NOT = NM-THROW
        CALL "gen_start" USING gn
    END-IF
    IF g-halt NOT = 0 GOBACK END-IF
    EVALUATE p-fx
        WHEN NM-CURRENT
            MOVE gn-val(gn) TO r
        WHEN NM-KEY
            MOVE gn-key(gn) TO r
        WHEN NM-VALID
            IF gn-state(gn) = GS-DONE
                MOVE T-FALSE TO r-t
            ELSE
                MOVE T-TRUE TO r-t
            END-IF
        WHEN NM-NEXT
            CALL "gen_resume" USING gn zero-n r
        WHEN NM-SEND
            IF gn-state(gn) NOT = GS-DONE
                CALL "gen_resume" USING gn zero-n a
                MOVE gn-val(gn) TO r
            END-IF
        WHEN NM-REWIND
            IF gn-yields(gn) > 0
                CALL "rt_throw" USING "Exception\" "Cannot rewind a generator that was already run\"
            END-IF
        WHEN NM-GETRETURN
            IF gn-state(gn) NOT = GS-DONE OR gr-t(gn) = T-UNDEF
                CALL "rt_throw" USING "Exception\"
                    "Cannot get return value of a generator that hasn't returned\"
            ELSE
                MOVE gn-ret(gn) TO r
            END-IF
        WHEN NM-THROW
            CALL "gen_start" USING gn
            IF g-halt NOT = 0 GOBACK END-IF
            MOVE 0 TO flag
            IF a-t = T-UOBJ
                MOVE CLS-THROWABLE TO kt
                CALL "cls_isa" USING uo-cls(a-h) kt flag
            END-IF
            IF flag = 0
                CALL "rt_throw" USING "TypeError\"
                    "Generator::throw(): Argument #1 ($exception) must be of type Throwable\"
            ELSE
                CALL "gen_resume" USING gn one-n a
                MOVE gn-val(gn) TO r
            END-IF
    END-EVALUATE
    IF g-halt NOT = 0 GOBACK END-IF
    MOVE p-basev TO g-sp
    MOVE r TO g-stk(g-sp)
    IF sk-t(g-sp) = T-ARRAY
        CALL "arr_share" USING g-stk(g-sp)
    END-IF
    GOBACK.
END PROGRAM gen_method.

*> gen_yfstart: [delegate] -> [delegate null], the state OP-YFROM loops on.
*> An array becomes T-ITER, another Traversable T-GITER (sk-i 0 not started).
IDENTIFICATION DIVISION.
PROGRAM-ID. gen_yfstart IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 kt BINARY-LONG.
LOCAL-STORAGE SECTION.
01 j    BINARY-LONG.
01 obj  BINARY-LONG.
01 flag BINARY-LONG.
01 ok   BINARY-LONG.
01 bx   BINARY-LONG.
PROCEDURE DIVISION.
    MOVE g-sp TO j
    IF sk-t(j) = T-REF
        MOVE sk-h(j) TO bx
        MOVE g-box(bx) TO g-stk(j)
    END-IF
    MOVE 0 TO flag
    IF sk-t(j) = T-UOBJ
        MOVE sk-h(j) TO obj
        MOVE CLS-TRAVERSABLE TO kt
        CALL "cls_isa" USING uo-cls(obj) kt flag
    END-IF
    EVALUATE TRUE
        WHEN sk-t(j) = T-ARRAY
            CALL "arr_share" USING g-stk(j)
            MOVE T-ITER TO sk-t(j)
            MOVE 0 TO sk-i(j)
        WHEN flag = 1 AND uo-cls(obj) = CLS-GENERATOR
            IF gn-state(uo-ts(obj)) = GS-RUNNING
                CALL "rt_throw" USING "Error\" "Impossible to yield from the Generator being run\"
                GOBACK
            END-IF
            MOVE T-GITER TO sk-t(j)
            MOVE 0 TO sk-i(j)
        WHEN flag = 1
            CALL "iter_resolve" USING obj ok
            IF ok = 0 GOBACK END-IF
            MOVE T-GITER TO sk-t(j)
            MOVE obj TO sk-h(j)
            MOVE 0 TO sk-i(j)
        WHEN OTHER
            CALL "rt_throw" USING "Error\" 'Can use "yield from" only with arrays and Traversables\'
            GOBACK
    END-EVALUATE
    ADD 1 TO g-sp
    MOVE T-NULL TO sk-t(g-sp)
    MOVE 0 TO sk-h(g-sp) sk-i(g-sp)
    GOBACK.
END PROGRAM gen_yfstart.

*> gen_yfrom yielded: [delegate sent]. Either the delegate has another element,
*> which the generator yields (keys kept; it stays on this instruction), or it
*> is exhausted and [result] replaces both.
IDENTIFICATION DIVISION.
PROGRAM-ID. gen_yfrom IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 zero-n BINARY-LONG VALUE 0.
01 one-n  BINARY-LONG VALUE 1.
LOCAL-STORAGE SECTION.
01 gn      BINARY-LONG.
01 in-gn   BINARY-LONG.
01 j       BINARY-LONG.
01 h       BINARY-LONG.
01 n       BINARY-LONG.
01 slot    BINARY-LONG.
01 bx      BINARY-LONG.
01 obj     BINARY-LONG.
01 started BINARY-LONG.
01 more    BINARY-LONG.
01 sent.
   05 s-t BINARY-LONG.
   05 s-h BINARY-LONG.
   05 s-i BINARY-DOUBLE SIGNED.
01 res.
   05 r-t BINARY-LONG.
   05 r-h BINARY-LONG.
   05 r-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-yielded BINARY-LONG.
PROCEDURE DIVISION USING p-yielded.
MAIN.
    MOVE 0 TO p-yielded
    MOVE fr-gen(g-fp) TO gn
    MOVE g-stk(g-sp) TO sent
    SUBTRACT 1 FROM g-sp
    MOVE g-sp TO j
    MOVE T-NULL TO r-t
    MOVE 0 TO r-h r-i
    IF sk-t(j) = T-ITER
        IF s-t = T-THUNK
            MOVE s-h TO h
            CALL "vm_throw" USING h
            GOBACK
        END-IF
        MOVE sk-h(j) TO h
        MOVE sk-i(j) TO n
        CALL "arr_next" USING h n
        IF n < 0
            PERFORM FINISHED
        ELSE
            COMPUTE slot = a-base(h) + n
            COMPUTE sk-i(j) = n + 1
            CALL "arr_key" USING slot gn-key(gn)
            IF e-t(slot) = T-REF
                MOVE e-h(slot) TO bx
                MOVE g-box(bx) TO gn-val(gn)
            ELSE
                MOVE e-val(slot) TO gn-val(gn)
            END-IF
            PERFORM SUSPEND
        END-IF
        GOBACK
    END-IF
    MOVE sk-h(j) TO obj
    IF uo-cls(obj) = CLS-GENERATOR
        MOVE uo-ts(obj) TO in-gn
        EVALUATE TRUE
            WHEN s-t = T-THUNK
                MOVE T-UOBJ TO s-t
                CALL "gen_resume" USING in-gn one-n sent
            WHEN sk-i(j) = 0
                CALL "gen_start" USING in-gn
            WHEN OTHER
                CALL "gen_resume" USING in-gn zero-n sent
        END-EVALUATE
        IF g-halt NOT = 0 GOBACK END-IF
        MOVE 1 TO sk-i(j)
        IF gn-state(in-gn) = GS-DONE
            MOVE gn-ret(in-gn) TO res
            PERFORM FINISHED
        ELSE
            MOVE gn-key(in-gn) TO gn-key(gn)
            MOVE gn-val(in-gn) TO gn-val(gn)
            PERFORM SUSPEND
        END-IF
        GOBACK
    END-IF
    IF s-t = T-THUNK
        MOVE s-h TO h
        CALL "vm_throw" USING h
        GOBACK
    END-IF
    MOVE sk-i(j) TO started
    MOVE 1 TO sk-i(j)
    CALL "iter_step" USING obj started one-n gn-key(gn) gn-val(gn) more
    IF g-halt NOT = 0 GOBACK END-IF
    IF more = 0
        PERFORM FINISHED
    ELSE
        PERFORM SUSPEND
    END-IF
    GOBACK.

FINISHED.
    MOVE res TO g-stk(j).

SUSPEND.
    IF gv-t(gn) = T-ARRAY
        CALL "arr_share" USING gn-val(gn)
    END-IF
    MOVE 1 TO gn-yf(gn)
    SUBTRACT 1 FROM g-pc
    MOVE 1 TO p-yielded
    CALL "gen_suspend" USING gn.
END PROGRAM gen_yfrom.
