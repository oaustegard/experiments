>>SOURCE FORMAT IS FREE
*> Statement parser. parse_run builds the program as an S-BLOCK node.
IDENTIFICATION DIVISION.
PROGRAM-ID. parse_run.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "tk.cpy".
01 head BINARY-LONG.
01 tail BINARY-LONG.
01 st   BINARY-LONG.
LINKAGE SECTION.
01 out-root BINARY-LONG.
PROCEDURE DIVISION USING out-root.
    MOVE 1 TO g-pos
    *> function 1 is the main script
    MOVE 1 TO g-nfunc
    MOVE "{main}" TO fn-name(1) fn-orig(1)
    MOVE 1 TO fn-flags(1)
    PERFORM TK-LOAD
    MOVE S-BLOCK TO new-kind
    PERFORM NEW-NODE
    MOVE new-idx TO out-root
    MOVE 0 TO head tail
    PERFORM UNTIL cur-type = TK-EOF OR g-halt NOT = 0
        CALL "ps_stmt" USING st
        IF st NOT = 0
            IF head = 0 MOVE st TO head ELSE MOVE st TO n-next(tail) END-IF
            MOVE st TO tail
        END-IF
        PERFORM TK-LOAD
    END-PERFORM
    MOVE head TO n-a(out-root)
    GOBACK.
COPY "tkp.cpy".
END PROGRAM parse_run.

*> ---------------------------------------------------------------------------
IDENTIFICATION DIVISION.
PROGRAM-ID. ps_stmt IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "tk.cpy".
01 me    BINARY-LONG.
01 st    BINARY-LONG.
01 e1    BINARY-LONG.
01 e2    BINARY-LONG.
01 e3    BINARY-LONG.
01 head  BINARY-LONG.
01 tail  BINARY-LONG.
01 prevn BINARY-LONG.
01 kw    PIC X(40).
01 alt   BINARY-LONG.
01 depth BINARY-LONG.
01 ug-pfx  BINARY-LONG.
01 ug-st   BINARY-LONG.
01 ug-prev BINARY-LONG.
01 ug-exp  PIC X(120).
01 gk-kw   PIC X(20).
01 gk-flag BINARY-LONG.
01 save-pos BINARY-LONG.
01 cnode   BINARY-LONG.
01 cbad    BINARY-LONG.
01 mstat   BINARY-LONG.
01 mvis    BINARY-LONG.
01 pnh     BINARY-LONG.
01 pnl     BINARY-LONG.
01 pok     BINARY-LONG.
01 item    BINARY-LONG.
01 cidx  BINARY-LONG.
01 tl    BINARY-LONG.
01 catch-types PIC X(256).
01 ck      BINARY-LONG.
01 cnl     BINARY-LONG.
01 clsn    BINARY-LONG.
01 cname   PIC X(48).
01 anonc   BINARY-LONG.
01 anum    PIC 9(6).
01 mfx     BINARY-LONG.
01 mnode   BINARY-LONG.
01 mhead   BINARY-LONG.
01 mbody   BINARY-LONG.
01 mthis   BINARY-LONG.
01 mok     BINARY-LONG.
01 mlname  PIC X(48).
01 this-s  PIC X(4) VALUE "this".
LINKAGE SECTION.
01 out-node BINARY-LONG.
PROCEDURE DIVISION USING out-node.
    MOVE 0 TO out-node anonc
    PERFORM TK-LOAD
    *> ps_expr hands the body of `new class (...) {...}` over here
    IF g-anon-on = 1
        MOVE 0 TO g-anon-on
        MOVE 1 TO anonc
        PERFORM PS-CLASS
        GOBACK
    END-IF
    IF cur-type = TK-EOF GOBACK END-IF
    IF cur-type = TK-HTML
        MOVE S-HTML TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
        CALL "const_str" USING g-heap(cur-off:1) cur-len n-v(me)
        PERFORM TK-NEXT
        MOVE me TO out-node
        GOBACK
    END-IF
    IF cur-type = TK-OP
        EVALUATE cur-text
            WHEN "{"
                MOVE S-BLOCK TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
                PERFORM TK-NEXT
                MOVE 0 TO head tail
                PERFORM UNTIL (cur-type = TK-OP AND cur-text = "}") OR cur-type = TK-EOF
                    PERFORM PARSE-ONE-INTO-LIST
                END-PERFORM
                MOVE "}" TO want PERFORM EXPECT
                MOVE head TO n-a(me)
                MOVE me TO out-node
                GOBACK
            WHEN ";"
                PERFORM TK-NEXT
                GOBACK
            WHEN OTHER
                PERFORM EXPR-STATEMENT
                GOBACK
        END-EVALUATE
    END-IF
    IF cur-type NOT = TK-IDENT
        PERFORM EXPR-STATEMENT
        GOBACK
    END-IF
    MOVE cur-text TO kw
    *> label:
    IF g-pos < g-ntok AND tk-type(g-pos + 1) = TK-OP AND tk-len(g-pos + 1) = 1
            AND g-heap(tk-off(g-pos + 1):1) = ":" AND kw NOT = "default"
        MOVE S-LABEL TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
        CALL "const_str" USING g-heap(cur-off:1) cur-len n-v(me)
        PERFORM TK-NEXT PERFORM TK-NEXT
        MOVE me TO out-node
        GOBACK
    END-IF
    EVALUATE kw
        WHEN "echo" PERFORM PS-ECHO
        WHEN "if" WHEN "elseif" PERFORM PS-IF
        WHEN "while" PERFORM PS-WHILE
        WHEN "do" PERFORM PS-DO
        WHEN "for" PERFORM PS-FOR
        WHEN "foreach" PERFORM PS-FOREACH
        WHEN "switch" PERFORM PS-SWITCH
        WHEN "break" WHEN "continue" PERFORM PS-BREAK
        WHEN "return" PERFORM PS-RETURN
        WHEN "function" PERFORM PS-FUNCTION
        WHEN "global" PERFORM PS-GLOBAL
        WHEN "static" PERFORM PS-STATIC
        WHEN "unset" PERFORM PS-UNSET
        WHEN "const" PERFORM PS-CONST
        WHEN "try" PERFORM PS-TRY
        WHEN "class" WHEN "interface" WHEN "trait" WHEN "abstract" WHEN "final"
        WHEN "readonly" WHEN "enum" PERFORM PS-CLASS
        WHEN "namespace" PERFORM PS-SKIP-TO-SEMI
        WHEN "use" PERFORM PS-SKIP-USE
        WHEN "declare" PERFORM PS-DECLARE
        WHEN "goto" PERFORM PS-GOTO
        WHEN OTHER PERFORM EXPR-STATEMENT
    END-EVALUATE
    GOBACK.

