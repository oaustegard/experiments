>>SOURCE FORMAT IS FREE
*> Class, interface, trait and enum declarations. The record of the class
*> (g-uc) and of each member (g-mm, g-pp, g-cc) is made here; inheritance is
*> applied later by cls_link (class.cob). The statement is an S-CLASS node
*> with n-v = class index (n-a = 1 once compile_run has linked it early).

*> ps_class anon out-node: cursor at the first modifier or keyword
IDENTIFICATION DIVISION.
PROGRAM-ID. ps_class IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "tk.cpy".
01 me     BINARY-LONG.
01 cls    BINARY-LONG.
01 kind   BINARY-LONG.
01 flags  BINARY-LONG.
01 kw     PIC X(40).
01 cname  PIC X(48).
01 cnl    BINARY-LONG.
01 pname  PIC X(48).
01 pnl    BINARY-LONG.
01 save-cls BINARY-LONG.
01 e1     BINARY-LONG.
01 item   BINARY-LONG.
01 last-i BINARY-LONG.
01 kc     BINARY-LONG.
01 mflags BINARY-LONG.
01 rtwc   BINARY-LONG.
01 nvis   BINARY-LONG.
01 mline  BINARY-LONG.
01 mname  PIC X(48).
01 mlname PIC X(48).
01 mnl    BINARY-LONG.
01 noff   BINARY-LONG.
01 nlen   BINARY-LONG.
01 fx     BINARY-LONG.
01 mnode  BINARY-LONG.
01 mbody  BINARY-LONG.
01 mhead  BINARY-LONG.
01 mm     BINARY-LONG.
01 pp     BINARY-LONG.
01 cc     BINARY-LONG.
01 i      BINARY-LONG.
01 depth  BINARY-LONG.
01 retref BINARY-LONG.
01 type-text PIC X(160).
01 tyl    BINARY-LONG.
01 th     BINARY-LONG.
01 tl     BINARY-LONG.
01 pfn    BINARY-DOUBLE SIGNED.
01 pfu    BINARY-DOUBLE UNSIGNED.
01 pfs    REDEFINES pfu BINARY-DOUBLE SIGNED.
01 pfw    PIC X(64).
01 pfk    BINARY-LONG.
01 tkc    BINARY-LONG.
01 emsg   PIC X(512).
01 pstmt  BINARY-LONG.
01 pfirst BINARY-LONG.
01 plast  BINARY-LONG.
01 n-th   BINARY-LONG.
01 n-va   BINARY-LONG.
01 n-pr   BINARY-LONG.
01 n-as   BINARY-LONG.
01 pflags BINARY-LONG.
01 backed BINARY-LONG.
*> the enum backing type: its tokens, the canonical text of the type for the error
01 bk-nt    BINARY-LONG.
01 bk-np    BINARY-LONG.
01 bk-null  BINARY-LONG.
01 bk-ix    BINARY-LONG.
01 bk-tp    BINARY-LONG.
01 bk-first PIC X(48).
01 bk-low   PIC X(48).
01 bk-buf   PIC X(256).
01 bk-msg   PIC X(300).
01 bk-flg-tab.
   05 bk-flg BINARY-LONG OCCURS 13 TIMES.
01 bk-names-data.
   05 FILLER PIC X(8) VALUE "static".
   05 FILLER PIC X(8) VALUE "callable".
   05 FILLER PIC X(8) VALUE "iterable".
   05 FILLER PIC X(8) VALUE "object".
   05 FILLER PIC X(8) VALUE "array".
   05 FILLER PIC X(8) VALUE "string".
   05 FILLER PIC X(8) VALUE "int".
   05 FILLER PIC X(8) VALUE "float".
   05 FILLER PIC X(8) VALUE "bool".
   05 FILLER PIC X(8) VALUE "false".
   05 FILLER PIC X(8) VALUE "void".
   05 FILLER PIC X(8) VALUE "never".
   05 FILLER PIC X(8) VALUE "null".
01 bk-names REDEFINES bk-names-data.
   05 bk-nm PIC X(8) OCCURS 13 TIMES.
