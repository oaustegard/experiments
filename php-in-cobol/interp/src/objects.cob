>>SOURCE FORMAT IS FREE
*> Static properties of user classes and the properties of objects (stdClass
*> and the other plain classes). The classes and objects are the tables of
*> objs.cob: uc-* (class index) and uo-* (object index). A property is a named
*> slot of an array (uo-props for an object, uc-sp for a class): a location
*> (T-LOC kind 3, a g-ent slot) reaches one like an array element, so $o->a[k] = v
*> and C::$a[k] = v take the same path as $a[k] = v.
*> A class statement runs vm_declclass (uc-decl = 1) and then declares each
*> static property with its default (vm_declsprop). Not here: methods,
*> constructors, inheritance, instance property defaults.

*> cg_class kc idx: index in g-uc of the class named by the constant kc, 0 when
*> there is no such class or it cannot be used (CK-BAD).
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_class IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 nm   PIC X(48).
01 l    BINARY-LONG.
LINKAGE SECTION.
01 p-kc  BINARY-LONG.
01 p-idx BINARY-LONG.
PROCEDURE DIVISION USING p-kc p-idx.
    MOVE 0 TO p-idx
    IF p-kc = 0
        GOBACK
    END-IF
    MOVE SPACES TO nm
    MOVE FUNCTION MIN(kn-i(p-kc), 48) TO l
    IF l > 0 MOVE g-heap(kn-h(p-kc):l) TO nm(1:l) END-IF
    CALL "cls_find" USING nm p-idx
    IF p-idx NOT = 0 AND uc-kind(p-idx) = CK-BAD
        MOVE 0 TO p-idx
    END-IF
    GOBACK.
END PROGRAM cg_class.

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

*> cg_spropcls node cls: the class index of a static property node C::$p.
*> cls is 0 when the class is not named by a plain name (self::, $x::, ...).
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_spropcls IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 lft BINARY-LONG.
LINKAGE SECTION.
01 p-node BINARY-LONG.
01 p-cls  BINARY-LONG.
PROCEDURE DIVISION USING p-node p-cls.
    MOVE 0 TO p-cls
    MOVE n-a(p-node) TO lft
    IF lft NOT = 0 AND n-v(lft) NOT = 0 AND n-kind(lft) = N-CONST
        CALL "cg_class" USING n-v(lft) p-cls
    END-IF
    GOBACK.
END PROGRAM cg_spropcls.

*> cg_classdecl node: a class statement. A plain class (CK-PLAIN) is declared
*> (OP-DECLCLASS), then each of its static properties gets its default in
*> order (OP-DECLSPROP pops each one). Any other class reports it when it runs.
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_classdecl IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 cls    BINARY-LONG.
01 item   BINARY-LONG.
01 ty     BINARY-LONG.
01 kc     BINARY-LONG.
01 mode-v BINARY-LONG.
LINKAGE SECTION.
01 p-node BINARY-LONG.
PROCEDURE DIVISION USING p-node.
    MOVE 0 TO mode-v cls
    MOVE n-v(p-node) TO cls
    IF cls = 0 OR uc-kind(cls) NOT = CK-PLAIN
        CALL "emit" USING OP-UNSUPPORTED 1 0
        GOBACK
    END-IF
    CALL "emit" USING OP-DECLCLASS cls 0
    MOVE n-b(p-node) TO item
    PERFORM UNTIL item = 0
        IF n-b(item) NOT = 0
            CALL "cg_expr" USING n-b(item) mode-v
        ELSE
            MOVE T-NULL TO ty
            CALL "cg_atom" USING ty kc
            CALL "emit" USING OP-CONST kc 0
        END-IF
        CALL "emit" USING OP-DECLSPROP cls n-a(item)
        MOVE n-next(item) TO item
    END-PERFORM
    GOBACK.
END PROGRAM cg_classdecl.

*> vm_declclass cls: the class statement has run
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_declclass.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 p-cls BINARY-LONG.
PROCEDURE DIVISION USING p-cls.
    MOVE 1 TO uc-decl(p-cls)
    GOBACK.
END PROGRAM vm_declclass.

