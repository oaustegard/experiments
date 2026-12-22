>>SOURCE FORMAT IS FREE
*> Object operations of the VM: property opcodes, static properties, class
*> constants and enum cases, ::class, class declaration, clone, comparison,
*> __toString. The class tables are built by class.cob / classlink.cob, the
*> property rules are in props.cob.

*> cg_member node: push the name of an N-PROP or N-SPROP node: the constant,
*> or the value of the {expr} / $var name held in n-b
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_member IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 mode-v BINARY-LONG.
LINKAGE SECTION.
01 p-node BINARY-LONG.
PROCEDURE DIVISION USING p-node.
    MOVE 0 TO mode-v
    IF n-b(p-node) = 0
        CALL "emit" USING OP-CONST n-v(p-node) 0
    ELSE
        CALL "cg_expr" USING n-b(p-node) mode-v
    END-IF
    GOBACK.
END PROGRAM cg_member.

*> vm_declclass cls: a class statement that could not be declared early runs
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_declclass IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 ok   BINARY-LONG.
01 miss BINARY-LONG.
01 w    PIC X(10).
01 msg  PIC X(256).
01 l    BINARY-LONG.
LINKAGE SECTION.
01 p-cls BINARY-LONG.
PROCEDURE DIVISION USING p-cls.
    IF uc-decl(p-cls) = 1
        MOVE SPACES TO msg
        STRING "Cannot declare class " uc-name(p-cls)(1:uc-nlen(p-cls))
            ", because the name is already in use\" DELIMITED BY SIZE INTO msg
        *> an anonymous class is declared each time its expression runs
        IF FUNCTION MOD(FUNCTION INTEGER(uc-flags(p-cls) / CF-ANON), 2) = 0
            CALL "rt_fatal_msg" USING msg
        END-IF
        GOBACK
    END-IF
    CALL "cls_link" USING p-cls ok miss
    IF ok = 0 AND miss NOT = 0 AND g-halt = 0
        MOVE "Class" TO w
        IF uc-pname(p-cls) NOT = miss MOVE "Interface" TO w END-IF
        MOVE FUNCTION MIN(kn-i(miss), 200) TO l
        MOVE SPACES TO msg
        STRING FUNCTION TRIM(w) ' "' g-heap(kn-h(miss):l) '" not found\'
            DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "Error\" msg
    END-IF
    GOBACK.
END PROGRAM vm_declclass.

*> obj_at j obj: the object in stack cell j (a reference is followed), 0 if
*> the value is something else
IDENTIFICATION DIVISION.
PROGRAM-ID. obj_at.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 bx BINARY-LONG.
LINKAGE SECTION.
01 p-j   BINARY-LONG.
01 p-obj BINARY-LONG.
PROCEDURE DIVISION USING p-j p-obj.
    IF sk-t(p-j) = T-REF
        MOVE sk-h(p-j) TO bx
        MOVE g-box(bx) TO g-stk(p-j)
    END-IF
    MOVE 0 TO p-obj
    IF sk-t(p-j) = T-UOBJ
        MOVE sk-h(p-j) TO p-obj
    END-IF
    GOBACK.
END PROGRAM obj_at.

*> prop_name j: the name in stack cell j as a string
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_name IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 bx BINARY-LONG.
LINKAGE SECTION.
01 p-j BINARY-LONG.
PROCEDURE DIVISION USING p-j.
    IF sk-t(p-j) = T-REF
        MOVE sk-h(p-j) TO bx
        MOVE g-box(bx) TO g-stk(p-j)
    END-IF
    IF sk-t(p-j) NOT = T-STRING
        CALL "val_str" USING g-stk(p-j) g-stk(p-j)
    END-IF
    GOBACK.
END PROGRAM prop_name.

*> prop_nonobj j verb: an access to a property of something that is not an
*> object. verb 1 read (a warning), 2 write (an Error)
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_nonobj IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 tn  PIC X(16).
01 msg PIC X(512).
01 l   BINARY-LONG.
01 nmc.
   05 nm-t BINARY-LONG.
   05 nm-h BINARY-LONG.
   05 nm-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
01 p-name PIC X(16).
01 p-verb BINARY-LONG.
PROCEDURE DIVISION USING p-cell p-name p-verb.
    MOVE p-name TO nmc
    MOVE FUNCTION MIN(nm-i, 200) TO l
    MOVE "null" TO tn
    IF c-t NOT = T-UNDEF
        CALL "val_typename" USING p-cell tn
    END-IF
    MOVE SPACES TO msg
    IF p-verb = 1
        STRING 'Attempt to read property "' g-heap(nm-h:l) '" on ' DELIMITED BY SIZE
            tn DELIMITED BY "\" "\" DELIMITED BY SIZE INTO msg
        CALL "rt_warn" USING msg
    ELSE
        STRING 'Attempt to assign property "' g-heap(nm-h:l) '" on ' DELIMITED BY SIZE
            tn DELIMITED BY "\" "\" DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "Error\" msg
    END-IF
    GOBACK.
