>>SOURCE FORMAT IS FREE
*> Method calls, static calls and object creation. A pending call (g-call)
*> carries the frame's $this, class scope and static:: class; vm_invoke
*> (vmcall.cob) runs it.

*> vm_push_method mm this static: a pending call of a method record
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_push_method.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 kind  BINARY-LONG.
01 fx    BINARY-LONG.
01 scope BINARY-LONG.
01 msg   PIC X(256).
LINKAGE SECTION.
01 p-mm     BINARY-LONG.
01 p-this   BINARY-LONG.
01 p-static BINARY-LONG.
PROCEDURE DIVISION USING p-mm p-this p-static.
    MOVE mm-cls(p-mm) TO scope
    EVALUATE TRUE
        WHEN mm-fn(p-mm) > 0
            MOVE 1 TO kind
            MOVE mm-fn(p-mm) TO fx
        WHEN mm-fn(p-mm) < 0
            MOVE 4 TO kind
            COMPUTE fx = 0 - mm-fn(p-mm)
        WHEN OTHER
            MOVE SPACES TO msg
            STRING "Cannot call abstract method " uc-name(scope)(1:uc-nlen(scope)) "::"
                FUNCTION TRIM(mm-name(p-mm)) "()\" DELIMITED BY SIZE INTO msg
            CALL "rt_throw" USING "Error\" msg
            GOBACK
    END-EVALUATE
    CALL "vm_push" USING kind fx p-this scope p-static
    IF g-halt = 0
        MOVE mm-name(p-mm) TO cl-name(g-ncl)
    END-IF
    GOBACK.
END PROGRAM vm_push_method.

*> meth_resolve cls off len hasthis mm magic: the method a call of
*> cls::name from the running code reaches. magic = 1 when mm is __call or
*> __callStatic. mm = 0 after a thrown Error.
IDENTIFICATION DIVISION.
PROGRAM-ID. meth_resolve.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 scope BINARY-LONG.
01 sm    BINARY-LONG.
01 q     BINARY-LONG.
01 f1    BINARY-LONG.
01 f2    BINARY-LONG.
01 bad   BINARY-LONG.
01 msg   PIC X(512).
01 w     PIC X(10).
01 from-t PIC X(60).
01 l     BINARY-LONG.
LINKAGE SECTION.
01 p-cls     BINARY-LONG.
01 p-off     BINARY-LONG.
01 p-len     BINARY-LONG.
01 p-hasthis BINARY-LONG.
01 p-mm      BINARY-LONG.
01 p-magic   BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-off p-len p-hasthis p-mm p-magic.
    MOVE 0 TO p-magic bad
    MOVE fr-class(g-fp) TO scope
    CALL "cls_meth" USING p-cls p-off p-len p-mm
    *> a private method of the calling class wins over one of a child
    IF scope NOT = 0 AND scope NOT = p-cls
        CALL "cls_isa" USING p-cls scope f1
        IF f1 = 1
            CALL "cls_meth" USING scope p-off p-len sm
            IF sm NOT = 0 AND mm-cls(sm) = scope
                    AND FUNCTION MOD(FUNCTION INTEGER(mm-flags(sm) / MF-PRIVATE), 2) = 1
                MOVE sm TO p-mm
                GOBACK
            END-IF
        END-IF
    END-IF
    IF p-mm NOT = 0
        MOVE mm-cls(p-mm) TO q
        IF FUNCTION MOD(FUNCTION INTEGER(mm-flags(p-mm) / MF-PRIVATE), 2) = 1
            IF q NOT = scope MOVE 1 TO bad END-IF
        END-IF
        IF FUNCTION MOD(FUNCTION INTEGER(mm-flags(p-mm) / MF-PROTECTED), 2) = 1
            MOVE 0 TO f1 f2
            IF scope NOT = 0
                CALL "cls_isa" USING scope mm-proto(p-mm) f1
                CALL "cls_isa" USING mm-proto(p-mm) scope f2
            END-IF
            IF f1 = 0 AND f2 = 0 MOVE 1 TO bad END-IF
        END-IF
        IF bad = 0 GOBACK END-IF
    END-IF
    *> __call / __callStatic take what cannot be reached
    IF p-hasthis = 1 AND uc-call(p-cls) NOT = 0
        MOVE uc-call(p-cls) TO p-mm
        MOVE 1 TO p-magic
        GOBACK
    END-IF
    IF p-hasthis = 0 AND uc-scall(p-cls) NOT = 0
        MOVE uc-scall(p-cls) TO p-mm
        MOVE 1 TO p-magic
        GOBACK
    END-IF
    MOVE SPACES TO msg
    MOVE FUNCTION MIN(p-len, 200) TO l
    IF bad = 0
        STRING "Call to undefined method " uc-name(p-cls)(1:uc-nlen(p-cls)) "::"
            g-heap(p-off:l) "()\" DELIMITED BY SIZE INTO msg
    ELSE
        IF FUNCTION MOD(FUNCTION INTEGER(mm-flags(p-mm) / MF-PRIVATE), 2) = 1
            MOVE "private" TO w
        ELSE
            MOVE "protected" TO w
        END-IF
        MOVE "global scope" TO from-t
        IF scope NOT = 0
            MOVE SPACES TO from-t
            STRING "scope " uc-name(scope)(1:uc-nlen(scope)) DELIMITED BY SIZE INTO from-t
        END-IF
        STRING "Call to " FUNCTION TRIM(w) " method " uc-name(q)(1:uc-nlen(q)) "::"
            g-heap(p-off:l) "() from " FUNCTION TRIM(from-t) "\" DELIMITED BY SIZE INTO msg
    END-IF
    MOVE 0 TO p-mm
    CALL "rt_throw" USING "Error\" msg
    GOBACK.
