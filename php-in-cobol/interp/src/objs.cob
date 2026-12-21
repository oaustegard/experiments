>>SOURCE FORMAT IS FREE
*> User classes and their objects. A class is registered
*> when its declaration is parsed, so `new` may name a class declared later.
*> A value cell of type T-UOBJ holds the object's index in g-uo in its h field;
*> uo-ts is the payload (the timestamp of a DateTime, 0 otherwise).
*> Built-in classes: DateTime (number 1), stdClass (number 2), see datetime.cob.
*> Static properties of a class are an array (uc-sp) filled when its class
*> statement runs (uc-decl = 1). Properties of an object are an array (uo-props),
*> made on the first write; 0 means none.

*> cls_init: the table starts with the built-in DateTime class.
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_init.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
PROCEDURE DIVISION.
    IF g-nucls = 0
        MOVE 1 TO g-nucls
        MOVE "datetime" TO uc-lname(1)
        MOVE "DateTime" TO uc-name(1)
        MOVE 8 TO uc-nlen(1)
        MOVE CK-DATETIME TO uc-kind(1)
        CALL "arr_alloc" USING uc-sp(1)
        *> stdClass (number 2): the class of `(object)` and `new stdClass`
        MOVE 2 TO g-nucls
        MOVE "stdclass" TO uc-lname(2)
        MOVE "stdClass" TO uc-name(2)
        MOVE 8 TO uc-nlen(2)
        MOVE CK-PLAIN TO uc-kind(2)
        MOVE 1 TO uc-decl(2)
        CALL "arr_alloc" USING uc-sp(2)
    END-IF
    GOBACK.
END PROGRAM cls_init.

*> cls_find name idx: number of the class called name (any case, optional
*> leading backslash), 0 when there is none.
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_find.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 lname  PIC X(48).
01 lname2 PIC X(48).
01 i      BINARY-LONG.
LINKAGE SECTION.
01 p-name PIC X(48).
01 p-idx  BINARY-LONG.
PROCEDURE DIVISION USING p-name p-idx.
    CALL "cls_init"
    MOVE 0 TO p-idx
    MOVE FUNCTION LOWER-CASE(p-name) TO lname
    IF lname(1:1) = "\"
        MOVE lname(2:47) TO lname2
    ELSE
        MOVE lname TO lname2
    END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > g-nucls
        IF uc-lname(i) = lname2
            MOVE i TO p-idx
            EXIT PERFORM
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM cls_find.

*> cls_add name len kind idx: register a class declared with this name.
*> idx is its number; 0 when the name cannot be used (empty or longer than
*> 48). A name already in use makes the existing class CK-BAD: both
*> declarations then fail when they run, as PHP's redeclaration does.
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_add.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 found BINARY-LONG.
01 exi   BINARY-LONG.
01 kind-v BINARY-LONG.
LINKAGE SECTION.
01 p-name PIC X(48).
01 p-len  BINARY-LONG.
01 p-kind BINARY-LONG.
01 p-idx  BINARY-LONG.
PROCEDURE DIVISION USING p-name p-len p-kind p-idx.
    MOVE 0 TO p-idx
    IF p-len < 1 OR p-len > 48
        GOBACK
    END-IF
    *> a built-in exception or interface name cannot be declared again
    CALL "exc_lookup" USING p-name exi
    MOVE p-kind TO kind-v
    IF exi NOT = 0
        MOVE CK-BAD TO kind-v
    END-IF
    CALL "cls_find" USING p-name found
    IF found NOT = 0
        MOVE CK-BAD TO uc-kind(found)
        MOVE found TO p-idx
        GOBACK
    END-IF
    IF g-nucls >= 500
        GOBACK
    END-IF
    ADD 1 TO g-nucls
    MOVE g-nucls TO p-idx
    MOVE FUNCTION LOWER-CASE(p-name) TO uc-lname(p-idx)
    MOVE p-name TO uc-name(p-idx)
    MOVE p-len TO uc-nlen(p-idx)
    MOVE kind-v TO uc-kind(p-idx)
    MOVE 0 TO uc-decl(p-idx)
    CALL "arr_alloc" USING uc-sp(p-idx)
    GOBACK.
END PROGRAM cls_add.

*> vm_new_obj cls argc: new cls(args). The arguments are on the stack and
*> are replaced by the object. A plain class ignores them (no constructor).
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_new_obj.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 base-v BINARY-LONG.
01 ok     BINARY-LONG.
01 ts     BINARY-DOUBLE SIGNED.
01 x.
   05 x-t BINARY-LONG.
   05 x-h BINARY-LONG.
   05 x-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-cls  BINARY-LONG.
01 p-argc BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-argc.
    COMPUTE base-v = g-sp - p-argc + 1
    MOVE 0 TO ts
    EVALUATE uc-kind(p-cls)
        WHEN CK-PLAIN
            CONTINUE
        WHEN CK-DATETIME
            IF p-argc NOT = 1
                CALL "unsupported" USING "DateTime without a date string\"
                GOBACK
            END-IF
            CALL "val_deref" USING g-stk(base-v) x
            CALL "dt_parse" USING x ts ok
            IF ok = 0
                CALL "unsupported" USING "DateTime from this string\"
                GOBACK
            END-IF
        WHEN OTHER
            CALL "unsupported" USING "objects of this class\"
            GOBACK
    END-EVALUATE
    IF g-nuobj >= 300000
        CALL "unsupported" USING "more than 300000 objects\"
        GOBACK
    END-IF
    ADD 1 TO g-nuobj
    MOVE p-cls TO uo-cls(g-nuobj)
    MOVE ts TO uo-ts(g-nuobj)
    CALL "prop_init" USING g-nuobj
    MOVE base-v TO g-sp
    MOVE T-UOBJ TO sk-t(g-sp)
    MOVE g-nuobj TO sk-h(g-sp)
    MOVE 0 TO sk-i(g-sp)
    GOBACK.
END PROGRAM vm_new_obj.

*> obj_cmp a b res: loose comparison where a or b is an object (val_cmp).
*> Objects of one class compare by payload; of two classes they are
*> uncomparable (res 1). An object against null or a bool compares as true.
IDENTIFICATION DIVISION.
PROGRAM-ID. obj_cmp IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 fa BINARY-LONG.
01 fb BINARY-LONG.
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
        IF uo-props(a-h) NOT = 0 OR uo-props(b-h) NOT = 0
            *> properties take part in PHP's comparison: not done yet
            CALL "unsupported" USING "comparison of objects with properties\"
            GOBACK
        END-IF
        IF uo-cls(a-h) NOT = uo-cls(b-h)
            MOVE 1 TO res
        ELSE
            IF uo-ts(a-h) < uo-ts(b-h) MOVE -1 TO res END-IF
            IF uo-ts(a-h) > uo-ts(b-h) MOVE 1 TO res END-IF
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
    CALL "unsupported" USING "comparing an object with this value\"
    GOBACK.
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
    GOBACK.
END PROGRAM obj_class_name.

*> obj_instanceof h name flag: is object h of the class called name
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
    MOVE 0 TO p-flag
    CALL "cls_find" USING p-name ci
    IF ci NOT = 0 AND ci = uo-cls(p-h)
        MOVE 1 TO p-flag
    END-IF
    GOBACK.
END PROGRAM obj_instanceof.