END PROGRAM prop_nonobj.

*> vm_propget quiet: [object name] -> value
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_propget IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
LOCAL-STORAGE SECTION.
01 j   BINARY-LONG.
01 obj BINARY-LONG.
01 n   BINARY-LONG.
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
01 nm PIC X(16).
LINKAGE SECTION.
01 p-quiet BINARY-LONG.
PROCEDURE DIVISION USING p-quiet.
    CALL "prop_name" USING g-sp
    COMPUTE j = g-sp - 1
    CALL "obj_at" USING j obj
    IF obj = 0
        IF p-quiet = 0
            CALL "prop_nonobj" USING g-stk(j) g-stk(g-sp) one-n
        END-IF
        MOVE T-NULL TO sk-t(j)
        MOVE 0 TO sk-h(j) sk-i(j)
        SUBTRACT 1 FROM g-sp
        GOBACK
    END-IF
    *> the name and object stay on the stack while __get runs above them
    MOVE g-stk(g-sp) TO nm
    MOVE g-sp TO n
    CALL "prop_read" USING obj nm p-quiet v
    IF g-halt = 0
        MOVE n TO g-sp
        MOVE v TO g-stk(j)
        SUBTRACT 1 FROM g-sp
    END-IF
    GOBACK.
END PROGRAM vm_propget.

*> vm_propset: [object name value] -> value
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_propset IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 two-n BINARY-LONG VALUE 2.
LOCAL-STORAGE SECTION.
01 j   BINARY-LONG.
01 obj BINARY-LONG.
01 n   BINARY-LONG.
01 v   PIC X(16).
01 nm  PIC X(16).
PROCEDURE DIVISION.
    COMPUTE j = g-sp - 1
    CALL "prop_name" USING j
    MOVE g-stk(j) TO nm
    SUBTRACT 2 FROM g-sp GIVING j
    CALL "obj_at" USING j obj
    IF obj = 0
        CALL "prop_nonobj" USING g-stk(j) nm two-n
        GOBACK
    END-IF
    MOVE g-stk(g-sp) TO v
    MOVE g-sp TO n
    CALL "prop_write" USING obj nm v
    IF g-halt = 0
        MOVE n TO g-sp
        MOVE v TO g-stk(j)
        SUBTRACT 2 FROM g-sp
    END-IF
    GOBACK.
END PROGRAM vm_propset.

*> vm_proploc rmw: [object name] -> location of the property
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_proploc IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 two-n BINARY-LONG VALUE 2.
LOCAL-STORAGE SECTION.
01 j    BINARY-LONG.
01 obj  BINARY-LONG.
01 n    BINARY-LONG.
01 slot BINARY-LONG.
01 nm   PIC X(16).
LINKAGE SECTION.
01 p-rmw BINARY-LONG.
PROCEDURE DIVISION USING p-rmw.
    CALL "prop_name" USING g-sp
    MOVE g-stk(g-sp) TO nm
    COMPUTE j = g-sp - 1
    CALL "obj_at" USING j obj
    IF obj = 0
        CALL "prop_nonobj" USING g-stk(j) nm two-n
        GOBACK
    END-IF
    MOVE g-sp TO n
    CALL "prop_loc" USING obj nm p-rmw slot
    IF g-halt = 0 AND slot NOT = 0
        MOVE n TO g-sp
        MOVE T-LOC TO sk-t(j)
        MOVE 3 TO sk-h(j)
        MOVE slot TO sk-i(j)
        SUBTRACT 1 FROM g-sp
    END-IF
    GOBACK.
END PROGRAM vm_proploc.

*> vm_incdecprop mode: [object name] -> the value of ++$o->p and friends;
*> mode is OP-INCDEC's b
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_incdecprop IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 zero-n BINARY-LONG VALUE 0.
01 two-n  BINARY-LONG VALUE 2.
LOCAL-STORAGE SECTION.
01 j    BINARY-LONG.
01 obj  BINARY-LONG.
01 n    BINARY-LONG.
01 k    BINARY-LONG.
01 m    BINARY-LONG.
01 nm   PIC X(16).
01 v    PIC X(16).
01 r    PIC X(16).
LINKAGE SECTION.
01 p-mode BINARY-LONG.
PROCEDURE DIVISION USING p-mode.
    DIVIDE p-mode BY 4 GIVING k REMAINDER m
    CALL "prop_name" USING g-sp
    MOVE g-stk(g-sp) TO nm
    COMPUTE j = g-sp - 1
    CALL "obj_at" USING j obj
    IF obj = 0
        CALL "prop_nonobj" USING g-stk(j) nm two-n
        GOBACK
    END-IF
    MOVE g-sp TO n
    CALL "prop_read" USING obj nm zero-n v
    IF g-halt NOT = 0 GOBACK END-IF
    CALL "vm_incdec" USING v m r
    IF g-halt NOT = 0 GOBACK END-IF
    CALL "prop_write" USING obj nm v
    IF g-halt NOT = 0 GOBACK END-IF
    MOVE r TO g-stk(j)
    MOVE j TO g-sp
    IF k = 1 SUBTRACT 1 FROM g-sp END-IF
    GOBACK.
