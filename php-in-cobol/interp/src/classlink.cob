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
01 e      BINARY-LONG.
01 m      BINARY-LONG.
01 mn     BINARY-LONG.
01 v1     BINARY-LONG.
01 v2     BINARY-LONG.
01 n      BINARY-LONG.
01 nab    BINARY-LONG.
01 ab-list PIC X(1024).
01 ab-ptr BINARY-LONG.
01 ed     PIC Z(4)9.
01 slot   BINARY-LONG.
01 done-f BINARY-LONG.
01 nl     BINARY-LONG.
01 nm     PIC X(48).
01 nm2    PIC X(48).
01 emsg   PIC X(512).
01 w-word PIC X(10).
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
    IF FUNCTION MOD(FUNCTION INTEGER(uc-flags(cno) / CF-ADAPT), 2) = 1
        CALL "unsupported" USING "trait adaptations (insteadof, as)\"
        GOBACK
    END-IF
    PERFORM RESOLVE-NAMES
    IF p-miss NOT = 0 OR g-halt NOT = 0 GOBACK END-IF
    IF uc-flags(cno) < CF-ANON OR FUNCTION MOD(FUNCTION INTEGER(uc-flags(cno) / CF-ANON), 2) = 0
        CALL "cls_find" USING uc-name(cno) t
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
    PERFORM OWN-CONSTS
    IF g-halt NOT = 0 GOBACK END-IF
    PERFORM OWN-PROPS
    IF g-halt NOT = 0 GOBACK END-IF
    PERFORM CHECK-ABSTRACT
    IF g-halt NOT = 0 GOBACK END-IF
    PERFORM MAGIC
    MOVE 1 TO uc-decl(cno) p-ok
    GOBACK.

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
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > ntr OR g-halt NOT = 0
        MOVE tl(i) TO t
        MOVE uc-meth(t) TO src
        PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src) OR g-halt NOT = 0
            COMPUTE sx = a-base(src) + sl
            IF e-kt(sx) NOT = 0
                MOVE e-i(sx) TO m
                PERFORM TRAIT-METHOD
            END-IF
        END-PERFORM
        MOVE uc-pfirst(t) TO q
        PERFORM UNTIL q = 0
            CALL "cls_add_prop" USING cno pp-flags(q) pp-h(q) pp-l(q) pp-th(q) pp-tl(q) e
            IF e NOT = 0
                MOVE pp-val(q) TO pp-val(e)
            END-IF
            MOVE pp-next(q) TO q
        END-PERFORM
        MOVE uc-cfirst(t) TO q
        PERFORM UNTIL q = 0
            CALL "cls_add_const" USING cno cc-flags(q) cc-h(q) cc-l(q) e
            IF e NOT = 0
                MOVE cc-val(q) TO cc-val(e)
            END-IF
            MOVE cc-next(q) TO q
        END-PERFORM
    END-PERFORM.

TRAIT-METHOD.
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
    END-IF.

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
    IF uc-kind(cno) = CK-CLASS AND FUNCTION MOD(FUNCTION INTEGER(uc-flags(cno) / CF-BUILTIN), 2) = 0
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
    END-IF.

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
    CALL "cls_meth48" USING cno "__tostring                                      " uc-tostr(cno).
END PROGRAM cls_link.
