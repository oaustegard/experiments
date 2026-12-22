>>SOURCE FORMAT IS FREE
*> cls_link cls ok miss: apply parent, traits and interfaces to the record and
*> build its tables. ok 1 when linked. ok 0 and miss = the name constant of the
*> first class it depends on that is not declared (yet). Rules that PHP reports
*> at compile time are fatal errors here.
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_link IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 ck-pty  PIC X(256).
01 ck-cty  PIC X(256).
01 ck-lc   PIC X(260).
01 ck-n1   BINARY-LONG.
01 ck-mc   BINARY-LONG.
01 ck-pe   BINARY-LONG.
01 ck-c    BINARY-LONG.
01 ck-p    BINARY-LONG.
01 ck-n2   BINARY-LONG.
01 ck-n3   BINARY-LONG.
LOCAL-STORAGE SECTION.
01 cno      BINARY-LONG.
01 k-thr  BINARY-LONG.
01 k-trav BINARY-LONG.
01 k-iter BINARY-LONG.
01 k-agg  BINARY-LONG.
01 p      BINARY-LONG.
01 t      BINARY-LONG.
01 item   BINARY-LONG.
01 nif    BINARY-LONG.
01 il     BINARY-LONG OCCURS 64 TIMES.
01 ntr    BINARY-LONG.
01 tl     BINARY-LONG OCCURS 32 TIMES.
01 i      BINARY-LONG.
01 j      BINARY-LONG.
01 kc     BINARY-LONG.
01 src    BINARY-LONG.
01 sl     BINARY-LONG.
01 sx     BINARY-LONG.
01 q      BINARY-LONG.
01 ad-rule BINARY-LONG.
01 ad-ex   BINARY-LONG.
01 ad-ok   BINARY-LONG.
01 ad-t    BINARY-LONG.
01 rn      BINARY-LONG.
01 ad-fl   BINARY-LONG.
01 ad-ln   PIC X(48).
01 ad-nm   PIC X(48).
01 e      BINARY-LONG.
01 cdiff  BINARY-LONG.
01 cres   BINARY-LONG.
01 cj     BINARY-LONG.
01 corig  BINARY-LONG.
01 cfound BINARY-LONG.
01 cx     BINARY-LONG.
01 cn1    PIC X(48).
01 cn2    PIC X(48).
01 cs     BINARY-LONG.
01 cv1.
   05 cv1-t BINARY-LONG.
   05 cv1-h BINARY-LONG.
   05 cv1-i BINARY-DOUBLE SIGNED.
01 cv2.
   05 cv2-t BINARY-LONG.
   05 cv2-h BINARY-LONG.
   05 cv2-i BINARY-DOUBLE SIGNED.
01 m      BINARY-LONG.
01 mr-fx BINARY-LONG.
01 tmark  BINARY-LONG.
01 x      BINARY-LONG.
01 tk     BINARY-LONG.
01 pok    BINARY-LONG.
01 mn     BINARY-LONG.
01 v1     BINARY-LONG.
01 v2     BINARY-LONG.
01 n      BINARY-LONG.
01 nab    BINARY-LONG.
01 ab-list PIC X(1024).
01 ab-ptr BINARY-LONG.
01 ed     PIC Z(4)9.
01 slot   BINARY-LONG.
01 bk     BINARY-LONG.
01 done-f BINARY-LONG.
01 nl     BINARY-LONG.
01 nm     PIC X(48).
01 nm2    PIC X(48).
01 emsg   PIC X(512).
01 w-word PIC X(10).
01 s-name PIC X(48).
01 s-mm   BINARY-LONG.
01 s-ok   BINARY-LONG.
01 s-msg  PIC X(4096).
01 w-tail PIC X(12).
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-cls  BINARY-LONG.
01 p-ok   BINARY-LONG.
01 p-miss BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-ok p-miss.
MAIN.
    MOVE p-cls TO cno
    MOVE CLS-THROWABLE TO k-thr
    MOVE CLS-TRAVERSABLE TO k-trav
    MOVE CLS-ITERATOR TO k-iter
    MOVE CLS-AGGREGATE TO k-agg
    MOVE 0 TO p-ok p-miss p nif ntr
    IF uc-decl(cno) = 1
        MOVE 1 TO p-ok
        GOBACK
    END-IF
    PERFORM RESOLVE-NAMES
    IF p-miss NOT = 0 OR g-halt NOT = 0 GOBACK END-IF
    IF uc-flags(cno) < CF-ANON OR FUNCTION MOD(FUNCTION INTEGER(uc-flags(cno) / CF-ANON), 2) = 0
        CALL "cls_find" USING uc-name(cno) t
        *> a class in a namespace does not clash with a built-in class of the
        *> same short name (namespaces are not separate tables here)
        IF t NOT = 0 AND uc-fnlen(cno) > 0
            IF FUNCTION MOD(FUNCTION INTEGER(uc-flags(t) / CF-BUILTIN), 2) = 1
                MOVE 0 TO t
            END-IF
        END-IF
        IF t NOT = 0
            MOVE SPACES TO emsg
            PERFORM KIND-WORD
            STRING "Cannot declare " FUNCTION TRIM(w-word) " " uc-name(cno)(1:uc-nlen(cno))
                ", because the name is already in use\" DELIMITED BY SIZE INTO emsg
            PERFORM FATAL
            GOBACK
        END-IF
    END-IF
    MOVE p TO uc-parent(cno)
    PERFORM CHECK-PARENT
    IF g-halt NOT = 0 GOBACK END-IF
    CALL "arr_alloc" USING uc-meth(cno)
    CALL "arr_alloc" USING uc-props(cno)
    CALL "arr_alloc" USING uc-layout(cno)
    CALL "arr_alloc" USING uc-consts(cno)
    CALL "arr_alloc" USING uc-sp(cno)
    CALL "arr_alloc" USING uc-ifaces(cno)
    IF p NOT = 0
        PERFORM INHERIT
    END-IF
    PERFORM USE-TRAITS
    IF g-halt NOT = 0 GOBACK END-IF
    PERFORM OWN-METHODS
    IF g-halt NOT = 0 GOBACK END-IF
    PERFORM INTERFACES
    IF g-halt NOT = 0 GOBACK END-IF
    PERFORM SERIALIZABLE
    IF g-halt NOT = 0 GOBACK END-IF
    PERFORM OWN-CONSTS
    IF g-halt NOT = 0 GOBACK END-IF
    PERFORM OWN-PROPS
    IF g-halt NOT = 0 GOBACK END-IF
    PERFORM CHECK-ABSTRACT
    IF g-halt NOT = 0 GOBACK END-IF
    PERFORM MAGIC
    MOVE 1 TO uc-decl(cno) p-ok
    GOBACK.

