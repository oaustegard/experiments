>>SOURCE FORMAT IS FREE
*> Built-in functions on classes, objects and iterators.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_class_exists.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n v
    MOVE v-i TO l
    MOVE 0 TO cls flag
    CALL "cls_findk" USING v-h l cls
    IF cls NOT = 0
        IF uc-kind(cls) = CK-CLASS OR uc-kind(cls) = CK-ENUM
            MOVE 1 TO flag
        END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_class_exists.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_interface_exists.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n v
    MOVE v-i TO l
    MOVE 0 TO cls flag
    CALL "cls_findk" USING v-h l cls
    IF cls NOT = 0
        IF uc-kind(cls) = CK-INTERFACE
            MOVE 1 TO flag
        END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_interface_exists.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_trait_exists.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n v
    MOVE v-i TO l
    MOVE 0 TO cls flag
    CALL "cls_findk" USING v-h l cls
    IF cls NOT = 0
        IF uc-kind(cls) = CK-TRAIT
            MOVE 1 TO flag
        END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_trait_exists.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_enum_exists.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n v
    MOVE v-i TO l
    MOVE 0 TO cls flag
    CALL "cls_findk" USING v-h l cls
    IF cls NOT = 0
        IF uc-kind(cls) = CK-ENUM
            MOVE 1 TO flag
        END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_enum_exists.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_get_called_class.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    MOVE fr-static(g-fp) TO cls
    IF cls = 0
        CALL "rt_throw" USING "Error\" "get_called_class() must be called from within a class\"
        GOBACK
    END-IF
    CALL "str_make" USING uc-name(cls) uc-nlen(cls) BI-RESULT
    GOBACK.
END PROGRAM bi_get_called_class.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_get_parent_class.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    MOVE 0 TO cls
    IF BI-ARGC = 0
        MOVE fr-class(g-fp) TO cls
    ELSE
        CALL "bi_arg" USING BI-CALL one-n v
        CALL "vm_classof" USING v cls
        IF cls = 0
            CALL "rt_throw" USING "TypeError\" "get_parent_class(): Argument #1 ($object_or_class) must be an object or a valid class name, string given\"
            GOBACK
        END-IF
    END-IF
    IF cls NOT = 0
        MOVE uc-parent(cls) TO cls
    END-IF
    IF cls = 0
        MOVE T-FALSE TO R-T
    ELSE
        CALL "str_make" USING uc-name(cls) uc-nlen(cls) BI-RESULT
    END-IF
    GOBACK.
END PROGRAM bi_get_parent_class.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_is_a.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO flag
    IF BI-ARGC = 3
        CALL "bi_arg" USING BI-CALL three-n v
        CALL "val_bool" USING v flag
    END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    MOVE 0 TO cls ok
    IF v-t NOT = T-STRING OR flag = 1
        CALL "vm_classof" USING v cls
    END-IF
    CALL "bi_str" USING BI-CALL two-n w
    MOVE w-i TO l
    MOVE 0 TO cls2 flag
    CALL "cls_findk" USING w-h l cls2
    IF cls NOT = 0 AND cls2 NOT = 0
        CALL "cls_isa" USING cls cls2 flag
        CONTINUE
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_is_a.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_is_subclass_of.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 1 TO flag
    IF BI-ARGC = 3
        CALL "bi_arg" USING BI-CALL three-n v
        CALL "val_bool" USING v flag
    END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    MOVE 0 TO cls ok
    IF v-t NOT = T-STRING OR flag = 1
        CALL "vm_classof" USING v cls
    END-IF
    CALL "bi_str" USING BI-CALL two-n w
    MOVE w-i TO l
    MOVE 0 TO cls2 flag
    CALL "cls_findk" USING w-h l cls2
    IF cls NOT = 0 AND cls2 NOT = 0
        CALL "cls_isa" USING cls cls2 flag
        IF cls = cls2 MOVE 0 TO flag END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_is_subclass_of.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_method_exists.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO cls
    CALL "bi_arg" USING BI-CALL one-n v
    CALL "vm_classof" USING v cls
    CALL "bi_str" USING BI-CALL two-n w
    MOVE w-i TO l
    MOVE 0 TO flag mm
    IF cls NOT = 0 AND l > 0 AND l <= 48
        MOVE FUNCTION LOWER-CASE(g-heap(w-h:l)) TO nm
        CALL "cls_meth48" USING cls nm mm
        IF mm NOT = 0 MOVE 1 TO flag END-IF
        *> a private method of an ancestor is not a method of this class
        IF flag = 1 AND mm-cls(mm) NOT = cls
            AND FUNCTION MOD(FUNCTION INTEGER(mm-flags(mm) / MF-PRIVATE), 2) = 1
            MOVE 0 TO flag
        END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_method_exists.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_property_exists.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO cls
    CALL "bi_arg" USING BI-CALL one-n v
    CALL "vm_classof" USING v cls
    CALL "bi_str" USING BI-CALL two-n w
    MOVE w-i TO l
    MOVE 0 TO flag e
    IF cls NOT = 0
        CALL "tab_get" USING uc-props(cls) w-h l e
        IF e NOT = 0
            MOVE 1 TO flag
            IF pp-cls(e) NOT = cls AND FUNCTION MOD(FUNCTION INTEGER(pp-flags(e) / MF-PRIVATE), 2) = 1
                MOVE 0 TO flag
            END-IF
        END-IF
    END-IF
    IF flag = 0 AND v-t = T-UOBJ
        IF uo-props(v-h) NOT = 0
            CALL "arr_norm_key" USING w u st
            CALL "arr_find" USING uo-props(v-h) u slot
            IF slot NOT = 0 MOVE 1 TO flag END-IF
        END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_property_exists.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_get_class_methods.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
