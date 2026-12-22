>>SOURCE FORMAT IS FREE
*> Classes: the registry and linking. See docs/CONTRACT.md "Classes".
*> A record (g-uc) holds what one declaration says; cls_link applies parent,
*> interfaces and traits and builds the lookup tables. Only linked records
*> (uc-decl = 1) can be found by name.

*> cls_new name len kind flags idx: a new record; idx 0 when it cannot be made
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_new.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 p-name  PIC X(48).
01 p-len   BINARY-LONG.
01 p-kind  BINARY-LONG.
01 p-flags BINARY-LONG.
01 p-idx   BINARY-LONG.
PROCEDURE DIVISION USING p-name p-len p-kind p-flags p-idx.
    IF g-nucls = 0
        CALL "cls_init"
    END-IF
    MOVE 0 TO p-idx
    IF g-nucls >= 500 OR p-len > 48 GOBACK END-IF
    ADD 1 TO g-nucls
    MOVE g-nucls TO p-idx
    INITIALIZE g-uc(p-idx)
    MOVE SPACES TO uc-name(p-idx) uc-lname(p-idx)
    IF p-len > 0
        MOVE p-name(1:p-len) TO uc-name(p-idx)
        MOVE FUNCTION LOWER-CASE(p-name(1:p-len)) TO uc-lname(p-idx)
    END-IF
    MOVE p-len TO uc-nlen(p-idx)
    MOVE p-kind TO uc-kind(p-idx)
    MOVE p-flags TO uc-flags(p-idx)
    GOBACK.
END PROGRAM cls_new.

*> cls_find name idx: the linked class called name (any case, optional leading
*> backslash), 0 when there is none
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
    IF g-nucls = 0
        CALL "cls_init"
    END-IF
    MOVE 0 TO p-idx
    MOVE FUNCTION LOWER-CASE(p-name) TO lname
    IF lname(1:1) = "\"
        MOVE lname(2:47) TO lname2
    ELSE
        MOVE lname TO lname2
    END-IF
    IF lname2 = SPACES GOBACK END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > g-nucls
        IF uc-lname(i) = lname2 AND uc-decl(i) = 1
            MOVE i TO p-idx
            IF uc-kind(i) = CK-ALIAS
                MOVE uc-parent(i) TO p-idx
            END-IF
            EXIT PERFORM
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM cls_find.

*> cls_findk off len idx: cls_find of the name at g-heap(off:len)
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_findk.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 nm PIC X(48).
01 o  BINARY-LONG.
01 l  BINARY-LONG.
01 k  BINARY-LONG.
LINKAGE SECTION.
01 p-off BINARY-LONG.
01 p-len BINARY-LONG.
01 p-idx BINARY-LONG.
PROCEDURE DIVISION USING p-off p-len p-idx.
    MOVE 0 TO p-idx
    MOVE p-off TO o
    MOVE p-len TO l
    IF l > 0 AND g-heap(o:1) = "\"
        ADD 1 TO o
        SUBTRACT 1 FROM l
    END-IF
    *> an anonymous class's name goes on past a NUL (obj_class_name): its
    *> record is named before the NUL
    MOVE 1 TO k
    PERFORM UNTIL k > l
        IF g-heap(o + k - 1:1) = X"00"
            COMPUTE l = k - 1
            EXIT PERFORM
        END-IF
        ADD 1 TO k
    END-PERFORM
    IF l < 1 OR l > 48 GOBACK END-IF
    MOVE SPACES TO nm
    MOVE g-heap(o:l) TO nm(1:l)
    CALL "cls_find" USING nm p-idx
    GOBACK.
END PROGRAM cls_findk.

*> cls_add_method cls name lname fx flags mm: mm 0 when the class has it already
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_add_method.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i BINARY-LONG.
LINKAGE SECTION.
01 p-cls   BINARY-LONG.
01 p-name  PIC X(48).
01 p-lname PIC X(48).
01 p-fx    BINARY-LONG.
01 p-flags BINARY-LONG.
01 p-mm    BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-name p-lname p-fx p-flags p-mm.
    MOVE 0 TO p-mm
    MOVE uc-mfirst(p-cls) TO i
    PERFORM UNTIL i = 0
        IF mm-lname(i) = p-lname GOBACK END-IF
        MOVE mm-next(i) TO i
    END-PERFORM
    IF g-nmm >= 4000
        CALL "unsupported" USING "this many methods\"
        GOBACK
    END-IF
    ADD 1 TO g-nmm
    MOVE g-nmm TO p-mm
    MOVE p-fx TO mm-fn(p-mm)
    MOVE p-cls TO mm-cls(p-mm) mm-proto(p-mm)
    MOVE p-flags TO mm-flags(p-mm)
    MOVE 0 TO mm-next(p-mm)
    MOVE p-name TO mm-name(p-mm)
    MOVE p-lname TO mm-lname(p-mm)
    IF uc-mfirst(p-cls) = 0
        MOVE p-mm TO uc-mfirst(p-cls)
    ELSE
        MOVE p-mm TO mm-next(uc-mlast(p-cls))
    END-IF
    MOVE p-mm TO uc-mlast(p-cls)
    GOBACK.
