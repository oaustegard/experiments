>>SOURCE FORMAT IS FREE
*> Expression parser (precedence climbing).
*> ps_expr USING min-bp node: operators with left binding power < min-bp are
*> left for the caller.
*> bp: or 1, xor 2, and 3, ?: 6, ?? 7(right), || 8, && 9, | 10, ^ 11, & 12,
*> equality 13, relational 14, . 15, shift 16, + - 17, * / % 18,
*> instanceof 19, ** 22(right). Assignment is handled whenever the left side
*> is assignable.
IDENTIFICATION DIVISION.
PROGRAM-ID. ps_expr IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "tk.cpy".
01 lhs    BINARY-LONG.
01 rhs    BINARY-LONG.
01 e3     BINARY-LONG.
01 me     BINARY-LONG.
01 lbp    BINARY-LONG.
01 nbp    BINARY-LONG.
01 opc    BINARY-LONG.
01 kind   BINARY-LONG.
01 bop    BINARY-LONG.
01 assignable BINARY-LONG.
01 sp-it   BINARY-LONG.
01 li-it   BINARY-LONG.
01 ch-it   BINARY-LONG.
LINKAGE SECTION.
01 min-bp  BINARY-LONG.
01 out-node BINARY-LONG.
PROCEDURE DIVISION USING min-bp out-node.
    CALL "ps_unary" USING lhs
    PERFORM FOREVER
        PERFORM TK-LOAD
        IF cur-type NOT = TK-OP AND cur-type NOT = TK-IDENT
            EXIT PERFORM
        END-IF
        IF g-halt NOT = 0 EXIT PERFORM END-IF
        MOVE 0 TO assignable
        IF lhs NOT = 0
            MOVE n-kind(lhs) TO kind
            IF kind = N-VAR OR kind = N-VARVAR OR kind = N-DIM OR kind = N-PROP
                    OR kind = N-SPROP OR kind = N-LIST OR kind = N-ARRAY
                MOVE 1 TO assignable
            END-IF
        END-IF
        *> PHP refuses, at compile time, to assign to the result of a call
        IF lhs NOT = 0 AND cur-type = TK-OP AND cur-text = "="
                AND n-kind(lhs) = N-CALL
            MOVE cur-line TO g-line
            CALL "rt_fatal_msg" USING "Can't use function return value in write context\"
            EXIT PERFORM
        END-IF
        IF assignable = 1 AND cur-type = TK-OP
            MOVE -1 TO bop
            EVALUATE cur-text
                WHEN "="
                    CALL "ns_write_chk" USING lhs cur-line
                    IF g-halt = 0 PERFORM DO-ASSIGN END-IF
                    EXIT PERFORM CYCLE
                WHEN "+="  MOVE B-ADD TO bop
                WHEN "-="  MOVE B-SUB TO bop
                WHEN "*="  MOVE B-MUL TO bop
                WHEN "/="  MOVE B-DIV TO bop
                WHEN "%="  MOVE B-MOD TO bop
                WHEN ".="  MOVE B-CONCAT TO bop
                WHEN "&="  MOVE B-BAND TO bop
                WHEN "|="  MOVE B-BOR TO bop
                WHEN "^="  MOVE B-BXOR TO bop
                WHEN "<<=" MOVE B-SHL TO bop
                WHEN ">>=" MOVE B-SHR TO bop
                WHEN "**=" MOVE B-POW TO bop
                WHEN "??=" MOVE 0 TO bop
            END-EVALUATE
            IF bop >= 0
                CALL "ns_write_chk" USING lhs cur-line
                IF g-halt NOT = 0 EXIT PERFORM END-IF
                MOVE N-COMPOUND TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
                MOVE bop TO n-v(me)
                MOVE lhs TO n-a(me)
                PERFORM TK-NEXT
                MOVE 4 TO nbp
                CALL "ps_expr" USING nbp rhs
                MOVE rhs TO n-b(me)
                MOVE me TO lhs
                EXIT PERFORM CYCLE
            END-IF
        END-IF
        IF cur-type = TK-OP AND cur-text = "?"
            IF min-bp > 6 EXIT PERFORM END-IF
            PERFORM DO-TERNARY
            EXIT PERFORM CYCLE
        END-IF
        PERFORM FIND-BINOP
        IF lbp = 0 OR lbp < min-bp EXIT PERFORM END-IF
        PERFORM TK-NEXT
        IF opc = B-POW OR kind = N-COALESCE
            MOVE lbp TO nbp
        ELSE
            COMPUTE nbp = lbp + 1
        END-IF
        IF kind = N-INSTANCEOF
            CALL "ps_unary" USING rhs
        ELSE
            CALL "ps_expr" USING nbp rhs
        END-IF
        MOVE kind TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
        MOVE opc TO n-v(me)
        MOVE lhs TO n-a(me)
        MOVE rhs TO n-b(me)
        MOVE me TO lhs
    END-PERFORM
    MOVE lhs TO out-node
    GOBACK.