EXPR-STATEMENT.
    MOVE S-EXPR TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    CALL "ps_expr" USING 0 e1
    MOVE e1 TO n-a(me)
    PERFORM TK-LOAD
    PERFORM END-STMT
    MOVE me TO out-node.

END-STMT.
    IF cur-type = TK-OP AND cur-text = ";"
        PERFORM TK-NEXT
    ELSE
        IF cur-type NOT = TK-EOF AND cur-type NOT = TK-HTML
            PERFORM SYNTAX-ERROR
        END-IF
    END-IF.

PARSE-ONE-INTO-LIST.
    CALL "ps_stmt" USING st
    IF st NOT = 0
        IF head = 0 MOVE st TO head ELSE MOVE st TO n-next(tail) END-IF
        MOVE st TO tail
    END-IF
    PERFORM TK-LOAD
    IF g-halt NOT = 0 MOVE TK-EOF TO cur-type END-IF.

*> parse statements until one of the given end words (kw set by caller)
ALT-BLOCK.
    MOVE S-BLOCK TO new-kind PERFORM NEW-NODE MOVE new-idx TO e3
    MOVE 0 TO head tail
    PERFORM UNTIL cur-type = TK-EOF OR (cur-type = TK-IDENT AND
            (cur-text = "endif" OR cur-text = "else" OR cur-text = "elseif"
             OR cur-text = "endwhile" OR cur-text = "endfor" OR cur-text = "endforeach"
             OR cur-text = "enddeclare"))
        PERFORM PARSE-ONE-INTO-LIST
    END-PERFORM
    MOVE head TO n-a(e3).

*> body of a loop: ':' ... 'end<kw>;' or a single statement
LOOP-BODY.
    IF cur-type = TK-OP AND cur-text = ":"
        PERFORM TK-NEXT
        PERFORM ALT-BLOCK
        IF cur-type = TK-IDENT PERFORM TK-NEXT END-IF
        PERFORM END-STMT
    ELSE
        CALL "ps_stmt" USING e3
        PERFORM TK-LOAD
    END-IF.

PS-ECHO.
    MOVE S-ECHO TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    PERFORM TK-NEXT
    MOVE 0 TO head tail
    PERFORM WITH TEST AFTER UNTIL NOT (cur-type = TK-OP AND cur-text = ",")
        IF cur-type = TK-OP AND cur-text = "," PERFORM TK-NEXT END-IF
        CALL "ps_expr" USING 0 e1
        PERFORM TK-LOAD
        IF head = 0 MOVE e1 TO head ELSE MOVE e1 TO n-next(tail) END-IF
        MOVE e1 TO tail
    END-PERFORM
    MOVE head TO n-a(me)
    PERFORM END-STMT
    MOVE me TO out-node.