*> vm_declsprop cls name: pop the default of static property name (constant)
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_declsprop.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 slot BINARY-LONG.
LINKAGE SECTION.
01 p-cls BINARY-LONG.
01 p-nc  BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-nc.
    CALL "arr_find" USING uc-sp(p-cls) g-const(p-nc) slot
    IF slot = 0
        CALL "arr_insert" USING uc-sp(p-cls) g-const(p-nc) slot
    END-IF
    IF sk-t(g-sp) = T-ARRAY
        CALL "arr_share" USING g-stk(g-sp)
    END-IF
    MOVE g-stk(g-sp) TO e-val(slot)
    SUBTRACT 1 FROM g-sp
    GOBACK.
END PROGRAM vm_declsprop.

*> vm_proploc p-rmw: the object is below the name on the stack. Replaces both with a
*> location of the property (created as null when missing) for $o->p[k] = v.
*> p-rmw = 1 for a compound assignment or ++/--: a missing property warns first.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_proploc.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 vis BINARY-LONG.
01 j    BINARY-LONG.
01 o    BINARY-LONG.
01 slot BINARY-LONG.
01 bx   BINARY-LONG.
01 msg  PIC X(4096).
LINKAGE SECTION.
01 p-rmw BINARY-LONG.
PROCEDURE DIVISION USING p-rmw.
    COMPUTE j = g-sp - 1
    IF sk-t(j) = T-REF
        MOVE sk-h(j) TO bx
        MOVE g-box(bx) TO g-stk(j)
    END-IF
    IF sk-t(j) NOT = T-UOBJ
        CALL "rt_throw" USING "Error\" "Attempt to modify property on non-object\"
        GOBACK
    END-IF
    IF sk-t(g-sp) NOT = T-STRING
        CALL "unsupported" USING "property name that is not a string\"
        GOBACK
    END-IF
    MOVE sk-h(j) TO o
    *> a declared property that is not public is unsupported (no scope yet)
    CALL "prop_vis" USING uo-cls(o) sk-h(g-sp) sk-i(g-sp) vis
    IF vis NOT = 1
        CALL "unsupported" USING "property that is not public\"
        GOBACK
    END-IF
    IF uo-props(o) = 0
        CALL "arr_alloc" USING uo-props(o)
    END-IF
    CALL "arr_find" USING uo-props(o) g-stk(g-sp) slot
    IF slot = 0
        IF p-rmw = 1 AND sk-i(g-sp) > 0
            MOVE SPACES TO msg
            STRING 'Undefined property: ' DELIMITED BY SIZE
                uc-name(uo-cls(o))(1:uc-nlen(uo-cls(o))) DELIMITED BY SIZE
                '::$' DELIMITED BY SIZE
                g-heap(sk-h(g-sp):sk-i(g-sp)) DELIMITED BY SIZE
                '\' DELIMITED BY SIZE INTO msg
            CALL "rt_warn" USING msg
        END-IF
        CALL "arr_insert" USING uo-props(o) g-stk(g-sp) slot
        MOVE T-NULL TO e-t(slot)
        MOVE 0 TO e-h(slot) e-i(slot)
    END-IF
    MOVE T-LOC TO sk-t(j)
    MOVE 3 TO sk-h(j)
    MOVE slot TO sk-i(j)
    SUBTRACT 1 FROM g-sp
    GOBACK.
END PROGRAM vm_proploc.