FIND-BINOP.
    MOVE 0 TO lbp opc
    MOVE N-BIN TO kind
    IF cur-type = TK-IDENT
        EVALUATE cur-text
            WHEN "or" MOVE 1 TO lbp MOVE N-OR TO kind
            WHEN "xor" MOVE 2 TO lbp MOVE N-LOGXOR TO kind
            WHEN "and" MOVE 3 TO lbp MOVE N-AND TO kind
            WHEN "instanceof" MOVE 19 TO lbp MOVE N-INSTANCEOF TO kind
        END-EVALUATE
        EXIT PARAGRAPH
    END-IF
    EVALUATE cur-text
        WHEN "??" MOVE 7 TO lbp MOVE N-COALESCE TO kind
        WHEN "||" MOVE 8 TO lbp MOVE N-OR TO kind
        WHEN "&&" MOVE 9 TO lbp MOVE N-AND TO kind
        WHEN "|" MOVE 10 TO lbp MOVE B-BOR TO opc
        WHEN "^" MOVE 11 TO lbp MOVE B-BXOR TO opc
        WHEN "&" MOVE 12 TO lbp MOVE B-BAND TO opc
        WHEN "==" MOVE 13 TO lbp MOVE B-EQ TO opc
        WHEN "!=" WHEN "<>" MOVE 13 TO lbp MOVE B-NE TO opc
        WHEN "===" MOVE 13 TO lbp MOVE B-IDENT TO opc
        WHEN "!==" MOVE 13 TO lbp MOVE B-NIDENT TO opc
        WHEN "<=>" MOVE 13 TO lbp MOVE B-CMP TO opc
        WHEN "<" MOVE 14 TO lbp MOVE B-LT TO opc
        WHEN "<=" MOVE 14 TO lbp MOVE B-LE TO opc
        WHEN ">" MOVE 14 TO lbp MOVE B-GT TO opc
        WHEN ">=" MOVE 14 TO lbp MOVE B-GE TO opc
        WHEN "." MOVE 15 TO lbp MOVE B-CONCAT TO opc
        WHEN "<<" MOVE 16 TO lbp MOVE B-SHL TO opc
        WHEN ">>" MOVE 16 TO lbp MOVE B-SHR TO opc
        WHEN "+" MOVE 17 TO lbp MOVE B-ADD TO opc
        WHEN "-" MOVE 17 TO lbp MOVE B-SUB TO opc
        WHEN "*" MOVE 18 TO lbp MOVE B-MUL TO opc
        WHEN "/" MOVE 18 TO lbp MOVE B-DIV TO opc
        WHEN "%" MOVE 18 TO lbp MOVE B-MOD TO opc
        WHEN "**" MOVE 22 TO lbp MOVE B-POW TO opc
    END-EVALUATE.

DO-ASSIGN.
    PERFORM TK-NEXT
    IF n-kind(lhs) = N-ARRAY
        MOVE N-LIST TO n-kind(lhs)
        *> a spread item in a destructuring target is not supported
        MOVE n-a(lhs) TO sp-it
        PERFORM UNTIL sp-it = 0 OR g-halt NOT = 0
            IF n-v(sp-it) = 2
                MOVE n-line(lhs) TO g-line
                CALL "rt_fatal_msg" USING "Spread operator is not supported in assignments\"
            END-IF
            MOVE n-next(sp-it) TO sp-it
        END-PERFORM
        IF g-halt NOT = 0
            EXIT PARAGRAPH
        END-IF
    END-IF
    IF cur-type = TK-OP AND cur-text = "&"
        PERFORM TK-NEXT
        MOVE N-ASSIGNREF TO new-kind
    ELSE
        MOVE N-ASSIGN TO new-kind
    END-IF
    PERFORM NEW-NODE MOVE new-idx TO me
    MOVE lhs TO n-a(me)
    MOVE 4 TO nbp
    CALL "ps_expr" USING nbp rhs
    MOVE rhs TO n-b(me)
    *> PHP refuses a by-reference destructuring item when the source is a
    *> nullsafe chain ([&$y] = $a?->b), at compile time
    IF new-kind = N-ASSIGN AND n-kind(lhs) = N-LIST
        MOVE n-a(lhs) TO li-it
        PERFORM UNTIL li-it = 0
            IF n-v(li-it) = 1
                MOVE rhs TO ch-it
                PERFORM UNTIL ch-it = 0
                    IF n-kind(ch-it) = N-PROP AND n-ns(ch-it) = 1
                        MOVE cur-line TO g-line
                        CALL "rt_fatal_msg" USING "Cannot take reference of a nullsafe chain\"
                        EXIT PERFORM
                    END-IF
                    IF n-kind(ch-it) = N-PROP OR n-kind(ch-it) = N-DIM
                        MOVE n-a(ch-it) TO ch-it
                    ELSE
                        MOVE 0 TO ch-it
                    END-IF
                END-PERFORM
                IF g-halt NOT = 0
                    GOBACK
                END-IF
            END-IF
            MOVE n-next(li-it) TO li-it
        END-PERFORM
    END-IF
    MOVE me TO lhs.

DO-TERNARY.
    MOVE N-TERNARY TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE lhs TO n-a(me)
    PERFORM TK-NEXT
    *> PHP rejects an unparenthesized ternary directly under another one
    IF lhs NOT = 0 AND n-kind(lhs) = N-TERNARY AND n-v(lhs) = 0
        PERFORM CHECK-TERNARY-NEST
        IF g-halt NOT = 0 GOBACK END-IF
    END-IF
    IF NOT (cur-type = TK-OP AND cur-text = ":")
        MOVE 0 TO nbp
        CALL "ps_expr" USING nbp rhs
        MOVE rhs TO n-b(me)
        PERFORM TK-LOAD
    END-IF
    MOVE ":" TO want PERFORM EXPECT
    MOVE 7 TO nbp
    CALL "ps_expr" USING nbp rhs
    MOVE rhs TO n-c(me)
    MOVE me TO lhs.