PAREN-EXPR.
    MOVE "(" TO want PERFORM EXPECT
    CALL "ps_expr" USING 0 e1
    PERFORM TK-LOAD
    MOVE ")" TO want PERFORM EXPECT.

PS-IF.
    MOVE S-IF TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    PERFORM TK-NEXT
    PERFORM PAREN-EXPR
    MOVE e1 TO n-a(me)
    IF cur-type = TK-OP AND cur-text = ":"
        PERFORM TK-NEXT
        PERFORM ALT-BLOCK
        MOVE e3 TO n-b(me)
        MOVE me TO prevn
        PERFORM UNTIL NOT (cur-type = TK-IDENT AND (cur-text = "elseif" OR cur-text = "else"))
            IF cur-text = "elseif" OR (cur-text = "else" AND tk-type(g-pos + 1) = TK-IDENT
                    AND FUNCTION LOWER-CASE(g-heap(tk-off(g-pos + 1):tk-len(g-pos + 1))) = "if")
                IF cur-text = "else" PERFORM TK-NEXT END-IF
                PERFORM TK-NEXT
                MOVE S-IF TO new-kind PERFORM NEW-NODE MOVE new-idx TO st
                MOVE st TO n-c(prevn)
                MOVE st TO prevn
                PERFORM PAREN-EXPR
                MOVE e1 TO n-a(prevn)
                MOVE ":" TO want PERFORM EXPECT
                PERFORM ALT-BLOCK
                MOVE e3 TO n-b(prevn)
            ELSE
                PERFORM TK-NEXT
                MOVE ":" TO want PERFORM EXPECT
                PERFORM ALT-BLOCK
                MOVE e3 TO n-c(prevn)
            END-IF
        END-PERFORM
        IF cur-type = TK-IDENT AND cur-text = "endif" PERFORM TK-NEXT END-IF
        PERFORM END-STMT
    ELSE
        CALL "ps_stmt" USING e2
        PERFORM TK-LOAD
        MOVE e2 TO n-b(me)
        IF cur-type = TK-IDENT AND cur-text = "elseif"
            CALL "ps_stmt" USING e2
            PERFORM TK-LOAD
            MOVE e2 TO n-c(me)
        ELSE
            IF cur-type = TK-IDENT AND cur-text = "else"
                PERFORM TK-NEXT
                CALL "ps_stmt" USING e2
                PERFORM TK-LOAD
                MOVE e2 TO n-c(me)
            END-IF
        END-IF
    END-IF.

PS-WHILE.
    MOVE S-WHILE TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    PERFORM TK-NEXT
    PERFORM PAREN-EXPR
    MOVE e1 TO n-a(me)
    PERFORM LOOP-BODY
    MOVE e3 TO n-b(me).

PS-DO.
    MOVE S-DOWHILE TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    PERFORM TK-NEXT
    CALL "ps_stmt" USING e2
    PERFORM TK-LOAD
    MOVE e2 TO n-b(me)
    IF cur-type = TK-IDENT AND cur-text = "while"
        PERFORM TK-NEXT
        PERFORM PAREN-EXPR
        MOVE e1 TO n-a(me)
        PERFORM END-STMT
    ELSE
        PERFORM SYNTAX-ERROR
    END-IF.

*> comma separated expressions up to `want`; head returns the list
EXPR-LIST.
    MOVE 0 TO head tail
    PERFORM UNTIL (cur-type = TK-OP AND cur-text = want) OR cur-type = TK-EOF
        CALL "ps_expr" USING 0 e1
        PERFORM TK-LOAD
        IF head = 0 MOVE e1 TO head ELSE MOVE e1 TO n-next(tail) END-IF
        MOVE e1 TO tail
        IF cur-type = TK-OP AND cur-text = ","
            PERFORM TK-NEXT
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM
    PERFORM EXPECT.

PS-FOR.
    MOVE S-FOR TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    PERFORM TK-NEXT
    MOVE "(" TO want PERFORM EXPECT
    MOVE ";" TO want PERFORM EXPR-LIST
    MOVE head TO n-a(me)
    MOVE ";" TO want PERFORM EXPR-LIST
    MOVE head TO n-b(me)
    MOVE ")" TO want PERFORM EXPR-LIST
    MOVE head TO n-c(me)
    PERFORM LOOP-BODY
    MOVE e3 TO n-d(me).