END PROGRAM meth_resolve.

*> cls_named off len cls: the class a name refers to here, also self, parent
*> and static; cls = 0 after a thrown Error
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_named IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 w    PIC X(8).
01 msg  PIC X(512).
01 l    BINARY-LONG.
01 co   BINARY-LONG.
LINKAGE SECTION.
01 p-off BINARY-LONG.
01 p-len BINARY-LONG.
01 p-cls BINARY-LONG.
PROCEDURE DIVISION USING p-off p-len p-cls.
    MOVE 0 TO p-cls co
    IF p-len >= 4 AND p-len <= 6
        MOVE SPACES TO w
        MOVE FUNCTION LOWER-CASE(g-heap(p-off:p-len)) TO w(1:p-len)
        EVALUATE w
            WHEN "self" MOVE CO-SELF TO co
            WHEN "parent" MOVE CO-PARENT TO co
            WHEN "static" MOVE CO-STATIC TO co
        END-EVALUATE
    END-IF
    IF co NOT = 0
        CALL "cls_operand" USING co p-cls
        GOBACK
    END-IF
    CALL "cls_findk" USING p-off p-len p-cls
    IF p-cls = 0
        CALL "cls_autoload" USING p-off p-len p-cls
        IF g-halt NOT = 0 GOBACK END-IF
    END-IF
    IF p-cls = 0
        MOVE FUNCTION MIN(p-len, 200) TO l
        MOVE SPACES TO msg
        IF l > 0
            STRING 'Class "' g-heap(p-off:l) '" not found\' DELIMITED BY SIZE INTO msg
        ELSE
            MOVE 'Class "" not found\' TO msg
        END-IF
        CALL "rt_throw" USING "Error\" msg
    END-IF
    GOBACK.
END PROGRAM cls_named.