*> lhs is an unparenthesized ternary and the current token is the "?" of a
*> new ternary (already consumed): the short form is "?" followed by ":"
CHECK-TERNARY-NEST.
    MOVE cur-line TO g-line
    IF cur-type = TK-OP AND cur-text = ":"
        IF n-b(lhs) NOT = 0
            CALL "rt_fatal_msg" USING "Unparenthesized `a ? b : c ?: d` is not supported. Use either `(a ? b : c) ?: d` or `a ? b : (c ?: d)`\"
        END-IF
    ELSE
        IF n-b(lhs) = 0
            CALL "rt_fatal_msg" USING "Unparenthesized `a ?: b ? c : d` is not supported. Use either `(a ?: b) ? c : d` or `a ?: (b ? c : d)`\"
        ELSE
            CALL "rt_fatal_msg" USING "Unparenthesized `a ? b : c ? d : e` is not supported. Use either `(a ? b : c) ? d : e` or `a ? b : (c ? d : e)`\"
        END-IF
    END-IF.

COPY "tkp.cpy".
END PROGRAM ps_expr.

*> ---------------------------------------------------------------------------
*> prefix operators, primary expressions and postfix operators
IDENTIFICATION DIVISION.
PROGRAM-ID. ps_unary IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "tk.cpy".
01 me     BINARY-LONG.
01 a      BINARY-LONG.
01 bp     BINARY-LONG.
01 kw     PIC X(40).
01 ty     BINARY-LONG.
01 kidx   BINARY-LONG.
01 nidx   BINARY-LONG.
01 args   BINARY-LONG.
01 nargs  BINARY-LONG.
01 st     BINARY-LONG.
01 head   BINARY-LONG.
01 tail   BINARY-LONG.
01 item   BINARY-LONG.
01 lc     PIC X(64).
01 lcn    BINARY-LONG.
01 nsw    BINARY-LONG.
LINKAGE SECTION.
01 out-node BINARY-LONG.
PROCEDURE DIVISION USING out-node.
    MOVE 0 TO out-node me
    PERFORM TK-LOAD
    IF cur-type = TK-OP
        EVALUATE cur-text
            WHEN "!" MOVE U-NOT TO ty MOVE 19 TO bp PERFORM DO-UNARY GOBACK
            WHEN "-" MOVE U-NEG TO ty MOVE 20 TO bp PERFORM DO-UNARY GOBACK
            WHEN "+" MOVE U-PLUS TO ty MOVE 20 TO bp PERFORM DO-UNARY GOBACK
            WHEN "~" MOVE U-BNOT TO ty MOVE 20 TO bp PERFORM DO-UNARY GOBACK
            WHEN "++" MOVE N-PREINC TO new-kind PERFORM DO-PREINC GOBACK
            WHEN "--" MOVE N-PREDEC TO new-kind PERFORM DO-PREINC GOBACK
            WHEN "@"
                MOVE N-SILENCE TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
                PERFORM TK-NEXT
                MOVE 20 TO bp
                CALL "ps_expr" USING bp a
                MOVE a TO n-a(me)
                MOVE me TO out-node
                GOBACK
            WHEN "&"
                MOVE N-REF TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
                PERFORM TK-NEXT
                CALL "ps_unary" USING a
                MOVE a TO n-a(me)
                MOVE me TO out-node
                GOBACK
        END-EVALUATE
    END-IF
    IF cur-type = TK-CAST
        MOVE N-CAST TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
        EVALUATE g-heap(cur-off:cur-len)
            WHEN "int" MOVE T-INT TO n-v(me)
            WHEN "bool" MOVE T-TRUE TO n-v(me)
            WHEN "float" MOVE T-FLOAT TO n-v(me)
            WHEN "string" MOVE T-STRING TO n-v(me)
            WHEN "array" MOVE T-ARRAY TO n-v(me)
            WHEN "object" MOVE T-OBJECT TO n-v(me)
            WHEN OTHER MOVE T-NULL TO n-v(me)
        END-EVALUATE
        PERFORM TK-NEXT
        MOVE 20 TO bp
        CALL "ps_expr" USING bp a
        MOVE a TO n-a(me)
        MOVE me TO out-node
        GOBACK
    END-IF
    IF cur-type = TK-IDENT
        MOVE cur-text TO kw
        EVALUATE kw
            WHEN "print"
                MOVE N-PRINT TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
                PERFORM TK-NEXT
                MOVE 4 TO bp
                CALL "ps_expr" USING bp a
                MOVE a TO n-a(me)
                MOVE me TO out-node
                GOBACK
            WHEN "include" WHEN "include_once" WHEN "require" WHEN "require_once"
                MOVE N-INCLUDE TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
                PERFORM TK-NEXT
                MOVE 4 TO bp
                CALL "ps_expr" USING bp a
                MOVE a TO n-a(me)
                MOVE me TO out-node
                GOBACK
            WHEN "throw"
                MOVE S-THROW TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
                PERFORM TK-NEXT
                MOVE 0 TO bp
                CALL "ps_expr" USING bp a
                MOVE a TO n-a(me)
                MOVE me TO out-node
                GOBACK
            WHEN "clone"
                MOVE N-CLONE TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
                PERFORM TK-NEXT
                MOVE 21 TO bp
                CALL "ps_expr" USING bp a
                MOVE a TO n-a(me)
                MOVE me TO out-node
                GOBACK
        END-EVALUATE
    END-IF
    CALL "ps_primary" USING me
    PERFORM POSTFIX
    MOVE me TO out-node
    GOBACK.