01 braces BINARY-LONG.
01 ad-tr  BINARY-LONG.
01 ad-mt  BINARY-LONG.
01 ad-al  BINARY-LONG.
01 ad-vis BINARY-LONG.
01 this-s PIC X(4) VALUE "this".
01 outer-y BINARY-LONG.
LINKAGE SECTION.
01 p-anon BINARY-LONG.
01 out-node BINARY-LONG.
PROCEDURE DIVISION USING p-anon out-node.
    PERFORM TK-LOAD
    MOVE S-CLASS TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    MOVE CK-CLASS TO kind
    MOVE 0 TO flags cnl backed
    MOVE SPACES TO cname
    MOVE cur-line TO mline
    PERFORM UNTIL cur-type NOT = TK-IDENT OR p-anon = 1
        MOVE cur-text TO kw
        EVALUATE kw
            WHEN "abstract" ADD CF-ABSTRACT TO flags
            WHEN "final" ADD CF-FINAL TO flags
            WHEN "readonly"
                IF FUNCTION MOD(FUNCTION INTEGER(flags / CF-READONLY), 2) = 1
                    MOVE cur-line TO g-line
                    CALL "rt_fatal_msg" USING "Multiple readonly modifiers are not allowed\"
                    MOVE g-ntok TO g-pos PERFORM TK-LOAD
                    EXIT PARAGRAPH
                END-IF
                ADD CF-READONLY TO flags
            WHEN "__allow_dynamic__" ADD CF-DYNPROP TO flags
            WHEN "class" CONTINUE
            WHEN "interface" MOVE CK-INTERFACE TO kind
            WHEN "trait" MOVE CK-TRAIT TO kind
            WHEN "enum" MOVE CK-ENUM TO kind
            WHEN OTHER EXIT PERFORM
        END-EVALUATE
        PERFORM TK-NEXT
        IF kw = "class" OR kw = "interface" OR kw = "trait" OR kw = "enum"
            EXIT PERFORM
        END-IF
    END-PERFORM
    IF flags = CF-ABSTRACT + CF-FINAL OR flags = CF-ABSTRACT + CF-FINAL + CF-READONLY
        MOVE cur-line TO g-line
        CALL "rt_fatal_msg" USING "Cannot use the final modifier on an abstract class\"
    END-IF
    IF p-anon = 1
        *> the cursor is past "class (args)"
        ADD CF-ANON TO flags
    ELSE
        IF cur-type NOT = TK-IDENT
            PERFORM SYNTAX-ERROR
            GOBACK
        END-IF
        IF cur-len > 0 AND cur-len <= 48
            MOVE cur-len TO cnl
            MOVE g-heap(cur-off:cur-len) TO cname(1:cur-len)
        END-IF
        MOVE cur-line TO mline
        EVALUATE FUNCTION LOWER-CASE(cname)
            WHEN "self" WHEN "parent" WHEN "static" WHEN "int" WHEN "float"
            WHEN "bool" WHEN "string" WHEN "true" WHEN "false" WHEN "null"
            WHEN "void" WHEN "iterable" WHEN "object" WHEN "mixed" WHEN "never"
                MOVE cur-line TO g-line
                MOVE SPACES TO emsg
                STRING "Cannot use """ cname(1:cnl) """ as a class name, as it is reserved\"
                    DELIMITED BY SIZE INTO emsg
                CALL "rt_fatal_msg" USING emsg
        END-EVALUATE
        PERFORM TK-NEXT
    END-IF
    CALL "cls_new" USING cname cnl kind flags cls
    IF cls = 0
        CALL "unsupported" USING "this many classes, or a class name this long\"
        GOBACK
    END-IF
    MOVE cls TO n-v(me)
    MOVE mline TO uc-line(cls)
    IF g-nsnlen > 0 AND p-anon = 0
        MOVE SPACES TO uc-fname(cls)
        STRING g-nsname(1:g-nsnlen) "\" cname(1:cnl) DELIMITED BY SIZE
            INTO uc-fname(cls)
        COMPUTE uc-fnlen(cls) = g-nsnlen + 1 + cnl
    END-IF
    IF kind = CK-ENUM AND cur-type = TK-OP AND cur-text = ":"
        PERFORM ENUM-BACKING
    END-IF
    PERFORM UNTIL NOT (cur-type = TK-IDENT AND (cur-text = "extends" OR cur-text = "implements"))
        MOVE cur-text TO kw
        PERFORM TK-NEXT
        PERFORM UNTIL cur-type NOT = TK-IDENT
            CALL "const_str" USING g-heap(cur-off:1) cur-len kc
            IF kw = "extends" AND kind = CK-CLASS
                MOVE kc TO uc-pname(cls)
            ELSE
                MOVE N-ITEM TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
                MOVE kc TO n-v(item)
                MOVE uc-ilist(cls) TO n-next(item)
                MOVE item TO uc-ilist(cls)
            END-IF
            PERFORM TK-NEXT
            IF cur-type = TK-OP AND cur-text = ","
                PERFORM TK-NEXT
            ELSE
                EXIT PERFORM
            END-IF
        END-PERFORM
    END-PERFORM
    IF p-anon = 1
        PERFORM ANON-NAME
    END-IF
    IF NOT (cur-type = TK-OP AND cur-text = "{")
        PERFORM SYNTAX-ERROR
        GOBACK
    END-IF
    PERFORM TK-NEXT
    MOVE g-curcls TO save-cls
    MOVE cls TO g-curcls
    IF kind = CK-ENUM
        PERFORM ENUM-PROPS
    END-IF
    PERFORM UNTIL cur-type = TK-EOF OR (cur-type = TK-OP AND cur-text = "}") OR g-halt NOT = 0
        PERFORM MEMBER
    END-PERFORM
    MOVE save-cls TO g-curcls
    MOVE "}" TO want PERFORM EXPECT
    GOBACK.

*> an anonymous class is called after its parent or first interface
ANON-NAME.
    MOVE "class" TO pname
    MOVE 5 TO pnl
    MOVE 0 TO kc
    IF uc-pname(cls) NOT = 0
        MOVE uc-pname(cls) TO kc
    ELSE
        IF uc-ilist(cls) NOT = 0
            MOVE n-v(uc-ilist(cls)) TO kc
        END-IF
    END-IF
    IF kc NOT = 0 AND kn-i(kc) > 0 AND kn-i(kc) <= 38
        MOVE kn-i(kc) TO pnl
        MOVE SPACES TO pname
        MOVE g-heap(kn-h(kc):pnl) TO pname(1:pnl)
    END-IF
    MOVE SPACES TO cname
    STRING pname(1:pnl) "@anonymous" DELIMITED BY SIZE INTO cname
    COMPUTE cnl = pnl + 10
    MOVE cname TO uc-name(cls)
    MOVE FUNCTION LOWER-CASE(cname) TO uc-lname(cls)
    MOVE cnl TO uc-nlen(cls).

*> the readonly properties every enum case has
ENUM-PROPS.
    MOVE "name" TO mname
    MOVE 4 TO mnl
    COMPUTE mflags = MF-PUBLIC + MF-READONLY
    MOVE 0 TO tl th
    PERFORM ADD-PROP-NAMED
    IF backed = 1
        MOVE "value" TO mname
        MOVE 5 TO mnl
        PERFORM ADD-PROP-NAMED
    END-IF.

ADD-PROP-NAMED.
    MOVE g-htop TO noff
    MOVE mname(1:mnl) TO g-heap(g-htop:mnl)
    ADD mnl TO g-htop
    CALL "cls_add_prop" USING cls mflags noff mnl th tl pp.

*> the backing type after "enum Name:". It is read as a type (names, "|", "?") up to
*> "{" or "implements". Only "int" and "string" are allowed; the error text lists the
*> type in PHP's order: class names as written, then the builtins in a fixed order, "?T" for a nullable single type.
ENUM-BACKING.
    PERFORM TK-NEXT
    MOVE 0 TO bk-nt bk-np bk-null
    MOVE SPACES TO bk-first bk-buf bk-msg
    MOVE 1 TO bk-tp
    PERFORM VARYING bk-ix FROM 1 BY 1 UNTIL bk-ix > 13
        MOVE 0 TO bk-flg(bk-ix)
    END-PERFORM
    PERFORM UNTIL cur-type = TK-EOF OR g-halt NOT = 0
            OR (cur-type = TK-OP AND cur-text = "{")
            OR (cur-type = TK-IDENT AND cur-text = "implements")
        ADD 1 TO bk-nt
        EVALUATE TRUE
            WHEN cur-type = TK-OP AND cur-text = "?"
                MOVE 1 TO bk-null
            WHEN cur-type = TK-OP AND cur-text = "|"
                CONTINUE
            WHEN cur-type = TK-IDENT AND cur-len > 0
                MOVE FUNCTION LOWER-CASE(g-heap(cur-off:cur-len)) TO bk-low
                IF bk-nt = 1 MOVE bk-low TO bk-first END-IF
                PERFORM ENUM-BACK-NAME
            WHEN OTHER
                PERFORM SYNTAX-ERROR
                GOBACK
        END-EVALUATE
        PERFORM TK-NEXT
    END-PERFORM
    IF bk-nt = 0
        PERFORM SYNTAX-ERROR
        GOBACK
    END-IF
    IF bk-nt = 1 AND (bk-first = "int" OR bk-first = "string")
        MOVE 1 TO backed
    ELSE
        PERFORM ENUM-BACK-TEXT
        MOVE mline TO g-line
        MOVE SPACES TO emsg
        STRING "Enum backing type must be int or string, " DELIMITED BY SIZE
            bk-msg DELIMITED BY SPACE
            " given\" DELIMITED BY SIZE INTO emsg
        CALL "rt_fatal_msg" USING emsg
    END-IF.

*> one name of the backing type: a builtin is flagged, anything else is a class name
ENUM-BACK-NAME.
    EVALUATE bk-low
        WHEN "static"   MOVE 1 TO bk-ix
        WHEN "callable" MOVE 2 TO bk-ix
        WHEN "iterable" MOVE 3 TO bk-ix
        WHEN "object"   MOVE 4 TO bk-ix
        WHEN "array"    MOVE 5 TO bk-ix
        WHEN "string"   MOVE 6 TO bk-ix
        WHEN "int"      MOVE 7 TO bk-ix
        WHEN "float"    MOVE 8 TO bk-ix
        WHEN "bool"     MOVE 9 TO bk-ix
        WHEN "false"    MOVE 10 TO bk-ix
        WHEN "void"     MOVE 11 TO bk-ix
        WHEN "never"    MOVE 12 TO bk-ix
        WHEN "null"     MOVE 13 TO bk-ix
        WHEN OTHER      MOVE 0 TO bk-ix
    END-EVALUATE
    EVALUATE TRUE
        WHEN bk-ix = 13
            MOVE 1 TO bk-null
        WHEN bk-ix > 0
            MOVE 1 TO bk-flg(bk-ix)
        WHEN OTHER
            *> a class name goes first in the text, in the order written
            IF bk-tp + cur-len >= 240
                CALL "unsupported" USING "an enum backing type this long\"
                GOBACK
            END-IF
            IF bk-np > 0
                STRING "|" DELIMITED BY SIZE INTO bk-buf WITH POINTER bk-tp
            END-IF
            STRING g-heap(cur-off:cur-len) DELIMITED BY SIZE INTO bk-buf
                WITH POINTER bk-tp
            ADD 1 TO bk-np
    END-EVALUATE.

*> the builtins of the backing type (after the class names), then "|null" or "?T"
ENUM-BACK-TEXT.
    IF bk-flg(9) = 1
        MOVE 0 TO bk-flg(10)
    END-IF
    PERFORM VARYING bk-ix FROM 1 BY 1 UNTIL bk-ix > 12
        IF bk-flg(bk-ix) = 1
            IF bk-tp >= 240
                CALL "unsupported" USING "an enum backing type this long\"
                GOBACK
            END-IF
            IF bk-np > 0
                STRING "|" DELIMITED BY SIZE INTO bk-buf WITH POINTER bk-tp
            END-IF
            STRING FUNCTION TRIM(bk-nm(bk-ix)) DELIMITED BY SIZE INTO bk-buf
                WITH POINTER bk-tp
            ADD 1 TO bk-np
        END-IF
    END-PERFORM
    EVALUATE TRUE
        WHEN bk-np = 0 AND bk-null = 0
            PERFORM SYNTAX-ERROR
            GOBACK
        WHEN bk-null = 1 AND bk-np = 0
            MOVE "null" TO bk-msg
        WHEN bk-null = 1 AND bk-np = 1
            STRING "?" bk-buf(1:bk-tp - 1) DELIMITED BY SIZE INTO bk-msg
        WHEN bk-null = 1
            STRING bk-buf(1:bk-tp - 1) "|null" DELIMITED BY SIZE INTO bk-msg
        WHEN OTHER
            MOVE bk-buf(1:bk-tp - 1) TO bk-msg
    END-EVALUATE.

MEMBER.
    MOVE 0 TO mflags nvis rtwc
    MOVE cur-line TO mline
    PERFORM UNTIL cur-type NOT = TK-IDENT
        MOVE cur-text TO kw
        EVALUATE kw
            WHEN "public" ADD 1 TO nvis ADD MF-PUBLIC TO mflags
            WHEN "var" ADD 1 TO nvis ADD MF-PUBLIC TO mflags
            WHEN "protected" ADD 1 TO nvis ADD MF-PROTECTED TO mflags
            WHEN "private" ADD 1 TO nvis ADD MF-PRIVATE TO mflags
            WHEN "static" ADD MF-STATIC TO mflags
            WHEN "abstract" ADD MF-ABSTRACT TO mflags
            WHEN "final" ADD MF-FINAL TO mflags
            WHEN "readonly"
                IF FUNCTION MOD(FUNCTION INTEGER(mflags / MF-READONLY), 2) = 1
                    MOVE mline TO g-line
                    CALL "rt_fatal_msg" USING "Multiple readonly modifiers are not allowed\"
                    MOVE g-ntok TO g-pos PERFORM TK-LOAD
                    EXIT PARAGRAPH
                END-IF
                ADD MF-READONLY TO mflags
            WHEN "__allow_dynamic__" CONTINUE
            WHEN "__rtwc__" MOVE 1 TO rtwc
            WHEN OTHER EXIT PERFORM
        END-EVALUATE
        PERFORM TK-NEXT
        *> asymmetric visibility "private(set)" is read and ignored
        IF cur-type = TK-OP AND cur-text = "(" AND g-pos + 2 < g-ntok
                AND g-heap(tk-off(g-pos + 1):3) = "set"
            SUBTRACT 1 FROM nvis
            PERFORM TK-NEXT PERFORM TK-NEXT PERFORM TK-NEXT
        END-IF
    END-PERFORM
    IF nvis > 1
        MOVE mline TO g-line
        CALL "rt_fatal_msg" USING "Multiple access type modifiers are not allowed\"
        MOVE g-ntok TO g-pos PERFORM TK-LOAD
        EXIT PARAGRAPH
    END-IF
    IF nvis = 0 ADD MF-PUBLIC TO mflags END-IF
    *> #[ReturnTypeWillChange] is only allowed on methods
    IF rtwc = 1 AND NOT (cur-type = TK-IDENT AND cur-text = "function")
        MOVE cur-line TO g-line
        MOVE SPACES TO emsg
        IF cur-type = TK-IDENT AND cur-text = "const"
            STRING "Attribute ""ReturnTypeWillChange"" cannot target class constant (allowed targets: method)\"
                DELIMITED BY SIZE INTO emsg
        ELSE
            STRING "Attribute ""ReturnTypeWillChange"" cannot target property (allowed targets: method)\"
                DELIMITED BY SIZE INTO emsg
        END-IF
        CALL "rt_fatal_msg" USING emsg
        MOVE g-ntok TO g-pos PERFORM TK-LOAD
        EXIT PARAGRAPH
    END-IF
    EVALUATE TRUE
        WHEN cur-type = TK-IDENT AND cur-text = "function"
            PERFORM ONE-METHOD
        WHEN cur-type = TK-IDENT AND cur-text = "const"
            PERFORM CONSTANTS
        WHEN cur-type = TK-IDENT AND cur-text = "case" AND kind = CK-ENUM
            PERFORM ENUM-CASE
        WHEN cur-type = TK-IDENT AND cur-text = "case"
            *> "case" is reserved: only an enum may declare one
            MOVE cur-line TO g-line
            CALL "rt_fatal_msg" USING "Case can only be used in enums\"
        WHEN cur-type = TK-IDENT AND cur-text = "use"
            PERFORM USE-TRAIT
        WHEN OTHER
            PERFORM PROPERTIES
    END-EVALUATE.

USE-TRAIT.
    PERFORM TK-NEXT
    PERFORM UNTIL cur-type NOT = TK-IDENT
        CALL "const_str" USING g-heap(cur-off:1) cur-len kc
        MOVE N-ITEM TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
        MOVE kc TO n-v(item)
        MOVE uc-tlist(cls) TO n-next(item)
        MOVE item TO uc-tlist(cls)
        PERFORM TK-NEXT
        IF cur-type = TK-OP AND cur-text = ","
            PERFORM TK-NEXT
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM
    IF cur-type = TK-OP AND cur-text = "{"
        PERFORM TK-NEXT
        PERFORM UNTIL cur-type = TK-EOF OR (cur-type = TK-OP AND cur-text = "}")
            PERFORM ADAPT-RULE
        END-PERFORM
        PERFORM TK-NEXT
    ELSE
        MOVE ";" TO want PERFORM EXPECT
    END-IF.

*> [Trait::]method insteadof T1, T2;   or   [Trait::]method [as [vis] [alias]];
*> insteadof: one N-ITEM per excluded trait (n-a trait, n-b method, n-v 1)
*> as: one N-ITEM (n-a trait or 0, n-b method, n-c alias or 0, n-d vis or 0, n-v 2)
ADAPT-RULE.
    MOVE 0 TO ad-tr ad-al ad-vis
    CALL "const_str" USING g-heap(cur-off:1) cur-len kc
    PERFORM TK-NEXT
    IF cur-type = TK-OP AND cur-text = "::"
        MOVE kc TO ad-tr
        PERFORM TK-NEXT
        CALL "const_str" USING g-heap(cur-off:1) cur-len kc
        PERFORM TK-NEXT
    END-IF
    MOVE kc TO ad-mt
    IF cur-type = TK-IDENT AND cur-text = "insteadof"
        PERFORM TK-NEXT
        PERFORM UNTIL cur-type NOT = TK-IDENT
            CALL "const_str" USING g-heap(cur-off:1) cur-len kc
            MOVE N-ITEM TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
            MOVE kc TO n-a(item)
            MOVE ad-mt TO n-b(item)
            MOVE 1 TO n-v(item)
            MOVE uc-alist(cls) TO n-next(item)
            MOVE item TO uc-alist(cls)
            PERFORM TK-NEXT
            IF cur-type = TK-OP AND cur-text = ","
                PERFORM TK-NEXT
            ELSE
                EXIT PERFORM
            END-IF
        END-PERFORM
    ELSE
        IF cur-type = TK-IDENT AND cur-text = "as"
            PERFORM TK-NEXT
        END-IF
        IF cur-type = TK-IDENT AND cur-text = "public"
            MOVE MF-PUBLIC TO ad-vis PERFORM TK-NEXT
        ELSE
            IF cur-type = TK-IDENT AND cur-text = "protected"
                MOVE MF-PROTECTED TO ad-vis PERFORM TK-NEXT
            ELSE
                IF cur-type = TK-IDENT AND cur-text = "private"
                    MOVE MF-PRIVATE TO ad-vis PERFORM TK-NEXT
                END-IF
            END-IF
        END-IF
        IF cur-type = TK-IDENT
            CALL "const_str" USING g-heap(cur-off:1) cur-len ad-al
            PERFORM TK-NEXT
        END-IF
        MOVE N-ITEM TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
        MOVE ad-tr TO n-a(item)
        MOVE ad-mt TO n-b(item)
        MOVE ad-al TO n-c(item)
        MOVE ad-vis TO n-d(item)
        MOVE 2 TO n-v(item)
        MOVE uc-alist(cls) TO n-next(item)
        MOVE item TO uc-alist(cls)
    END-IF
    MOVE ";" TO want PERFORM EXPECT.

ENUM-CASE.
    PERFORM TK-NEXT
    MOVE cur-off TO noff
    MOVE cur-len TO nlen
    PERFORM TK-NEXT
    MOVE 0 TO e1
    IF cur-type = TK-OP AND cur-text = "="
        MOVE cur-line TO mline
        PERFORM TK-NEXT
        CALL "ps_expr" USING 0 e1
        PERFORM TK-LOAD
        IF backed = 0
            *> only a backed enum case may carry a value
            MOVE mline TO g-line
            MOVE SPACES TO emsg
            STRING "Case " g-heap(noff:nlen) " of non-backed enum "
                uc-name(cls)(1:uc-nlen(cls)) " must not have a value\"
                DELIMITED BY SIZE INTO emsg
            CALL "rt_fatal_msg" USING emsg
        END-IF
    END-IF
    COMPUTE mflags = MF-PUBLIC + MF-CASE
    CALL "cls_add_const" USING cls mflags noff nlen cc
    IF cc = 0
        PERFORM DUP-CONST
    ELSE
        *> the case's backing value, evaluated when the case object is made
        IF e1 = 0
            MOVE T-NULL TO cc-t(cc)
            MOVE 0 TO cc-vh(cc) cc-vi(cc)
        ELSE
            CALL "ps_thunk" USING e1 cc-val(cc)
        END-IF
    END-IF
    MOVE ";" TO want PERFORM EXPECT.

DUP-CONST.
    MOVE mline TO g-line
    MOVE SPACES TO emsg
    STRING "Cannot redefine class constant " uc-name(cls)(1:uc-nlen(cls)) "::"
        g-heap(noff:nlen) "\" DELIMITED BY SIZE INTO emsg
    CALL "rt_fatal_msg" USING emsg.

CONSTANTS.
    PERFORM TK-NEXT
    *> an optional type before the name, kept as text for the trait check
    MOVE SPACES TO type-text
    MOVE 0 TO tyl
    PERFORM UNTIL cur-type = TK-EOF OR g-halt NOT = 0
            OR (cur-type = TK-IDENT AND g-pos < g-ntok AND tk-type(g-pos + 1) = TK-OP
                AND tk-len(g-pos + 1) = 1 AND g-heap(tk-off(g-pos + 1):1) = "=")
        IF cur-len > 0 AND tyl + cur-len < 158
            MOVE g-heap(cur-off:cur-len) TO type-text(tyl + 1:cur-len)
            ADD cur-len TO tyl
        END-IF
        PERFORM TK-NEXT
    END-PERFORM
    MOVE 0 TO th tl
    IF tyl > 0
        CALL "const_str" USING type-text tyl tkc
        MOVE kn-h(tkc) TO th
        MOVE kn-i(tkc) TO tl
    END-IF
    PERFORM UNTIL cur-type NOT = TK-IDENT
        MOVE cur-off TO noff
        MOVE cur-len TO nlen
        MOVE cur-line TO mline
        PERFORM TK-NEXT
        MOVE "=" TO want PERFORM EXPECT
        CALL "ps_expr" USING 0 e1
        PERFORM TK-LOAD
        IF nlen = 5 AND FUNCTION LOWER-CASE(g-heap(noff:nlen)) = "class"
            MOVE mline TO g-line
            CALL "rt_fatal_msg" USING "A class constant must not be called 'class'; it is reserved for class name fetching\"
        END-IF
        CALL "cls_add_const" USING cls mflags noff nlen cc
        IF cc = 0
            PERFORM DUP-CONST
        ELSE
            MOVE th TO cc-th(cc)
            MOVE tl TO cc-tl(cc)
            CALL "ps_thunk" USING e1 cc-val(cc)
        END-IF
        IF cur-type = TK-OP AND cur-text = ","
            PERFORM TK-NEXT
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM
    MOVE ";" TO want PERFORM EXPECT.

PROPERTIES.
    MOVE SPACES TO type-text
    MOVE 0 TO tyl
    PERFORM UNTIL cur-type = TK-VAR OR cur-type = TK-EOF
            OR (cur-type = TK-OP AND (cur-text = ";" OR cur-text = "}" OR cur-text = "{"
                OR cur-text = "="))
        IF cur-len > 0 AND tyl + cur-len < 158
            MOVE g-heap(cur-off:cur-len) TO type-text(tyl + 1:cur-len)
            ADD cur-len TO tyl
        END-IF
        PERFORM TK-NEXT
    END-PERFORM
    IF cur-type NOT = TK-VAR
        PERFORM SYNTAX-ERROR
        EXIT PARAGRAPH
    END-IF
    *> "?mixed": mixed already includes null
    IF tyl = 6 AND FUNCTION LOWER-CASE(type-text(1:6)) = "?mixed"
        MOVE mline TO g-line
        CALL "rt_fatal_msg" USING "Type mixed cannot be marked as nullable since mixed already includes null\"
        EXIT PARAGRAPH
    END-IF
    MOVE 0 TO th tl
    IF tyl > 0
        CALL "const_str" USING type-text tyl tkc
        MOVE kn-h(tkc) TO th
        MOVE kn-i(tkc) TO tl
    END-IF
    IF kind = CK-INTERFACE
        MOVE mline TO g-line
        CALL "rt_fatal_msg" USING "Interfaces may not include member variables\"
    END-IF
    IF FUNCTION MOD(FUNCTION INTEGER(mflags / MF-ABSTRACT), 2) = 1
        MOVE mline TO g-line
        CALL "rt_fatal_msg" USING "Properties cannot be declared abstract\"
    END-IF
    *> every property of a readonly class is readonly
    IF FUNCTION MOD(FUNCTION INTEGER(uc-flags(cls) / CF-READONLY), 2) = 1 AND mflags < MF-READONLY
        ADD MF-READONLY TO mflags
    END-IF
    PERFORM UNTIL cur-type NOT = TK-VAR
        MOVE cur-off TO noff
        MOVE cur-len TO nlen
        MOVE cur-line TO mline
        PERFORM TK-NEXT
        MOVE 0 TO e1
        IF cur-type = TK-OP AND cur-text = "="
            PERFORM TK-NEXT
            CALL "ps_expr" USING 0 e1
            PERFORM TK-LOAD
        END-IF
        CALL "cls_add_prop" USING cls mflags noff nlen th tl pp
        IF pp = 0
            MOVE mline TO g-line
            MOVE SPACES TO emsg
            STRING "Cannot redeclare " uc-name(cls)(1:uc-nlen(cls)) "::$"
                g-heap(noff:nlen) "\" DELIMITED BY SIZE INTO emsg
            CALL "rt_fatal_msg" USING emsg
        ELSE
            PERFORM PROP-CHECKS
            IF e1 NOT = 0
                CALL "ps_thunk" USING e1 pp-val(pp)
                PERFORM PROP-FLOAT-DEF
            ELSE
                MOVE 0 TO pp-vh(pp) pp-vi(pp)
                *> a typed property without a default is uninitialized
                IF tl > 0 MOVE T-UNDEF TO pp-t(pp) ELSE MOVE T-NULL TO pp-t(pp) END-IF
            END-IF
        END-IF
        IF cur-type = TK-OP AND cur-text = ","
            PERFORM TK-NEXT
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM
    IF cur-type = TK-OP AND cur-text = "{"
        CALL "unsupported" USING "property hooks\"
    ELSE
        MOVE ";" TO want PERFORM EXPECT
    END-IF.

*> a float property with an int default holds a float
PROP-FLOAT-DEF.
    IF pp-t(pp) = T-INT AND tl > 0 AND tl <= 62
        MOVE SPACES TO pfw
        MOVE "|" TO pfw(1:1)
        MOVE FUNCTION LOWER-CASE(g-heap(th:tl)) TO pfw(2:tl)
        COMPUTE pfk = tl + 2
        MOVE "|" TO pfw(pfk:1)
        MOVE 0 TO pfk
        INSPECT pfw TALLYING pfk FOR ALL "|float|"
        IF pfk > 0
            MOVE 0 TO pfk
            INSPECT pfw TALLYING pfk FOR ALL "|int|"
            IF pfk = 0
                MOVE pp-vi(pp) TO pfn
                CALL "fp_from_int" USING pfn pfu
                MOVE T-FLOAT TO pp-t(pp)
                MOVE pfs TO pp-vi(pp)
            END-IF
        END-IF
    END-IF.

PROP-CHECKS.
    IF mflags >= MF-READONLY
        MOVE SPACES TO emsg
        IF tl = 0
            STRING "Readonly property " uc-name(cls)(1:uc-nlen(cls)) "::$"
                g-heap(noff:nlen) " must have type\" DELIMITED BY SIZE INTO emsg
        ELSE
            IF e1 NOT = 0
                STRING "Readonly property " uc-name(cls)(1:uc-nlen(cls)) "::$"
                    g-heap(noff:nlen) " cannot have default value\" DELIMITED BY SIZE INTO emsg
            ELSE
                IF FUNCTION MOD(FUNCTION INTEGER(mflags / MF-STATIC), 2) = 1
                    STRING "Static property " uc-name(cls)(1:uc-nlen(cls)) "::$"
                        g-heap(noff:nlen) " cannot be readonly\" DELIMITED BY SIZE INTO emsg
                END-IF
            END-IF
        END-IF
        IF emsg NOT = SPACES
            MOVE mline TO g-line
            CALL "rt_fatal_msg" USING emsg
        END-IF
    END-IF
    IF tl = 4 AND FUNCTION LOWER-CASE(g-heap(th:4)) = "void"
        MOVE SPACES TO emsg
        STRING "Property " uc-name(cls)(1:uc-nlen(cls)) "::$" g-heap(noff:nlen)
            " cannot have type void\" DELIMITED BY SIZE INTO emsg
        MOVE mline TO g-line
        CALL "rt_fatal_msg" USING emsg
    END-IF.

*> [&] name (params) [: type] { body } | ;
ONE-METHOD.
    PERFORM TK-NEXT
    MOVE 0 TO retref
    IF cur-type = TK-OP AND cur-text = "&"
        MOVE 1 TO retref
        PERFORM TK-NEXT
    END-IF
    IF cur-type NOT = TK-IDENT OR cur-len = 0
        PERFORM SYNTAX-ERROR
        EXIT PARAGRAPH
    END-IF
    IF cur-len > 48 OR g-nfunc >= 2999
        CALL "unsupported" USING "this many functions, or a method name this long\"
        MOVE g-ntok TO g-pos PERFORM TK-LOAD
        EXIT PARAGRAPH
    END-IF
    MOVE SPACES TO mname mlname
    MOVE cur-len TO mnl
    MOVE g-heap(cur-off:mnl) TO mname(1:mnl)
    MOVE FUNCTION LOWER-CASE(mname) TO mlname
    MOVE cur-line TO mline
    IF kind = CK-INTERFACE
        IF FUNCTION MOD(mflags, 2) = 0
            MOVE mline TO g-line
            MOVE SPACES TO emsg
            STRING "Access type for interface method " uc-name(cls)(1:uc-nlen(cls)) "::"
                mname(1:mnl) "() must be public\" DELIMITED BY SIZE INTO emsg
            CALL "rt_fatal_msg" USING emsg
        END-IF
        IF FUNCTION MOD(FUNCTION INTEGER(mflags / MF-ABSTRACT), 2) = 0
            ADD MF-ABSTRACT TO mflags
        END-IF
    END-IF
    PERFORM TK-NEXT
    ADD 1 TO g-nfunc
    MOVE g-nfunc TO fx
    INITIALIZE g-func(fx)
    MOVE 8 TO fn-flags(fx)
    MOVE cls TO fn-cls(fx)
    MOVE mline TO fn-line(fx)
    MOVE retref TO fn-retref(fx)
    MOVE mname TO fn-orig(fx)
    MOVE S-FUNC TO new-kind PERFORM NEW-NODE MOVE new-idx TO mnode
    MOVE mnode TO fn-node(fx)
    MOVE 0 TO mhead
    CALL "ps_params" USING fx mhead
    IF mlname NOT = "__construct"
        CALL "ps_nopromo" USING mhead
    END-IF
    PERFORM TK-LOAD
    MOVE mhead TO n-a(mnode)
    CALL "ps_rettype" USING fx 0
    PERFORM TK-LOAD
    MOVE 0 TO mbody
    IF cur-type = TK-OP AND cur-text = ";"
        PERFORM TK-NEXT
        IF FUNCTION MOD(FUNCTION INTEGER(mflags / MF-ABSTRACT), 2) = 0
            MOVE mline TO g-line
            MOVE SPACES TO emsg
            STRING "Non-abstract method " uc-name(cls)(1:uc-nlen(cls)) "::" mname(1:mnl)
                "() must contain body\" DELIMITED BY SIZE INTO emsg
            CALL "rt_fatal_msg" USING emsg
        END-IF
    ELSE
        MOVE g-yielded TO outer-y
        MOVE 0 TO g-yielded
        CALL "ps_stmt" USING mbody
        MOVE g-yielded TO fn-gen(fx)
        IF fn-gen(fx) = 1
            MOVE 0 TO fn-rtyp(fx) fn-rstr(fx)
        END-IF
        CALL "ps_genret" USING fx
        MOVE outer-y TO g-yielded
        PERFORM TK-LOAD
        IF FUNCTION MOD(FUNCTION INTEGER(mflags / MF-ABSTRACT), 2) = 1
            MOVE mline TO g-line
            MOVE SPACES TO emsg
            IF kind = CK-INTERFACE
                STRING "Interface function " uc-name(cls)(1:uc-nlen(cls)) "::" mname(1:mnl)
                    "() cannot contain body\" DELIMITED BY SIZE INTO emsg
            ELSE
                STRING "Abstract function " uc-name(cls)(1:uc-nlen(cls)) "::" mname(1:mnl)
                    "() cannot contain body\" DELIMITED BY SIZE INTO emsg
            END-IF
            CALL "rt_fatal_msg" USING emsg
        END-IF
    END-IF
    IF FUNCTION MOD(FUNCTION INTEGER(mflags / MF-ABSTRACT), 2) = 1 AND kind NOT = CK-TRAIT
            AND FUNCTION MOD(FUNCTION INTEGER(mflags / MF-PRIVATE), 2) = 1
        MOVE mline TO g-line
        MOVE SPACES TO emsg
        STRING "Abstract function " uc-name(cls)(1:uc-nlen(cls)) "::" mname(1:mnl)
            "() cannot be declared private\" DELIMITED BY SIZE INTO emsg
        CALL "rt_fatal_msg" USING emsg
    END-IF
    IF mlname = "__construct"
        IF kind = CK-INTERFACE OR FUNCTION MOD(FUNCTION INTEGER(mflags / MF-ABSTRACT), 2) = 1
            MOVE mhead TO item
            PERFORM UNTIL item = 0
                IF n-d(item) NOT = 0
                    MOVE mline TO g-line
                    MOVE SPACES TO emsg
                    STRING "Cannot declare promoted property in an abstract constructor\"
                        DELIMITED BY SIZE INTO emsg
                    CALL "rt_fatal_msg" USING emsg
                    MOVE 0 TO item
                ELSE
                    MOVE n-next(item) TO item
                END-IF
            END-PERFORM
        END-IF
        PERFORM PROMOTE
    END-IF
    MOVE mbody TO n-b(mnode)
    CALL "cls_add_method" USING cls mname mlname fx mflags mm
    IF mm = 0
        MOVE mline TO g-line
        MOVE SPACES TO emsg
        STRING "Cannot redeclare " uc-name(cls)(1:uc-nlen(cls)) "::" mname(1:mnl)
            "()\" DELIMITED BY SIZE INTO emsg
        CALL "rt_fatal_msg" USING emsg
    END-IF.

*> constructor property promotion: declare the property and assign it first
PROMOTE.
    MOVE 0 TO pfirst plast
    MOVE mhead TO item
    PERFORM UNTIL item = 0
        IF n-d(item) NOT = 0
            DIVIDE n-d(item) BY 1024 GIVING tkc REMAINDER pflags
            MOVE 0 TO th tl
            IF tkc > 0
                MOVE kn-h(tkc) TO th
                MOVE kn-i(tkc) TO tl
            END-IF
            MOVE n-a(item) TO kc
            MOVE kn-h(kc) TO noff
            MOVE kn-i(kc) TO nlen
            IF FUNCTION MOD(FUNCTION INTEGER(uc-flags(cls) / CF-READONLY), 2) = 1 AND pflags < MF-READONLY
                ADD MF-READONLY TO pflags
            END-IF
            IF pflags >= MF-READONLY AND tkc = 0
                MOVE mline TO g-line
                MOVE SPACES TO emsg
                STRING "Readonly property " uc-name(cls)(1:uc-nlen(cls)) "::$"
                    g-heap(noff:nlen) " must have type\" DELIMITED BY SIZE INTO emsg
                CALL "rt_fatal_msg" USING emsg
            END-IF
            CALL "cls_add_prop" USING cls pflags noff nlen th tl pp
            IF pp = 0
                MOVE mline TO g-line
                MOVE SPACES TO emsg
                STRING "Cannot redeclare " uc-name(cls)(1:uc-nlen(cls)) "::$"
                    g-heap(noff:nlen) "\" DELIMITED BY SIZE INTO emsg
                CALL "rt_fatal_msg" USING emsg
            ELSE
                MOVE 0 TO pp-vh(pp) pp-vi(pp)
                IF tl > 0 MOVE T-UNDEF TO pp-t(pp) ELSE MOVE T-NULL TO pp-t(pp) END-IF
                PERFORM PROMOTE-ASSIGN
            END-IF
        END-IF
        MOVE n-next(item) TO item
    END-PERFORM
    IF pfirst NOT = 0 AND mbody NOT = 0
        MOVE n-a(mbody) TO n-next(plast)
        MOVE pfirst TO n-a(mbody)
    END-IF.

PROMOTE-ASSIGN.
    MOVE N-VAR TO new-kind PERFORM NEW-NODE MOVE new-idx TO n-th
    CALL "const_str" USING this-s 4 n-v(n-th)
    MOVE N-VAR TO new-kind PERFORM NEW-NODE MOVE new-idx TO n-va
    MOVE n-a(item) TO n-v(n-va)
    MOVE N-PROP TO new-kind PERFORM NEW-NODE MOVE new-idx TO n-pr
    MOVE n-th TO n-a(n-pr)
    MOVE n-a(item) TO n-v(n-pr)
    *> a by-reference parameter binds the property to the caller's variable
    IF FUNCTION MOD(n-v(item), 2) = 1
        MOVE N-ASSIGNREF TO new-kind
    ELSE
        MOVE N-ASSIGN TO new-kind
    END-IF
    PERFORM NEW-NODE MOVE new-idx TO n-as
    MOVE n-pr TO n-a(n-as)
    MOVE n-va TO n-b(n-as)
    MOVE S-EXPR TO new-kind PERFORM NEW-NODE MOVE new-idx TO pstmt
    MOVE n-as TO n-a(pstmt)
    MOVE mline TO n-line(n-th) n-line(n-va) n-line(n-pr) n-line(n-as) n-line(pstmt)
    IF pfirst = 0
        MOVE pstmt TO pfirst
    ELSE
        MOVE pstmt TO n-next(plast)
    END-IF
    MOVE pstmt TO plast.

COPY "tkp.cpy".
END PROGRAM ps_class.

*> ps_thunk node cell: the value of a constant or property default. A literal
*> is stored as it is; any other expression becomes a function of its own
*> (run on first use by vm_thunk) and the cell is T-THUNK.
IDENTIFICATION DIVISION.
PROGRAM-ID. ps_thunk.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 fx    BINARY-LONG.
01 kc    BINARY-LONG.
01 fnode BINARY-LONG.
01 ret   BINARY-LONG.
COPY "tk.cpy".
LINKAGE SECTION.
01 p-node BINARY-LONG.
01 p-cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-node p-cell.
    MOVE 0 TO c-h c-i
    MOVE T-NULL TO c-t
    IF p-node = 0 GOBACK END-IF
    EVALUATE n-kind(p-node)
        WHEN N-INT WHEN N-FLOAT WHEN N-STR
            MOVE n-v(p-node) TO kc
            MOVE g-const(kc) TO p-cell
        WHEN N-TRUE MOVE T-TRUE TO c-t
        WHEN N-FALSE MOVE T-FALSE TO c-t
        WHEN N-NULL CONTINUE
        WHEN OTHER
            IF g-nfunc >= 2999
                CALL "unsupported" USING "this many functions\"
                GOBACK
            END-IF
            ADD 1 TO g-nfunc
            MOVE g-nfunc TO fx
            INITIALIZE g-func(fx)
            MOVE 8 TO fn-flags(fx)
            MOVE g-curcls TO fn-cls(fx)
            MOVE n-line(p-node) TO cur-line fn-line(fx)
            MOVE "[constant expression]" TO fn-orig(fx)
            MOVE S-RETURN TO new-kind PERFORM NEW-NODE MOVE new-idx TO ret
            MOVE p-node TO n-a(ret)
            MOVE S-FUNC TO new-kind PERFORM NEW-NODE MOVE new-idx TO fnode
            MOVE ret TO n-b(fnode)
            MOVE fnode TO fn-node(fx)
            MOVE T-THUNK TO c-t
            MOVE fx TO c-h
    END-EVALUATE
    GOBACK.
COPY "tkp.cpy".
END PROGRAM ps_thunk.