*> cls_operand a cls: the class named by an opcode operand: a name constant,
*> CO-SELF, CO-PARENT, CO-STATIC, or CO-STACK for a name or object popped off
*> the stack. cls = 0 after a thrown Error.
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_operand IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 bx  BINARY-LONG.
01 n   BINARY-LONG.
LINKAGE SECTION.
01 p-a   BINARY-LONG.
01 p-cls BINARY-LONG.
PROCEDURE DIVISION USING p-a p-cls.
    MOVE 0 TO p-cls
    EVALUATE TRUE
        WHEN p-a <= -1000
            *> a class given by number (anonymous classes)
            COMPUTE p-cls = -1000 - p-a
        WHEN p-a > 0
            MOVE kn-i(p-a) TO n
            CALL "cls_named" USING kn-h(p-a) n p-cls
        WHEN p-a = CO-SELF
            MOVE fr-class(g-fp) TO p-cls
            IF p-cls = 0
                CALL "rt_throw" USING "Error\" 'Cannot use "self" when no class scope is active\'
            END-IF
        WHEN p-a = CO-PARENT
            IF fr-class(g-fp) = 0
                CALL "rt_throw" USING "Error\" 'Cannot use "parent" when no class scope is active\'
            ELSE
                MOVE uc-parent(fr-class(g-fp)) TO p-cls
                IF p-cls = 0
                    CALL "rt_throw" USING "Error\" 'Cannot use "parent" when current class scope has no parent\'
                END-IF
            END-IF
        WHEN p-a = CO-STATIC
            MOVE fr-static(g-fp) TO p-cls
            IF p-cls = 0
                CALL "rt_throw" USING "Error\" 'Cannot use "static" when no class scope is active\'
            END-IF
        WHEN OTHER
            IF sk-t(g-sp) = T-REF
                MOVE sk-h(g-sp) TO bx
                MOVE g-box(bx) TO g-stk(g-sp)
            END-IF
            EVALUATE sk-t(g-sp)
                WHEN T-UOBJ
                    MOVE uo-cls(sk-h(g-sp)) TO p-cls
                WHEN T-CLOSURE
                    MOVE CLS-CLOSURE TO p-cls
                WHEN T-STRING
                    MOVE sk-i(g-sp) TO n
                    CALL "cls_named" USING sk-h(g-sp) n p-cls
                WHEN OTHER
                    CALL "rt_throw" USING "Error\" "Class name must be a valid object or a string\"
            END-EVALUATE
            SUBTRACT 1 FROM g-sp
    END-EVALUATE
    GOBACK.
END PROGRAM cls_operand.

*> obj_new cls h: a new object with the declared properties and their
*> defaults; no constructor is run. h = 0 after an error.
IDENTIFICATION DIVISION.
PROGRAM-ID. obj_new IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
01 k-thr BINARY-LONG.
01 flag  BINARY-LONG.
LOCAL-STORAGE SECTION.
01 sl    BINARY-LONG.
01 sx    BINARY-LONG.
01 src   BINARY-LONG.
01 pp    BINARY-LONG.
01 props BINARY-LONG.
01 h     BINARY-LONG.
LINKAGE SECTION.
01 p-cls BINARY-LONG.
01 p-h   BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-h.
    MOVE 0 TO p-h
    IF g-nuobj >= 300000
        CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
        GOBACK
    END-IF
    ADD 1 TO g-nuobj
    MOVE g-nuobj TO h
    MOVE p-cls TO uo-cls(h)
    MOVE 0 TO uo-ts(h) uo-props(h)
    MOVE uc-layout(p-cls) TO src
    IF src NOT = 0 AND a-n(src) > 0
        CALL "arr_alloc" USING props
        MOVE props TO uo-props(h)
        PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src) OR g-halt NOT = 0
            COMPUTE sx = a-base(src) + sl
            IF e-kt(sx) NOT = 0
                MOVE e-i(sx) TO pp
                IF pp-t(pp) = T-THUNK
                    CALL "vm_thunk" USING pp-val(pp)
                END-IF
                MOVE pp-val(pp) TO v
                IF v-t = T-ARRAY
                    CALL "arr_share" USING v
                END-IF
                MOVE T-STRING TO k-t
                MOVE pp-kh(pp) TO k-h
                MOVE pp-kl(pp) TO k-i
                CALL "arr_set" USING props k v
            END-IF
        END-PERFORM
    END-IF
    MOVE CLS-THROWABLE TO k-thr
    CALL "cls_isa" USING p-cls k-thr flag
    IF flag = 1
        CALL "exc_setup" USING h
    END-IF
    MOVE h TO p-h
    GOBACK.
END PROGRAM obj_new.