01 own BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO cls
    CALL "bi_arg" USING BI-CALL one-n v
    CALL "vm_classof" USING v cls
    IF cls = 0
        CALL "rt_throw" USING "TypeError\" "get_class_methods(): Argument #1 ($object_or_class) must be an object or a valid class name, string given\"
        GOBACK
    END-IF
    CALL "arr_alloc" USING h
    MOVE uc-meth(cls) TO n
    MOVE cls TO own
    PERFORM UNTIL own = 0 OR n = 0
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(n)
            COMPUTE slot = a-base(n) + i
            MOVE 0 TO mm
            IF e-kt(slot) NOT = 0
                MOVE e-i(slot) TO mm
                IF mm-cls(mm) NOT = own MOVE 0 TO mm END-IF
            END-IF
            IF mm NOT = 0
                MOVE 1 TO flag
                IF FUNCTION MOD(mm-flags(mm), 2) = 0
                    MOVE 0 TO flag
                    MOVE fr-class(g-fp) TO cls2
                    IF cls2 NOT = 0
                        IF cls2 = mm-cls(mm)
                            MOVE 1 TO flag
                        ELSE
                            IF FUNCTION MOD(FUNCTION INTEGER(mm-flags(mm) / MF-PROTECTED), 2) = 1
                                CALL "cls_isa" USING cls2 mm-cls(mm) flag
                                IF flag = 0
                                    CALL "cls_isa" USING mm-cls(mm) cls2 flag
                                END-IF
                            END-IF
                        END-IF
                    END-IF
                END-IF
                IF flag = 1
                    MOVE 0 TO l
                    INSPECT FUNCTION REVERSE(mm-name(mm)) TALLYING l FOR LEADING SPACE
                    COMPUTE l = 48 - l
                    CALL "str_make" USING mm-name(mm) l w
                    CALL "arr_append" USING h w st
                END-IF
            END-IF
        END-PERFORM
        MOVE uc-parent(own) TO own
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    GOBACK.
END PROGRAM bi_get_class_methods.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_get_object_vars.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
01 opos BINARY-LONG.
01 more BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    IF v-t NOT = T-UOBJ AND v-t NOT = T-CLOSURE
        CALL "rt_throw" USING "TypeError\" "get_object_vars(): Argument #1 ($object) must be of type object\"
        GOBACK
    END-IF
    CALL "arr_alloc" USING h
    IF v-t = T-UOBJ
        MOVE 0 TO opos more
        PERFORM UNTIL more = 1
            CALL "prop_next" USING v-h opos slot w
            IF slot < 0
                MOVE 1 TO more
            ELSE
                CALL "arr_norm_key" USING w u st
                CALL "val_deref" USING e-val(slot) w
                IF w-t = T-ARRAY CALL "arr_share" USING w END-IF
                CALL "arr_set" USING h u w
            END-IF
        END-PERFORM
    END-IF
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    GOBACK.
END PROGRAM bi_get_object_vars.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_get_class_vars.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
01 pn     BINARY-LONG.
01 grp-n  BINARY-LONG.
01 pv1    BINARY-LONG.
01 pv2    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO cls
    CALL "bi_arg" USING BI-CALL one-n v
    CALL "vm_classof" USING v cls
    IF cls = 0
        CALL "rt_throw" USING "Error\" "get_class_vars(): Argument #1 ($class) must be a valid class name\"
        GOBACK
    END-IF
    CALL "arr_alloc" USING h
    MOVE uc-props(cls) TO n
    IF n NOT = 0
    *> PHP lists the class's own non-static, then inherited non-static, then
    *> own static, then inherited static properties: one pass per group (pn).
    PERFORM VARYING pn FROM 1 BY 1 UNTIL pn > 4
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(n) OR g-halt NOT = 0
            COMPUTE slot = a-base(n) + i
            IF e-kt(slot) NOT = 0
                MOVE e-i(slot) TO e
                MOVE 1 TO flag
                IF FUNCTION MOD(pp-flags(e), 2) = 0
                    MOVE 0 TO flag
                    MOVE fr-class(g-fp) TO cls2
                    IF cls2 NOT = 0
                        IF cls2 = pp-cls(e)
                            MOVE 1 TO flag
                        ELSE
                            *> protected: visible when the scope and the declaring
                            *> class are related in either direction
                            IF FUNCTION MOD(FUNCTION INTEGER(pp-flags(e) / MF-PROTECTED), 2) = 1
                                MOVE 0 TO pv1 pv2
                                CALL "cls_isa" USING cls2 pp-cls(e) pv1
                                CALL "cls_isa" USING pp-cls(e) cls2 pv2
                                IF pv1 = 1 OR pv2 = 1 MOVE 1 TO flag END-IF
                            END-IF
                        END-IF
                    END-IF
                END-IF
                MOVE 1 TO grp-n
                IF FUNCTION MOD(FUNCTION INTEGER(pp-flags(e) / MF-STATIC), 2) = 1
                    ADD 2 TO grp-n
                END-IF
                IF pp-cls(e) NOT = cls
                    ADD 1 TO grp-n
                END-IF
                IF flag = 1 AND grp-n = pn
                    IF pp-t(e) = T-THUNK
                        CALL "vm_thunk" USING pp-val(e)
                    END-IF
                    MOVE pp-val(e) TO w
                    *> an uninitialized typed property is listed as NULL
                    IF w-t = T-UNDEF
                        MOVE T-NULL TO w-t
                        MOVE 0 TO w-h w-i
                    END-IF
                    IF w-t = T-ARRAY CALL "arr_share" USING w END-IF
                    MOVE pp-l(e) TO l
                    CALL "str_make" USING g-heap(pp-h(e):1) l u
                    CALL "arr_norm_key" USING u u st
                    CALL "arr_set" USING h u w
                END-IF
            END-IF
        END-PERFORM
    END-PERFORM
    END-IF
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    GOBACK.
END PROGRAM bi_get_class_vars.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_class_parents.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO cls
    CALL "bi_arg" USING BI-CALL one-n v
    CALL "vm_classof" USING v cls
    IF cls = 0
        CALL "rt_warn" USING "class_parents(): Class does not exist and could not be loaded\"
        MOVE T-FALSE TO R-T
        GOBACK
    END-IF
    CALL "arr_alloc" USING h
    MOVE uc-parent(cls) TO cls2
    PERFORM UNTIL cls2 = 0
        PERFORM ADD-NAME
        MOVE uc-parent(cls2) TO cls2
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    GOBACK.

