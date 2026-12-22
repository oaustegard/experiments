>>SOURCE FORMAT IS FREE
*> Iteration over Traversable objects, instanceof, first-class callables.

*> iter_call obj name len out: call the method called name (with no arguments)
IDENTIFICATION DIVISION.
PROGRAM-ID. iter_call IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 five-n BINARY-LONG VALUE 5.
01 zero-n BINARY-LONG VALUE 0.
01 args   PIC X(256).
LOCAL-STORAGE SECTION.
01 mm  BINARY-LONG.
01 cls BINARY-LONG.
01 nm  PIC X(48).
LINKAGE SECTION.
01 p-obj  BINARY-LONG.
01 p-name PIC X(16).
01 p-out.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-obj p-name p-out.
    MOVE T-NULL TO o-t
    MOVE 0 TO o-h o-i
    IF g-halt NOT = 0 GOBACK END-IF
    MOVE p-name TO nm
    INSPECT nm REPLACING ALL "\" BY SPACE
    MOVE uo-cls(p-obj) TO cls
    CALL "cls_meth48" USING cls nm mm
    IF mm NOT = 0
        CALL "vm_callm" USING p-obj mm zero-n args five-n p-out
    END-IF
    GOBACK.
END PROGRAM iter_call.

*> iter_resolve obj ok: follow getIterator() of IteratorAggregate objects and
*> rewind what it ends at. ok 0 after an Error.
IDENTIFICATION DIVISION.
PROGRAM-ID. iter_resolve IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 msg PIC X(256).
01 kt  BINARY-LONG.
LOCAL-STORAGE SECTION.
01 flag  BINARY-LONG.
01 n     BINARY-LONG VALUE 0.
01 was   BINARY-LONG.
01 r.
   05 r-t BINARY-LONG.
   05 r-h BINARY-LONG.
   05 r-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-obj BINARY-LONG.
01 p-ok  BINARY-LONG.
PROCEDURE DIVISION USING p-obj p-ok.
    MOVE 0 TO p-ok
    PERFORM UNTIL n > 16
        MOVE CLS-AGGREGATE TO kt
        CALL "cls_isa" USING uo-cls(p-obj) kt flag
        IF flag = 0 EXIT PERFORM END-IF
        MOVE uo-cls(p-obj) TO was
        CALL "iter_call" USING p-obj "getiterator\" r
        IF g-halt NOT = 0 GOBACK END-IF
        MOVE 0 TO flag
        IF r-t = T-UOBJ
            MOVE CLS-TRAVERSABLE TO kt
            CALL "cls_isa" USING uo-cls(r-h) kt flag
        END-IF
        IF flag = 0
            MOVE SPACES TO msg
            STRING "Objects returned by " uc-name(was)(1:uc-nlen(was))
                "::getIterator() must be traversable or implement interface Iterator\"
                DELIMITED BY SIZE INTO msg
            CALL "rt_throw" USING "Exception\" msg
            GOBACK
        END-IF
        MOVE r-h TO p-obj
        ADD 1 TO n
    END-PERFORM
    CALL "iter_call" USING p-obj "rewind\" r
    IF g-halt = 0 MOVE 1 TO p-ok END-IF
    GOBACK.
END PROGRAM iter_resolve.

*> iter_reset: FERESET of an object on top of the stack
IDENTIFICATION DIVISION.
PROGRAM-ID. iter_reset IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 kt  BINARY-LONG.
LOCAL-STORAGE SECTION.
01 obj  BINARY-LONG.
01 j    BINARY-LONG.
01 flag BINARY-LONG.
01 ok   BINARY-LONG.
PROCEDURE DIVISION.
    MOVE g-sp TO j
    MOVE sk-h(j) TO obj
    MOVE CLS-TRAVERSABLE TO kt
    CALL "cls_isa" USING uo-cls(obj) kt flag
    IF flag = 0
        MOVE T-OITER TO sk-t(j)
        MOVE 0 TO sk-i(j)
        GOBACK
    END-IF
    CALL "iter_resolve" USING obj ok
    IF ok = 1
        MOVE T-GITER TO sk-t(j)
        MOVE obj TO sk-h(j)
        MOVE 0 TO sk-i(j)
    END-IF
    GOBACK.
END PROGRAM iter_reset.

*> iter_step obj started key value more: the next element of an Iterator;
*> key is asked for only when want-key is 1
IDENTIFICATION DIVISION.
PROGRAM-ID. iter_step IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 r.
   05 r-t BINARY-LONG.
   05 r-h BINARY-LONG.
   05 r-i BINARY-DOUBLE SIGNED.