END PROGRAM vm_incdecprop.

*> sprop_find operand: [name] or [class name] -> the slot of static property
*> name in its class's table, popping both; 0 after an Error
IDENTIFICATION DIVISION.
PROGRAM-ID. sprop_find IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 msg  PIC X(512).
01 w    PIC X(10).
01 cls  BINARY-LONG.
01 pp   BINARY-LONG.
01 ofs  BINARY-LONG.
01 len  BINARY-LONG.
01 f1   BINARY-LONG.
01 f2   BINARY-LONG.
01 scope BINARY-LONG.
01 bx   BINARY-LONG.
01 tmp  PIC X(16).
01 nmc.
   05 nm-t BINARY-LONG.
   05 nm-h BINARY-LONG.
   05 nm-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-a    BINARY-LONG.
01 p-slot BINARY-LONG.
01 p-quiet BINARY-LONG.
PROCEDURE DIVISION USING p-a p-slot p-quiet.
    MOVE 0 TO p-slot
    CALL "prop_name" USING g-sp
    MOVE g-stk(g-sp) TO nmc
    SUBTRACT 1 FROM g-sp
    CALL "cls_operand" USING p-a cls
    IF cls = 0 GOBACK END-IF
    MOVE nm-h TO ofs
    MOVE nm-i TO len
    CALL "tab_get" USING uc-props(cls) ofs len pp
    IF pp NOT = 0
        IF FUNCTION MOD(FUNCTION INTEGER(pp-flags(pp) / MF-STATIC), 2) = 0 MOVE 0 TO pp END-IF
    END-IF
    MOVE FUNCTION MIN(len, 200) TO len
    MOVE SPACES TO msg
    IF pp = 0
        STRING "Access to undeclared static property " uc-name(cls)(1:uc-nlen(cls))
            "::$" g-heap(ofs:len) "\" DELIMITED BY SIZE INTO msg
        IF p-quiet = 0 CALL "rt_throw" USING "Error\" msg END-IF
        GOBACK
    END-IF
    IF FUNCTION MOD(pp-flags(pp), 2) = 0
        MOVE fr-class(g-fp) TO scope
        MOVE 0 TO f1 f2
        MOVE "private" TO w
        IF FUNCTION MOD(FUNCTION INTEGER(pp-flags(pp) / MF-PROTECTED), 2) = 1
            MOVE "protected" TO w
            IF scope NOT = 0
                CALL "cls_isa" USING scope pp-cls(pp) f1
                CALL "cls_isa" USING pp-cls(pp) scope f2
            END-IF
        ELSE
            IF scope = pp-cls(pp) MOVE 1 TO f1 END-IF
        END-IF
        IF f1 = 0 AND f2 = 0
            STRING "Cannot access " FUNCTION TRIM(w) " property " uc-name(cls)(1:uc-nlen(cls))
                "::$" g-heap(ofs:len) "\" DELIMITED BY SIZE INTO msg
            IF p-quiet = 0 CALL "rt_throw" USING "Error\" msg END-IF
            GOBACK
        END-IF
    END-IF
    CALL "arr_find" USING uc-sp(cls) nmc p-slot
    IF p-slot = 0
        STRING "Access to undeclared static property " uc-name(cls)(1:uc-nlen(cls))
            "::$" g-heap(ofs:len) "\" DELIMITED BY SIZE INTO msg
        IF p-quiet = 0 CALL "rt_throw" USING "Error\" msg END-IF
        GOBACK
    END-IF
    *> a default that is a constant expression is computed on first use
    IF e-t(p-slot) = T-REF
        MOVE e-h(p-slot) TO bx
        IF bx-t(bx) = T-THUNK
            CALL "vm_thunk" USING g-box(bx)
        END-IF
    END-IF
    GOBACK.
END PROGRAM sprop_find.