DO-UNARY.
    MOVE N-UN TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE ty TO n-v(me)
    PERFORM TK-NEXT
    CALL "ps_expr" USING bp a
    MOVE a TO n-a(me)
    MOVE me TO out-node.

DO-PREINC.
    PERFORM NEW-NODE MOVE new-idx TO me
    PERFORM TK-NEXT
    CALL "ps_unary" USING a
    CALL "ns_write_chk" USING a cur-line
    MOVE a TO n-a(me)
    MOVE me TO out-node.

POSTFIX.
    PERFORM FOREVER
        PERFORM TK-LOAD
        IF cur-type NOT = TK-OP OR g-halt NOT = 0 EXIT PERFORM END-IF
        EVALUATE cur-text
            WHEN "["
                MOVE N-DIM TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
                MOVE me TO n-a(item)
                PERFORM TK-NEXT
                IF cur-type = TK-OP AND cur-text = "]"
                    MOVE 0 TO n-b(item)
                ELSE
                    MOVE 0 TO bp
                    CALL "ps_expr" USING bp a
                    MOVE a TO n-b(item)
                    PERFORM TK-LOAD
                END-IF
                MOVE "]" TO want PERFORM EXPECT
                MOVE item TO me
            WHEN "{"
                EXIT PERFORM
            WHEN "->" WHEN "?->"
                PERFORM DO-ARROW
            WHEN "::"
                PERFORM DO-DOUBLE-COLON
            WHEN "("
                MOVE N-CALL TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
                MOVE me TO n-a(item)
                CALL "ps_args" USING args nargs
                MOVE args TO n-b(item)
                MOVE nargs TO n-c(item)
                MOVE item TO me
            WHEN "++"
                CALL "ns_write_chk" USING me cur-line
                IF g-halt NOT = 0 EXIT PERFORM END-IF
                MOVE N-POSTINC TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
                MOVE me TO n-a(item)
                PERFORM TK-NEXT
                MOVE item TO me
            WHEN "--"
                CALL "ns_write_chk" USING me cur-line
                IF g-halt NOT = 0 EXIT PERFORM END-IF
                MOVE N-POSTDEC TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
                MOVE me TO n-a(item)
                PERFORM TK-NEXT
                MOVE item TO me
            WHEN OTHER
                EXIT PERFORM
        END-EVALUATE
    END-PERFORM.

*> $obj->name, $obj->name(...), $obj->{expr}
DO-ARROW.
    MOVE N-PROP TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
    MOVE me TO n-a(item)
    IF cur-text = "?->"
        MOVE 1 TO n-ns(item)
    END-IF
    PERFORM TK-NEXT
    IF cur-type = TK-IDENT
        CALL "const_str" USING g-heap(cur-off:1) cur-len n-v(item)
        PERFORM TK-NEXT
    ELSE
        IF cur-type = TK-VAR
            CALL "ps_primary" USING a
            MOVE a TO n-b(item)
        ELSE
            IF cur-type = TK-OP AND cur-text = "$"
                *> $obj->${expr}: the $ is a token of its own, and the name is the
                *> value of the variable named by expr (a variable variable)
                PERFORM TK-NEXT
                IF cur-type = TK-VAR
                    *> $obj->$$n is $obj->${$n}
                    CALL "ps_primary" USING a
                    PERFORM TK-LOAD
                ELSE
                    MOVE "{" TO want PERFORM EXPECT
                    MOVE 0 TO bp
                    CALL "ps_expr" USING bp a
                    PERFORM TK-LOAD
                    MOVE "}" TO want PERFORM EXPECT
                END-IF
                MOVE N-VARVAR TO new-kind PERFORM NEW-NODE
                MOVE a TO n-a(new-idx)
                MOVE new-idx TO a
            ELSE
                *> $obj->{expr}
                MOVE "{" TO want PERFORM EXPECT
                MOVE 0 TO bp
                CALL "ps_expr" USING bp a
                PERFORM TK-LOAD
                MOVE "}" TO want PERFORM EXPECT
            END-IF
            MOVE a TO n-b(item)
        END-IF
    END-IF
    PERFORM TK-LOAD
    IF cur-type = TK-OP AND cur-text = "("
        MOVE N-METHOD TO n-kind(item)
        CALL "ps_args" USING args nargs
        IF nargs = -1
            *> $a?->f(...) and $a?->b->f(...): a nullsafe link anywhere in the chain
            MOVE 0 TO nsw
            IF n-ns(item) = 1
                MOVE 1 TO nsw
            END-IF
            MOVE n-a(item) TO a
            PERFORM UNTIL a = 0 OR nsw = 1
                IF (n-kind(a) = N-PROP OR n-kind(a) = N-METHOD) AND n-ns(a) = 1
                    MOVE 1 TO nsw
                END-IF
                IF n-kind(a) = N-PROP OR n-kind(a) = N-METHOD OR n-kind(a) = N-DIM
                    MOVE n-a(a) TO a
                ELSE
                    MOVE 0 TO a
                END-IF
            END-PERFORM
            IF nsw = 1
                MOVE cur-line TO g-line
                CALL "rt_fatal_msg" USING "Cannot combine nullsafe operator with Closure creation\"
            END-IF
        END-IF
        MOVE args TO n-c(item)
        MOVE nargs TO n-d(item)
    END-IF
    MOVE item TO me.