*> vm_new a: push a new object of class operand a
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_new IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 msg PIC X(256).
01 w   PIC X(16).
LOCAL-STORAGE SECTION.
01 cls BINARY-LONG.
01 h   BINARY-LONG.
LINKAGE SECTION.
01 p-a BINARY-LONG.
PROCEDURE DIVISION USING p-a.
    CALL "cls_operand" USING p-a cls
    IF cls = 0 GOBACK END-IF
    MOVE SPACES TO w msg
    EVALUATE TRUE
        WHEN cls = CLS-CLOSURE
            CALL "rt_throw" USING "Error\" "Instantiation of class Closure is not allowed\"
            GOBACK
        WHEN cls = CLS-GENERATOR
            CALL "rt_throw" USING "Error\"
                'The "Generator" class is reserved for internal use and cannot be manually instantiated\'
            GOBACK
        WHEN uc-kind(cls) = CK-INTERFACE MOVE "interface" TO w
        WHEN uc-kind(cls) = CK-TRAIT MOVE "trait" TO w
        WHEN uc-kind(cls) = CK-ENUM MOVE "enum" TO w
        WHEN FUNCTION MOD(FUNCTION INTEGER(uc-flags(cls) / CF-ABSTRACT), 2) = 1 MOVE "abstract class" TO w
    END-EVALUATE
    IF w NOT = SPACES
        STRING "Cannot instantiate " FUNCTION TRIM(w) " " uc-name(cls)(1:uc-nlen(cls)) "\"
            DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "Error\" msg
        GOBACK
    END-IF
    CALL "obj_new" USING cls h
    IF h = 0 OR g-halt NOT = 0 GOBACK END-IF
    ADD 1 TO g-sp
    MOVE T-UOBJ TO sk-t(g-sp)
    MOVE h TO sk-h(g-sp)
    MOVE 0 TO sk-i(g-sp)
    GOBACK.
END PROGRAM vm_new.

*> vm_initctor: the new object is on top; open the call of its constructor.
*> Without one the arguments are only discarded (pending kind 3).
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_initctor.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 cls    BINARY-LONG.
01 mm     BINARY-LONG.
01 h      BINARY-LONG.
01 n      BINARY-LONG.
01 kind3  BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 magic  BINARY-LONG.
01 l      BINARY-LONG VALUE 11.
01 ofs    BINARY-LONG.
PROCEDURE DIVISION.
    MOVE sk-h(g-sp) TO h
    MOVE uo-cls(h) TO cls
    MOVE uc-ctor(cls) TO mm
    IF mm = 0
        CALL "vm_push" USING kind3 zero-n zero-n zero-n zero-n
        GOBACK
    END-IF
    IF FUNCTION MOD(mm-flags(mm), 8) NOT = MF-PUBLIC
        MOVE "__construct" TO g-heap(g-kscr + 48:11)
        COMPUTE ofs = g-kscr + 48
        CALL "meth_resolve" USING cls ofs l zero-n mm magic
        IF mm = 0 OR g-halt NOT = 0 GOBACK END-IF
    END-IF
    CALL "vm_push_method" USING mm h cls
    GOBACK.
END PROGRAM vm_initctor.

*> vm_initm name: $obj->name(...). name is a constant, or 0 for a string on
*> the stack above the object. Both are popped and a call is opened.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_initm.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 ofs   BINARY-LONG.
01 len   BINARY-LONG.
01 bx    BINARY-LONG.
01 cls   BINARY-LONG.
01 obj   BINARY-LONG.
01 clo   BINARY-LONG.
01 mm    BINARY-LONG.
01 magic BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 msg   PIC X(512).
01 tn    PIC X(16).
01 l     BINARY-LONG.
01 cv    PIC X(16).
LINKAGE SECTION.
01 p-name BINARY-LONG.
PROCEDURE DIVISION USING p-name.
    IF p-name > 0
        MOVE kn-h(p-name) TO ofs
        MOVE kn-i(p-name) TO len
    ELSE
        IF sk-t(g-sp) NOT = T-STRING
            CALL "rt_throw" USING "Error\" "Method name must be a string\"
            GOBACK
        END-IF
        MOVE sk-h(g-sp) TO ofs
        MOVE sk-i(g-sp) TO len
        SUBTRACT 1 FROM g-sp
    END-IF
    IF sk-t(g-sp) = T-REF
        MOVE sk-h(g-sp) TO bx
        MOVE g-box(bx) TO g-stk(g-sp)
    END-IF
    *> $closure->__invoke() is a call of the closure
    IF sk-t(g-sp) = T-CLOSURE AND len = 8
        IF FUNCTION LOWER-CASE(g-heap(ofs:8)) = "__invoke"
            MOVE g-stk(g-sp) TO cv
            SUBTRACT 1 FROM g-sp
            CALL "vm_pending" USING cv
            GOBACK
        END-IF
    END-IF
    MOVE 0 TO obj clo
    EVALUATE sk-t(g-sp)
        WHEN T-UOBJ
            MOVE sk-h(g-sp) TO obj
            MOVE uo-cls(obj) TO cls
        WHEN T-CLOSURE
            MOVE sk-h(g-sp) TO clo
            MOVE CLS-CLOSURE TO cls
        WHEN OTHER
            CALL "val_typename" USING g-stk(g-sp) tn
            MOVE SPACES TO msg
            MOVE FUNCTION MIN(len, 200) TO l
            STRING "Call to a member function " g-heap(ofs:l) "() on " DELIMITED BY SIZE
                tn DELIMITED BY "\" "\" DELIMITED BY SIZE INTO msg
            CALL "rt_throw" USING "Error\" msg
            GOBACK
    END-EVALUATE
    SUBTRACT 1 FROM g-sp
    CALL "meth_resolve" USING cls ofs len one-n mm magic
    IF mm = 0 OR g-halt NOT = 0 GOBACK END-IF
    CALL "vm_push_method" USING mm obj cls
    IF g-halt NOT = 0 GOBACK END-IF
    MOVE clo TO cl-closure(g-ncl)
    IF magic = 1
        MOVE ofs TO cl-mgh(g-ncl)
        MOVE len TO cl-mgl(g-ncl)
        MOVE 0 TO cl-refmask(g-ncl)
    END-IF
    IF FUNCTION MOD(FUNCTION INTEGER(mm-flags(mm) / MF-STATIC), 2) = 1
        MOVE 0 TO cl-this(g-ncl)
    END-IF
    GOBACK.
