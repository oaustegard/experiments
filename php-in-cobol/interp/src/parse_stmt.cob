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
01 save-pos BINARY-LONG.
01 cnode   BINARY-LONG.
01 cbad    BINARY-LONG.
01 mstat   BINARY-LONG.
01 item    BINARY-LONG.
01 cidx  BINARY-LONG.
01 tl    BINARY-LONG.
01 catch-types PIC X(256).
01 ck      BINARY-LONG.
01 cnl     BINARY-LONG.
01 clsn    BINARY-LONG.
01 cname   PIC X(48).
LINKAGE SECTION.
01 out-node BINARY-LONG.
PROCEDURE DIVISION USING out-node.
    MOVE 0 TO out-node
    PERFORM TK-LOAD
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
        WHEN "namespace" WHEN "use" PERFORM PS-SKIP-TO-SEMI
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
    IF cur-type = TK-IDENT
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
    PERFORM UNTIL cur-type = TK-EOF OR (cur-type = TK-OP AND cur-text = "}")
        PERFORM PS-MEMBER
    END-PERFORM
    MOVE "}" TO want PERFORM EXPECT
    IF ck = 0 AND cbad = 0
        CALL "cls_add" USING cname cnl CK-PLAIN clsn
    ELSE
        CALL "cls_add" USING cname cnl CK-BAD clsn
    END-IF
    MOVE clsn TO n-v(me).

*> one member of a class body: static $p = expr, [, $q ...]; is kept.
*> Anything else in the body makes the class CK-BAD (cbad).
PS-MEMBER.
    MOVE 0 TO mstat
    PERFORM UNTIL cur-type NOT = TK-IDENT
        MOVE FUNCTION LOWER-CASE(cur-text) TO kw
        IF kw = "static" MOVE 1 TO mstat END-IF
        IF kw NOT = "public" AND kw NOT = "private" AND kw NOT = "protected"
                AND kw NOT = "static" AND kw NOT = "var" AND kw NOT = "readonly"
            EXIT PERFORM
        END-IF
        PERFORM TK-NEXT
    END-PERFORM
    IF cur-type = TK-VAR
        IF mstat = 0 MOVE 1 TO cbad END-IF
        PERFORM UNTIL cur-type NOT = TK-VAR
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
            MOVE item TO prevn
            IF cur-type = TK-OP AND cur-text = ","
                PERFORM TK-NEXT
            ELSE
                EXIT PERFORM
            END-IF
        END-PERFORM
        PERFORM END-STMT
    ELSE
        *> methods, constants, traits: not supported; skip the member
        MOVE 1 TO cbad
        PERFORM SKIP-MEMBER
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
    CALL "const_str" USING g-heap(cur-off:1) cur-len n-v(me)
    PERFORM TK-NEXT
    PERFORM END-STMT.

COPY "tkp.cpy".
END PROGRAM ps_stmt.