DO-DOUBLE-COLON.
    MOVE N-CLASSCONST TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
    MOVE me TO n-a(item)
    PERFORM TK-NEXT
    IF cur-type = TK-VAR
        MOVE N-SPROP TO n-kind(item)
        CALL "const_str" USING g-heap(cur-off:1) cur-len n-v(item)
        PERFORM TK-NEXT
    ELSE
        IF cur-type = TK-OP AND cur-text = "$"
            *> C::${expr}: the static property name is computed (n-b)
            MOVE N-SPROP TO n-kind(item)
            PERFORM TK-NEXT
            IF cur-type = TK-VAR
                *> C::$$n is C::${$n}: the name is the value of $n
                CALL "ps_primary" USING a
                MOVE a TO n-b(item)
                PERFORM TK-LOAD
            ELSE
                MOVE "{" TO want PERFORM EXPECT
                MOVE 0 TO bp
                CALL "ps_expr" USING bp a
                MOVE a TO n-b(item)
                PERFORM TK-LOAD
                MOVE "}" TO want PERFORM EXPECT
            END-IF
        ELSE
            IF cur-type = TK-IDENT
                CALL "const_str" USING g-heap(cur-off:1) cur-len n-v(item)
                PERFORM TK-NEXT
            ELSE
                IF cur-type = TK-OP AND cur-text = "{"
                    *> C::{expr} and C::{expr}(): the member name is computed (n-b);
                    *> a constant becomes N-CLASSCONST with n-b, a call N-SCALL with n-b
                    PERFORM TK-NEXT
                    MOVE 0 TO bp
                    CALL "ps_expr" USING bp a
                    MOVE a TO n-b(item)
                    PERFORM TK-LOAD
                    MOVE "}" TO want PERFORM EXPECT
                END-IF
            END-IF
        END-IF
    END-IF
    IF cur-type = TK-OP AND cur-text = "("
        IF n-kind(item) = N-SPROP AND n-b(item) = 0
            MOVE N-VAR TO new-kind PERFORM NEW-NODE
            MOVE n-v(item) TO n-v(new-idx)
            MOVE new-idx TO n-b(item)
        END-IF
        MOVE N-SCALL TO n-kind(item)
        CALL "ps_args" USING args nargs
        MOVE args TO n-c(item)
        MOVE nargs TO n-d(item)
    END-IF
    MOVE item TO me.

COPY "tkp.cpy".
END PROGRAM ps_unary.

*> ---------------------------------------------------------------------------
IDENTIFICATION DIVISION.
PROGRAM-ID. ps_primary IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "tk.cpy".
01 me     BINARY-LONG.
01 a      BINARY-LONG.
01 bp     BINARY-LONG.
01 kw     PIC X(40).
01 ty     BINARY-LONG.
01 kidx   BINARY-LONG.
01 args   BINARY-LONG.
01 nargs  BINARY-LONG.
01 anoncls BINARY-LONG.
01 st     BINARY-LONG.
01 head   BINARY-LONG.
01 tail   BINARY-LONG.
01 item   BINARY-LONG.
01 prevn  BINARY-LONG.
01 close-w PIC X(2).
01 hasempty BINARY-LONG.
01 haskey   BINARY-LONG.
01 name-off BINARY-LONG.
01 name-len BINARY-LONG.
01 name-fq  BINARY-LONG.
01 qn        PIC X(200).
01 qn-len    BINARY-LONG.
01 lowbuf  PIC X(256).
01 stat  BINARY-LONG.
LINKAGE SECTION.
01 out-node BINARY-LONG.
PROCEDURE DIVISION USING out-node.
    MOVE 0 TO out-node me
    PERFORM TK-LOAD
    EVALUATE cur-type
        WHEN TK-VAR
            MOVE N-VAR TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
            CALL "const_str" USING g-heap(cur-off:1) cur-len n-v(me)
            PERFORM TK-NEXT
        WHEN TK-INT WHEN TK-FLOAT
            MOVE N-INT TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
            CALL "num_literal" USING g-heap(cur-off:1) cur-len ty n-v(me)
            IF ty = T-FLOAT MOVE N-FLOAT TO n-kind(me) END-IF
            PERFORM TK-NEXT
        WHEN TK-STR
            MOVE N-STR TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
            CALL "const_str" USING g-heap(cur-off:1) cur-len n-v(me)
            PERFORM TK-NEXT
        WHEN TK-ISTART
            PERFORM DO-INTERP
        WHEN TK-OP
            EVALUATE cur-text
                WHEN "("
                    PERFORM TK-NEXT
                    MOVE 0 TO bp
                    CALL "ps_expr" USING bp me
                    PERFORM TK-LOAD
                    MOVE ")" TO want PERFORM EXPECT
                    IF n-kind(me) = N-TERNARY
                        MOVE 1 TO n-v(me)
                    END-IF
                WHEN "["
                    MOVE "]" TO close-w
                    PERFORM DO-ARRAY
                WHEN "$"
                    MOVE N-VARVAR TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
                    PERFORM TK-NEXT
                    IF cur-type = TK-OP AND cur-text = "{"
                        PERFORM TK-NEXT
                        MOVE 0 TO bp
                        CALL "ps_expr" USING bp a
                        PERFORM TK-LOAD
                        MOVE "}" TO want PERFORM EXPECT
                    ELSE
                        CALL "ps_primary" USING a
                    END-IF
                    MOVE a TO n-a(me)
                WHEN OTHER
                    PERFORM SYNTAX-ERROR
            END-EVALUATE
        WHEN TK-IDENT
            PERFORM DO-IDENT
        WHEN OTHER
            PERFORM SYNTAX-ERROR
    END-EVALUATE
    MOVE me TO out-node
    GOBACK.