*> a class implementing Serializable without __serialize and __unserialize
*> is deprecated; an enum cannot implement it at all
SERIALIZABLE.
    IF uc-kind(cno) = CK-INTERFACE OR uc-kind(cno) = CK-TRAIT
        EXIT PARAGRAPH
    END-IF
    CALL "cls_isa" USING cno CLS-SERIALIZABLE v1
    IF v1 = 0
        EXIT PARAGRAPH
    END-IF
    MOVE 0 TO s-ok
    MOVE "__serialize" TO s-name
    CALL "cls_meth48" USING cno s-name s-mm
    IF s-mm NOT = 0
        ADD 1 TO s-ok
    END-IF
    MOVE "__unserialize" TO s-name
    CALL "cls_meth48" USING cno s-name s-mm
    IF s-mm NOT = 0
        ADD 1 TO s-ok
    END-IF
    IF s-ok < 2
        IF uc-line(cno) > 0
            MOVE uc-line(cno) TO g-line
        END-IF
        MOVE SPACES TO s-msg
        STRING uc-name(cno)(1:uc-nlen(cno)) " implements the Serializable interface, which is deprecated. Implement __serialize() and __unserialize() instead (or in addition, if support for old PHP versions is necessary)\"
            DELIMITED BY SIZE INTO s-msg
        CALL "rt_deprecated" USING s-msg
    END-IF
    IF uc-kind(cno) = CK-ENUM
        MOVE SPACES TO emsg
        STRING "Enum " uc-name(cno)(1:uc-nlen(cno)) " cannot implement the Serializable interface\"
            DELIMITED BY SIZE INTO emsg
        PERFORM FATAL
    END-IF.

FATAL.
    IF uc-line(cno) > 0
        MOVE uc-line(cno) TO g-line
    END-IF
    CALL "rt_fatal_msg" USING emsg.

KIND-WORD.
    EVALUATE uc-kind(cno)
        WHEN CK-INTERFACE MOVE "interface" TO w-word
        WHEN CK-TRAIT MOVE "trait" TO w-word
        WHEN CK-ENUM MOVE "enum" TO w-word
        WHEN OTHER MOVE "class" TO w-word
    END-EVALUATE.

*> the parent, traits and interfaces by name, in declaration order
RESOLVE-NAMES.
    IF uc-pname(cno) NOT = 0
        MOVE uc-pname(cno) TO kc
        MOVE kn-i(kc) TO n
        CALL "cls_findk" USING kn-h(kc) n p
        IF p = 0
            MOVE kc TO p-miss
            EXIT PARAGRAPH
        END-IF
    END-IF
    MOVE uc-ilist(cno) TO item
    PERFORM UNTIL item = 0 OR nif >= 60
        ADD 1 TO nif
        MOVE item TO il(nif)
        MOVE n-next(item) TO item
    END-PERFORM
    *> the list was built newest first
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > nif / 2
        COMPUTE j = nif + 1 - i
        MOVE il(i) TO t
        MOVE il(j) TO il(i)
        MOVE t TO il(j)
    END-PERFORM
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > nif
        MOVE n-v(il(i)) TO kc
        MOVE kn-i(kc) TO n
        CALL "cls_findk" USING kn-h(kc) n t
        IF t = 0
            MOVE kc TO p-miss
            EXIT PARAGRAPH
        END-IF
        MOVE t TO il(i)
    END-PERFORM
    MOVE uc-tlist(cno) TO item
    PERFORM UNTIL item = 0 OR ntr >= 32
        MOVE n-v(item) TO kc
        MOVE kn-i(kc) TO n
        CALL "cls_findk" USING kn-h(kc) n t
        IF t = 0
            MOVE kc TO p-miss
            EXIT PARAGRAPH
        END-IF
        IF uc-kind(t) NOT = CK-TRAIT
            MOVE SPACES TO emsg
            STRING uc-name(cno)(1:uc-nlen(cno)) " cannot use " uc-name(t)(1:uc-nlen(t))
                " - it is not a trait\" DELIMITED BY SIZE INTO emsg
            PERFORM FATAL
            EXIT PARAGRAPH
        END-IF
        ADD 1 TO ntr
        MOVE t TO tl(ntr)
        MOVE n-next(item) TO item
    END-PERFORM
    IF uc-kind(cno) = CK-ENUM
        *> UnitEnum and BackedEnum are added by the engine: the user cannot list them
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > nif
            IF il(i) = CLS-UNITENUM OR il(i) = CLS-BACKEDENUM
                MOVE SPACES TO emsg
                STRING "Enum " uc-name(cno)(1:uc-nlen(cno))
                    " cannot implement previously implemented interface "
                    uc-name(il(i))(1:uc-nlen(il(i))) "\" DELIMITED BY SIZE INTO emsg
                PERFORM FATAL
                EXIT PARAGRAPH
            END-IF
        END-PERFORM
        *> the enum interfaces; a backed enum has the "value" property
        ADD 1 TO nif
        MOVE CLS-UNITENUM TO il(nif)
        MOVE uc-pfirst(cno) TO e
        IF e NOT = 0 AND pp-next(e) NOT = 0
            MOVE CLS-BACKEDENUM TO il(nif)
        END-IF
    END-IF.

CHECK-PARENT.
    MOVE SPACES TO emsg
    IF p NOT = 0
        EVALUATE TRUE
            WHEN uc-kind(p) = CK-INTERFACE
                STRING "Class " uc-name(cno)(1:uc-nlen(cno)) " cannot extend interface "
                    uc-name(p)(1:uc-nlen(p)) "\" DELIMITED BY SIZE INTO emsg
            WHEN uc-kind(p) = CK-TRAIT
                STRING "Class " uc-name(cno)(1:uc-nlen(cno)) " cannot extend trait "
                    uc-name(p)(1:uc-nlen(p)) "\" DELIMITED BY SIZE INTO emsg
            WHEN uc-kind(p) = CK-ENUM
                STRING "Class " uc-name(cno)(1:uc-nlen(cno)) " cannot extend enum "
                    uc-name(p)(1:uc-nlen(p)) "\" DELIMITED BY SIZE INTO emsg
            WHEN FUNCTION MOD(FUNCTION INTEGER(uc-flags(p) / CF-FINAL), 2) = 1
                STRING "Class " uc-name(cno)(1:uc-nlen(cno)) " cannot extend final class "
                    uc-name(p)(1:uc-nlen(p)) "\" DELIMITED BY SIZE INTO emsg
            WHEN FUNCTION MOD(FUNCTION INTEGER(uc-flags(p) / CF-READONLY), 2) = 1
                    AND FUNCTION MOD(FUNCTION INTEGER(uc-flags(cno) / CF-READONLY), 2) = 0
                STRING "Non-readonly class " uc-name(cno)(1:uc-nlen(cno)) " cannot extend readonly class "
                    uc-name(p)(1:uc-nlen(p)) "\" DELIMITED BY SIZE INTO emsg
            WHEN FUNCTION MOD(FUNCTION INTEGER(uc-flags(p) / CF-READONLY), 2) = 0
                    AND FUNCTION MOD(FUNCTION INTEGER(uc-flags(cno) / CF-READONLY), 2) = 1
                STRING "Readonly class " uc-name(cno)(1:uc-nlen(cno)) " cannot extend non-readonly class "
                    uc-name(p)(1:uc-nlen(p)) "\" DELIMITED BY SIZE INTO emsg
        END-EVALUATE
    END-IF
    IF emsg NOT = SPACES
        PERFORM FATAL
        EXIT PARAGRAPH
    END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > nif OR g-halt NOT = 0
        MOVE il(i) TO t
        IF uc-kind(t) NOT = CK-INTERFACE
            STRING uc-name(cno)(1:uc-nlen(cno)) " cannot implement " uc-name(t)(1:uc-nlen(t))
                " - it is not an interface\" DELIMITED BY SIZE INTO emsg
            PERFORM FATAL
        END-IF
    END-PERFORM
    *> an enum or a class cannot be Traversable or Throwable on its own
    IF uc-kind(cno) NOT = CK-INTERFACE AND FUNCTION MOD(FUNCTION INTEGER(uc-flags(cno) / CF-BUILTIN), 2) = 0
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > nif OR g-halt NOT = 0
            MOVE il(i) TO t
            CALL "cls_isa" USING t k-thr v1
            MOVE 0 TO v2
            IF p NOT = 0
                CALL "cls_isa" USING p k-thr v2
            END-IF
            IF v1 = 1 AND v2 = 0
                PERFORM KIND-WORD
                STRING "Class " uc-name(cno)(1:uc-nlen(cno)) " cannot implement interface "
                    uc-name(t)(1:uc-nlen(t)) ", extend Exception or Error instead\"
                    DELIMITED BY SIZE INTO emsg
                PERFORM FATAL
            END-IF
        END-PERFORM
    END-IF.