PS-FOREACH.
    MOVE S-FOREACH TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    PERFORM TK-NEXT
    MOVE "(" TO want PERFORM EXPECT
    CALL "ps_expr" USING 0 e1
    PERFORM TK-LOAD
    MOVE e1 TO n-a(me)
    IF NOT (cur-type = TK-IDENT AND cur-text = "as")
        PERFORM SYNTAX-ERROR
        EXIT PARAGRAPH
    END-IF
    PERFORM TK-NEXT
    CALL "ps_expr" USING 0 e2
    PERFORM TK-LOAD
    IF cur-type = TK-OP AND cur-text = "=>"
        PERFORM TK-NEXT
        MOVE e2 TO n-b(me)
        CALL "ps_expr" USING 0 e2
        PERFORM TK-LOAD
    END-IF
    IF e2 NOT = 0 AND n-kind(e2) = N-REF
        MOVE 1 TO n-v(me)
        MOVE n-a(e2) TO e2
    END-IF
    MOVE e2 TO n-c(me)
    MOVE ")" TO want PERFORM EXPECT
    PERFORM LOOP-BODY
    MOVE e3 TO n-d(me).

PS-SWITCH.
    MOVE S-SWITCH TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    PERFORM TK-NEXT
    PERFORM PAREN-EXPR
    MOVE e1 TO n-a(me)
    MOVE 0 TO alt
    IF cur-type = TK-OP AND cur-text = ":"
        MOVE 1 TO alt
        PERFORM TK-NEXT
    ELSE
        MOVE "{" TO want PERFORM EXPECT
    END-IF
    IF cur-type = TK-OP AND cur-text = ";" PERFORM TK-NEXT END-IF
    MOVE 0 TO prevn
    PERFORM UNTIL cur-type = TK-EOF OR (cur-type = TK-OP AND cur-text = "}")
            OR (cur-type = TK-IDENT AND cur-text = "endswitch")
        MOVE S-CASE TO new-kind PERFORM NEW-NODE MOVE new-idx TO st
        IF prevn = 0 MOVE st TO n-b(me) ELSE MOVE st TO n-next(prevn) END-IF
        MOVE st TO prevn
        IF cur-type = TK-IDENT AND cur-text = "case"
            PERFORM TK-NEXT
            CALL "ps_expr" USING 0 e1
            PERFORM TK-LOAD
            MOVE e1 TO n-a(prevn)
        ELSE
            IF cur-type = TK-IDENT AND cur-text = "default"
                PERFORM TK-NEXT
                MOVE 0 TO n-a(prevn)
            ELSE
                PERFORM SYNTAX-ERROR
                EXIT PERFORM
            END-IF
        END-IF
        IF cur-type = TK-OP AND (cur-text = ":" OR cur-text = ";")
            PERFORM TK-NEXT
        ELSE
            PERFORM SYNTAX-ERROR
        END-IF
        MOVE 0 TO head tail
        PERFORM UNTIL cur-type = TK-EOF OR (cur-type = TK-OP AND cur-text = "}")
                OR (cur-type = TK-IDENT AND (cur-text = "case" OR cur-text = "default"
                    OR cur-text = "endswitch"))
            PERFORM PARSE-ONE-INTO-LIST
        END-PERFORM
        MOVE head TO n-b(prevn)
    END-PERFORM
    IF alt = 1
        IF cur-type = TK-IDENT PERFORM TK-NEXT END-IF
        PERFORM END-STMT
    ELSE
        MOVE "}" TO want PERFORM EXPECT
    END-IF.

PS-BREAK.
    IF kw = "break"
        MOVE S-BREAK TO new-kind
    ELSE
        MOVE S-CONTINUE TO new-kind
    END-IF
    PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    MOVE 1 TO n-v(me)
    PERFORM TK-NEXT
    IF cur-type = TK-INT
        MOVE FUNCTION NUMVAL(g-heap(cur-off:cur-len)) TO n-v(me)
        PERFORM TK-NEXT
    END-IF
    PERFORM END-STMT.

PS-RETURN.
    MOVE S-RETURN TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    PERFORM TK-NEXT
    IF cur-type NOT = TK-EOF AND cur-type NOT = TK-HTML
            AND NOT (cur-type = TK-OP AND cur-text = ";")
        CALL "ps_expr" USING 0 e1
        PERFORM TK-LOAD
        MOVE e1 TO n-a(me)
    END-IF
    PERFORM END-STMT.

PS-FUNCTION.
    *> "function name" or "function &name" is a declaration, else an expression
    MOVE g-pos TO save-pos
    PERFORM TK-NEXT
    IF cur-type = TK-OP AND cur-text = "&" PERFORM TK-NEXT END-IF
    PERFORM CHECK-KW-NAME
    IF cur-type = TK-IDENT AND gk-flag = 0
        MOVE save-pos TO g-pos
        PERFORM TK-LOAD
        CALL "ps_funcdecl" USING out-node
        PERFORM TK-LOAD
    ELSE
        MOVE save-pos TO g-pos
        PERFORM TK-LOAD
        PERFORM EXPR-STATEMENT
    END-IF.