DO-INTERP.
    MOVE N-INTERP TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    PERFORM TK-NEXT
    MOVE 0 TO head tail
    PERFORM UNTIL cur-type = TK-IEND OR cur-type = TK-EOF OR g-halt NOT = 0
        IF cur-type = TK-STR
            MOVE N-STR TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
            CALL "const_str" USING g-heap(cur-off:1) cur-len n-v(item)
            PERFORM TK-NEXT
        ELSE
            IF cur-type = TK-PSTART
                PERFORM TK-NEXT
                MOVE 0 TO bp
                CALL "ps_expr" USING bp item
                PERFORM TK-LOAD
                IF cur-type = TK-PEND
                    PERFORM TK-NEXT
                ELSE
                    PERFORM SYNTAX-ERROR
                END-IF
            ELSE
                PERFORM SYNTAX-ERROR
                MOVE 0 TO item
            END-IF
        END-IF
        IF item NOT = 0
            IF head = 0 MOVE item TO head ELSE MOVE item TO n-next(tail) END-IF
            MOVE item TO tail
        END-IF
    END-PERFORM
    PERFORM TK-NEXT
    MOVE head TO n-a(me).

*> "[...]" or "array(...)": items are N-ITEM a=key b=value n-v 1=byref 2=spread
DO-ARRAY.
    MOVE N-ARRAY TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    PERFORM TK-NEXT
    MOVE 0 TO head tail hasempty haskey
    PERFORM UNTIL (cur-type = TK-OP AND cur-text = close-w) OR cur-type = TK-EOF
        MOVE N-ITEM TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
        IF cur-type = TK-OP AND cur-text = ","
            *> empty slot (destructuring)
            MOVE 1 TO hasempty
        ELSE
            IF cur-type = TK-OP AND cur-text = "..."
                PERFORM TK-NEXT
                MOVE 2 TO n-v(item)
                MOVE 0 TO bp
                CALL "ps_expr" USING bp a
                MOVE a TO n-b(item)
            ELSE
                MOVE 0 TO bp
                CALL "ps_expr" USING bp a
                PERFORM TK-LOAD
                IF cur-type = TK-OP AND cur-text = "=>"
                    MOVE a TO n-a(item)
                    MOVE 1 TO haskey
                    PERFORM TK-NEXT
                    MOVE 0 TO bp
                    CALL "ps_expr" USING bp a
                END-IF
                IF a NOT = 0 AND n-kind(a) = N-REF
                    MOVE 1 TO n-v(item)
                    MOVE n-a(a) TO a
                END-IF
                MOVE a TO n-b(item)
            END-IF
        END-IF
        PERFORM TK-LOAD
        IF head = 0 MOVE item TO head ELSE MOVE item TO n-next(tail) END-IF
        MOVE item TO tail
        ADD 1 TO n-v(me)
        IF cur-type = TK-OP AND cur-text = ","
            PERFORM TK-NEXT
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM
    IF hasempty = 1 AND haskey = 1
        *> PHP rejects an empty slot in a keyed list
        IF g-halt = 0
            CALL "rt_message" USING "Fatal error\" "Cannot use empty array entries in keyed array assignment\" cur-line
        END-IF
        MOVE 1 TO g-halt
        MOVE 255 TO g-exit
        GOBACK
    END-IF
    IF cur-type = TK-OP AND cur-text = close-w
        PERFORM TK-NEXT
    ELSE
        PERFORM SYNTAX-ERROR
    END-IF
    MOVE head TO n-a(me).