*> copy the parent's tables
INHERIT.
    MOVE uc-meth(p) TO src
    PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src)
        COMPUTE sx = a-base(src) + sl
        IF e-kt(sx) NOT = 0
            MOVE e-i(sx) TO m
            MOVE e-ki(sx) TO n
            CALL "tab_put" USING uc-meth(cno) e-kh(sx) n m
        END-IF
    END-PERFORM
    MOVE uc-props(p) TO src
    PERFORM COPY-TAB-PROPS
    MOVE uc-consts(p) TO src
    PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src)
        COMPUTE sx = a-base(src) + sl
        IF e-kt(sx) NOT = 0
            MOVE e-i(sx) TO m
            IF FUNCTION MOD(FUNCTION INTEGER(cc-flags(m) / MF-PRIVATE), 2) = 0
                MOVE e-ki(sx) TO n
                CALL "tab_put" USING uc-consts(cno) e-kh(sx) n m
            END-IF
        END-IF
    END-PERFORM
    MOVE uc-sp(p) TO src
    PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src)
        COMPUTE sx = a-base(src) + sl
        IF e-kt(sx) NOT = 0
            MOVE T-STRING TO k-t
            MOVE e-kh(sx) TO k-h
            MOVE e-ki(sx) TO k-i
            CALL "arr_set" USING uc-sp(cno) k e-val(sx)
        END-IF
    END-PERFORM
    MOVE uc-ifaces(p) TO src
    PERFORM COPY-IFACES.

COPY-TAB-PROPS.
    PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src)
        COMPUTE sx = a-base(src) + sl
        IF e-kt(sx) NOT = 0
            MOVE e-i(sx) TO m
            MOVE e-ki(sx) TO n
            CALL "tab_put" USING uc-props(cno) e-kh(sx) n m
        END-IF
    END-PERFORM.

COPY-IFACES.
    PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src)
        COMPUTE sx = a-base(src) + sl
        IF e-kt(sx) NOT = 0
            MOVE e-ki(sx) TO n
            PERFORM ADD-IFACE
        END-IF
    END-PERFORM.

ADD-IFACE.
    MOVE T-INT TO k-t
    MOVE 0 TO k-h
    MOVE n TO k-i
    MOVE T-TRUE TO v-t
    MOVE 0 TO v-h v-i
    CALL "arr_set" USING uc-ifaces(cno) k v.

*> trait members become members of this class (methods run in its scope);
*> mm-flags MF-CASE marks a method that came from a trait
USE-TRAITS.
    MOVE g-npp TO tmark
    PERFORM ALIAS-AMBIG
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > ntr OR g-halt NOT = 0
        MOVE tl(i) TO t
        MOVE uc-meth(t) TO src
        PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src) OR g-halt NOT = 0
            COMPUTE sx = a-base(src) + sl
            IF e-kt(sx) NOT = 0
                MOVE e-i(sx) TO m
                PERFORM TRAIT-USE-METHOD
            END-IF
        END-PERFORM
        MOVE uc-pfirst(t) TO q
        PERFORM UNTIL q = 0
            CALL "cls_add_prop" USING cno pp-flags(q) pp-h(q) pp-l(q) pp-th(q) pp-tl(q) e
            IF e NOT = 0
                MOVE pp-val(q) TO pp-val(e)
            ELSE
                PERFORM TRAIT-PROP-CLASH
            END-IF
            MOVE pp-next(q) TO q
        END-PERFORM
        MOVE uc-cfirst(t) TO q
        PERFORM UNTIL q = 0
            PERFORM TRAIT-CONST-CLASH
            IF g-halt NOT = 0 GOBACK END-IF
            CALL "cls_add_const" USING cno cc-flags(q) cc-h(q) cc-l(q) e
            IF e NOT = 0
                MOVE cc-val(q) TO cc-val(e)
            ELSE
                PERFORM TRAIT-CONST-CHECK
            END-IF
            MOVE cc-next(q) TO q
        END-PERFORM
    END-PERFORM.

*> a trait constant q with the same name as one the class declares itself
*> must have the same flags and type, or the composition is fatal
TRAIT-CONST-CLASH.
    MOVE uc-cfirst(cno) TO m
    PERFORM UNTIL m = 0
        IF cc-l(m) = cc-l(q) AND cc-l(q) > 0
            IF g-heap(cc-h(m):cc-l(m)) = g-heap(cc-h(q):cc-l(q))
                IF cc-flags(m) NOT = cc-flags(q) OR cc-th(m) NOT = cc-th(q)
                        OR cc-tl(m) NOT = cc-tl(q)
                    IF uc-line(cno) > 0
                        MOVE uc-line(cno) TO g-line
                    END-IF
                    MOVE SPACES TO emsg
                    STRING uc-name(cno)(1:uc-nlen(cno)) " and " uc-name(t)(1:uc-nlen(t))
                        " define the same constant (" g-heap(cc-h(q):cc-l(q))
                        ") in the composition of " uc-name(cno)(1:uc-nlen(cno))
                        ". However, the definition differs and is considered incompatible."
                        " Class was composed\" DELIMITED BY SIZE INTO emsg
                    CALL "rt_fatal_msg" USING emsg
                    EXIT PARAGRAPH
                END-IF
            END-IF
        END-IF
        MOVE cc-next(m) TO m
    END-PERFORM.