*> vm_sproploc operand: push the location of a static property
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_sproploc IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 slot BINARY-LONG.
01 zero-n BINARY-LONG VALUE 0.
LINKAGE SECTION.
01 p-a BINARY-LONG.
PROCEDURE DIVISION USING p-a.
    CALL "sprop_find" USING p-a slot zero-n
    IF slot = 0 GOBACK END-IF
    ADD 1 TO g-sp
    MOVE T-LOC TO sk-t(g-sp)
    MOVE 3 TO sk-h(g-sp)
    MOVE slot TO sk-i(g-sp)
    GOBACK.
END PROGRAM vm_sproploc.

*> vm_spropget operand: push the value of a static property
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_spropget IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 slot BINARY-LONG.
01 bx   BINARY-LONG.
LINKAGE SECTION.
01 p-a BINARY-LONG.
01 p-quiet BINARY-LONG.
PROCEDURE DIVISION USING p-a p-quiet.
    CALL "sprop_find" USING p-a slot p-quiet
    IF slot = 0
        IF p-quiet = 1 AND g-halt = 0
            ADD 1 TO g-sp
            MOVE T-NULL TO sk-t(g-sp)
            MOVE 0 TO sk-h(g-sp) sk-i(g-sp)
        END-IF
        GOBACK
    END-IF
    ADD 1 TO g-sp
    IF e-t(slot) = T-REF
        MOVE e-h(slot) TO bx
        MOVE g-box(bx) TO g-stk(g-sp)
    ELSE
        MOVE e-val(slot) TO g-stk(g-sp)
    END-IF
    IF sk-t(g-sp) = T-ARRAY
        CALL "arr_share" USING g-stk(g-sp)
    END-IF
    GOBACK.
END PROGRAM vm_spropget.

*> const_value cc out: the value of class constant record cc, evaluated (and,
*> for an enum case, made into its object) on first use
IDENTIFICATION DIVISION.
PROGRAM-ID. const_value IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 l4  BINARY-LONG VALUE 4.
01 l5  BINARY-LONG VALUE 5.
LOCAL-STORAGE SECTION.
01 msg PIC X(256).
01 l   BINARY-LONG.
01 cls BINARY-LONG.
01 h   BINARY-LONG.
01 nmv.
   05 nm-t BINARY-LONG.
   05 nm-h BINARY-LONG.
   05 nm-i BINARY-DOUBLE SIGNED.
01 bk  PIC X(16).
LINKAGE SECTION.
01 p-cc  BINARY-LONG.
01 p-out PIC X(16).
PROCEDURE DIVISION USING p-cc p-out.
    MOVE cc-cls(p-cc) TO cls
    IF cc-state(p-cc) = 1
        MOVE SPACES TO msg
        MOVE cc-l(p-cc) TO l
        STRING "Cannot declare self-referencing constant " uc-name(cls)(1:uc-nlen(cls))
            "::" g-heap(cc-h(p-cc):l) "\" DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "Error\" msg
        GOBACK
    END-IF
    IF cc-state(p-cc) = 0
        MOVE 1 TO cc-state(p-cc)
        IF cc-t(p-cc) = T-THUNK
            CALL "vm_thunk" USING cc-val(p-cc)
        END-IF
        IF g-halt NOT = 0
            MOVE 0 TO cc-state(p-cc)
            GOBACK
        END-IF
        IF FUNCTION MOD(FUNCTION INTEGER(cc-flags(p-cc) / MF-CASE), 2) = 1
            MOVE cc-val(p-cc) TO bk
            CALL "obj_new" USING cls h
            IF h = 0 GOBACK END-IF
            MOVE T-STRING TO nm-t
            MOVE cc-h(p-cc) TO nm-h
            MOVE cc-l(p-cc) TO nm-i
            CALL "exc_put" USING h "name" l4 nmv
            IF uc-pfirst(cls) NOT = 0 AND pp-next(uc-pfirst(cls)) NOT = 0
                CALL "exc_put" USING h "value" l5 bk
            END-IF
            MOVE T-UOBJ TO cc-t(p-cc)
            MOVE h TO cc-vh(p-cc)
            MOVE 0 TO cc-vi(p-cc)
        END-IF
        MOVE 2 TO cc-state(p-cc)
    END-IF
    MOVE cc-val(p-cc) TO p-out
    GOBACK.
END PROGRAM const_value.