PS-GLOBAL.
    MOVE S-GLOBAL TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    PERFORM TK-NEXT
    MOVE ";" TO want PERFORM EXPR-LIST
    MOVE head TO n-a(me).

PS-STATIC.
    IF tk-type(g-pos + 1) NOT = TK-VAR
        PERFORM EXPR-STATEMENT
        EXIT PARAGRAPH
    END-IF
    MOVE S-STATIC TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    PERFORM TK-NEXT
    MOVE 0 TO head tail
    PERFORM UNTIL cur-type NOT = TK-VAR
        MOVE N-ITEM TO new-kind PERFORM NEW-NODE MOVE new-idx TO st
        CALL "const_str" USING g-heap(cur-off:1) cur-len n-a(st)
        PERFORM TK-NEXT
        IF cur-type = TK-OP AND cur-text = "="
            PERFORM TK-NEXT
            CALL "ps_expr" USING 0 e1
            PERFORM TK-LOAD
            MOVE e1 TO n-b(st)
        END-IF
        IF head = 0 MOVE st TO head ELSE MOVE st TO n-next(tail) END-IF
        MOVE st TO tail
        IF cur-type = TK-OP AND cur-text = "," PERFORM TK-NEXT END-IF
    END-PERFORM
    MOVE head TO n-a(me)
    PERFORM END-STMT.

PS-UNSET.
    MOVE S-UNSET TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    PERFORM TK-NEXT
    MOVE "(" TO want PERFORM EXPECT
    MOVE ")" TO want PERFORM EXPR-LIST
    MOVE head TO n-a(me)
    PERFORM END-STMT.

PS-CONST.
    MOVE S-CONST TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    PERFORM TK-NEXT
    MOVE 0 TO head tail
    PERFORM UNTIL cur-type NOT = TK-IDENT
        PERFORM CHECK-KW-NAME
        IF gk-flag = 1
            *> a reserved word such as exit is not a constant name
            MOVE "identifier\" TO ug-exp
            CALL "tk_expect" USING g-pos cur-line ug-exp
            EXIT PARAGRAPH
        END-IF
        MOVE N-ITEM TO new-kind PERFORM NEW-NODE MOVE new-idx TO st
        CALL "const_str" USING g-heap(cur-off:1) cur-len n-a(st)
        PERFORM TK-NEXT
        MOVE "=" TO want PERFORM EXPECT
        CALL "ps_expr" USING 0 e1
        PERFORM TK-LOAD
        MOVE e1 TO n-b(st)
        IF head = 0 MOVE st TO head ELSE MOVE st TO n-next(tail) END-IF
        MOVE st TO tail
        IF cur-type = TK-OP AND cur-text = "," PERFORM TK-NEXT END-IF
    END-PERFORM
    MOVE head TO n-a(me)
    PERFORM END-STMT.

PS-TRY.
    *> try/catch/finally: n-a try block, n-b catch list (S-CASE: n-v type const,
    *> n-a variable const, n-b block), n-c finally block
    MOVE S-TRY TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    PERFORM TK-NEXT
    CALL "ps_stmt" USING e1
    PERFORM TK-LOAD
    MOVE e1 TO n-a(me)
    MOVE 0 TO prevn
    PERFORM UNTIL NOT (cur-type = TK-IDENT AND cur-text = "catch")
        PERFORM TK-NEXT
        MOVE "(" TO want PERFORM EXPECT
        MOVE S-CASE TO new-kind PERFORM NEW-NODE MOVE new-idx TO st
        IF prevn = 0 MOVE st TO n-b(me) ELSE MOVE st TO n-next(prevn) END-IF
        MOVE st TO prevn
        *> the caught types, stored as one "A|B" constant
        MOVE 0 TO tl
        MOVE SPACES TO catch-types
        PERFORM UNTIL cur-type = TK-EOF OR cur-type = TK-VAR
                OR (cur-type = TK-OP AND cur-text = ")")
            IF cur-type = TK-IDENT AND cur-len < 100 AND tl + cur-len < 250
                MOVE g-heap(cur-off:cur-len) TO catch-types(tl + 1:cur-len)
                ADD cur-len TO tl
                MOVE "|" TO catch-types(tl + 1:1)
                ADD 1 TO tl
            END-IF
            PERFORM TK-NEXT
        END-PERFORM
        IF tl > 0 SUBTRACT 1 FROM tl END-IF
        CALL "const_str" USING catch-types tl n-v(prevn)
        IF cur-type = TK-VAR
            CALL "const_str" USING g-heap(cur-off:1) cur-len n-a(prevn)
            PERFORM TK-NEXT
        END-IF
        MOVE ")" TO want PERFORM EXPECT
        CALL "ps_stmt" USING e1
        PERFORM TK-LOAD
        MOVE e1 TO n-b(prevn)
    END-PERFORM
    IF cur-type = TK-IDENT AND cur-text = "finally"
        PERFORM TK-NEXT
        CALL "ps_stmt" USING e1
        PERFORM TK-LOAD
        MOVE e1 TO n-c(me)
    END-IF.