*> a constant of trait t (record q) meets one of the same name already in cno
*> (its own, or from an earlier trait; both are in the list uc-cfirst): they
*> must have the same visibility and value, else a fatal error. Values that
*> are still expressions are not compared
TRAIT-CONST-CHECK.
    MOVE 0 TO cx
    MOVE uc-cfirst(cno) TO cs
    PERFORM UNTIL cs = 0 OR cx NOT = 0
        IF cc-l(cs) = cc-l(q)
                AND g-heap(cc-h(cs):cc-l(cs)) = g-heap(cc-h(q):cc-l(q))
            MOVE cs TO cx
        END-IF
        MOVE cc-next(cs) TO cs
    END-PERFORM
    IF cx = 0 EXIT PARAGRAPH END-IF
    MOVE 0 TO cdiff
    IF cc-flags(cx) NOT = cc-flags(q) MOVE 1 TO cdiff END-IF
    IF cc-t(cx) NOT = T-THUNK AND cc-t(q) NOT = T-THUNK
        MOVE cc-val(cx) TO cv1
        MOVE cc-val(q) TO cv2
        CALL "val_ident" USING cv1 cv2 cres
        IF cres = 0 MOVE 1 TO cdiff END-IF
    END-IF
    IF cdiff = 0 EXIT PARAGRAPH END-IF
    *> the other side: the earlier trait of this use list that has it, else the class
    MOVE cno TO corig
    PERFORM VARYING cj FROM 1 BY 1 UNTIL cj >= i
        CALL "tab_get" USING uc-consts(tl(cj)) cc-h(q) cc-l(q) cfound
        IF cfound NOT = 0
            MOVE tl(cj) TO corig
            EXIT PERFORM
        END-IF
    END-PERFORM
    *> the class's own constant is named first; two traits are named in
    *> declaration order, which is the reverse of the use list
    MOVE SPACES TO emsg
    IF corig = cno
        MOVE uc-name(cno)(1:uc-nlen(cno)) TO cn1
        MOVE uc-name(t)(1:uc-nlen(t)) TO cn2
    ELSE
        MOVE uc-name(t)(1:uc-nlen(t)) TO cn1
        MOVE uc-name(corig)(1:uc-nlen(corig)) TO cn2
    END-IF
    STRING FUNCTION TRIM(cn1) " and " FUNCTION TRIM(cn2)
        " define the same constant (" g-heap(cc-h(q):cc-l(q))
        ") in the composition of " uc-name(cno)(1:uc-nlen(cno))
        ". However, the definition differs and is considered incompatible. Class was composed\"
        DELIMITED BY SIZE INTO emsg
    PERFORM FATAL.

*> trait method m of trait t, after the rules of the use block: an insteadof
*> rule leaves it out, a visibility rule changes it, an alias adds a copy
TRAIT-USE-METHOD.
    MOVE 0 TO ad-ex
    MOVE uc-alist(cno) TO ad-rule
    PERFORM UNTIL ad-rule = 0 OR ad-ex = 1
        IF n-v(ad-rule) = 1
            PERFORM RULE-MATCH
            IF ad-ok = 1 MOVE 1 TO ad-ex END-IF
        END-IF
        MOVE n-next(ad-rule) TO ad-rule
    END-PERFORM
    IF ad-ex = 0
        PERFORM TRAIT-METHOD
        IF e NOT = 0
            MOVE uc-alist(cno) TO ad-rule
            PERFORM UNTIL ad-rule = 0
                IF n-v(ad-rule) = 2 AND n-c(ad-rule) = 0 AND n-d(ad-rule) NOT = 0
                    PERFORM RULE-MATCH
                    IF ad-ok = 1
                        COMPUTE mm-flags(e) = mm-flags(e) - FUNCTION MOD(mm-flags(e), 8)
                            + n-d(ad-rule)
                    END-IF
                END-IF
                MOVE n-next(ad-rule) TO ad-rule
            END-PERFORM
        END-IF
    END-IF
    MOVE uc-alist(cno) TO ad-rule
    PERFORM UNTIL ad-rule = 0 OR g-halt NOT = 0
        IF n-v(ad-rule) = 2 AND n-c(ad-rule) NOT = 0
            PERFORM RULE-MATCH
            IF ad-ok = 1 PERFORM ADD-ALIAS END-IF
        END-IF
        MOVE n-next(ad-rule) TO ad-rule
    END-PERFORM.

*> an alias rule that names no trait (func as f1) is fatal when the method
*> exists in two or more of the used traits: PHP reports it at composition
ALIAS-AMBIG.
    MOVE uc-alist(cno) TO ad-rule
    PERFORM UNTIL ad-rule = 0 OR g-halt NOT = 0
        IF n-v(ad-rule) = 2 AND n-c(ad-rule) NOT = 0 AND n-a(ad-rule) = 0
            MOVE n-b(ad-rule) TO kc
            MOVE FUNCTION LOWER-CASE(g-heap(kn-h(kc):kn-i(kc))) TO ad-ln
            MOVE 0 TO tk
            PERFORM VARYING j FROM 1 BY 1 UNTIL j > ntr
                MOVE tl(j) TO t
                MOVE uc-mfirst(t) TO x
                PERFORM UNTIL x = 0
                    IF mm-lname(x) = ad-ln EXIT PERFORM END-IF
                    MOVE mm-next(x) TO x
                END-PERFORM
                IF x NOT = 0
                    ADD 1 TO tk
                    *> tlist is built newest-first, so the second trait found is
                    *> the one declared first: name it first, as PHP does
                    IF tk = 1 MOVE j TO v1 END-IF
                    IF tk = 2 MOVE j TO mn END-IF
                END-IF
            END-PERFORM
            IF tk >= 2
                MOVE g-heap(kn-h(kc):kn-i(kc)) TO ad-nm
                MOVE SPACES TO emsg
                STRING "An alias was defined for method " FUNCTION TRIM(ad-nm) "(), which exists in both "
                    uc-name(tl(mn))(1:uc-nlen(tl(mn))) " and " uc-name(tl(v1))(1:uc-nlen(tl(v1)))
                    ". Use " uc-name(tl(mn))(1:uc-nlen(tl(mn))) "::" FUNCTION TRIM(ad-nm)
                    " or " uc-name(tl(v1))(1:uc-nlen(tl(v1))) "::" FUNCTION TRIM(ad-nm)
                    " to resolve the ambiguity\"
                    DELIMITED BY SIZE INTO emsg
                PERFORM FATAL
                EXIT PERFORM
            END-IF
        END-IF
        MOVE n-next(ad-rule) TO ad-rule
    END-PERFORM.

*> does rule ad-rule name method m of trait t (any trait when it names none)
RULE-MATCH.
    MOVE 0 TO ad-ok
    MOVE n-b(ad-rule) TO kc
    MOVE FUNCTION LOWER-CASE(g-heap(kn-h(kc):kn-i(kc))) TO ad-ln
    IF ad-ln NOT = mm-lname(m) EXIT PARAGRAPH END-IF
    IF n-a(ad-rule) NOT = 0
        MOVE n-a(ad-rule) TO kc
        MOVE kn-i(kc) TO rn
        CALL "cls_findk" USING kn-h(kc) rn ad-t
        IF ad-t NOT = t EXIT PARAGRAPH END-IF
    END-IF
    MOVE 1 TO ad-ok.

ADD-ALIAS.
    MOVE SPACES TO ad-nm
    MOVE n-c(ad-rule) TO kc
    MOVE g-heap(kn-h(kc):kn-i(kc)) TO ad-nm
    MOVE FUNCTION LOWER-CASE(ad-nm) TO ad-ln
    MOVE mm-flags(m) TO ad-fl
    IF n-d(ad-rule) NOT = 0
        COMPUTE ad-fl = ad-fl - FUNCTION MOD(ad-fl, 8) + n-d(ad-rule)
    END-IF
    CALL "cls_add_method" USING cno ad-nm ad-ln mm-fn(m) ad-fl e.