*> vm_propset: pops value, name, object; the value stays as the result
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_propset.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 vis BINARY-LONG.
01 j    BINARY-LONG.
01 o    BINARY-LONG.
01 slot BINARY-LONG.
01 bx   BINARY-LONG.
PROCEDURE DIVISION.
    COMPUTE j = g-sp - 2
    IF sk-t(j) NOT = T-UOBJ
        CALL "rt_throw" USING "Error\" "Attempt to assign property on non-object\"
        GOBACK
    END-IF
    IF sk-t(g-sp - 1) NOT = T-STRING
        CALL "unsupported" USING "property name that is not a string\"
        GOBACK
    END-IF
    MOVE sk-h(j) TO o
    *> a declared property that is not public is unsupported (no scope yet)
    CALL "prop_vis" USING uo-cls(o) sk-h(g-sp - 1) sk-i(g-sp - 1) vis
    IF vis NOT = 1
        CALL "unsupported" USING "property that is not public\"
        GOBACK
    END-IF
    IF uo-props(o) = 0
        CALL "arr_alloc" USING uo-props(o)
    END-IF
    CALL "arr_find" USING uo-props(o) g-stk(g-sp - 1) slot
    IF slot = 0
        CALL "arr_insert" USING uo-props(o) g-stk(g-sp - 1) slot
    END-IF
    IF sk-t(g-sp) = T-ARRAY
        CALL "arr_share" USING g-stk(g-sp)
    END-IF
    IF e-t(slot) = T-REF
        *> a property that is a reference (foreach by reference): write its box
        MOVE e-h(slot) TO bx
        MOVE g-stk(g-sp) TO g-box(bx)
    ELSE
        MOVE g-stk(g-sp) TO e-val(slot)
    END-IF
    MOVE g-stk(g-sp) TO g-stk(j)
    SUBTRACT 2 FROM g-sp
    GOBACK.
END PROGRAM vm_propset.

*> vm_propget quiet: pops name and object, pushes the property's value.
*> quiet 1 (isset, ??) gives null for a missing property without a warning.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_propget.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 vis BINARY-LONG.
01 j    BINARY-LONG.
01 o    BINARY-LONG.
01 slot BINARY-LONG.
01 bx   BINARY-LONG.
01 msg  PIC X(4096).
01 gt-nm PIC X(48).
01 gt-fx BINARY-LONG.
01 gt-bx BINARY-LONG.
01 gt-zero BINARY-LONG VALUE 0.
LINKAGE SECTION.
01 p-quiet BINARY-LONG.
PROCEDURE DIVISION USING p-quiet.
    COMPUTE j = g-sp - 1
    IF sk-t(j) = T-REF
        MOVE sk-h(j) TO bx
        MOVE g-box(bx) TO g-stk(j)
    END-IF
    IF sk-t(g-sp) NOT = T-STRING
        CALL "unsupported" USING "property name that is not a string\"
        GOBACK
    END-IF
    IF sk-t(j) NOT = T-UOBJ
        IF p-quiet = 0
            IF sk-t(j) = T-NULL OR sk-t(j) = T-UNDEF
                MOVE SPACES TO msg
                STRING 'Attempt to read property "' DELIMITED BY SIZE
                    g-heap(sk-h(g-sp):sk-i(g-sp)) DELIMITED BY SIZE
                    '" on null\' DELIMITED BY SIZE INTO msg
                CALL "rt_warn" USING msg
            ELSE
                CALL "unsupported" USING "property read on a non-object\"
                GOBACK
            END-IF
        END-IF
        MOVE T-NULL TO sk-t(j)
        MOVE 0 TO sk-h(j) sk-i(j)
        SUBTRACT 1 FROM g-sp
        GOBACK
    END-IF
    MOVE sk-h(j) TO o
    *> a declared property that is not public is unsupported (no scope yet)
    CALL "prop_vis" USING uo-cls(o) sk-h(g-sp) sk-i(g-sp) vis
    IF vis NOT = 1
        CALL "unsupported" USING "property that is not public\"
        GOBACK
    END-IF
    MOVE 0 TO slot
    IF uo-props(o) NOT = 0
        CALL "arr_find" USING uo-props(o) g-stk(g-sp) slot
    END-IF
    IF slot = 0
        IF p-quiet = 0
            *> an absent property goes to the class's __get, if it has one:
            *> a call with the object and the name (stack: object, name)
            MOVE "__get" TO gt-nm
            CALL "meth_find" USING uo-cls(o) gt-nm gt-fx
            IF gt-fx NOT = 0
                PERFORM CALL-GET
                GOBACK
            END-IF
            MOVE SPACES TO msg
            STRING 'Undefined property: ' DELIMITED BY SIZE
                uc-name(uo-cls(o))(1:uc-nlen(uo-cls(o))) DELIMITED BY SIZE
                '::$' DELIMITED BY SIZE
                g-heap(sk-h(g-sp):sk-i(g-sp)) DELIMITED BY SIZE
                '\' DELIMITED BY SIZE INTO msg
            CALL "rt_warn" USING msg
        END-IF
        MOVE T-NULL TO sk-t(j)
        MOVE 0 TO sk-h(j) sk-i(j)
    ELSE
        IF e-t(slot) = T-REF
            MOVE e-h(slot) TO bx
            MOVE g-box(bx) TO g-stk(j)
        ELSE
            MOVE e-val(slot) TO g-stk(j)
        END-IF
    END-IF
    SUBTRACT 1 FROM g-sp
    GOBACK.