PS-CLASS.
    *> class Name { static $p = expr; ... }: the class is registered when its
    *> header has been read (cls_add), so `new` can name it anywhere. A body with
    *> only static property declarations is CK-PLAIN (cg_classdecl declares them);
    *> anything else is CK-BAD: its declaration and its `new` are refused.
    *> S-CLASS: n-v = class index, n-b = first static property declaration
    *> (S-PROPDECL, linked by n-next).
    MOVE S-CLASS TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    MOVE me TO cnode
    MOVE 0 TO ck cnl cbad clsn prevn n-v(me) n-b(me)
    MOVE SPACES TO cname
    IF anonc = 1
        *> an anonymous class: a unique name, the next class number
        COMPUTE anum = g-nucls + 1
        STRING "class@anonymous#" DELIMITED BY SIZE anum DELIMITED BY SIZE
            INTO cname
        MOVE 22 TO cnl
    END-IF
    PERFORM UNTIL cur-type = TK-EOF OR (cur-type = TK-OP AND cur-text = "{")
        IF cur-type = TK-IDENT
            EVALUATE TRUE
                WHEN cur-text = "final" CONTINUE
                WHEN cur-text = "class" AND cnl = 0
                    PERFORM TK-NEXT
                    IF cur-type = TK-IDENT AND cur-len <= 48
                        MOVE cur-len TO cnl
                        MOVE g-heap(cur-off:cur-len) TO cname(1:cur-len)
                    ELSE
                        MOVE 1 TO ck
                    END-IF
                WHEN OTHER MOVE 1 TO ck
            END-EVALUATE
        END-IF
        PERFORM TK-NEXT
    END-PERFORM
    PERFORM TK-NEXT
    *> registered before the members: their properties belong to this class
    IF ck = 0
        CALL "cls_add" USING cname cnl CK-PLAIN clsn
    ELSE
        CALL "cls_add" USING cname cnl CK-BAD clsn
    END-IF
    MOVE clsn TO n-v(me)
    PERFORM UNTIL cur-type = TK-EOF OR (cur-type = TK-OP AND cur-text = "}")
        PERFORM PS-MEMBER
    END-PERFORM
    MOVE "}" TO want PERFORM EXPECT
    IF cbad = 1 AND clsn > 0
        MOVE CK-BAD TO uc-kind(clsn)
    END-IF.

*> one member of a class body: static $p = expr, [, $q ...]; is kept (PS-SPROP).
*> An instance property `[vis] $p [= literal], ...;` is declared in the class now
*> (PS-IPROP). Anything else in the body makes the class CK-BAD (cbad).
PS-MEMBER.
    MOVE 0 TO mstat
    MOVE 1 TO mvis
    PERFORM UNTIL cur-type NOT = TK-IDENT
        MOVE FUNCTION LOWER-CASE(cur-text) TO kw
        IF kw = "static" MOVE 1 TO mstat END-IF
        IF kw = "public" OR kw = "var" MOVE 1 TO mvis END-IF
        IF kw = "protected" MOVE 2 TO mvis END-IF
        IF kw = "private" MOVE 3 TO mvis END-IF
        IF kw NOT = "public" AND kw NOT = "private" AND kw NOT = "protected"
                AND kw NOT = "static" AND kw NOT = "var" AND kw NOT = "readonly"
            EXIT PERFORM
        END-IF
        PERFORM TK-NEXT
    END-PERFORM
    IF cur-type = TK-VAR
        PERFORM UNTIL cur-type NOT = TK-VAR
            IF mstat = 0
                PERFORM PS-IPROP
            ELSE
                PERFORM PS-SPROP
            END-IF
            IF cur-type = TK-OP AND cur-text = ","
                PERFORM TK-NEXT
            ELSE
                EXIT PERFORM
            END-IF
        END-PERFORM
        PERFORM END-STMT
    ELSE
        IF cur-type = TK-IDENT AND FUNCTION LOWER-CASE(cur-text) = "function"
            PERFORM PS-METHOD
        ELSE
            *> constants, traits: not supported; skip the member
            MOVE 1 TO cbad
            PERFORM SKIP-MEMBER
        END-IF
    END-IF.