*> trait property q (of trait t) has the name of a property an earlier trait
*> of this class added (index > tmark): fatal unless flags and default match
TRAIT-PROP-CLASH.
    MOVE uc-pfirst(cno) TO x
    PERFORM UNTIL x = 0
        IF x > tmark AND pp-l(x) = pp-l(q) AND pp-l(q) > 0
            IF g-heap(pp-h(x):pp-l(q)) = g-heap(pp-h(q):pp-l(q))
                EXIT PERFORM
            END-IF
        END-IF
        MOVE pp-next(x) TO x
    END-PERFORM
    IF x = 0
        EXIT PARAGRAPH
    END-IF
    MOVE 1 TO pok
    IF pp-flags(x) NOT = pp-flags(q) OR pp-t(x) NOT = pp-t(q)
        MOVE 0 TO pok
    ELSE
        IF pp-vi(x) NOT = pp-vi(q)
            MOVE 0 TO pok
        ELSE
            IF pp-t(q) = T-STRING AND pp-vi(q) > 0
                IF g-heap(pp-vh(x):pp-vi(x)) NOT = g-heap(pp-vh(q):pp-vi(q))
                    MOVE 0 TO pok
                END-IF
            END-IF
        END-IF
    END-IF
    IF pok = 0
        *> the earlier trait that declared it, for the message
        MOVE 0 TO tk
        PERFORM VARYING tk FROM 1 BY 1 UNTIL tk >= i
            MOVE tl(tk) TO t
            MOVE uc-pfirst(t) TO x
            PERFORM UNTIL x = 0
                IF pp-l(x) = pp-l(q) AND pp-l(q) > 0
                    IF g-heap(pp-h(x):pp-l(q)) = g-heap(pp-h(q):pp-l(q))
                        EXIT PERFORM
                    END-IF
                END-IF
                MOVE pp-next(x) TO x
            END-PERFORM
            IF x NOT = 0
                EXIT PERFORM
            END-IF
        END-PERFORM
        MOVE SPACES TO emsg
        STRING uc-name(tl(i))(1:uc-nlen(tl(i))) " and " uc-name(tl(tk))(1:uc-nlen(tl(tk)))
            " define the same property ($" g-heap(pp-h(q):pp-l(q))
            ") in the composition of " uc-name(cno)(1:uc-nlen(cno))
            ". However, the definition differs and is considered incompatible."
            " Class was composed\" DELIMITED BY SIZE INTO emsg
        PERFORM FATAL
        MOVE tl(i) TO t
    END-IF.

TRAIT-METHOD.
    *> an enum's built-in cases/from/tryFrom win over a trait method of that name
    IF uc-kind(cno) = CK-ENUM
        MOVE 0 TO bk
        IF mm-lname(m) = "cases" MOVE 1 TO bk END-IF
        IF mm-lname(m) = "from" OR mm-lname(m) = "tryfrom"
            CALL "cls_isa" USING cno CLS-BACKEDENUM bk
        END-IF
        IF bk = 1 EXIT PARAGRAPH END-IF
    END-IF
    MOVE 0 TO e
    MOVE uc-mfirst(cno) TO q
    PERFORM UNTIL q = 0
        IF mm-lname(q) = mm-lname(m)
            MOVE q TO e
            EXIT PERFORM
        END-IF
        MOVE mm-next(q) TO q
    END-PERFORM
    IF e NOT = 0
        *> the class's own method wins; two concrete trait methods collide
        IF mm-flags(e) >= MF-CASE
                AND FUNCTION MOD(FUNCTION INTEGER(mm-flags(e) / MF-ABSTRACT), 2) = 0
                AND FUNCTION MOD(FUNCTION INTEGER(mm-flags(m) / MF-ABSTRACT), 2) = 0
            MOVE SPACES TO emsg
            STRING "Trait method " uc-name(t)(1:uc-nlen(t)) "::" FUNCTION TRIM(mm-name(m))
                " has not been applied as " uc-name(cno)(1:uc-nlen(cno)) "::"
                FUNCTION TRIM(mm-name(m)) ", because of collision with another trait method\"
                DELIMITED BY SIZE INTO emsg
            PERFORM FATAL
        END-IF
        EXIT PARAGRAPH
    END-IF
    IF FUNCTION MOD(FUNCTION INTEGER(mm-flags(m) / MF-ABSTRACT), 2) = 1
        CALL "cls_meth48" USING cno mm-lname(m) q
        IF q NOT = 0 EXIT PARAGRAPH END-IF
    END-IF
    CALL "cls_add_method" USING cno mm-name(m) mm-lname(m) mm-fn(m) mm-flags(m) e
    IF e NOT = 0 AND mm-flags(e) < MF-CASE
        ADD MF-CASE TO mm-flags(e)
    END-IF.

OWN-METHODS.
    MOVE uc-mfirst(cno) TO m
    PERFORM UNTIL m = 0 OR g-halt NOT = 0
        CALL "cls_meth48" USING cno mm-lname(m) e
        IF e NOT = 0
            PERFORM CHECK-OVERRIDE
        END-IF
        MOVE 0 TO n
        INSPECT mm-lname(m) TALLYING n FOR CHARACTERS BEFORE INITIAL SPACE
        MOVE mm-lname(m)(1:n) TO g-heap(g-kscr:n)
        CALL "const_str" USING g-heap(g-kscr:1) n kc
        CALL "tab_put" USING uc-meth(cno) kn-h(kc) n m
        MOVE mm-next(m) TO m
    END-PERFORM.

*> method m of this class replaces inherited method e
CHECK-OVERRIDE.
    MOVE mm-cls(e) TO q
    MOVE SPACES TO emsg
    IF FUNCTION MOD(FUNCTION INTEGER(mm-flags(e) / MF-PRIVATE), 2) = 1
        IF FUNCTION MOD(FUNCTION INTEGER(mm-flags(e) / MF-FINAL), 2) = 0 OR mm-lname(m) NOT = "__construct"
            EXIT PARAGRAPH
        END-IF
    ELSE
        MOVE mm-proto(e) TO mm-proto(m)
    END-IF
    IF FUNCTION MOD(FUNCTION INTEGER(mm-flags(e) / MF-FINAL), 2) = 1
        STRING "Cannot override final method " uc-name(q)(1:uc-nlen(q)) "::"
            FUNCTION TRIM(mm-name(e)) "()\" DELIMITED BY SIZE INTO emsg
        PERFORM FATAL
        EXIT PARAGRAPH
    END-IF
    IF mm-lname(m) = "__construct" AND FUNCTION MOD(FUNCTION INTEGER(mm-flags(e) / MF-ABSTRACT), 2) = 0
        EXIT PARAGRAPH
    END-IF
    COMPUTE v1 = FUNCTION MOD(FUNCTION INTEGER(mm-flags(m) / MF-STATIC), 2)
    COMPUTE v2 = FUNCTION MOD(FUNCTION INTEGER(mm-flags(e) / MF-STATIC), 2)
    IF v1 NOT = v2
        IF v2 = 1
            STRING "Cannot make static method " uc-name(q)(1:uc-nlen(q)) "::"
                FUNCTION TRIM(mm-name(e)) "() non static in class " uc-name(cno)(1:uc-nlen(cno)) "\"
                DELIMITED BY SIZE INTO emsg
        ELSE
            STRING "Cannot make non static method " uc-name(q)(1:uc-nlen(q)) "::"
                FUNCTION TRIM(mm-name(e)) "() static in class " uc-name(cno)(1:uc-nlen(cno)) "\"
                DELIMITED BY SIZE INTO emsg
        END-IF
        PERFORM FATAL
        EXIT PARAGRAPH
    END-IF
    IF FUNCTION MOD(FUNCTION INTEGER(mm-flags(m) / MF-ABSTRACT), 2) = 1
            AND FUNCTION MOD(FUNCTION INTEGER(mm-flags(e) / MF-ABSTRACT), 2) = 0
        STRING "Cannot make non abstract method " uc-name(q)(1:uc-nlen(q)) "::"
            FUNCTION TRIM(mm-name(e)) "() abstract in class " uc-name(cno)(1:uc-nlen(cno)) "\"
            DELIMITED BY SIZE INTO emsg
        PERFORM FATAL
        EXIT PARAGRAPH
    END-IF
    COMPUTE v1 = FUNCTION MOD(mm-flags(m), 8)
    COMPUTE v2 = FUNCTION MOD(mm-flags(e), 8)
    IF v1 > v2
        PERFORM ACCESS-WORDS
        STRING "Access level to " uc-name(cno)(1:uc-nlen(cno)) "::" FUNCTION TRIM(mm-name(m))
            "() must be " FUNCTION TRIM(w-word) " (as in class " uc-name(q)(1:uc-nlen(q)) ")"
            w-tail DELIMITED BY SIZE INTO emsg
        PERFORM BACKSLASH
        PERFORM FATAL
    END-IF
    MOVE m TO ck-mc
    MOVE e TO ck-pe
    PERFORM CHECK-RET.