DO-IDENT.
    MOVE cur-text TO kw
    MOVE cur-off TO name-off
    MOVE cur-len TO name-len
    MOVE tk-fq(g-pos) TO name-fq
    EVALUATE kw
        WHEN "true" MOVE N-TRUE TO new-kind PERFORM NEW-NODE MOVE new-idx TO me PERFORM TK-NEXT
        WHEN "false" MOVE N-FALSE TO new-kind PERFORM NEW-NODE MOVE new-idx TO me PERFORM TK-NEXT
        WHEN "null" MOVE N-NULL TO new-kind PERFORM NEW-NODE MOVE new-idx TO me PERFORM TK-NEXT
        WHEN "array"
            PERFORM TK-NEXT
            IF cur-type = TK-OP AND cur-text = "("
                MOVE ")" TO close-w
                PERFORM DO-ARRAY
            ELSE
                PERFORM SYNTAX-ERROR
            END-IF
        WHEN "list"
            PERFORM TK-NEXT
            MOVE ")" TO close-w
            PERFORM DO-ARRAY
            MOVE N-LIST TO n-kind(me)
        WHEN "isset"
            MOVE N-ISSET TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
            PERFORM TK-NEXT
            CALL "ps_args" USING args nargs
            MOVE args TO n-a(me)
        WHEN "empty"
            MOVE N-EMPTY TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
            PERFORM TK-NEXT
            MOVE "(" TO want PERFORM EXPECT
            MOVE 0 TO bp
            CALL "ps_expr" USING bp a
            MOVE a TO n-a(me)
            PERFORM TK-LOAD
            MOVE ")" TO want PERFORM EXPECT
        WHEN "exit" WHEN "die"
            MOVE N-EXIT TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
            PERFORM TK-NEXT
            IF cur-type = TK-OP AND cur-text = "("
                PERFORM TK-NEXT
                IF NOT (cur-type = TK-OP AND cur-text = ")")
                    MOVE 0 TO bp
                    CALL "ps_expr" USING bp a
                    MOVE a TO n-a(me)
                    PERFORM TK-LOAD
                END-IF
                MOVE ")" TO want PERFORM EXPECT
            END-IF
        WHEN "function" WHEN "fn" WHEN "static"
            MOVE 0 TO stat
            IF kw = "static"
                IF g-pos < g-ntok AND tk-type(g-pos + 1) = TK-IDENT
                    PERFORM TK-NEXT
                    MOVE cur-text TO kw
                    MOVE 1 TO stat
                ELSE
                    PERFORM DO-NAME
                    EXIT PARAGRAPH
                END-IF
            END-IF
            CALL "ps_closure" USING me
            IF stat = 1 AND me > 0
                MOVE n-v(me) TO a
                MOVE 1 TO fn-static(a)
            END-IF
        WHEN "match"
            PERFORM DO-MATCH
        WHEN "new"
            MOVE N-NEW TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
            PERFORM TK-NEXT
            IF cur-type = TK-IDENT AND cur-text = "class"
                PERFORM NEW-ANON
            ELSE
                IF cur-type = TK-IDENT
                    CALL "const_str" USING g-heap(cur-off:1) cur-len n-v(me)
                    PERFORM TK-NEXT
                ELSE
                    CALL "ps_primary" USING a
                    MOVE a TO n-a(me)
                    PERFORM TK-LOAD
                END-IF
                IF cur-type = TK-OP AND cur-text = "("
                    CALL "ps_args" USING args nargs
                    IF nargs = -1 AND g-halt = 0
                        *> PHP refuses new C(...) at compile time
                        MOVE cur-line TO g-line
                        CALL "rt_fatal_msg" USING "Cannot create Closure for new expression\"
                    END-IF
                    MOVE args TO n-b(me)
                    MOVE nargs TO n-c(me)
                END-IF
            END-IF
        WHEN "yield"
            MOVE 1 TO g-yielded
            MOVE N-YIELD TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
            PERFORM TK-NEXT
            IF cur-type = TK-IDENT AND cur-text = "from"
                *> yield from expr: n-v = 1
                MOVE 1 TO n-v(me)
                PERFORM TK-NEXT
            END-IF
            IF NOT (cur-type = TK-OP AND (cur-text = ";" OR cur-text = ")" OR cur-text = "]"
                    OR cur-text = "," OR cur-text = "}" OR cur-text = ":"))
                MOVE 4 TO bp
                CALL "ps_expr" USING bp a
                MOVE a TO n-a(me)
                PERFORM TK-LOAD
                IF cur-type = TK-OP AND cur-text = "=>" AND n-v(me) = 0
                    *> yield key => value
                    MOVE a TO n-b(me)
                    PERFORM TK-NEXT
                    CALL "ps_expr" USING bp a
                    MOVE a TO n-a(me)
                END-IF
            END-IF
        WHEN OTHER
            PERFORM DO-NAME
    END-EVALUATE.

*> `new class [(args)] { members }` (the cursor is at "class"): ps_stmt parses
*> the body as an anonymous class (g-anon-on); the new node keeps its class
*> index in n-d. Its constructor arguments are in n-b and n-c as usual.
NEW-ANON.
    PERFORM TK-NEXT
    IF cur-type = TK-OP AND cur-text = "("
        CALL "ps_args" USING args nargs
        IF nargs = -1 AND g-halt = 0
            MOVE cur-line TO g-line
            CALL "rt_fatal_msg" USING "Cannot create Closure for new expression\"
        END-IF
        MOVE args TO n-b(me)
        MOVE nargs TO n-c(me)
        PERFORM TK-LOAD
    END-IF
    MOVE 0 TO anoncls
    MOVE 1 TO g-anon-on
    CALL "ps_stmt" USING anoncls
    PERFORM TK-LOAD
    IF anoncls > 0
        MOVE n-v(anoncls) TO n-d(me)
    END-IF.

*> a bare name: call, class reference or constant
DO-NAME.
    PERFORM TK-NEXT
    IF cur-type = TK-OP AND cur-text = "("
        MOVE N-CALL TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
        MOVE SPACES TO lowbuf
        IF name-len <= 256
            MOVE FUNCTION LOWER-CASE(g-heap(name-off:name-len)) TO lowbuf(1:name-len)
        END-IF
        CALL "const_str" USING lowbuf name-len n-v(me)
        CALL "const_str" USING g-heap(name-off:1) name-len n-d(me)
        IF g-pos < g-ntok AND tk-type(g-pos + 1) = TK-OP AND tk-len(g-pos + 1) = 3
                AND g-heap(tk-off(g-pos + 1):3) = "..." AND tk-type(g-pos + 2) = TK-OP
                AND g-heap(tk-off(g-pos + 2):1) = ")"
            *> first-class callable name(...)
            PERFORM TK-NEXT PERFORM TK-NEXT PERFORM TK-NEXT
            MOVE N-STR TO n-kind(me)
        ELSE
            CALL "ps_args" USING args nargs
            MOVE args TO n-b(me)
            MOVE nargs TO n-c(me)
        END-IF
    ELSE
        MOVE N-CONST TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
        CALL "const_str" USING g-heap(name-off:1) name-len n-v(me)
        *> an unqualified name in a namespace is also kept whole (ns\name),
        *> for the "Undefined constant" message
        IF name-fq = 0 AND g-nsnlen > 0 AND g-nsnlen + 1 + name-len <= 200
            MOVE SPACES TO qn
            STRING g-nsname(1:g-nsnlen) "\" DELIMITED BY SIZE
                g-heap(name-off:name-len) DELIMITED BY SIZE INTO qn
            COMPUTE qn-len = g-nsnlen + 1 + name-len
            CALL "const_str" USING qn qn-len n-d(me)
        END-IF
    END-IF.