*> a method (cursor at "function", modifiers read). Static, by-reference
*> return and abstract methods are not supported: the class is CK-BAD.
*> Otherwise the method is a function with fn-flags 8 (not a function name)
*> whose first parameter is $this: vm_method passes the object there.
PS-METHOD.
    IF mstat = 1 OR clsn = 0 OR g-nfunc >= 2999 OR cur-len > 48
        MOVE 1 TO cbad
        PERFORM SKIP-MEMBER
    ELSE
        PERFORM TK-NEXT
        IF cur-type NOT = TK-IDENT OR cur-len = 0
            MOVE 1 TO cbad
            PERFORM SKIP-MEMBER
        ELSE
            PERFORM PS-METHOD-BODY
        END-IF
    END-IF.

PS-METHOD-BODY.
    MOVE SPACES TO mlname
    MOVE FUNCTION LOWER-CASE(g-heap(cur-off:cur-len)) TO mlname(1:cur-len)
    ADD 1 TO g-nfunc
    MOVE g-nfunc TO mfx
    INITIALIZE g-func(mfx)
    MOVE 8 TO fn-flags(mfx)
    MOVE cur-line TO fn-line(mfx)
    MOVE g-heap(cur-off:cur-len) TO fn-orig(mfx)
    MOVE S-FUNC TO new-kind PERFORM NEW-NODE MOVE new-idx TO mnode
    MOVE mnode TO fn-node(mfx)
    PERFORM TK-NEXT
    MOVE 0 TO mhead
    CALL "ps_params" USING mfx mhead
    PERFORM TK-LOAD
    *> $this comes first: the caller passes the object below the arguments
    MOVE N-ITEM TO new-kind PERFORM NEW-NODE MOVE new-idx TO mthis
    CALL "const_str" USING this-s 4 n-a(mthis)
    MOVE mhead TO n-next(mthis)
    MOVE mthis TO mhead
    ADD 1 TO fn-nparams(mfx)
    ADD 1 TO fn-nreq(mfx)
    MOVE mhead TO n-a(mnode)
    CALL "ps_rettype" USING mfx 0
    PERFORM TK-LOAD
    MOVE 0 TO mbody
    IF cur-type = TK-OP AND cur-text = ";"
        MOVE 1 TO cbad
        PERFORM TK-NEXT
    ELSE
        CALL "ps_stmt" USING mbody
        PERFORM TK-LOAD
        MOVE mbody TO n-b(mnode)
        CALL "meth_add" USING clsn mlname mfx mok
        IF mok = 0 MOVE 1 TO cbad END-IF
    END-IF.

*> one static property declaration at a TK-VAR: a node linked into the class
PS-SPROP.
    MOVE S-PROPDECL TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
    CALL "const_str" USING g-heap(cur-off:1) cur-len n-a(item)
    MOVE mstat TO n-v(item)
    PERFORM TK-NEXT
    IF cur-type = TK-OP AND cur-text = "="
        PERFORM TK-NEXT
        CALL "ps_expr" USING 0 e1
        PERFORM TK-LOAD
        MOVE e1 TO n-b(item)
    END-IF
    IF prevn = 0
        MOVE item TO n-b(cnode)
    ELSE
        MOVE item TO n-next(prevn)
    END-IF
    MOVE item TO prevn.

*> one instance property at a TK-VAR, with visibility mvis: prop_add takes the
*> literal default (0: none) and refuses a duplicate or a non-literal default
PS-IPROP.
    MOVE cur-off TO pnh
    MOVE cur-len TO pnl
    PERFORM TK-NEXT
    MOVE 0 TO e1
    IF cur-type = TK-OP AND cur-text = "="
        PERFORM TK-NEXT
        CALL "ps_expr" USING 0 e1
        PERFORM TK-LOAD
    END-IF
    IF clsn = 0
        MOVE 1 TO cbad
    ELSE
        CALL "prop_add" USING clsn pnh pnl mvis e1 pok
        IF pok = 0 MOVE 1 TO cbad END-IF
    END-IF.

SKIP-MEMBER.
    MOVE 0 TO depth
    PERFORM UNTIL cur-type = TK-EOF
        IF cur-type = TK-OP AND cur-text = "{" ADD 1 TO depth END-IF
        IF cur-type = TK-OP AND cur-text = "}"
            IF depth = 0 EXIT PERFORM END-IF
            SUBTRACT 1 FROM depth
            IF depth = 0
                PERFORM TK-NEXT
                EXIT PERFORM
            END-IF
        END-IF
        IF cur-type = TK-OP AND cur-text = ";" AND depth = 0
            PERFORM TK-NEXT
            EXIT PERFORM
        END-IF
        PERFORM TK-NEXT
    END-PERFORM.