*> return type of child ck-mc must be compatible with parent ck-pe.
*> Only the certain case: the parent's type is a pure intersection of
*> class names (an object), and the child's type names a scalar, which
*> can never be an object.
CHECK-RET.
    MOVE ck-mc TO ck-c
    MOVE ck-pe TO ck-p
    IF mm-fn(ck-c) <= 0 OR mm-fn(ck-p) <= 0 EXIT PARAGRAPH END-IF
    IF fn-rtxl(mm-fn(ck-c)) = 0 OR fn-rtxl(mm-fn(ck-p)) = 0 EXIT PARAGRAPH END-IF
    IF fn-rtxl(mm-fn(ck-c)) > 200 OR fn-rtxl(mm-fn(ck-p)) > 200 EXIT PARAGRAPH END-IF
    MOVE SPACES TO ck-pty ck-cty
    MOVE g-heap(fn-rtxo(mm-fn(ck-p)):fn-rtxl(mm-fn(ck-p))) TO ck-pty
    MOVE g-heap(fn-rtxo(mm-fn(ck-c)):fn-rtxl(mm-fn(ck-c))) TO ck-cty
    MOVE 0 TO ck-n1 ck-n2 ck-n3
    INSPECT ck-pty TALLYING ck-n1 FOR ALL "&"
    INSPECT ck-pty TALLYING ck-n2 FOR ALL "|" ALL "?"
    IF ck-n1 = 0 OR ck-n2 > 0 EXIT PARAGRAPH END-IF
    MOVE SPACES TO ck-lc
    STRING "|" FUNCTION LOWER-CASE(FUNCTION TRIM(ck-cty)) "|" DELIMITED BY SIZE INTO ck-lc
    INSPECT ck-lc TALLYING ck-n3 FOR ALL "|int|" ALL "|float|" ALL "|string|"
        ALL "|bool|" ALL "|array|" ALL "|null|" ALL "|false|" ALL "|true|"
    IF ck-n3 = 0 EXIT PARAGRAPH END-IF
    MOVE SPACES TO emsg
    STRING "Declaration of " uc-name(mm-cls(ck-c))(1:uc-nlen(mm-cls(ck-c)))
        "::" FUNCTION TRIM(mm-name(ck-c))
        "(): " FUNCTION TRIM(ck-cty) " must be compatible with "
        uc-name(mm-cls(ck-p))(1:uc-nlen(mm-cls(ck-p))) "::" FUNCTION TRIM(mm-name(ck-p))
        "(): " FUNCTION TRIM(ck-pty) "\" DELIMITED BY SIZE INTO emsg
    PERFORM FATAL.

*> the required visibility, from the inherited rank v2
ACCESS-WORDS.
    MOVE SPACES TO w-tail
    IF v2 = MF-PUBLIC
        MOVE "public" TO w-word
    ELSE
        MOVE "protected" TO w-word
        MOVE " or weaker" TO w-tail
    END-IF.

*> end emsg (ending in ")" or "or weaker" padding) with a backslash
BACKSLASH.
    MOVE FUNCTION TRIM(emsg TRAILING) TO emsg
    MOVE 0 TO nl
    INSPECT FUNCTION REVERSE(emsg) TALLYING nl FOR LEADING SPACES
    COMPUTE nl = 512 - nl
    MOVE "\" TO emsg(nl + 1:1).

INTERFACES.
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > nif OR g-halt NOT = 0
        MOVE il(i) TO t
        MOVE uc-meth(t) TO src
        PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src) OR g-halt NOT = 0
            COMPUTE sx = a-base(src) + sl
            IF e-kt(sx) NOT = 0
                MOVE e-i(sx) TO m
                CALL "cls_meth48" USING cno mm-lname(m) e
                MOVE e-ki(sx) TO n
                IF e = 0
                    CALL "tab_put" USING uc-meth(cno) e-kh(sx) n m
                ELSE
                    PERFORM CHECK-IMPL
                END-IF
            END-IF
        END-PERFORM
        MOVE uc-consts(t) TO src
        PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src)
            COMPUTE sx = a-base(src) + sl
            IF e-kt(sx) NOT = 0
                MOVE e-i(sx) TO m
                MOVE e-ki(sx) TO n
                CALL "tab_put" USING uc-consts(cno) e-kh(sx) n m
            END-IF
        END-PERFORM
        MOVE uc-ifaces(t) TO src
        PERFORM COPY-IFACES
        MOVE t TO n
        PERFORM ADD-IFACE
    END-PERFORM
    IF cno NOT = CLS-STRINGABLE
        CALL "cls_meth48" USING cno "__tostring                                      " e
        IF e NOT = 0
            MOVE CLS-STRINGABLE TO n
            PERFORM ADD-IFACE
        END-IF
    END-IF
    *> Iterator and IteratorAggregate cannot both be implemented (abstract too)
    IF uc-kind(cno) = CK-CLASS AND FUNCTION MOD(FUNCTION INTEGER(uc-flags(cno) / CF-BUILTIN), 2) = 0
        CALL "cls_isa" USING cno k-iter v1
        CALL "cls_isa" USING cno k-agg v2
        IF v1 = 1 AND v2 = 1
            MOVE SPACES TO emsg
            STRING "Class " uc-name(cno)(1:uc-nlen(cno))
                " cannot implement both Iterator and IteratorAggregate at the same time\"
                DELIMITED BY SIZE INTO emsg
            PERFORM FATAL
        END-IF
    END-IF
    IF uc-kind(cno) = CK-CLASS AND FUNCTION MOD(FUNCTION INTEGER(uc-flags(cno) / CF-BUILTIN), 2) = 0
       AND FUNCTION MOD(FUNCTION INTEGER(uc-flags(cno) / CF-ABSTRACT), 2) = 0
        CALL "cls_isa" USING cno k-trav v1
        IF v1 = 1
            CALL "cls_isa" USING cno k-iter v1
            CALL "cls_isa" USING cno k-agg v2
            IF v1 = 0 AND v2 = 0
                MOVE SPACES TO emsg
                STRING "Class " uc-name(cno)(1:uc-nlen(cno))
                    " must implement interface Traversable as part of either Iterator or IteratorAggregate\"
                    DELIMITED BY SIZE INTO emsg
                PERFORM FATAL
            END-IF
        END-IF
    END-IF.