ADD-NAME.
    CALL "str_make" USING uc-name(cls2) uc-nlen(cls2) w
    CALL "arr_norm_key" USING w u st
    CALL "arr_set" USING h u w.
END PROGRAM bi_class_parents.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_class_implements.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO cls
    CALL "bi_arg" USING BI-CALL one-n v
    CALL "vm_classof" USING v cls
    IF cls = 0
        CALL "rt_warn" USING "class_implements(): Class does not exist and could not be loaded\"
        MOVE T-FALSE TO R-T
        GOBACK
    END-IF
    CALL "arr_alloc" USING h
    PERFORM VARYING cls2 FROM 1 BY 1 UNTIL cls2 > g-nucls
        IF uc-kind(cls2) = CK-INTERFACE AND uc-decl(cls2) = 1 AND cls2 NOT = cls
            CALL "cls_isa" USING cls cls2 flag
            IF flag = 1 PERFORM ADD-NAME END-IF
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    GOBACK.

ADD-NAME.
    CALL "str_make" USING uc-name(cls2) uc-nlen(cls2) w
    CALL "arr_norm_key" USING w u st
    CALL "arr_set" USING h u w.
END PROGRAM bi_class_implements.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_spl_object_id.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    CALL "bi_ret_len" USING BI-CALL v-h
    GOBACK.