END PROGRAM cls_add_method.

*> cls_add_prop cls flags off len type-off type-len pp: pp 0 when declared twice
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_add_prop.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i    BINARY-LONG.
01 buf  PIC X(256).
01 n    BINARY-LONG.
01 kc   BINARY-LONG.
LINKAGE SECTION.
01 p-cls   BINARY-LONG.
01 p-flags BINARY-LONG.
01 p-off   BINARY-LONG.
01 p-len   BINARY-LONG.
01 p-toff  BINARY-LONG.
01 p-tlen  BINARY-LONG.
01 p-pp    BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-flags p-off p-len p-toff p-tlen p-pp.
    MOVE 0 TO p-pp
    MOVE uc-pfirst(p-cls) TO i
    PERFORM UNTIL i = 0
        IF pp-l(i) = p-len AND p-len > 0
            IF g-heap(pp-h(i):p-len) = g-heap(p-off:p-len) GOBACK END-IF
        END-IF
        MOVE pp-next(i) TO i
    END-PERFORM
    IF g-npp >= 6000 OR p-len > 200
        CALL "unsupported" USING "this many properties\"
        GOBACK
    END-IF
    ADD 1 TO g-npp
    MOVE g-npp TO p-pp
    INITIALIZE g-pp(p-pp)
    MOVE p-cls TO pp-cls(p-pp)
    MOVE p-flags TO pp-flags(p-pp)
    CALL "const_str" USING g-heap(p-off:1) p-len kc
    MOVE kn-h(kc) TO pp-h(p-pp)
    MOVE p-len TO pp-l(p-pp)
    MOVE p-toff TO pp-th(p-pp)
    MOVE p-tlen TO pp-tl(p-pp)
    MOVE T-NULL TO pp-t(p-pp)
    *> the key in an object: mangled as PHP's (array) cast shows it
    EVALUATE TRUE
        WHEN FUNCTION MOD(FUNCTION INTEGER(p-flags / MF-PRIVATE), 2) = 1
            MOVE uc-nlen(p-cls) TO n
            MOVE X"00" TO buf(1:1)
            MOVE uc-name(p-cls)(1:n) TO buf(2:n)
            MOVE X"00" TO buf(n + 2:1)
            MOVE g-heap(p-off:p-len) TO buf(n + 3:p-len)
            COMPUTE n = n + 2 + p-len
        WHEN FUNCTION MOD(FUNCTION INTEGER(p-flags / MF-PROTECTED), 2) = 1
            MOVE X"002A00" TO buf(1:3)
            MOVE g-heap(p-off:p-len) TO buf(4:p-len)
            COMPUTE n = 3 + p-len
        WHEN OTHER
            MOVE g-heap(p-off:p-len) TO buf(1:p-len)
            MOVE p-len TO n
    END-EVALUATE
    CALL "const_str" USING buf n kc
    MOVE kn-h(kc) TO pp-kh(p-pp)
    MOVE n TO pp-kl(p-pp)
    IF uc-pfirst(p-cls) = 0
        MOVE p-pp TO uc-pfirst(p-cls)
    ELSE
        MOVE p-pp TO pp-next(uc-plast(p-cls))
    END-IF
    MOVE p-pp TO uc-plast(p-cls)
    GOBACK.
END PROGRAM cls_add_prop.

*> cls_add_const cls flags off len cc: cc 0 when declared twice
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_add_const.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i    BINARY-LONG.
01 kc   BINARY-LONG.
LINKAGE SECTION.
01 p-cls   BINARY-LONG.
01 p-flags BINARY-LONG.
01 p-off   BINARY-LONG.
01 p-len   BINARY-LONG.
01 p-cc    BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-flags p-off p-len p-cc.
    MOVE 0 TO p-cc
    MOVE uc-cfirst(p-cls) TO i
    PERFORM UNTIL i = 0
        IF cc-l(i) = p-len AND p-len > 0
            IF g-heap(cc-h(i):p-len) = g-heap(p-off:p-len) GOBACK END-IF
        END-IF
        MOVE cc-next(i) TO i
    END-PERFORM
    IF g-ncc >= 5000
        CALL "unsupported" USING "this many class constants\"
        GOBACK
    END-IF
    ADD 1 TO g-ncc
    MOVE g-ncc TO p-cc
    INITIALIZE g-cc(p-cc)
    MOVE p-cls TO cc-cls(p-cc)
    MOVE p-flags TO cc-flags(p-cc)
    CALL "const_str" USING g-heap(p-off:1) p-len kc
    MOVE kn-h(kc) TO cc-h(p-cc)
    MOVE p-len TO cc-l(p-cc)
    MOVE T-NULL TO cc-t(p-cc)
    IF uc-cfirst(p-cls) = 0
        MOVE p-cc TO uc-cfirst(p-cls)
    ELSE
        MOVE p-cc TO cc-next(uc-clast(p-cls))
    END-IF
    MOVE p-cc TO uc-clast(p-cls)
    GOBACK.