*> the __get method call: a user call whose base is the object cell j, with
*> the name above it as argument 1. Its RETURN leaves the value at j, as a read does
CALL-GET.
    IF g-ncl >= 4999
        CALL "rt_fatal_msg" USING "Call stack too deep\"
        GOBACK
    END-IF
    ADD 1 TO g-ncl
    MOVE g-ncl TO gt-bx
    MOVE j TO cl-base(gt-bx)
    MOVE 1 TO cl-kind(gt-bx)
    MOVE gt-fx TO cl-func(gt-bx)
    MOVE 0 TO cl-closure(gt-bx) cl-refmask(gt-bx) cl-argc(gt-bx)
    MOVE g-fp TO cl-fp(gt-bx)
    MOVE g-line TO cl-line(gt-bx)
    MOVE gt-nm TO cl-name(gt-bx)
    CALL "vm_invoke" USING gt-zero.
END PROGRAM vm_propget.

*> vm_sproploc cls: pops the name, pushes a location of static property name
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_sproploc.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 slot BINARY-LONG.
01 msg  PIC X(4096).
LINKAGE SECTION.
01 p-cls BINARY-LONG.
PROCEDURE DIVISION USING p-cls.
    CALL "arr_find" USING uc-sp(p-cls) g-stk(g-sp) slot
    IF slot = 0
        PERFORM SPROP-MISSING
        GOBACK
    END-IF
    MOVE T-LOC TO sk-t(g-sp)
    MOVE 3 TO sk-h(g-sp)
    MOVE slot TO sk-i(g-sp)
    GOBACK.

SPROP-MISSING.
    MOVE SPACES TO msg
    IF uc-decl(p-cls) = 0
        CALL "unsupported" USING "static property before its class statement\"
        GOBACK
    END-IF
    STRING 'Access to undeclared static property ' DELIMITED BY SIZE
        uc-name(p-cls)(1:uc-nlen(p-cls)) DELIMITED BY SIZE
        '::$' DELIMITED BY SIZE
        g-heap(sk-h(g-sp):sk-i(g-sp)) DELIMITED BY SIZE
        '\' DELIMITED BY SIZE INTO msg
    CALL "rt_throw" USING "Error\" msg.
END PROGRAM vm_sproploc.

*> vm_spropget cls: pops the name, pushes the value of static property name
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_spropget.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 slot BINARY-LONG.
01 msg  PIC X(4096).
LINKAGE SECTION.
01 p-cls BINARY-LONG.
PROCEDURE DIVISION USING p-cls.
    CALL "arr_find" USING uc-sp(p-cls) g-stk(g-sp) slot
    IF slot = 0
        PERFORM SPROP-MISSING
        GOBACK
    END-IF
    MOVE e-val(slot) TO g-stk(g-sp)
    GOBACK.

SPROP-MISSING.
    MOVE SPACES TO msg
    IF uc-decl(p-cls) = 0
        CALL "unsupported" USING "static property before its class statement\"
        GOBACK
    END-IF
    STRING 'Access to undeclared static property ' DELIMITED BY SIZE
        uc-name(p-cls)(1:uc-nlen(p-cls)) DELIMITED BY SIZE
        '::$' DELIMITED BY SIZE
        g-heap(sk-h(g-sp):sk-i(g-sp)) DELIMITED BY SIZE
        '\' DELIMITED BY SIZE INTO msg
    CALL "rt_throw" USING "Error\" msg.
END PROGRAM vm_spropget.