*> cls_const cls off len out: C::NAME as the running code sees it
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_const IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 msg PIC X(512).
01 w   PIC X(10).
01 cc  BINARY-LONG.
01 l   BINARY-LONG.
01 f1  BINARY-LONG.
01 f2  BINARY-LONG.
01 scope BINARY-LONG.
LINKAGE SECTION.
01 p-cls BINARY-LONG.
01 p-off BINARY-LONG.
01 p-len BINARY-LONG.
01 p-out PIC X(16).
PROCEDURE DIVISION USING p-cls p-off p-len p-out.
    CALL "tab_get" USING uc-consts(p-cls) p-off p-len cc
    MOVE FUNCTION MIN(p-len, 200) TO l
    MOVE SPACES TO msg
    IF cc = 0
        STRING "Undefined constant " uc-name(p-cls)(1:uc-nlen(p-cls)) "::"
            g-heap(p-off:l) "\" DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "Error\" msg
        GOBACK
    END-IF
    IF FUNCTION MOD(cc-flags(cc), 2) = 0
            AND FUNCTION MOD(FUNCTION INTEGER(cc-flags(cc) / MF-CASE), 2) = 0
        MOVE fr-class(g-fp) TO scope
        MOVE 0 TO f1 f2
        MOVE "private" TO w
        IF FUNCTION MOD(FUNCTION INTEGER(cc-flags(cc) / MF-PROTECTED), 2) = 1
            MOVE "protected" TO w
            IF scope NOT = 0
                CALL "cls_isa" USING scope cc-cls(cc) f1
                CALL "cls_isa" USING cc-cls(cc) scope f2
            END-IF
        ELSE
            IF FUNCTION MOD(FUNCTION INTEGER(cc-flags(cc) / MF-PRIVATE), 2) = 0
                MOVE 1 TO f1
            END-IF
            IF scope = cc-cls(cc) MOVE 1 TO f1 END-IF
        END-IF
        IF f1 = 0 AND f2 = 0
            STRING "Cannot access " FUNCTION TRIM(w) " constant " uc-name(p-cls)(1:uc-nlen(p-cls))
                "::" g-heap(p-off:l) "\" DELIMITED BY SIZE INTO msg
            CALL "rt_throw" USING "Error\" msg
            GOBACK
        END-IF
    END-IF
    CALL "const_value" USING cc p-out
    GOBACK.
END PROGRAM cls_const.

*> vm_clsconst operand name: push C::NAME
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_clsconst IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 cls BINARY-LONG.
01 ofs BINARY-LONG.
01 len BINARY-LONG.
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-a    BINARY-LONG.
01 p-name BINARY-LONG.
PROCEDURE DIVISION USING p-a p-name.
    CALL "cls_operand" USING p-a cls
    IF cls = 0 GOBACK END-IF
    MOVE kn-h(p-name) TO ofs
    MOVE kn-i(p-name) TO len
    MOVE T-NULL TO v-t
    MOVE 0 TO v-h v-i
    CALL "cls_const" USING cls ofs len v
    IF g-halt NOT = 0 GOBACK END-IF
    ADD 1 TO g-sp
    MOVE v TO g-stk(g-sp)
    IF v-t = T-ARRAY
        CALL "arr_share" USING g-stk(g-sp)
    END-IF
    GOBACK.
END PROGRAM vm_clsconst.

*> vm_clsconstd operand: C::{name}, a constant whose name is computed at run
*> time. The name is on top of the stack and, for CO-STACK, the class is under
*> it: the name is popped first, then the class is resolved, as PHP does, and
*> only then the name is checked. A name of "class" (any case) is C::class.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_clsconstd IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 cls BINARY-LONG.
01 ofs BINARY-LONG.
01 len BINARY-LONG.
01 l   BINARY-LONG.
01 msg PIC X(512).
01 tn  PIC X(16).
01 nm.
   05 nm-t BINARY-LONG.
   05 nm-h BINARY-LONG.
   05 nm-i BINARY-DOUBLE SIGNED.
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-a    BINARY-LONG.
PROCEDURE DIVISION USING p-a.
    MOVE sk-t(g-sp) TO nm-t
    MOVE sk-h(g-sp) TO nm-h
    MOVE sk-i(g-sp) TO nm-i
    SUBTRACT 1 FROM g-sp
    CALL "cls_operand" USING p-a cls
    IF cls = 0 GOBACK END-IF
    IF nm-t NOT = T-STRING
        CALL "val_typename" USING nm tn
        MOVE SPACES TO msg
        STRING "Cannot use value of type " DELIMITED BY SIZE
            tn DELIMITED BY "\"
            " as class constant name" DELIMITED BY SIZE
            "\" DELIMITED BY SIZE
            INTO msg
        CALL "rt_throw" USING "TypeError\" msg
        GOBACK
    END-IF
    MOVE nm-h TO ofs
    MOVE nm-i TO len
    IF len = 0
        *> no zero-length reference into the heap: the name is simply undefined
        MOVE SPACES TO msg
        STRING "Undefined constant " uc-name(cls)(1:uc-nlen(cls)) "::\" DELIMITED BY SIZE
            INTO msg
        CALL "rt_throw" USING "Error\" msg
        GOBACK
    END-IF
    IF len = 5
        IF FUNCTION UPPER-CASE(g-heap(ofs:5)) = "CLASS"
            MOVE uc-nlen(cls) TO l
            ADD 1 TO g-sp
            CALL "str_make" USING uc-name(cls)(1:l) l g-stk(g-sp)
            GOBACK
        END-IF
    END-IF
    MOVE T-NULL TO v-t
    MOVE 0 TO v-h v-i
    CALL "cls_const" USING cls ofs len v
    IF g-halt NOT = 0 GOBACK END-IF
    ADD 1 TO g-sp
    MOVE v TO g-stk(g-sp)
    IF v-t = T-ARRAY
        CALL "arr_share" USING g-stk(g-sp)
    END-IF
    GOBACK.