01 flag BINARY-LONG.
LINKAGE SECTION.
01 p-obj     BINARY-LONG.
01 p-started BINARY-LONG.
01 p-wantkey BINARY-LONG.
01 p-key     PIC X(16).
01 p-value   PIC X(16).
01 p-more    BINARY-LONG.
PROCEDURE DIVISION USING p-obj p-started p-wantkey p-key p-value p-more.
    MOVE 0 TO p-more
    IF p-started = 1
        CALL "iter_call" USING p-obj "next\" r
    END-IF
    CALL "iter_call" USING p-obj "valid\" r
    IF g-halt NOT = 0 GOBACK END-IF
    CALL "val_bool" USING r flag
    IF flag = 0 GOBACK END-IF
    CALL "iter_call" USING p-obj "current\" p-value
    IF p-wantkey = 1
        CALL "iter_call" USING p-obj "key\" p-key
    END-IF
    IF g-halt = 0 MOVE 1 TO p-more END-IF
    GOBACK.
END PROGRAM iter_step.

*> iter_fetch end-pc withkey: FEFETCH of a T-GITER on top of the stack
IDENTIFICATION DIVISION.
PROGRAM-ID. iter_fetch IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 j       BINARY-LONG.
01 obj     BINARY-LONG.
01 started BINARY-LONG.
01 more    BINARY-LONG.
01 k       PIC X(16).
01 v       PIC X(16).
LINKAGE SECTION.
01 p-end  BINARY-LONG.
01 p-with BINARY-LONG.
PROCEDURE DIVISION USING p-end p-with.
    MOVE g-sp TO j
    MOVE sk-h(j) TO obj
    MOVE sk-i(j) TO started
    MOVE 1 TO sk-i(j)
    CALL "iter_step" USING obj started p-with k v more
    IF g-halt NOT = 0 GOBACK END-IF
    IF more = 0
        MOVE p-end TO g-pc
        GOBACK
    END-IF
    IF p-with = 1
        ADD 1 TO g-sp
        MOVE k TO g-stk(g-sp)
    END-IF
    ADD 1 TO g-sp
    MOVE v TO g-stk(g-sp)
    IF sk-t(g-sp) = T-ARRAY
        CALL "arr_share" USING g-stk(g-sp)
    END-IF
    GOBACK.
END PROGRAM iter_fetch.

*> vm_instanceof operand: [value] or [value class] -> bool. A class that is
*> not declared makes it false, not an Error.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_instanceof IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 cls  BINARY-LONG.
01 flag BINARY-LONG.
01 bx   BINARY-LONG.
01 n    BINARY-LONG.
01 ofs  BINARY-LONG.
01 w    PIC X(8).
LINKAGE SECTION.
01 p-a BINARY-LONG.
PROCEDURE DIVISION USING p-a.
    MOVE 0 TO cls flag
    EVALUATE TRUE
        WHEN p-a > 0
            MOVE kn-h(p-a) TO ofs
            MOVE kn-i(p-a) TO n
            MOVE SPACES TO w
            IF n >= 4 AND n <= 6
                MOVE FUNCTION LOWER-CASE(g-heap(ofs:n)) TO w(1:n)
            END-IF
            IF w = "self" OR w = "parent" OR w = "static"
                CALL "cls_named" USING ofs n cls
            ELSE
                CALL "cls_findk" USING ofs n cls
            END-IF
        WHEN p-a = CO-STACK
            IF sk-t(g-sp) = T-REF
                MOVE sk-h(g-sp) TO bx
                MOVE g-box(bx) TO g-stk(g-sp)
            END-IF
            EVALUATE sk-t(g-sp)
                WHEN T-UOBJ
                    MOVE uo-cls(sk-h(g-sp)) TO cls
                WHEN T-CLOSURE
                    MOVE CLS-CLOSURE TO cls
                WHEN T-STRING
                    MOVE sk-i(g-sp) TO n
                    CALL "cls_findk" USING sk-h(g-sp) n cls
                WHEN OTHER
                    CALL "rt_throw" USING "Error\" "Class name must be a valid object or a string\"
            END-EVALUATE
            SUBTRACT 1 FROM g-sp
        WHEN OTHER
            CALL "cls_operand" USING p-a cls
    END-EVALUATE
    IF sk-t(g-sp) = T-REF
        MOVE sk-h(g-sp) TO bx
        MOVE g-box(bx) TO g-stk(g-sp)
    END-IF
    IF sk-t(g-sp) = T-UOBJ
        CALL "cls_isa" USING uo-cls(sk-h(g-sp)) cls flag
    END-IF
    IF sk-t(g-sp) = T-CLOSURE AND cls = CLS-CLOSURE
        MOVE 1 TO flag
    END-IF
    IF flag = 1
        MOVE T-TRUE TO sk-t(g-sp)
    ELSE
        MOVE T-FALSE TO sk-t(g-sp)
    END-IF
    MOVE 0 TO sk-h(g-sp) sk-i(g-sp)
    GOBACK.