PS-SKIP-TO-SEMI.
    PERFORM UNTIL cur-type = TK-EOF OR (cur-type = TK-OP AND (cur-text = ";" OR cur-text = "{"))
        PERFORM TK-NEXT
    END-PERFORM
    IF cur-type = TK-OP AND cur-text = ";" PERFORM TK-NEXT END-IF.

*> a use declaration is skipped to its semicolon. The items of a group
*> (use A\{B, C};) are checked as PHP's grammar checks them: a name first
*> (function or const are allowed there unless the use already says which),
*> then a comma, and after a comma only a name or the closing brace.
PS-SKIP-USE.
    PERFORM TK-NEXT
    MOVE 0 TO ug-pfx
    IF cur-type = TK-IDENT AND (cur-text = "function" OR cur-text = "const")
        MOVE 1 TO ug-pfx
    END-IF
    MOVE 0 TO depth ug-st ug-prev
    PERFORM UNTIL cur-type = TK-EOF OR g-halt NOT = 0
        IF cur-type = TK-OP AND cur-text = ";" AND depth = 0
            EXIT PERFORM
        END-IF
        IF depth = 0
            IF cur-type = TK-OP AND cur-text = "{" AND ug-prev = 1
                MOVE 1 TO depth
                MOVE 0 TO ug-st
            END-IF
        ELSE
            PERFORM USE-GROUP-ITEM
        END-IF
        MOVE 0 TO ug-prev
        IF cur-type = TK-OP AND cur-text = "\" MOVE 1 TO ug-prev END-IF
        PERFORM TK-NEXT
    END-PERFORM
    IF cur-type = TK-OP AND cur-text = ";" PERFORM TK-NEXT END-IF.

*> the current token, inside a group: st 0 first item, 1 after an item, 2 after a comma
USE-GROUP-ITEM.
    EVALUATE TRUE
        WHEN cur-type = TK-OP AND cur-text = "}"
            IF ug-st = 0
                PERFORM USE-EXPECT-NAME
            ELSE
                MOVE 0 TO depth
            END-IF
        WHEN cur-type = TK-OP AND cur-text = ","
            EVALUATE ug-st
                WHEN 0 PERFORM USE-EXPECT-NAME
                WHEN 2
                    MOVE """}""\" TO ug-exp
                    CALL "tk_expect" USING g-pos cur-line ug-exp
                WHEN OTHER MOVE 2 TO ug-st
            END-EVALUATE
        WHEN cur-type = TK-IDENT
            IF ug-st = 0 AND ug-pfx = 0
                    AND (cur-text = "function" OR cur-text = "const")
                CONTINUE
            ELSE
                MOVE 1 TO ug-st
            END-IF
        WHEN OTHER CONTINUE
    END-EVALUATE.

USE-EXPECT-NAME.
    IF ug-pfx = 1
        MOVE "identifier or namespaced name\" TO ug-exp
    ELSE
        MOVE "identifier or namespaced name or ""function"" or ""const""\" TO ug-exp
    END-IF
    CALL "tk_expect" USING g-pos cur-line ug-exp.

PS-DECLARE.
    PERFORM TK-NEXT
    PERFORM UNTIL cur-type = TK-EOF OR (cur-type = TK-OP AND cur-text = ")")
        PERFORM TK-NEXT
    END-PERFORM
    PERFORM TK-NEXT
    IF cur-type = TK-OP AND cur-text = ";" PERFORM TK-NEXT END-IF.

PS-GOTO.
    MOVE S-GOTO TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    PERFORM TK-NEXT
    MOVE 0 TO gk-flag
    IF cur-type = TK-IDENT AND cur-len <= 20
        MOVE SPACES TO gk-kw
        MOVE FUNCTION LOWER-CASE(g-heap(cur-off:cur-len)) TO gk-kw
        CALL "tk_is_kw" USING gk-kw gk-flag
    END-IF
    IF cur-type NOT = TK-IDENT OR gk-flag = 1
        *> a reserved word such as die is not a label name
        MOVE "identifier\" TO ug-exp
        CALL "tk_expect" USING g-pos cur-line ug-exp
        EXIT PARAGRAPH
    END-IF
    CALL "const_str" USING g-heap(cur-off:1) cur-len n-v(me)
    PERFORM TK-NEXT
    PERFORM END-STMT.

*> gk-flag = 1 if the current token is an identifier spelled as a reserved word
CHECK-KW-NAME.
    MOVE 0 TO gk-flag
    IF cur-type = TK-IDENT AND cur-len > 0 AND cur-len <= 20
        MOVE SPACES TO gk-kw
        MOVE FUNCTION LOWER-CASE(g-heap(cur-off:cur-len)) TO gk-kw
        CALL "tk_is_kw" USING gk-kw gk-flag
    END-IF.

COPY "tkp.cpy".
END PROGRAM ps_stmt.