END PROGRAM bi_spl_object_id.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_spl_object_hash.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
01 hx PIC X(32).
01 thirty-two BINARY-LONG VALUE 32.
01 digits-x PIC X(16) VALUE "0123456789abcdef".
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    MOVE ALL "0" TO hx
    MOVE v-h TO n
    PERFORM VARYING i FROM 16 BY -1 UNTIL i < 1 OR n = 0
        MOVE digits-x(FUNCTION MOD(n, 16) + 1:1) TO hx(i:1)
        DIVIDE n BY 16 GIVING n
    END-PERFORM
    CALL "str_make" USING hx thirty-two BI-RESULT
    GOBACK.
END PROGRAM bi_spl_object_hash.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_iterator_to_array IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
01 obj     BINARY-LONG.
01 started BINARY-LONG.
01 more    BINARY-LONG.
01 keep    BINARY-LONG.
01 want    BINARY-LONG.
01 cnt     BINARY-LONG.
01 trav BINARY-LONG VALUE 33.
01 msg PIC X(100) VALUE "iterator_to_array(): Argument #1 ($iterator) must be of type Traversable|array\".
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 1 TO keep
    IF BI-ARGC = 2
        CALL "bi_arg" USING BI-CALL two-n v
        CALL "val_bool" USING v keep
    END-IF
    MOVE keep TO want
    CALL "bi_arg" USING BI-CALL one-n v
    IF v-t = T-ARRAY
        IF keep = 1
            CALL "arr_share" USING v
            MOVE v TO BI-RESULT
            GOBACK
        END-IF
        CALL "arr_alloc" USING h
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(v-h)
            COMPUTE slot = a-base(v-h) + i
            IF e-kt(slot) NOT = 0
                CALL "val_deref" USING e-val(slot) w
                IF w-t = T-ARRAY CALL "arr_share" USING w END-IF
                CALL "arr_append" USING h w st
            END-IF
        END-PERFORM
        MOVE T-ARRAY TO R-T
        MOVE h TO R-H
        GOBACK
    END-IF
    CALL "arr_alloc" USING h
    CALL "bi_arg" USING BI-CALL one-n v
    IF v-t = T-UOBJ
        CALL "cls_isa" USING uo-cls(v-h) trav flag
    ELSE
        MOVE 0 TO flag
    END-IF
    IF flag = 0
        CALL "rt_throw" USING "TypeError\" msg
        GOBACK
    END-IF
    MOVE v-h TO obj
    CALL "iter_resolve" USING obj ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO started more
    CALL "iter_step" USING obj started want w v more
    PERFORM UNTIL more = 0 OR g-halt NOT = 0
        IF v-t = T-ARRAY CALL "arr_share" USING v END-IF
        IF keep = 1
            CALL "arr_norm_key" USING w u st
            IF st NOT = 0
                CALL "rt_throw" USING "TypeError\" "Illegal offset type\"
                GOBACK
            END-IF
            CALL "arr_set" USING h u v
        ELSE
            CALL "arr_append" USING h v st
        END-IF
        MOVE 1 TO started
        CALL "iter_step" USING obj started want w v more
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    GOBACK.
END PROGRAM bi_iterator_to_array.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_iterator_count IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
COPY "cell.cpy" REPLACING ==:X:== BY ==u==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 flag   BINARY-LONG.
01 cls    BINARY-LONG.
01 cls2   BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 st     BINARY-LONG.
01 e      BINARY-LONG.
01 slot   BINARY-LONG.
01 mm     BINARY-LONG.
01 nm     PIC X(48).
01 l      BINARY-LONG.
01 obj     BINARY-LONG.
01 started BINARY-LONG.
01 more    BINARY-LONG.
01 keep    BINARY-LONG.
01 want    BINARY-LONG.
01 cnt     BINARY-LONG.
01 trav BINARY-LONG VALUE 33.
01 msg PIC X(100) VALUE "iterator_count(): Argument #1 ($iterator) must be of type Traversable|array\".
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    IF v-t = T-ARRAY
        CALL "bi_ret_len" USING BI-CALL a-n(v-h)
        GOBACK
    END-IF
    MOVE 0 TO cnt want
    CALL "bi_arg" USING BI-CALL one-n v
    IF v-t = T-UOBJ
        CALL "cls_isa" USING uo-cls(v-h) trav flag
    ELSE
        MOVE 0 TO flag
    END-IF
    IF flag = 0
        CALL "rt_throw" USING "TypeError\" msg
        GOBACK
    END-IF
    MOVE v-h TO obj
    CALL "iter_resolve" USING obj ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO started more
    CALL "iter_step" USING obj started want w v more
    PERFORM UNTIL more = 0 OR g-halt NOT = 0
        ADD 1 TO cnt
        MOVE 1 TO started
        CALL "iter_step" USING obj started want w v more
    END-PERFORM
    CALL "bi_ret_len" USING BI-CALL cnt
    GOBACK.
END PROGRAM bi_iterator_count.