*> class method e implements interface method m
CHECK-IMPL.
    IF mm-cls(e) = mm-cls(m) EXIT PARAGRAPH END-IF
    MOVE SPACES TO emsg
    MOVE mm-cls(e) TO q
    COMPUTE v1 = FUNCTION MOD(FUNCTION INTEGER(mm-flags(e) / MF-STATIC), 2)
    COMPUTE v2 = FUNCTION MOD(FUNCTION INTEGER(mm-flags(m) / MF-STATIC), 2)
    IF v1 NOT = v2
        IF v2 = 1
            STRING "Cannot make static method " uc-name(t)(1:uc-nlen(t)) "::"
                FUNCTION TRIM(mm-name(m)) "() non static in class " uc-name(q)(1:uc-nlen(q)) "\"
                DELIMITED BY SIZE INTO emsg
        ELSE
            STRING "Cannot make non static method " uc-name(t)(1:uc-nlen(t)) "::"
                FUNCTION TRIM(mm-name(m)) "() static in class " uc-name(q)(1:uc-nlen(q)) "\"
                DELIMITED BY SIZE INTO emsg
        END-IF
        PERFORM FATAL
        EXIT PARAGRAPH
    END-IF
    IF FUNCTION MOD(mm-flags(e), 8) NOT = MF-PUBLIC
        STRING "Access level to " uc-name(q)(1:uc-nlen(q)) "::" FUNCTION TRIM(mm-name(e))
            "() must be public (as in class " uc-name(t)(1:uc-nlen(t)) ")\"
            DELIMITED BY SIZE INTO emsg
        PERFORM FATAL
    END-IF
    MOVE e TO ck-mc
    MOVE m TO ck-pe
    PERFORM CHECK-RET.

OWN-CONSTS.
    MOVE uc-cfirst(cno) TO m
    PERFORM UNTIL m = 0 OR g-halt NOT = 0
        MOVE cc-l(m) TO n
        CALL "tab_get" USING uc-consts(cno) cc-h(m) n e
        IF e NOT = 0 AND e NOT = m
            MOVE cc-cls(e) TO q
            MOVE SPACES TO emsg
            IF FUNCTION MOD(FUNCTION INTEGER(cc-flags(e) / MF-FINAL), 2) = 1
                STRING uc-name(cno)(1:uc-nlen(cno)) "::" g-heap(cc-h(m):cc-l(m))
                    " cannot override final constant " uc-name(q)(1:uc-nlen(q)) "::"
                    g-heap(cc-h(m):cc-l(m)) "\" DELIMITED BY SIZE INTO emsg
                PERFORM FATAL
            ELSE
                COMPUTE v1 = FUNCTION MOD(cc-flags(m), 8)
                COMPUTE v2 = FUNCTION MOD(cc-flags(e), 8)
                IF v1 > v2
                    PERFORM ACCESS-WORDS
                    STRING "Access level to " uc-name(cno)(1:uc-nlen(cno)) "::" g-heap(cc-h(m):cc-l(m))
                        " must be " FUNCTION TRIM(w-word) " (as in class " uc-name(q)(1:uc-nlen(q)) ")"
                        w-tail DELIMITED BY SIZE INTO emsg
                    PERFORM BACKSLASH
                    PERFORM FATAL
                END-IF
            END-IF
        END-IF
        CALL "tab_put" USING uc-consts(cno) cc-h(m) n m
        MOVE cc-next(m) TO m
    END-PERFORM.

*> the object layout: the parent's keys in order (a redeclared property keeps
*> its place), then the new properties. Static ones get their own value.
OWN-PROPS.
    IF p NOT = 0
        MOVE uc-layout(p) TO src
        PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src)
            COMPUTE sx = a-base(src) + sl
            IF e-kt(sx) NOT = 0
                MOVE e-i(sx) TO e
                MOVE 0 TO done-f
                IF FUNCTION MOD(FUNCTION INTEGER(pp-flags(e) / MF-PRIVATE), 2) = 0
                    MOVE uc-pfirst(cno) TO m
                    PERFORM UNTIL m = 0
                        IF pp-l(m) = pp-l(e) AND g-heap(pp-h(m):pp-l(m)) = g-heap(pp-h(e):pp-l(e))
                            MOVE 1 TO done-f
                            IF FUNCTION MOD(FUNCTION INTEGER(pp-flags(m) / MF-STATIC), 2) = 0
                                MOVE pp-kl(m) TO n
                                CALL "tab_put" USING uc-layout(cno) pp-kh(m) n m
                            END-IF
                            EXIT PERFORM
                        END-IF
                        MOVE pp-next(m) TO m
                    END-PERFORM
                END-IF
                IF done-f = 0
                    MOVE pp-kl(e) TO n
                    CALL "tab_put" USING uc-layout(cno) pp-kh(e) n e
                END-IF
            END-IF
        END-PERFORM
    END-IF
    MOVE uc-pfirst(cno) TO m
    PERFORM UNTIL m = 0 OR g-halt NOT = 0
        MOVE pp-l(m) TO n
        CALL "tab_get" USING uc-props(cno) pp-h(m) n e
        IF e NOT = 0 AND e NOT = m
            IF FUNCTION MOD(FUNCTION INTEGER(pp-flags(e) / MF-PRIVATE), 2) = 0
                PERFORM CHECK-PROP
            END-IF
        END-IF
        CALL "tab_put" USING uc-props(cno) pp-h(m) n m
        IF FUNCTION MOD(FUNCTION INTEGER(pp-flags(m) / MF-STATIC), 2) = 0
            MOVE pp-kl(m) TO n
            CALL "tab_put" USING uc-layout(cno) pp-kh(m) n m
        ELSE
            MOVE pp-val(m) TO v
            IF v-t = T-ARRAY
                CALL "arr_share" USING v
            END-IF
            CALL "vm_box" USING v
            MOVE T-STRING TO k-t
            MOVE pp-h(m) TO k-h
            MOVE pp-l(m) TO k-i
            *> drop the inherited entry first: arr_set would write the new
            *> value through its reference into the parent's static
            CALL "arr_del" USING uc-sp(cno) k
            CALL "arr_set" USING uc-sp(cno) k v
        END-IF
        MOVE pp-next(m) TO m
    END-PERFORM.

