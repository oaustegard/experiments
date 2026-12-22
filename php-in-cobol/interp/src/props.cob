>>SOURCE FORMAT IS FREE
*> Object properties: lookup with visibility, read, write, location, unset,
*> foreach order, and the magic methods behind them. An object's properties
*> are an array (uo-props) keyed as PHP's (array) cast keys them: "name",
*> "\0*\0name" or "\0Class\0name". A declared property that is uninitialized
*> or unset is T-UNDEF there (e-h = 1 after unset, so __get applies).

*> prop_key name-cell key-cell: the array key for a dynamic property name
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_key.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 st BINARY-LONG.
LINKAGE SECTION.
01 p-name PIC X(16).
01 p-key  PIC X(16).
PROCEDURE DIVISION USING p-name p-key.
    CALL "arr_norm_key" USING p-name p-key st
    GOBACK.
END PROGRAM prop_key.

*> prop_find obj name-cell scope result pp key: how code of class scope sees
*> property name of obj. result 1: the declared property pp; 0: a dynamic
*> name (not declared, or a parent's private); -1: pp is not accessible.
*> key is the array key to use.
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_find.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 cls  BINARY-LONG.
01 ofs  BINARY-LONG.
01 len  BINARY-LONG.
01 q    BINARY-LONG.
01 f1   BINARY-LONG.
01 f2   BINARY-LONG.
01 st   BINARY-LONG.
01 sp   BINARY-LONG.
LINKAGE SECTION.
01 p-obj   BINARY-LONG.
01 p-name.
   05 n-ty BINARY-LONG.
   05 n-hd BINARY-LONG.
   05 n-iv BINARY-DOUBLE SIGNED.
01 p-scope BINARY-LONG.
01 p-res   BINARY-LONG.
01 p-pp    BINARY-LONG.
01 p-key.
   05 k-ty BINARY-LONG.
   05 k-hd BINARY-LONG.
   05 k-iv BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-obj p-name p-scope p-res p-pp p-key.
MAIN.
    MOVE uo-cls(p-obj) TO cls
    MOVE n-hd TO ofs
    MOVE n-iv TO len
    MOVE 0 TO p-res p-pp
    IF p-scope NOT = 0 AND p-scope NOT = cls
        CALL "cls_isa" USING cls p-scope f1
        IF f1 = 1
            CALL "tab_get" USING uc-props(p-scope) ofs len sp
            IF sp NOT = 0
                IF pp-cls(sp) = p-scope AND FUNCTION MOD(FUNCTION INTEGER(pp-flags(sp) / MF-PRIVATE), 2) = 1
                        AND FUNCTION MOD(FUNCTION INTEGER(pp-flags(sp) / MF-STATIC), 2) = 0
                    MOVE sp TO p-pp
                    PERFORM DECLARED
                    GOBACK
                END-IF
            END-IF
        END-IF
    END-IF
    CALL "tab_get" USING uc-props(cls) ofs len q
    IF q = 0
        PERFORM DYN-NAME
        GOBACK
    END-IF
    IF FUNCTION MOD(FUNCTION INTEGER(pp-flags(q) / MF-STATIC), 2) = 1
        PERFORM DYN-NAME
        GOBACK
    END-IF
    MOVE q TO p-pp
    EVALUATE TRUE
        WHEN FUNCTION MOD(pp-flags(q), 2) = 1
            PERFORM DECLARED
        WHEN FUNCTION MOD(FUNCTION INTEGER(pp-flags(q) / MF-PROTECTED), 2) = 1
            MOVE 0 TO f1 f2
            IF p-scope NOT = 0
                CALL "cls_isa" USING p-scope pp-cls(q) f1
                CALL "cls_isa" USING pp-cls(q) p-scope f2
            END-IF
            IF f1 = 1 OR f2 = 1
                PERFORM DECLARED
            ELSE
                PERFORM HIDDEN
            END-IF
        WHEN pp-cls(q) = p-scope
            PERFORM DECLARED
        WHEN pp-cls(q) NOT = cls
            MOVE 0 TO p-pp
            PERFORM DYN-NAME
        WHEN OTHER
            PERFORM HIDDEN
    END-EVALUATE
    GOBACK.

DECLARED.
    MOVE 1 TO p-res
    MOVE T-STRING TO k-ty
    MOVE pp-kh(p-pp) TO k-hd
    MOVE pp-kl(p-pp) TO k-iv.

HIDDEN.
    MOVE -1 TO p-res
    MOVE T-STRING TO k-ty
    MOVE pp-kh(p-pp) TO k-hd
    MOVE pp-kl(p-pp) TO k-iv.

DYN-NAME.
    MOVE 0 TO p-res
    CALL "prop_key" USING p-name p-key.
END PROGRAM prop_find.

*> prop_guard obj kind name-cell hit: is this magic method already running
*> for this property
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_guard.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i BINARY-LONG.
01 l BINARY-LONG.
LINKAGE SECTION.
01 p-obj  BINARY-LONG.
01 p-kind BINARY-LONG.
01 p-name.
   05 n-ty BINARY-LONG.
   05 n-hd BINARY-LONG.
   05 n-iv BINARY-DOUBLE SIGNED.
01 p-hit  BINARY-LONG.
PROCEDURE DIVISION USING p-obj p-kind p-name p-hit.
    MOVE 0 TO p-hit
    MOVE n-iv TO l
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > g-ngd OR p-hit = 1
        IF gd-obj(i) = p-obj AND gd-kind(i) = p-kind AND gd-l(i) = l
            IF l = 0
                MOVE 1 TO p-hit
            ELSE
                IF g-heap(gd-h(i):l) = g-heap(n-hd:l) MOVE 1 TO p-hit END-IF
            END-IF
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM prop_guard.

*> prop_magic obj kind name-cell value-cell result ran: call __get (kind 1),
*> __set (2), __isset (3) or __unset (4) of obj's class for name, unless the
*> class has none or it is running already (ran 0)
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_magic IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 five-n BINARY-LONG VALUE 5.
LOCAL-STORAGE SECTION.
01 mm    BINARY-LONG.
01 hit   BINARY-LONG.
01 argc  BINARY-LONG.
01 gd    BINARY-LONG.
01 args.
   05 arg OCCURS 16 TIMES.
      10 arg-t BINARY-LONG.
      10 arg-h BINARY-LONG.
      10 arg-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-obj   BINARY-LONG.
01 p-kind  BINARY-LONG.
01 p-name.
   05 n-ty BINARY-LONG.
   05 n-hd BINARY-LONG.
   05 n-iv BINARY-DOUBLE SIGNED.
01 p-value PIC X(16).
01 p-result PIC X(16).
01 p-ran   BINARY-LONG.
PROCEDURE DIVISION USING p-obj p-kind p-name p-value p-result p-ran.
    MOVE 0 TO p-ran
    EVALUATE p-kind
        WHEN 1 MOVE uc-get(uo-cls(p-obj)) TO mm
        WHEN 2 MOVE uc-set(uo-cls(p-obj)) TO mm
        WHEN 3 MOVE uc-isset(uo-cls(p-obj)) TO mm
        WHEN OTHER MOVE uc-unset(uo-cls(p-obj)) TO mm
    END-EVALUATE
    IF mm = 0 OR g-ngd >= 128 GOBACK END-IF
    CALL "prop_guard" USING p-obj p-kind p-name hit
    IF hit = 1 GOBACK END-IF
    ADD 1 TO g-ngd
    MOVE g-ngd TO gd
    MOVE p-obj TO gd-obj(gd)
    MOVE p-kind TO gd-kind(gd)
    MOVE n-hd TO gd-h(gd)
    MOVE n-iv TO gd-l(gd)
    MOVE p-name TO arg(1)
    MOVE 1 TO argc
    IF p-kind = 2
        MOVE p-value TO arg(2)
        MOVE 2 TO argc
    END-IF
    MOVE 1 TO p-ran
    CALL "vm_callm" USING p-obj mm argc args five-n p-result
    COMPUTE g-ngd = gd - 1
    GOBACK.
END PROGRAM prop_magic.

*> prop_error what pp obj name: "Cannot access private property C::$p" and
*> the like. what: 1 access, 2 modify readonly, 3 initialize readonly,
*> 4 unset readonly, 5 uninitialized typed property
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_error.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 msg PIC X(512).
01 c   BINARY-LONG.
01 w   PIC X(10).
01 from-t PIC X(64).
01 scope BINARY-LONG.
LINKAGE SECTION.
01 p-what BINARY-LONG.
01 p-pp   BINARY-LONG.
01 p-obj  BINARY-LONG.
PROCEDURE DIVISION USING p-what p-pp p-obj.
    MOVE pp-cls(p-pp) TO c
    MOVE SPACES TO msg
    EVALUATE p-what
        WHEN 1
            MOVE "protected" TO w
            IF FUNCTION MOD(FUNCTION INTEGER(pp-flags(p-pp) / MF-PRIVATE), 2) = 1
                MOVE "private" TO w
            END-IF
            STRING "Cannot access " FUNCTION TRIM(w) " property " uc-name(uo-cls(p-obj))(1:uc-nlen(uo-cls(p-obj)))
                "::$" g-heap(pp-h(p-pp):pp-l(p-pp)) "\" DELIMITED BY SIZE INTO msg
        WHEN 2
            STRING "Cannot modify readonly property " uc-name(uo-cls(p-obj))(1:uc-nlen(uo-cls(p-obj)))
                "::$" g-heap(pp-h(p-pp):pp-l(p-pp)) "\" DELIMITED BY SIZE INTO msg
        WHEN 3
            MOVE fr-class(g-fp) TO scope
            MOVE "global scope" TO from-t
            IF scope NOT = 0
                MOVE SPACES TO from-t
                STRING "scope " uc-name(scope)(1:uc-nlen(scope)) DELIMITED BY SIZE INTO from-t
            END-IF
            STRING "Cannot initialize readonly property " uc-name(uo-cls(p-obj))(1:uc-nlen(uo-cls(p-obj)))
                "::$" g-heap(pp-h(p-pp):pp-l(p-pp)) " from " FUNCTION TRIM(from-t) "\"
                DELIMITED BY SIZE INTO msg
        WHEN 4
            STRING "Cannot unset readonly property " uc-name(uo-cls(p-obj))(1:uc-nlen(uo-cls(p-obj)))
                "::$" g-heap(pp-h(p-pp):pp-l(p-pp)) "\" DELIMITED BY SIZE INTO msg
        WHEN OTHER
            STRING "Typed property " uc-name(c)(1:uc-nlen(c)) "::$" g-heap(pp-h(p-pp):pp-l(p-pp))
                " must not be accessed before initialization\" DELIMITED BY SIZE INTO msg
    END-EVALUATE
    CALL "rt_throw" USING "Error\" msg
    GOBACK.
END PROGRAM prop_error.

*> prop_warn obj name: Warning: Undefined property: C::$p
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_warn.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 msg PIC X(4096).
01 l   BINARY-LONG.
01 c   BINARY-LONG.
LINKAGE SECTION.
01 p-obj  BINARY-LONG.
01 p-name.
   05 n-ty BINARY-LONG.
   05 n-hd BINARY-LONG.
   05 n-iv BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-obj p-name.
    MOVE uo-cls(p-obj) TO c
    MOVE FUNCTION MIN(n-iv, 1000) TO l
    MOVE SPACES TO msg
    IF l > 0
        STRING "Undefined property: " uc-name(c)(1:uc-nlen(c)) "::$" g-heap(n-hd:l) "\"
            DELIMITED BY SIZE INTO msg
    ELSE
        STRING "Undefined property: " uc-name(c)(1:uc-nlen(c)) "::$\" DELIMITED BY SIZE INTO msg
    END-IF
    CALL "rt_warn" USING msg
    GOBACK.
END PROGRAM prop_warn.

*> prop_read obj name-cell quiet out: $obj->name
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_read IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n  BINARY-LONG VALUE 1.
01 three-n BINARY-LONG VALUE 3.
01 five-n BINARY-LONG VALUE 5.
LOCAL-STORAGE SECTION.
01 res   BINARY-LONG.
01 pp    BINARY-LONG.
01 slot  BINARY-LONG.
01 bx    BINARY-LONG.
01 ran   BINARY-LONG.
01 flag  BINARY-LONG.
01 scope BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
01 r.
   05 r-t BINARY-LONG.
   05 r-h BINARY-LONG.
   05 r-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-obj   BINARY-LONG.
01 p-name  PIC X(16).
01 p-quiet BINARY-LONG.
01 p-out.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-obj p-name p-quiet p-out.
MAIN.
    MOVE fr-class(g-fp) TO scope
    CALL "prop_find" USING p-obj p-name scope res pp k
    MOVE 0 TO slot
    IF res >= 0 AND uo-props(p-obj) NOT = 0
        CALL "arr_find" USING uo-props(p-obj) k slot
    END-IF
    IF slot NOT = 0
        IF e-t(slot) = T-REF
            MOVE e-h(slot) TO bx
            MOVE g-box(bx) TO p-out
            GOBACK
        END-IF
        IF e-t(slot) NOT = T-UNDEF
            MOVE e-val(slot) TO p-out
            IF o-t = T-ARRAY CALL "arr_share" USING p-out END-IF
            GOBACK
        END-IF
    END-IF
    *> not there or not visible: the magic methods, unless a typed property
    *> is merely uninitialized
    IF res = 1 AND slot NOT = 0 AND e-h(slot) = 0
        PERFORM NONE
        GOBACK
    END-IF
    IF p-quiet = 1
        CALL "prop_magic" USING p-obj three-n p-name p-name r ran
        IF ran = 1
            CALL "val_bool" USING r flag
            MOVE T-NULL TO o-t
            MOVE 0 TO o-h o-i
            IF flag = 0 OR g-halt NOT = 0 GOBACK END-IF
            CALL "prop_magic" USING p-obj one-n p-name p-name p-out ran
            IF ran = 0
                MOVE T-TRUE TO o-t
            END-IF
            GOBACK
        END-IF
        IF uc-isset(uo-cls(p-obj)) NOT = 0
            MOVE T-NULL TO o-t
            MOVE 0 TO o-h o-i
            GOBACK
        END-IF
    END-IF
    CALL "prop_magic" USING p-obj one-n p-name p-name r ran
    IF ran = 1
        *> a declared type converts what __get returned, as for an assignment
        IF res = 1 AND pp-tl(pp) NOT = 0
            CALL "prop_type_check" USING r pp-th(pp) pp-tl(pp) pp-cls(pp) flag
        END-IF
        MOVE r TO p-out
        GOBACK
    END-IF
    PERFORM NONE
    GOBACK.

*> no value: an error, a warning or (quiet) null
NONE.
    MOVE T-NULL TO o-t
    MOVE 0 TO o-h o-i
    IF p-quiet = 0
        EVALUATE TRUE
            WHEN res = -1
                CALL "prop_error" USING one-n pp p-obj
            WHEN res = 1 AND pp-tl(pp) NOT = 0
                CALL "prop_error" USING five-n pp p-obj
            WHEN OTHER
                CALL "prop_warn" USING p-obj p-name
        END-EVALUATE
    END-IF.
END PROGRAM prop_read.

*> prop_write obj name-cell value-cell: $obj->name = value
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_write IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 msg PIC X(512).
01 tn  PIC X(48).
01 tnl BINARY-LONG.
01 c   BINARY-LONG.
LOCAL-STORAGE SECTION.
01 res   BINARY-LONG.
01 pp    BINARY-LONG.
01 slot  BINARY-LONG.
01 bx    BINARY-LONG.
01 ran   BINARY-LONG.
01 ok    BINARY-LONG.
01 scope BINARY-LONG.
01 q     BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
01 r.
   05 r-t BINARY-LONG.
   05 r-h BINARY-LONG.
   05 r-i BINARY-DOUBLE SIGNED.
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-obj   BINARY-LONG.
01 p-name.
   05 n-ty BINARY-LONG.
   05 n-hd BINARY-LONG.
   05 n-iv BINARY-DOUBLE SIGNED.
01 p-value PIC X(16).
PROCEDURE DIVISION USING p-obj p-name p-value.
MAIN.
    MOVE fr-class(g-fp) TO scope
    MOVE p-value TO v
    CALL "prop_find" USING p-obj p-name scope res pp k
    IF res = -1
        CALL "prop_magic" USING p-obj two-n p-name p-value r ran
        IF ran = 0
            IF FUNCTION MOD(FUNCTION INTEGER(pp-flags(pp) / MF-READONLY), 2) = 1
                CALL "prop_error" USING two-n pp p-obj
            ELSE
                CALL "prop_error" USING one-n pp p-obj
            END-IF
        END-IF
        GOBACK
    END-IF
    MOVE 0 TO slot
    IF uo-props(p-obj) NOT = 0
        CALL "arr_find" USING uo-props(p-obj) k slot
    END-IF
    IF res = 1
        IF FUNCTION MOD(FUNCTION INTEGER(pp-flags(pp) / MF-READONLY), 2) = 1
            IF slot NOT = 0 AND e-t(slot) NOT = T-UNDEF
                CALL "prop_error" USING two-n pp p-obj
                GOBACK
            END-IF
            IF scope NOT = pp-cls(pp)
                CALL "prop_error" USING three-n pp p-obj
                GOBACK
            END-IF
        END-IF
        IF slot NOT = 0 AND e-t(slot) = T-UNDEF AND e-h(slot) = 1
            CALL "prop_magic" USING p-obj two-n p-name p-value r ran
            IF ran = 1 GOBACK END-IF
        END-IF
        IF pp-tl(pp) NOT = 0
            CALL "prop_type_check" USING v pp-th(pp) pp-tl(pp) pp-cls(pp) ok
            IF ok = 0
                MOVE uo-cls(p-obj) TO c
                CALL "val_typename" USING v tn
                INSPECT tn REPLACING ALL "\" BY SPACE
                MOVE SPACES TO msg
                IF v-t = T-UOBJ
                    CALL "obj_class_name" USING v-h tn tnl
                END-IF
                STRING "Cannot assign " DELIMITED BY SIZE
                    tn DELIMITED BY SPACE
                    " to property " uc-name(c)(1:uc-nlen(c)) "::$" g-heap(pp-h(pp):pp-l(pp))
                    " of type " g-heap(pp-th(pp):pp-tl(pp)) "\" DELIMITED BY SIZE INTO msg
                CALL "rt_throw" USING "TypeError\" msg
                GOBACK
            END-IF
        END-IF
    END-IF
    IF res = 0 AND slot = 0
        CALL "prop_magic" USING p-obj two-n p-name p-value r ran
        IF ran = 1 GOBACK END-IF
        CALL "prop_dynamic" USING p-obj p-name ok
        IF ok = 0 GOBACK END-IF
    END-IF
    IF uo-props(p-obj) = 0
        CALL "arr_alloc" USING uo-props(p-obj)
    END-IF
    IF v-t = T-ARRAY
        CALL "arr_share" USING v
    END-IF
    IF slot = 0
        CALL "arr_set" USING uo-props(p-obj) k v
        GOBACK
    END-IF
    IF e-t(slot) = T-REF
        MOVE e-h(slot) TO bx
        MOVE v TO g-box(bx)
    ELSE
        MOVE v TO e-val(slot)
    END-IF
    GOBACK.
END PROGRAM prop_write.

*> prop_dynamic obj name ok: a property that is not declared is about to be
*> created: the deprecation, or the Error of a readonly class
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_dynamic.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 msg PIC X(512).
01 c   BINARY-LONG.
01 q   BINARY-LONG.
01 l   BINARY-LONG.
01 allowed BINARY-LONG.
LINKAGE SECTION.
01 p-obj  BINARY-LONG.
01 p-name.
   05 n-ty BINARY-LONG.
   05 n-hd BINARY-LONG.
   05 n-iv BINARY-DOUBLE SIGNED.
01 p-ok BINARY-LONG.
PROCEDURE DIVISION USING p-obj p-name p-ok.
    MOVE 1 TO p-ok
    MOVE uo-cls(p-obj) TO c q
    MOVE 0 TO allowed
    PERFORM UNTIL q = 0
        IF FUNCTION MOD(FUNCTION INTEGER(uc-flags(q) / CF-DYNPROP), 2) = 1 MOVE 1 TO allowed END-IF
        MOVE uc-parent(q) TO q
    END-PERFORM
    IF allowed = 1 GOBACK END-IF
    MOVE FUNCTION MIN(n-iv, 200) TO l
    MOVE SPACES TO msg
    IF FUNCTION MOD(FUNCTION INTEGER(uc-flags(c) / CF-READONLY), 2) = 1 OR uc-kind(c) = CK-ENUM
        STRING "Cannot create dynamic property " uc-name(c)(1:uc-nlen(c)) "::$"
            g-heap(n-hd:l) "\" DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "Error\" msg
        MOVE 0 TO p-ok
    ELSE
        STRING "Creation of dynamic property " uc-name(c)(1:uc-nlen(c)) "::$"
            g-heap(n-hd:l) " is deprecated\" DELIMITED BY SIZE INTO msg
        CALL "rt_deprecated" USING msg
    END-IF
    GOBACK.
END PROGRAM prop_dynamic.

*> prop_loc obj name-cell rmw slot: the g-ent slot through which $obj->name
*> is modified in place (indexed writes, compound assignment, references);
*> 0 after an Error
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_loc IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
LOCAL-STORAGE SECTION.
01 res   BINARY-LONG.
01 pp    BINARY-LONG.
01 slot  BINARY-LONG.
01 ran   BINARY-LONG.
01 ok    BINARY-LONG.
01 scope BINARY-LONG.
01 h     BINARY-LONG.
01 st    BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
01 r.
   05 r-t BINARY-LONG.
   05 r-h BINARY-LONG.
   05 r-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-obj  BINARY-LONG.
01 p-name PIC X(16).
01 p-rmw  BINARY-LONG.
01 p-slot BINARY-LONG.
PROCEDURE DIVISION USING p-obj p-name p-rmw p-slot.
MAIN.
    MOVE 0 TO p-slot slot
    MOVE fr-class(g-fp) TO scope
    CALL "prop_find" USING p-obj p-name scope res pp k
    IF res >= 0 AND uo-props(p-obj) NOT = 0
        CALL "arr_find" USING uo-props(p-obj) k slot
    END-IF
    IF slot NOT = 0 AND e-t(slot) NOT = T-UNDEF
        IF res = 1 AND FUNCTION MOD(FUNCTION INTEGER(pp-flags(pp) / MF-READONLY), 2) = 1
            CALL "prop_error" USING two-n pp p-obj
            GOBACK
        END-IF
        MOVE slot TO p-slot
        GOBACK
    END-IF
    IF res NOT = 1 OR (slot NOT = 0 AND e-h(slot) = 1)
        CALL "prop_magic" USING p-obj one-n p-name p-name r ran
        IF ran = 1
            *> __get gives a copy: the change is lost unless it is an object
            IF r-t NOT = T-UOBJ AND g-halt = 0
                PERFORM NO-EFFECT
            END-IF
            CALL "arr_alloc" USING h
            CALL "arr_append" USING h r st
            COMPUTE p-slot = a-base(h)
            GOBACK
        END-IF
    END-IF
    IF res = -1
        CALL "prop_error" USING one-n pp p-obj
        GOBACK
    END-IF
    IF res = 1 AND FUNCTION MOD(FUNCTION INTEGER(pp-flags(pp) / MF-READONLY), 2) = 1
        CALL "prop_error" USING two-n pp p-obj
        GOBACK
    END-IF
    IF p-rmw = 1
        CALL "prop_warn" USING p-obj p-name
    END-IF
    IF res = 0 AND slot = 0
        CALL "prop_dynamic" USING p-obj p-name ok
        IF ok = 0 GOBACK END-IF
    END-IF
    IF uo-props(p-obj) = 0
        CALL "arr_alloc" USING uo-props(p-obj)
    END-IF
    IF slot = 0
        CALL "arr_insert" USING uo-props(p-obj) k slot
    END-IF
    MOVE T-NULL TO e-t(slot)
    MOVE 0 TO e-h(slot) e-i(slot)
    MOVE slot TO p-slot
    GOBACK.

NO-EFFECT.
    CALL "prop_overload_notice" USING p-obj p-name.
END PROGRAM prop_loc.

IDENTIFICATION DIVISION.
PROGRAM-ID. prop_overload_notice.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 msg PIC X(512).
01 c   BINARY-LONG.
01 l   BINARY-LONG.
LINKAGE SECTION.
01 p-obj  BINARY-LONG.
01 p-name.
   05 n-ty BINARY-LONG.
   05 n-hd BINARY-LONG.
   05 n-iv BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-obj p-name.
    MOVE uo-cls(p-obj) TO c
    MOVE FUNCTION MIN(n-iv, 200) TO l
    MOVE SPACES TO msg
    STRING "Indirect modification of overloaded property " uc-name(c)(1:uc-nlen(c)) "::$"
        g-heap(n-hd:l) " has no effect\" DELIMITED BY SIZE INTO msg
    CALL "rt_message" USING "Notice\" msg g-line
    GOBACK.
END PROGRAM prop_overload_notice.

*> prop_unset obj-cell name-cell: unset($obj->name)
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_unset IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
01 four-n BINARY-LONG VALUE 4.
LOCAL-STORAGE SECTION.
01 ob    BINARY-LONG.
01 res   BINARY-LONG.
01 pp    BINARY-LONG.
01 slot  BINARY-LONG.
01 ran   BINARY-LONG.
01 scope BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
01 r.
   05 r-t BINARY-LONG.
   05 r-h BINARY-LONG.
   05 r-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-obj==.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-name==.
PROCEDURE DIVISION USING p-obj p-name.
    IF p-obj-t NOT = T-UOBJ OR p-name-t NOT = T-STRING
        GOBACK
    END-IF
    MOVE p-obj-h TO ob
    MOVE fr-class(g-fp) TO scope
    CALL "prop_find" USING ob p-name scope res pp k
    MOVE 0 TO slot
    IF res >= 0 AND uo-props(ob) NOT = 0
        CALL "arr_find" USING uo-props(ob) k slot
    END-IF
    IF slot = 0 OR res = -1
        CALL "prop_magic" USING ob four-n p-name p-name r ran
        IF ran = 0 AND res = -1
            CALL "prop_error" USING one-n pp ob
        END-IF
        GOBACK
    END-IF
    IF res = 1
        IF FUNCTION MOD(FUNCTION INTEGER(pp-flags(pp) / MF-READONLY), 2) = 1
                AND (e-t(slot) NOT = T-UNDEF OR scope NOT = pp-cls(pp))
            CALL "prop_error" USING four-n pp ob
            GOBACK
        END-IF
        IF e-t(slot) = T-UNDEF AND e-h(slot) = 1
            CALL "prop_magic" USING ob four-n p-name p-name r ran
            GOBACK
        END-IF
        MOVE T-UNDEF TO e-t(slot)
        MOVE 1 TO e-h(slot)
        MOVE 0 TO e-i(slot)
    ELSE
        CALL "arr_del" USING uo-props(ob) k
    END-IF
    GOBACK.
END PROGRAM prop_unset.

*> prop_unmangle key-cell name-cell vis class-off class-len: the property name
*> of an object's array key, and 1 public, 2 protected, 3 private (with the
*> declaring class's name)
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_unmangle.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 h BINARY-LONG.
01 l BINARY-LONG.
01 p BINARY-LONG.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==kk==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nm==.
01 p-vis  BINARY-LONG.
01 p-coff BINARY-LONG.
01 p-clen BINARY-LONG.
PROCEDURE DIVISION USING kk nm p-vis p-coff p-clen.
    MOVE kk TO nm
    MOVE 1 TO p-vis
    MOVE 0 TO p-coff p-clen
    IF kk-t NOT = T-STRING OR kk-i < 3 GOBACK END-IF
    MOVE kk-h TO h
    MOVE kk-i TO l
    IF g-heap(h:1) NOT = X"00" GOBACK END-IF
    MOVE 2 TO p
    PERFORM UNTIL p > l OR g-heap(h + p - 1:1) = X"00"
        ADD 1 TO p
    END-PERFORM
    IF p > l GOBACK END-IF
    IF p = 3 AND g-heap(h + 1:1) = "*"
        MOVE 2 TO p-vis
    ELSE
        MOVE 3 TO p-vis
        COMPUTE p-coff = h + 1
        COMPUTE p-clen = p - 2
    END-IF
    COMPUTE nm-h = h + p
    COMPUTE nm-i = l - p
    GOBACK.
END PROGRAM prop_unmangle.

*> prop_next obj pos slot key: foreach over an object. The next property at or
*> after array position pos that the running code can see; slot is its entry
*> (-1 at the end), key its name, and pos moves past it. Added properties are
*> seen, as the array is walked live.
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_next.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==ko==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nm==.
01 props BINARY-LONG.
01 s     BINARY-LONG.
01 vis   BINARY-LONG.
01 coff  BINARY-LONG.
01 clen  BINARY-LONG.
01 more  BINARY-LONG.
01 res   BINARY-LONG.
01 pp    BINARY-LONG.
01 scope BINARY-LONG.
01 k     PIC X(16).
LINKAGE SECTION.
01 p-obj  BINARY-LONG.
01 p-pos  BINARY-LONG.
01 p-slot BINARY-LONG.
01 p-key  PIC X(16).
PROCEDURE DIVISION USING p-obj p-pos p-slot p-key.
    MOVE -1 TO p-slot
    MOVE uo-props(p-obj) TO props
    IF props = 0 GOBACK END-IF
    MOVE fr-class(g-fp) TO scope
    MOVE 1 TO more
    PERFORM UNTIL more = 0
        CALL "arr_next" USING props p-pos
        IF p-pos < 0
            MOVE 0 TO more
        ELSE
            COMPUTE s = a-base(props) + p-pos
            ADD 1 TO p-pos
            IF e-t(s) NOT = T-UNDEF
                CALL "arr_key" USING s ko
                CALL "prop_unmangle" USING ko nm vis coff clen
                MOVE 1 TO res
                IF vis NOT = 1
                    CALL "prop_find" USING p-obj nm scope res pp k
                    IF res = 0 MOVE -1 TO res END-IF
                    *> the key found must be this entry's
                    IF res = 1 AND (pp-kl(pp) NOT = ko-i)
                        MOVE -1 TO res
                    END-IF
                END-IF
                IF res >= 0
                    MOVE s TO p-slot
                    MOVE nm TO p-key
                    MOVE 0 TO more
                END-IF
            END-IF
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM prop_next.