END PROGRAM vm_instanceof.

*> vm_makeclos: f(...), $o->m(...), C::m(...): the pending call just opened
*> becomes a Closure instead. A callee that is not a user function is kept as
*> a callable value in co-bound (co-func 0).
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_makeclos IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 n    BINARY-LONG.
01 cno    BINARY-LONG.
01 l    BINARY-LONG.
01 st   BINARY-LONG.
01 arr  BINARY-LONG.
01 buf  PIC X(64).
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
01 o.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION.
    MOVE g-ncl TO n
    SUBTRACT 1 FROM g-ncl
    IF cl-closure(n) NOT = 0
        *> a closure called through (...) is that closure
        MOVE cl-closure(n) TO cno
    ELSE
        ADD 1 TO g-nclos
        MOVE g-nclos TO cno
        MOVE 0 TO co-bound(cno)
        MOVE cl-this(n) TO co-this(cno)
        MOVE cl-scope(n) TO co-scope(cno)
        MOVE cl-static(n) TO co-stat(cno)
        IF cl-kind(n) = 1 AND cl-mgl(n) < 0
            MOVE cl-func(n) TO co-func(cno)
        ELSE
            MOVE 0 TO co-func(cno) l
            INSPECT cl-name(n) TALLYING l FOR CHARACTERS BEFORE INITIAL SPACE
            MOVE cl-name(n) TO buf
            CALL "str_make" USING buf l v
            IF cl-mgl(n) >= 0
                MOVE cl-mgl(n) TO l
                CALL "str_make" USING g-heap(cl-mgh(n):l) l v
            END-IF
            IF cl-kind(n) = 2
                CALL "arr_alloc" USING arr
                CALL "arr_append" USING arr v st
            ELSE
                CALL "arr_alloc" USING arr
                IF cl-this(n) NOT = 0
                    MOVE T-UOBJ TO o-t
                    MOVE cl-this(n) TO o-h
                    MOVE 0 TO o-i
                ELSE
                    CALL "str_make" USING uc-name(cl-scope(n)) uc-nlen(cl-scope(n)) o
                END-IF
                CALL "arr_append" USING arr o st
                CALL "arr_append" USING arr v st
            END-IF
            MOVE arr TO co-bound(cno)
        END-IF
    END-IF
    ADD 1 TO g-sp
    MOVE T-CLOSURE TO sk-t(g-sp)
    MOVE cno TO sk-h(g-sp)
    MOVE 0 TO sk-i(g-sp)
    GOBACK.
END PROGRAM vm_makeclos.

*> vm_callable value flag name: is the [object or class, method] array
*> callable; name receives "Class::method"
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_callable IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 h    BINARY-LONG.
01 n    BINARY-LONG.
01 slot BINARY-LONG.
01 cls  BINARY-LONG.
01 mm   BINARY-LONG.
01 l    BINARY-LONG.
01 p    BINARY-LONG.
01 buf  PIC X(256).
01 kw   PIC X(8).
01 dmsg PIC X(128).
01 e1.
   05 e1-t BINARY-LONG.
   05 e1-h BINARY-LONG.
   05 e1-i BINARY-DOUBLE SIGNED.
01 e2.
   05 e2-t BINARY-LONG.
   05 e2-h BINARY-LONG.
   05 e2-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-val.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