END PROGRAM vm_clsconstd.

*> vm_clsname operand: push the class name of self::class, static::class, ...
*> or of the object on the stack ($o::class)
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_clsname IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 cls BINARY-LONG.
01 l   BINARY-LONG.
01 nm  PIC X(48).
01 tn  PIC X(16).
01 msg PIC X(256).
01 bx  BINARY-LONG.
LINKAGE SECTION.
01 p-a BINARY-LONG.
PROCEDURE DIVISION USING p-a.
    IF p-a = CO-STACK
        IF sk-t(g-sp) = T-REF
            MOVE sk-h(g-sp) TO bx
            MOVE g-box(bx) TO g-stk(g-sp)
        END-IF
        EVALUATE sk-t(g-sp)
            WHEN T-UOBJ
                MOVE uo-cls(sk-h(g-sp)) TO cls
            WHEN T-CLOSURE
                MOVE CLS-CLOSURE TO cls
            WHEN OTHER
                CALL "val_typename" USING g-stk(g-sp) tn
                MOVE SPACES TO msg
                STRING 'Cannot use "::class" on ' DELIMITED BY SIZE
                    tn DELIMITED BY "\" "\" DELIMITED BY SIZE INTO msg
                CALL "rt_throw" USING "TypeError\" msg
                GOBACK
        END-EVALUATE
        SUBTRACT 1 FROM g-sp
    ELSE
        CALL "cls_operand" USING p-a cls
        IF cls = 0 GOBACK END-IF
    END-IF
    MOVE uc-name(cls) TO nm
    MOVE uc-nlen(cls) TO l
    ADD 1 TO g-sp
    CALL "str_make" USING nm l g-stk(g-sp)
    GOBACK.
END PROGRAM vm_clsname.

*> vm_clone: [object] -> a shallow copy of it, then __clone
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_clone IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 zero-n BINARY-LONG VALUE 0.
01 five-n BINARY-LONG VALUE 5.
01 one-n  BINARY-LONG VALUE 1.
01 l7     BINARY-LONG VALUE 7.
01 msg    PIC X(256).
LOCAL-STORAGE SECTION.
01 obj   BINARY-LONG.
01 cls   BINARY-LONG.
01 h     BINARY-LONG.
01 sl    BINARY-LONG.
01 sx    BINARY-LONG.
01 src   BINARY-LONG.
01 dst   BINARY-LONG.
01 mm    BINARY-LONG.
01 magic BINARY-LONG.
01 ofs   BINARY-LONG.
01 kv    PIC X(16).
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
01 args PIC X(256).
01 argc  BINARY-LONG VALUE 0.
01 res   PIC X(16).
PROCEDURE DIVISION.
    CALL "obj_at" USING g-sp obj
    IF obj = 0
        IF sk-t(g-sp) = T-CLOSURE
            ADD 1 TO g-nclos
            MOVE g-clos(sk-h(g-sp)) TO g-clos(g-nclos)
            MOVE g-nclos TO sk-h(g-sp)
        ELSE
            CALL "rt_throw" USING "Error\" "__clone method called on non-object\"
        END-IF
        GOBACK
    END-IF
    MOVE uo-cls(obj) TO cls
    IF uc-kind(cls) = CK-ENUM OR cls = CLS-GENERATOR
        MOVE SPACES TO msg
        STRING "Trying to clone an uncloneable object of class " uc-name(cls)(1:uc-nlen(cls))
            "\" DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "Error\" msg
        GOBACK
    END-IF
    MOVE 0 TO mm
    MOVE "__clone" TO g-heap(g-kscr + 48:7)
    COMPUTE ofs = g-kscr + 48
    CALL "cls_meth" USING cls ofs l7 mm
    IF mm NOT = 0
        IF FUNCTION MOD(mm-flags(mm), 2) = 0
            CALL "meth_resolve" USING cls ofs l7 zero-n mm magic
            IF mm = 0 OR g-halt NOT = 0 GOBACK END-IF
        END-IF
    END-IF
    ADD 1 TO g-nuobj
    MOVE g-nuobj TO h
    MOVE g-uo(obj) TO g-uo(h)
    MOVE uo-props(obj) TO src
    IF src NOT = 0
        CALL "arr_alloc" USING dst
        MOVE dst TO uo-props(h)
        PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src)
            COMPUTE sx = a-base(src) + sl
            IF e-kt(sx) NOT = 0
                MOVE e-val(sx) TO v
                IF v-t = T-ARRAY
                    CALL "arr_share" USING v
                    MOVE v TO e-val(sx)
                END-IF
                CALL "arr_key" USING sx kv
                CALL "arr_set" USING dst kv v
            END-IF
        END-PERFORM
    END-IF
    MOVE h TO sk-h(g-sp)
    IF mm NOT = 0
        CALL "vm_callm" USING h mm argc args five-n res
    END-IF
    GOBACK.