END PROGRAM vm_initm.

*> vm_inits class name: C::name(...). self::, parent:: and static:: keep
*> $this and the static:: class of the caller.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_inits.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 ofs   BINARY-LONG.
01 len   BINARY-LONG.
01 cls   BINARY-LONG.
01 a     BINARY-LONG.
LINKAGE SECTION.
01 p-cls  BINARY-LONG.
01 p-name BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-name.
    IF p-name > 0
        MOVE kn-h(p-name) TO ofs
        MOVE kn-i(p-name) TO len
    ELSE
        IF sk-t(g-sp) NOT = T-STRING
            CALL "rt_throw" USING "Error\" "Method name must be a string\"
            GOBACK
        END-IF
        MOVE sk-h(g-sp) TO ofs
        MOVE sk-i(g-sp) TO len
        SUBTRACT 1 FROM g-sp
    END-IF
    MOVE p-cls TO a
    CALL "cls_operand" USING a cls
    IF cls = 0 GOBACK END-IF
    CALL "vm_scall" USING cls a ofs len
    GOBACK.
END PROGRAM vm_inits.

*> vm_scall cls operand off len: open the call of cls::name
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_scall.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 obj     BINARY-LONG.
01 hasthis BINARY-LONG.
01 st      BINARY-LONG.
01 mm      BINARY-LONG.
01 magic   BINARY-LONG.
01 flag    BINARY-LONG.
01 msg     PIC X(512).
01 q       BINARY-LONG.
LINKAGE SECTION.
01 p-cls  BINARY-LONG.
01 p-a    BINARY-LONG.
01 p-off  BINARY-LONG.
01 p-len  BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-a p-off p-len.
    MOVE 0 TO obj hasthis flag
    MOVE fr-this(g-fp) TO obj
    IF obj NOT = 0
        CALL "cls_isa" USING uo-cls(obj) p-cls flag
        IF flag = 1
            MOVE 1 TO hasthis
        ELSE
            MOVE 0 TO obj
        END-IF
    END-IF
    CALL "meth_resolve" USING p-cls p-off p-len hasthis mm magic
    IF mm = 0 OR g-halt NOT = 0 GOBACK END-IF
    MOVE p-cls TO st
    IF FUNCTION MOD(FUNCTION INTEGER(mm-flags(mm) / MF-STATIC), 2) = 1 AND magic = 0
        MOVE 0 TO obj
    ELSE
        IF obj = 0 AND magic = 0
            MOVE mm-cls(mm) TO q
            MOVE SPACES TO msg
            STRING "Non-static method " uc-name(q)(1:uc-nlen(q)) "::"
                FUNCTION TRIM(mm-name(mm)) "() cannot be called statically\"
                DELIMITED BY SIZE INTO msg
            CALL "rt_throw" USING "Error\" msg
            GOBACK
        END-IF
    END-IF
    IF magic = 1 AND mm = uc-scall(p-cls) AND hasthis = 0
        MOVE 0 TO obj
    END-IF
    IF obj NOT = 0
        MOVE uo-cls(obj) TO st
    END-IF
    *> a forwarding call keeps static::
    IF p-a = CO-SELF OR p-a = CO-PARENT
        IF fr-static(g-fp) NOT = 0
            MOVE fr-static(g-fp) TO st
        END-IF
    END-IF
    CALL "vm_push_method" USING mm obj st
    IF g-halt NOT = 0 GOBACK END-IF
    IF magic = 1
        MOVE p-off TO cl-mgh(g-ncl)
        MOVE p-len TO cl-mgl(g-ncl)
        MOVE 0 TO cl-refmask(g-ncl)
    END-IF
    GOBACK.