01 p-flag BINARY-LONG.
01 p-name PIC X(16).
PROCEDURE DIVISION USING p-val p-flag p-name.
    MOVE 0 TO p-flag n
    MOVE v-h TO h
    IF a-n(h) NOT = 2 GOBACK END-IF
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
    IF e2-t NOT = T-STRING GOBACK END-IF
    EVALUATE e1-t
        WHEN T-UOBJ MOVE uo-cls(e1-h) TO cls
        WHEN T-STRING
            MOVE e1-i TO l
            *> self/parent/static in a callable: deprecated, resolved in scope
            MOVE SPACES TO kw
            IF l >= 4 AND l <= 6
                MOVE FUNCTION LOWER-CASE(g-heap(e1-h:l)) TO kw(1:l)
            END-IF
            IF kw = "self" OR kw = "parent" OR kw = "static"
                *> no class to resolve to means not callable, not an Error;
                *> the deprecation is only reported when the keyword resolves
                MOVE 0 TO cls
                EVALUATE kw
                    WHEN "self" MOVE fr-class(g-fp) TO cls
                    WHEN "static" MOVE fr-static(g-fp) TO cls
                    WHEN "parent"
                        IF fr-class(g-fp) NOT = 0
                            MOVE uc-parent(fr-class(g-fp)) TO cls
                        END-IF
                END-EVALUATE
                IF cls NOT = 0
                    MOVE SPACES TO dmsg
                    STRING 'Use of "' DELIMITED BY SIZE kw DELIMITED BY SPACE
                        '" in callables is deprecated\' DELIMITED BY SIZE INTO dmsg
                    CALL "rt_deprecated" USING dmsg
                    IF g-halt NOT = 0 GOBACK END-IF
                END-IF
            ELSE
                CALL "cls_findk" USING e1-h l cls
            END-IF
        WHEN OTHER GOBACK
    END-EVALUATE
    IF cls = 0 GOBACK END-IF
    MOVE e2-i TO l
    CALL "cls_meth" USING cls e2-h l mm
    IF mm = 0
        IF e1-t = T-UOBJ AND uc-call(cls) NOT = 0 MOVE 1 TO p-flag END-IF
        IF e1-t = T-STRING AND uc-scall(cls) NOT = 0 MOVE 1 TO p-flag END-IF
    ELSE
        IF FUNCTION MOD(mm-flags(mm), 2) = 1 OR fr-class(g-fp) = mm-cls(mm)
            MOVE 1 TO p-flag
        END-IF
        *> an abstract method has no body to call
        IF FUNCTION MOD(FUNCTION INTEGER(mm-flags(mm) / MF-ABSTRACT), 2) = 1
            MOVE 0 TO p-flag
        END-IF
    END-IF
    IF p-flag = 1
        MOVE 1 TO p
        STRING uc-name(cls)(1:uc-nlen(cls)) "::" g-heap(e2-h:l) DELIMITED BY SIZE
            INTO buf WITH POINTER p
        SUBTRACT 1 FROM p
        CALL "str_make" USING buf p p-name
    END-IF
    GOBACK.
END PROGRAM vm_callable.

*> vm_classof value cls: the class of an object, or named by a string; 0 none
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_classof.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 l BINARY-LONG.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 p-cls BINARY-LONG.
PROCEDURE DIVISION USING v p-cls.
    MOVE 0 TO p-cls
    EVALUATE v-t
        WHEN T-UOBJ MOVE uo-cls(v-h) TO p-cls
        WHEN T-CLOSURE MOVE CLS-CLOSURE TO p-cls
        WHEN T-STRING
            MOVE v-i TO l
            CALL "cls_findk" USING v-h l p-cls
    END-EVALUATE
    GOBACK.
END PROGRAM vm_classof.

*> vm_count_object value out ok: count() of a Countable object
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_count_object IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 kt BINARY-LONG.
LOCAL-STORAGE SECTION.
01 flag BINARY-LONG.
01 obj  BINARY-LONG.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==o==.
01 p-ok BINARY-LONG.
PROCEDURE DIVISION USING v o p-ok.
    MOVE 0 TO p-ok
    MOVE v-h TO obj
    MOVE CLS-COUNTABLE TO kt
    CALL "cls_isa" USING uo-cls(obj) kt flag
    IF flag = 1
        MOVE 1 TO p-ok
        CALL "iter_call" USING obj "count\" o
    END-IF
    GOBACK.
END PROGRAM vm_count_object.

*> vm_classconst_exists name sep flag: is "Class::NAME" (:: at offset sep)
*> a constant that can be read from here
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_classconst_exists.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 cls BINARY-LONG.
01 cc  BINARY-LONG.
01 o   BINARY-LONG.
01 l   BINARY-LONG.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==nm==.
01 p-sep  BINARY-LONG.
01 p-flag BINARY-LONG.
PROCEDURE DIVISION USING nm p-sep p-flag.
    MOVE 0 TO p-flag
    CALL "cls_findk" USING nm-h p-sep cls
    *> a trait is not a class: its constants are not visible as Trait::NAME
    IF cls = 0 GOBACK END-IF
    IF uc-kind(cls) = CK-TRAIT GOBACK END-IF
    COMPUTE o = nm-h + p-sep + 2
    COMPUTE l = nm-i - p-sep - 2
    CALL "tab_get" USING uc-consts(cls) o l cc
    IF cc NOT = 0
        IF FUNCTION MOD(cc-flags(cc), 2) = 1 OR fr-class(g-fp) = cc-cls(cc)
            MOVE 1 TO p-flag
        END-IF
    END-IF
    GOBACK.