END PROGRAM vm_clone.

*> obj_cmp a b res: loose comparison where a or b is an object (val_cmp).
*> Objects of one class compare by their properties; of two classes they are
*> uncomparable (res 1). An object against null or a bool compares as true.
IDENTIFICATION DIVISION.
PROGRAM-ID. obj_cmp IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 msg PIC X(256).
LOCAL-STORAGE SECTION.
01 fa BINARY-LONG.
01 fb BINARY-LONG.
01 cn    PIC X(48).
01 cnl   BINARY-LONG.
01 x.
   05 x-t BINARY-LONG.
   05 x-h BINARY-LONG.
   05 x-i BINARY-DOUBLE SIGNED.
01 y.
   05 y-t BINARY-LONG.
   05 y-h BINARY-LONG.
   05 y-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 b.
   05 b-t BINARY-LONG.
   05 b-h BINARY-LONG.
   05 b-i BINARY-DOUBLE SIGNED.
01 res BINARY-LONG.
PROCEDURE DIVISION USING a b res.
    MOVE 0 TO res
    IF a-t = T-UOBJ AND b-t = T-UOBJ
        IF a-h = b-h GOBACK END-IF
        IF uo-cls(a-h) NOT = uo-cls(b-h) OR uc-kind(uo-cls(a-h)) = CK-ENUM
            MOVE 1 TO res
            GOBACK
        END-IF
        IF uo-ts(a-h) < uo-ts(b-h) MOVE -1 TO res GOBACK END-IF
        IF uo-ts(a-h) > uo-ts(b-h) MOVE 1 TO res GOBACK END-IF
        IF uo-props(a-h) NOT = 0 AND uo-props(b-h) NOT = 0
            MOVE T-ARRAY TO x-t y-t
            MOVE uo-props(a-h) TO x-h
            MOVE uo-props(b-h) TO y-h
            MOVE 0 TO x-i y-i
            CALL "val_cmp" USING x y res
        END-IF
        GOBACK
    END-IF
    IF (a-t = T-UOBJ OR b-t = T-UOBJ)
            AND (a-t = T-UOBJ OR a-t = T-NULL OR a-t = T-TRUE OR a-t = T-FALSE)
            AND (b-t = T-UOBJ OR b-t = T-NULL OR b-t = T-TRUE OR b-t = T-FALSE)
        CALL "val_bool" USING a fa
        CALL "val_bool" USING b fb
        IF fa < fb MOVE -1 TO res END-IF
        IF fa > fb MOVE 1 TO res END-IF
        GOBACK
    END-IF
    *> an object with __toString compares to a string as that string
    IF a-t = T-UOBJ AND b-t = T-STRING AND uc-tostr(uo-cls(a-h)) NOT = 0
        CALL "val_str" USING a x
        CALL "val_cmp" USING x b res
        GOBACK
    END-IF
    IF b-t = T-UOBJ AND a-t = T-STRING AND uc-tostr(uo-cls(b-h)) NOT = 0
        CALL "val_str" USING b y
        CALL "val_cmp" USING a y res
        GOBACK
    END-IF
    *> an object compared with a number is converted to that number (warning, 1)
    IF (a-t = T-UOBJ AND (b-t = T-INT OR b-t = T-FLOAT))
            OR (b-t = T-UOBJ AND (a-t = T-INT OR a-t = T-FLOAT))
        MOVE a TO x
        MOVE b TO y
        IF a-t = T-UOBJ
            PERFORM OBJ-AS-NUMBER-X
        END-IF
        IF b-t = T-UOBJ
            PERFORM OBJ-AS-NUMBER-Y
        END-IF
        CALL "val_cmp" USING x y res
        GOBACK
    END-IF
    IF a-t = T-UOBJ
        MOVE 1 TO res
    ELSE
        MOVE -1 TO res
    END-IF
    GOBACK.