CHECK-PROP.
    MOVE pp-cls(e) TO q
    MOVE SPACES TO emsg
    COMPUTE v1 = FUNCTION MOD(FUNCTION INTEGER(pp-flags(m) / MF-STATIC), 2)
    COMPUTE v2 = FUNCTION MOD(FUNCTION INTEGER(pp-flags(e) / MF-STATIC), 2)
    IF v1 NOT = v2
        IF v2 = 1
            STRING "Cannot redeclare static " uc-name(q)(1:uc-nlen(q)) "::$" g-heap(pp-h(m):pp-l(m))
                " as non static " uc-name(cno)(1:uc-nlen(cno)) "::$" g-heap(pp-h(m):pp-l(m)) "\"
                DELIMITED BY SIZE INTO emsg
        ELSE
            STRING "Cannot redeclare non static " uc-name(q)(1:uc-nlen(q)) "::$" g-heap(pp-h(m):pp-l(m))
                " as static " uc-name(cno)(1:uc-nlen(cno)) "::$" g-heap(pp-h(m):pp-l(m)) "\"
                DELIMITED BY SIZE INTO emsg
        END-IF
        PERFORM FATAL
        EXIT PARAGRAPH
    END-IF
    COMPUTE v1 = FUNCTION MOD(FUNCTION INTEGER(pp-flags(m) / MF-READONLY), 2)
    COMPUTE v2 = FUNCTION MOD(FUNCTION INTEGER(pp-flags(e) / MF-READONLY), 2)
    IF v1 NOT = v2
        IF v2 = 1
            STRING "Cannot redeclare readonly property " uc-name(q)(1:uc-nlen(q)) "::$"
                g-heap(pp-h(m):pp-l(m)) " as non-readonly " uc-name(cno)(1:uc-nlen(cno)) "::$"
                g-heap(pp-h(m):pp-l(m)) "\" DELIMITED BY SIZE INTO emsg
        ELSE
            STRING "Cannot redeclare non-readonly property " uc-name(q)(1:uc-nlen(q)) "::$"
                g-heap(pp-h(m):pp-l(m)) " as readonly " uc-name(cno)(1:uc-nlen(cno)) "::$"
                g-heap(pp-h(m):pp-l(m)) "\" DELIMITED BY SIZE INTO emsg
        END-IF
        PERFORM FATAL
        EXIT PARAGRAPH
    END-IF
    COMPUTE v1 = FUNCTION MOD(pp-flags(m), 8)
    COMPUTE v2 = FUNCTION MOD(pp-flags(e), 8)
    IF v1 > v2
        PERFORM ACCESS-WORDS
        STRING "Access level to " uc-name(cno)(1:uc-nlen(cno)) "::$" g-heap(pp-h(m):pp-l(m))
            " must be " FUNCTION TRIM(w-word) " (as in class " uc-name(q)(1:uc-nlen(q)) ")"
            w-tail DELIMITED BY SIZE INTO emsg
        PERFORM BACKSLASH
        PERFORM FATAL
        EXIT PARAGRAPH
    END-IF
    IF pp-tl(e) NOT = 0
        IF pp-tl(m) NOT = pp-tl(e)
                OR FUNCTION LOWER-CASE(g-heap(pp-th(m):pp-tl(m)))
                   NOT = FUNCTION LOWER-CASE(g-heap(pp-th(e):pp-tl(e)))
            STRING "Type of " uc-name(cno)(1:uc-nlen(cno)) "::$" g-heap(pp-h(m):pp-l(m))
                " must be " g-heap(pp-th(e):pp-tl(e)) " (as in class "
                uc-name(q)(1:uc-nlen(q)) ")\" DELIMITED BY SIZE INTO emsg
            PERFORM FATAL
        END-IF
    ELSE
        IF pp-tl(m) NOT = 0
            STRING "Type of " uc-name(cno)(1:uc-nlen(cno)) "::$" g-heap(pp-h(m):pp-l(m))
                " must not be defined (as in class " uc-name(q)(1:uc-nlen(q)) ")\"
                DELIMITED BY SIZE INTO emsg
            PERFORM FATAL
        END-IF
    END-IF.

CHECK-ABSTRACT.
    IF (uc-kind(cno) NOT = CK-CLASS AND uc-kind(cno) NOT = CK-ENUM)
            OR FUNCTION MOD(FUNCTION INTEGER(uc-flags(cno) / CF-ABSTRACT), 2) = 1
        EXIT PARAGRAPH
    END-IF
    MOVE 0 TO nab
    MOVE SPACES TO ab-list
    MOVE 1 TO ab-ptr
    MOVE uc-meth(cno) TO src
    PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src)
        COMPUTE sx = a-base(src) + sl
        IF e-kt(sx) NOT = 0
            MOVE e-i(sx) TO m
            IF FUNCTION MOD(FUNCTION INTEGER(mm-flags(m) / MF-ABSTRACT), 2) = 1
                ADD 1 TO nab
                IF nab <= 3
                    IF nab > 1
                        STRING ", " DELIMITED BY SIZE INTO ab-list WITH POINTER ab-ptr
                    END-IF
                    MOVE mm-cls(m) TO q
                    STRING uc-name(q)(1:uc-nlen(q)) "::" FUNCTION TRIM(mm-name(m))
                        DELIMITED BY SIZE INTO ab-list WITH POINTER ab-ptr
                END-IF
            END-IF
        END-IF
    END-PERFORM
    IF nab = 0 EXIT PARAGRAPH END-IF
    IF nab > 3
        STRING ", ..." DELIMITED BY SIZE INTO ab-list WITH POINTER ab-ptr
    END-IF
    MOVE nab TO ed
    MOVE SPACES TO emsg
    PERFORM KIND-WORD
    MOVE FUNCTION UPPER-CASE(w-word(1:1)) TO w-word(1:1)
    IF nab = 1
        STRING FUNCTION TRIM(w-word) " " uc-name(cno)(1:uc-nlen(cno)) " contains " FUNCTION TRIM(ed)
            " abstract method and must therefore be declared abstract or implement the remaining methods ("
            ab-list(1:ab-ptr - 1) ")\" DELIMITED BY SIZE INTO emsg
    ELSE
        STRING FUNCTION TRIM(w-word) " " uc-name(cno)(1:uc-nlen(cno)) " contains " FUNCTION TRIM(ed)
            " abstract methods and must therefore be declared abstract or implement the remaining methods ("
            ab-list(1:ab-ptr - 1) ")\" DELIMITED BY SIZE INTO emsg
    END-IF
    PERFORM FATAL.

MAGIC.
    CALL "cls_meth48" USING cno "__construct                                     " uc-ctor(cno)
    CALL "cls_meth48" USING cno "__get                                           " uc-get(cno)
    CALL "cls_meth48" USING cno "__set                                           " uc-set(cno)
    CALL "cls_meth48" USING cno "__isset                                         " uc-isset(cno)
    CALL "cls_meth48" USING cno "__unset                                         " uc-unset(cno)
    CALL "cls_meth48" USING cno "__call                                          " uc-call(cno)
    CALL "cls_meth48" USING cno "__callstatic                                    " uc-scall(cno)
    CALL "cls_meth48" USING cno "__tostring                                      " uc-tostr(cno)
    IF uc-call(cno) NOT = 0
        MOVE uc-call(cno) TO m
        PERFORM CHECK-MAGIC-REF
    END-IF
    IF uc-scall(cno) NOT = 0
        MOVE uc-scall(cno) TO m
        PERFORM CHECK-MAGIC-REF
    END-IF.

*> __call and __callStatic cannot take an argument by reference (m = method)
CHECK-MAGIC-REF.
    MOVE mm-fn(m) TO mr-fx
    IF mr-fx > 0 AND fn-refmask(mr-fx) NOT = 0
        MOVE SPACES TO emsg
        STRING "Method " uc-name(mm-cls(m))(1:uc-nlen(mm-cls(m)))
            "::" FUNCTION TRIM(mm-name(m))
            "() cannot take arguments by reference\"
            DELIMITED BY SIZE INTO emsg
        PERFORM FATAL
    END-IF.
END PROGRAM cls_link.