END PROGRAM vm_classconst_exists.

*> vm_unpack: a Traversable on top of the stack becomes an array, for ...
*> (string keys are kept, other elements are appended)
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_unpack IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 kt    BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
LOCAL-STORAGE SECTION.
01 obj     BINARY-LONG.
01 h       BINARY-LONG.
01 flag    BINARY-LONG.
01 ok      BINARY-LONG.
01 started BINARY-LONG.
01 more    BINARY-LONG.
01 st      BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==k==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
PROCEDURE DIVISION.
    MOVE sk-h(g-sp) TO obj
    MOVE CLS-TRAVERSABLE TO kt
    CALL "cls_isa" USING uo-cls(obj) kt flag
    IF flag = 0 GOBACK END-IF
    CALL "iter_resolve" USING obj ok
    IF ok = 0 GOBACK END-IF
    CALL "arr_alloc" USING h
    MOVE 0 TO started more
    CALL "iter_step" USING obj started one-n k v more
    PERFORM UNTIL more = 0 OR g-halt NOT = 0
        IF v-t = T-ARRAY CALL "arr_share" USING v END-IF
        IF k-t = T-STRING
            CALL "arr_norm_key" USING k k st
            CALL "arr_set" USING h k v
        ELSE
            CALL "arr_append" USING h v st
        END-IF
        MOVE 1 TO started
        CALL "iter_step" USING obj started one-n k v more
    END-PERFORM
    IF g-halt = 0
        MOVE T-ARRAY TO sk-t(g-sp)
        MOVE h TO sk-h(g-sp)
        MOVE 0 TO sk-i(g-sp)
    END-IF
    GOBACK.
END PROGRAM vm_unpack.

*> vm_warn_unpack pos h: the array h came from a Traversable unpacked into
*> the pending call; warn for each element at a by-reference position
*> (it is passed by value). pos = argument number of the first element.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_warn_unpack IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 argp   BINARY-LONG.
01 n     BINARY-LONG.
01 k     BINARY-LONG.
01 flag  BINARY-LONG.
01 pe    PIC Z(8)9.
01 msg   PIC X(4096).
LINKAGE SECTION.
01 p-va BINARY-LONG.
01 p-h  BINARY-LONG.
PROCEDURE DIVISION USING p-va p-h.
    *> the arguments already pushed, from the pending call base: exact even
    *> after an earlier spread of unknown length
    COMPUTE argp = g-sp - cl-base(g-ncl) + 1
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(p-h) OR g-halt NOT = 0
        COMPUTE slot = a-base(p-h) + i
        IF e-kt(slot) NOT = 0
            MOVE 0 TO flag
            IF argp >= 1 AND argp <= 31
                COMPUTE n = 2 ** (argp - 1)
                DIVIDE cl-refmask(g-ncl) BY n GIVING k
                DIVIDE k BY 2 GIVING k REMAINDER flag
            END-IF
            IF flag = 1
                MOVE argp TO pe
                MOVE SPACES TO msg
                IF cl-kind(g-ncl) = 1
                    STRING "Cannot pass by-reference argument " DELIMITED BY SIZE
                        FUNCTION TRIM(pe) DELIMITED BY SIZE
                        " of " DELIMITED BY SIZE
                        FUNCTION TRIM(fn-name(cl-func(g-ncl))) DELIMITED BY SIZE
                        "() by unpacking a Traversable, passing by-value instead\"
                        DELIMITED BY SIZE INTO msg
                ELSE
                    STRING "Cannot pass by-reference argument " DELIMITED BY SIZE
                        FUNCTION TRIM(pe) DELIMITED BY SIZE
                        " of " DELIMITED BY SIZE
                        FUNCTION TRIM(cl-name(g-ncl)) DELIMITED BY SIZE
                        "() by unpacking a Traversable, passing by-value instead\"
                        DELIMITED BY SIZE INTO msg
                END-IF
                CALL "rt_warn" USING msg
            END-IF
            ADD 1 TO argp
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM vm_warn_unpack.