END PROGRAM vm_scall.

*> vm_run_pending flags result: run the newest pending call to its end and
*> pop its result. flags 1: a callback from a builtin; 5: a call the engine
*> makes itself (__get, offsetGet, constant expressions)
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_run_pending IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 kind      BINARY-LONG.
01 depth     BINARY-LONG.
01 save-line BINARY-LONG.
LINKAGE SECTION.
01 p-flags BINARY-LONG.
01 p-result.
   05 r-t BINARY-LONG.
   05 r-h BINARY-LONG.
   05 r-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-flags p-result.
    MOVE T-NULL TO r-t
    MOVE 0 TO r-h r-i
    IF g-halt NOT = 0 GOBACK END-IF
    MOVE g-line TO save-line
    MOVE cl-kind(g-ncl) TO kind
    MOVE g-fp TO depth
    CALL "vm_invoke" USING p-flags
    IF kind = 1 AND g-halt = 0 AND g-fp > depth
        ADD 1 TO g-vmdepth
        CALL "vm_run"
        SUBTRACT 1 FROM g-vmdepth
    END-IF
    IF g-halt = 0
        MOVE g-stk(g-sp) TO p-result
        SUBTRACT 1 FROM g-sp
        MOVE save-line TO g-line
    END-IF
    GOBACK.
END PROGRAM vm_run_pending.

*> vm_callm obj mm argc args flags result: call a method of obj with argument
*> values (at most 16)
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_callm IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 i    BINARY-LONG.
01 st   BINARY-LONG.
LINKAGE SECTION.
01 p-obj   BINARY-LONG.
01 p-mm    BINARY-LONG.
01 p-argc  BINARY-LONG.
01 p-args.
   05 p-arg OCCURS 16 TIMES.
      10 filler PIC X(16).
01 p-flags BINARY-LONG.
01 p-result PIC X(16).
PROCEDURE DIVISION USING p-obj p-mm p-argc p-args p-flags p-result.
    MOVE uo-cls(p-obj) TO st
    CALL "vm_push_method" USING p-mm p-obj st
    IF g-halt NOT = 0 GOBACK END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > p-argc
        ADD 1 TO g-sp
        CALL "val_deref" USING p-arg(i) g-stk(g-sp)
        CALL "arr_share" USING g-stk(g-sp)
    END-PERFORM
    CALL "vm_run_pending" USING p-flags p-result
    GOBACK.
END PROGRAM vm_callm.

*> vm_thunk cell: evaluate a T-THUNK cell in place (in its class's scope)
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_thunk IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n  BINARY-LONG VALUE 1.
01 zero-n BINARY-LONG VALUE 0.
01 five-n BINARY-LONG VALUE 5.
LOCAL-STORAGE SECTION.
01 fx    BINARY-LONG.
01 scope BINARY-LONG.
01 res.
   05 res-t BINARY-LONG.
   05 res-h BINARY-LONG.
   05 res-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-cell.
    IF c-t NOT = T-THUNK GOBACK END-IF
    MOVE c-h TO fx
    MOVE fn-cls(fx) TO scope
    CALL "vm_push" USING one-n fx zero-n scope scope
    CALL "vm_run_pending" USING five-n res
    IF g-halt = 0
        IF res-t = T-ARRAY
            CALL "arr_share" USING res
        END-IF
        MOVE res TO p-cell
    END-IF
    GOBACK.
END PROGRAM vm_thunk.