DO-MATCH.
    MOVE N-MATCH TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    PERFORM TK-NEXT
    MOVE "(" TO want PERFORM EXPECT
    MOVE 0 TO bp
    CALL "ps_expr" USING bp a
    MOVE a TO n-a(me)
    PERFORM TK-LOAD
    MOVE ")" TO want PERFORM EXPECT
    MOVE "{" TO want PERFORM EXPECT
    MOVE 0 TO prevn
    PERFORM UNTIL (cur-type = TK-OP AND cur-text = "}") OR cur-type = TK-EOF
        MOVE N-ARM TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
        IF prevn = 0 MOVE item TO n-b(me) ELSE MOVE item TO n-next(prevn) END-IF
        MOVE item TO prevn
        IF cur-type = TK-IDENT AND cur-text = "default"
            PERFORM TK-NEXT
        ELSE
            MOVE 0 TO head tail
            PERFORM UNTIL (cur-type = TK-OP AND cur-text = "=>") OR cur-type = TK-EOF
                MOVE 0 TO bp
                CALL "ps_expr" USING bp a
                PERFORM TK-LOAD
                IF head = 0 MOVE a TO head ELSE MOVE a TO n-next(tail) END-IF
                MOVE a TO tail
                IF cur-type = TK-OP AND cur-text = ","
                    PERFORM TK-NEXT
                ELSE
                    EXIT PERFORM
                END-IF
            END-PERFORM
            MOVE head TO n-a(prevn)
        END-IF
        MOVE "=>" TO want PERFORM EXPECT
        MOVE 0 TO bp
        CALL "ps_expr" USING bp a
        MOVE a TO n-b(prevn)
        PERFORM TK-LOAD
        IF cur-type = TK-OP AND cur-text = ","
            PERFORM TK-NEXT
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM
    MOVE "}" TO want PERFORM EXPECT.

COPY "tkp.cpy".
END PROGRAM ps_primary.

*> ---------------------------------------------------------------------------
*> "(" args ")" -> list of N-ARG (a=expr, v=2 spread)
IDENTIFICATION DIVISION.
PROGRAM-ID. ps_args IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "tk.cpy".
01 head BINARY-LONG.
01 tail BINARY-LONG.
01 item BINARY-LONG.
01 a    BINARY-LONG.
01 bp   BINARY-LONG.
01 seen BINARY-LONG.
LINKAGE SECTION.
01 out-head BINARY-LONG.
01 out-n    BINARY-LONG.
PROCEDURE DIVISION USING out-head out-n.
    MOVE 0 TO out-head out-n head tail seen
    PERFORM TK-LOAD
    MOVE "(" TO want PERFORM EXPECT
    IF cur-type = TK-OP AND cur-text = "..." AND tk-type(g-pos + 1) = TK-OP
            AND tk-len(g-pos + 1) = 1 AND g-heap(tk-off(g-pos + 1):1) = ")"
        *> first-class callable f(...): out-n = -1
        PERFORM TK-NEXT PERFORM TK-NEXT
        MOVE -1 TO out-n
        GOBACK
    END-IF
    PERFORM UNTIL (cur-type = TK-OP AND cur-text = ")") OR cur-type = TK-EOF
        MOVE N-ARG TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
        IF cur-type = TK-OP AND cur-text = "..."
            MOVE 2 TO n-v(item)
            PERFORM TK-NEXT
        END-IF
        IF cur-type = TK-IDENT AND g-pos < g-ntok AND tk-type(g-pos + 1) = TK-OP
                AND tk-len(g-pos + 1) = 1 AND g-heap(tk-off(g-pos + 1):1) = ":"
            *> named argument: its name is kept in n-c (bound by cg_call)
            CALL "const_str" USING g-heap(cur-off:1) cur-len n-c(item)
            MOVE 1 TO seen
            PERFORM TK-NEXT PERFORM TK-NEXT
        END-IF
        IF seen = 1 AND n-c(item) = 0 AND g-halt = 0
            *> PHP refuses, at compile time, a positional argument after a named one
            MOVE cur-line TO g-line
            CALL "rt_fatal_msg" USING "Cannot use positional argument after named argument\"
        END-IF
        MOVE 0 TO bp
        CALL "ps_expr" USING bp a
        PERFORM TK-LOAD
        MOVE a TO n-a(item)
        IF head = 0 MOVE item TO head ELSE MOVE item TO n-next(tail) END-IF
        MOVE item TO tail
        ADD 1 TO out-n
        IF cur-type = TK-OP AND cur-text = ","
            PERFORM TK-NEXT
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM
    MOVE ")" TO want PERFORM EXPECT
    MOVE head TO out-head
    GOBACK.
COPY "tkp.cpy".
END PROGRAM ps_args.