END PROGRAM cls_add_const.

*> ---- table lookups: an array of name -> record number -----------------------
*> tab_get table off len value: the int stored under g-heap(off:len), 0 if none
IDENTIFICATION DIVISION.
PROGRAM-ID. tab_get.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 slot BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-tab BINARY-LONG.
01 p-off BINARY-LONG.
01 p-len BINARY-LONG.
01 p-val BINARY-LONG.
PROCEDURE DIVISION USING p-tab p-off p-len p-val.
    MOVE 0 TO p-val
    IF p-tab = 0 GOBACK END-IF
    MOVE T-STRING TO k-t
    MOVE p-off TO k-h
    MOVE p-len TO k-i
    CALL "arr_find" USING p-tab k slot
    IF slot NOT = 0
        MOVE e-i(slot) TO p-val
    END-IF
    GOBACK.
END PROGRAM tab_get.

*> tab_put table off len value
IDENTIFICATION DIVISION.
PROGRAM-ID. tab_put.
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
LINKAGE SECTION.
01 p-tab BINARY-LONG.
01 p-off BINARY-LONG.
01 p-len BINARY-LONG.
01 p-val BINARY-LONG.
PROCEDURE DIVISION USING p-tab p-off p-len p-val.
    MOVE T-STRING TO k-t
    MOVE p-off TO k-h
    MOVE p-len TO k-i
    MOVE T-INT TO v-t
    MOVE 0 TO v-h
    MOVE p-val TO v-i
    CALL "arr_set" USING p-tab k v
    GOBACK.
END PROGRAM tab_put.

*> cls_meth cls off len mm: the method called g-heap(off:len) (any case)
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_meth.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 l BINARY-LONG.
LINKAGE SECTION.
01 p-cls BINARY-LONG.
01 p-off BINARY-LONG.
01 p-len BINARY-LONG.
01 p-mm  BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-off p-len p-mm.
    MOVE 0 TO p-mm
    IF p-cls = 0 OR p-len < 1 OR p-len > 48 GOBACK END-IF
    MOVE p-len TO l
    MOVE FUNCTION LOWER-CASE(g-heap(p-off:l)) TO g-heap(g-kscr:l)
    CALL "tab_get" USING uc-meth(p-cls) g-kscr l p-mm
    GOBACK.
END PROGRAM cls_meth.

*> cls_meth48 cls name mm: cls_meth of a lower case name in a PIC X(48)
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_meth48.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 l BINARY-LONG.
LINKAGE SECTION.
01 p-cls  BINARY-LONG.
01 p-name PIC X(48).
01 p-mm   BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-name p-mm.
    MOVE 0 TO p-mm l
    INSPECT p-name TALLYING l FOR CHARACTERS BEFORE INITIAL SPACE
    IF p-cls = 0 OR l < 1 GOBACK END-IF
    MOVE p-name(1:l) TO g-heap(g-kscr:l)
    CALL "tab_get" USING uc-meth(p-cls) g-kscr l p-mm
    GOBACK.
END PROGRAM cls_meth48.

*> cls_isa cls target flag: cls is target, a child of it, or implements it
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_isa.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 c    BINARY-LONG.
01 slot BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-cls    BINARY-LONG.
01 p-target BINARY-LONG.
01 p-flag   BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-target p-flag.
    MOVE 0 TO p-flag
    IF p-cls = 0 OR p-target = 0 GOBACK END-IF
    MOVE p-cls TO c
    PERFORM UNTIL c = 0
        IF c = p-target
            MOVE 1 TO p-flag
            GOBACK
        END-IF
        MOVE uc-parent(c) TO c
    END-PERFORM
    IF uc-ifaces(p-cls) NOT = 0 AND uc-kind(p-target) = CK-INTERFACE
        MOVE T-INT TO k-t
        MOVE 0 TO k-h
        MOVE p-target TO k-i
        CALL "arr_find" USING uc-ifaces(p-cls) k slot
        IF slot NOT = 0 MOVE 1 TO p-flag END-IF
    END-IF
    GOBACK.
END PROGRAM cls_isa.