*> the object x becomes 1 (or 1.0) after a notice, as PHP does against a number
OBJ-AS-NUMBER-X.
    PERFORM OBJ-NOTICE-NUMBER
    IF y-t = T-INT
        MOVE T-INT TO x-t
        MOVE 1 TO x-i
    ELSE
        MOVE T-FLOAT TO x-t
        MOVE 4607182418800017408 TO x-i
    END-IF
    MOVE 0 TO x-h.

OBJ-AS-NUMBER-Y.
    PERFORM OBJ-NOTICE-NUMBER
    IF x-t = T-INT
        MOVE T-INT TO y-t
        MOVE 1 TO y-i
    ELSE
        MOVE T-FLOAT TO y-t
        MOVE 4607182418800017408 TO y-i
    END-IF
    MOVE 0 TO y-h.

OBJ-NOTICE-NUMBER.
    IF a-t = T-UOBJ
        CALL "obj_class_name" USING a-h cn cnl
    ELSE
        CALL "obj_class_name" USING b-h cn cnl
    END-IF
    MOVE SPACES TO msg
    IF y-t = T-INT OR x-t = T-INT
        STRING "Object of class " DELIMITED BY SIZE
            cn(1:cnl) DELIMITED BY SIZE
            " could not be converted to int\" DELIMITED BY SIZE INTO msg
    ELSE
        STRING "Object of class " DELIMITED BY SIZE
            cn(1:cnl) DELIMITED BY SIZE
            " could not be converted to float\" DELIMITED BY SIZE INTO msg
    END-IF
    CALL "rt_message" USING "Notice\" msg g-line.
END PROGRAM obj_cmp.

*> obj_class_name h name len: the declared name of the class of object h
IDENTIFICATION DIVISION.
PROGRAM-ID. obj_class_name.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 ci BINARY-LONG.
LINKAGE SECTION.
01 p-h    BINARY-LONG.
01 p-name PIC X(48).
01 p-len  BINARY-LONG.
PROCEDURE DIVISION USING p-h p-name p-len.
    MOVE uo-cls(p-h) TO ci
    MOVE uc-name(ci) TO p-name
    MOVE uc-nlen(ci) TO p-len
    *> an anonymous class's name goes on past a NUL, as PHP's does
    IF FUNCTION MOD(FUNCTION INTEGER(uc-flags(ci) / CF-ANON), 2) = 1 AND p-len < 40
        MOVE X"00" TO p-name(p-len + 1:1)
        MOVE g-filepath(1:g-filelen) TO p-name(p-len + 2:)
        COMPUTE p-len = FUNCTION MIN(48, p-len + 1 + g-filelen)
    END-IF
    GOBACK.
END PROGRAM obj_class_name.

*> obj_instanceof h name flag: is object h an instance of the class called name
IDENTIFICATION DIVISION.
PROGRAM-ID. obj_instanceof.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 ci BINARY-LONG.
LINKAGE SECTION.
01 p-h    BINARY-LONG.
01 p-name PIC X(48).
01 p-flag BINARY-LONG.
PROCEDURE DIVISION USING p-h p-name p-flag.
    CALL "cls_find" USING p-name ci
    CALL "cls_isa" USING uo-cls(p-h) ci p-flag
    GOBACK.
END PROGRAM obj_instanceof.

*> obj_tostring a o: the string of an object, through __toString
IDENTIFICATION DIVISION.
PROGRAM-ID. obj_tostring IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 five-n BINARY-LONG VALUE 5.
01 cn    PIC X(48).
01 cnl   BINARY-LONG.
01 msg   PIC X(256).
01 l     BINARY-LONG.
LOCAL-STORAGE SECTION.
01 obj   BINARY-LONG.
01 mm    BINARY-LONG.
01 argc  BINARY-LONG VALUE 0.
01 args  PIC X(256).
01 res.
   05 res-t BINARY-LONG.
   05 res-h BINARY-LONG.
   05 res-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 o.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING a o.
    MOVE a-h TO obj
    MOVE uc-tostr(uo-cls(obj)) TO mm
    IF mm = 0
        CALL "obj_class_name" USING obj cn cnl
        MOVE SPACES TO msg
        STRING "Object of class " cn(1:cnl) " could not be converted to string\"
            DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "Error\" msg
        MOVE 0 TO l
        CALL "str_make" USING msg l o
        GOBACK
    END-IF
    CALL "vm_callm" USING obj mm argc args five-n res
    IF g-halt = 0 AND res-t = T-STRING
        MOVE res TO o
    ELSE
        MOVE 0 TO l
        CALL "str_make" USING msg l o
    END-IF
    GOBACK.
END PROGRAM obj_tostring.
