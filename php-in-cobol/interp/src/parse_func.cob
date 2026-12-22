>>SOURCE FORMAT IS FREE
*> Function declarations and closures. Each function gets an entry in g-func
*> and an S-FUNC node (a = params, b = body) stored in fn-node.
*> Params are N-ITEM: a = name const, b = default expr, v = 1 byref 2 variadic.

*> declaration statement: "function [&] name (params) [: type] { body }"
IDENTIFICATION DIVISION.
PROGRAM-ID. ps_funcdecl IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "tk.cpy".
01 me    BINARY-LONG.
01 fx    BINARY-LONG.
01 dup   BINARY-LONG.
01 i     BINARY-LONG.
01 lname PIC X(64).
01 outer-y BINARY-LONG.
LINKAGE SECTION.
01 out-node BINARY-LONG.
PROCEDURE DIVISION USING out-node.
    PERFORM TK-LOAD
    PERFORM TK-NEXT
    MOVE S-FUNC TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    IF g-nfunc >= 2999
        PERFORM SYNTAX-ERROR
        GOBACK
    END-IF
    ADD 1 TO g-nfunc
    MOVE g-nfunc TO fx
    MOVE fx TO n-v(me)
    INITIALIZE g-func(fx)
    MOVE me TO fn-node(fx)
    MOVE cur-line TO fn-line(fx)
    IF cur-type = TK-OP AND cur-text = "&"
        MOVE 1 TO fn-retref(fx)
        PERFORM TK-NEXT
    END-IF
    MOVE SPACES TO lname fn-orig(fx)
    IF cur-len <= 64
        MOVE g-heap(cur-off:cur-len) TO fn-orig(fx)
        MOVE FUNCTION LOWER-CASE(g-heap(cur-off:cur-len)) TO lname
    END-IF
    *> redeclaration keeps the first definition
    MOVE 0 TO dup
    PERFORM VARYING i FROM 2 BY 1 UNTIL i >= fx
        IF fn-name(i) = lname MOVE 1 TO dup END-IF
    END-PERFORM
    IF dup = 0
        MOVE lname TO fn-name(fx)
        MOVE 1 TO fn-flags(fx)
    ELSE
        MOVE 0 TO fn-flags(fx)
        MOVE SPACES TO fn-name(fx)
    END-IF
    PERFORM TK-NEXT
    CALL "ps_params" USING fx n-a(me)
    PERFORM TK-LOAD
    CALL "ps_rettype" USING fx 1
    MOVE g-yielded TO outer-y
    MOVE 0 TO g-yielded
    CALL "ps_stmt" USING n-b(me)
    PERFORM GENERATOR-CHECK
    PERFORM TK-LOAD
    GOBACK.
*> a generator's "return;" is fine whatever its declared return type
GENERATOR-CHECK.
    MOVE g-yielded TO fn-gen(fx)
    IF fn-gen(fx) = 1
        MOVE 0 TO fn-rtyp(fx) fn-rstr(fx)
    END-IF
    MOVE outer-y TO g-yielded.
COPY "tkp.cpy".
END PROGRAM ps_funcdecl.

*> closure expression: cursor at "function" or "fn"
IDENTIFICATION DIVISION.
PROGRAM-ID. ps_closure IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "tk.cpy".
01 me    BINARY-LONG.
01 fx    BINARY-LONG.
01 fnode BINARY-LONG.
01 item  BINARY-LONG.
01 head  BINARY-LONG.
01 tail  BINARY-LONG.
01 is-arrow BINARY-LONG.
01 a     BINARY-LONG.
01 bp    BINARY-LONG.
01 body  BINARY-LONG.
01 cl-exp PIC X(120).
01 outer-y BINARY-LONG.
LINKAGE SECTION.
01 out-node BINARY-LONG.
PROCEDURE DIVISION USING out-node.
    PERFORM TK-LOAD
    MOVE 0 TO is-arrow
    IF cur-text = "fn" MOVE 1 TO is-arrow END-IF
    PERFORM TK-NEXT
    MOVE N-CLOSURE TO new-kind PERFORM NEW-NODE MOVE new-idx TO me
    MOVE me TO out-node
    IF g-nfunc >= 2999
        PERFORM SYNTAX-ERROR
        GOBACK
    END-IF
    ADD 1 TO g-nfunc
    MOVE g-nfunc TO fx
    INITIALIZE g-func(fx)
    MOVE g-curcls TO fn-cls(fx)
    MOVE fx TO n-v(me)
    MOVE S-FUNC TO new-kind PERFORM NEW-NODE MOVE new-idx TO fnode
    MOVE fnode TO fn-node(fx)
    MOVE cur-line TO fn-line(fx)
    MOVE "{closure}" TO fn-orig(fx)
    MOVE SPACES TO fn-name(fx)
    IF is-arrow = 1 MOVE 4 TO fn-flags(fx) ELSE MOVE 2 TO fn-flags(fx) END-IF
    IF cur-type = TK-OP AND cur-text = "&"
        MOVE 1 TO fn-retref(fx)
        PERFORM TK-NEXT
    END-IF
    IF NOT (cur-type = TK-OP AND cur-text = "(")
        *> a closure needs its parameter list: "function die" names a keyword
        MOVE """(""\" TO cl-exp
        CALL "tk_expect" USING g-pos cur-line cl-exp
        GOBACK
    END-IF
    CALL "ps_params" USING fx n-a(fnode)
    PERFORM TK-LOAD
    IF cur-type = TK-IDENT AND cur-text = "use"
        PERFORM TK-NEXT
        MOVE "(" TO want PERFORM EXPECT
        MOVE 0 TO head tail
        PERFORM UNTIL (cur-type = TK-OP AND cur-text = ")") OR cur-type = TK-EOF
            MOVE N-ITEM TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
            IF cur-type = TK-OP AND cur-text = "&"
                MOVE 1 TO n-v(item)
                PERFORM TK-NEXT
            END-IF
            CALL "const_str" USING g-heap(cur-off:1) cur-len n-a(item)
            PERFORM TK-NEXT
            IF head = 0 MOVE item TO head ELSE MOVE item TO n-next(tail) END-IF
            MOVE item TO tail
            IF cur-type = TK-OP AND cur-text = "," PERFORM TK-NEXT END-IF
        END-PERFORM
        MOVE ")" TO want PERFORM EXPECT
        MOVE head TO n-a(me)
    END-IF
    CALL "ps_rettype" USING fx 0
    PERFORM TK-LOAD
    MOVE g-yielded TO outer-y
    MOVE 0 TO g-yielded
    IF is-arrow = 1
        MOVE "=>" TO want PERFORM EXPECT
        MOVE S-RETURN TO new-kind PERFORM NEW-NODE MOVE new-idx TO body
        MOVE 4 TO bp
        CALL "ps_expr" USING bp a
        MOVE a TO n-a(body)
        MOVE body TO n-b(fnode)
        *> node range of the body, scanned for captured variables
        MOVE body TO n-b(me)
        MOVE g-nnode TO n-c(me)
    ELSE
        CALL "ps_stmt" USING n-b(fnode)
    END-IF
    MOVE g-yielded TO fn-gen(fx)
    IF fn-gen(fx) = 1
        MOVE 0 TO fn-rtyp(fx) fn-rstr(fx)
    END-IF
    MOVE outer-y TO g-yielded
    GOBACK.
COPY "tkp.cpy".
END PROGRAM ps_closure.

*> "(" params ")"
IDENTIFICATION DIVISION.
PROGRAM-ID. ps_params IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "tk.cpy".
01 item  BINARY-LONG.
01 head  BINARY-LONG.
01 tail  BINARY-LONG.
01 a     BINARY-LONG.
01 bp    BINARY-LONG.
01 np    BINARY-LONG.
01 mbit   BINARY-LONG.
01 sawdef BINARY-LONG.
01 tyname PIC X(16).
01 tylen  BINARY-LONG.
01 pname  PIC X(256).
01 plen   BINARY-LONG.
01 dkind  PIC X(8).
01 emsg   PIC X(4096).
01 pflags BINARY-LONG.
01 ttext  PIC X(160).
01 ttl    BINARY-LONG.
01 tkc    BINARY-LONG.
LINKAGE SECTION.
01 fx       BINARY-LONG.
01 out-head BINARY-LONG.
PROCEDURE DIVISION USING fx out-head.
    MOVE 0 TO out-head head tail np
    MOVE 0 TO fn-nreq(fx) fn-refmask(fx) fn-variad(fx)
    MOVE 0 TO sawdef
    PERFORM TK-LOAD
    MOVE "(" TO want PERFORM EXPECT
    PERFORM UNTIL (cur-type = TK-OP AND cur-text = ")") OR cur-type = TK-EOF OR g-halt NOT = 0
        MOVE N-ITEM TO new-kind PERFORM NEW-NODE MOVE new-idx TO item
        *> modifiers make a promoted constructor property: n-d = type
        *> constant * 1024 + member flags
        MOVE 0 TO pflags ttl
        PERFORM UNTIL cur-type NOT = TK-IDENT
            EVALUATE cur-text
                WHEN "public" ADD MF-PUBLIC TO pflags
                WHEN "protected" ADD MF-PROTECTED TO pflags
                WHEN "private" ADD MF-PRIVATE TO pflags
                WHEN "readonly" ADD MF-READONLY TO pflags
                WHEN "final" CONTINUE
                WHEN OTHER EXIT PERFORM
            END-EVALUATE
            PERFORM TK-NEXT
            IF cur-type = TK-OP AND cur-text = "(" AND g-heap(tk-off(g-pos + 1):3) = "set"
                PERFORM TK-NEXT PERFORM TK-NEXT PERFORM TK-NEXT
            END-IF
        END-PERFORM
        IF pflags NOT = 0 AND FUNCTION MOD(pflags, 8) = 0
            ADD MF-PUBLIC TO pflags
        END-IF
        *> skip type hints; remember the first type name
        PERFORM UNTIL cur-type = TK-VAR OR cur-type = TK-EOF
                OR (cur-type = TK-OP AND cur-text = "...")
                OR (cur-type = TK-OP AND cur-text = "&" AND
                    (tk-type(g-pos + 1) = TK-VAR OR
                     (tk-type(g-pos + 1) = TK-OP AND tk-len(g-pos + 1) = 3)))
            IF cur-type = TK-IDENT AND n-c(item) = 0
                CALL "const_str" USING g-heap(cur-off:1) cur-len n-c(item)
                MOVE SPACES TO tyname
                MOVE 0 TO tylen
                IF cur-len > 0 AND cur-len <= 16
                    MOVE cur-len TO tylen
                    MOVE FUNCTION LOWER-CASE(g-heap(cur-off:cur-len))
                        TO tyname(1:cur-len)
                END-IF
            END-IF
            *> a union type has no single class to check: mark it
            IF cur-type = TK-OP AND cur-text = "|"
                MOVE -1 TO n-c(item)
            END-IF
            IF cur-len > 0 AND ttl + cur-len < 158
                MOVE g-heap(cur-off:cur-len) TO ttext(ttl + 1:cur-len)
                ADD cur-len TO ttl
            END-IF
            PERFORM TK-NEXT
        END-PERFORM
        IF pflags NOT = 0
            MOVE 0 TO tkc
            IF ttl > 0
                CALL "const_str" USING ttext ttl tkc
            END-IF
            COMPUTE n-d(item) = tkc * 1024 + pflags
        END-IF
        IF cur-type = TK-OP AND cur-text = "&"
            ADD 1 TO n-v(item)
            IF np < 31
                COMPUTE mbit = 2 ** np
                ADD mbit TO fn-refmask(fx)
            END-IF
            PERFORM TK-NEXT
        END-IF
        IF cur-type = TK-OP AND cur-text = "..."
            ADD 2 TO n-v(item)
            MOVE 1 TO fn-variad(fx)
            PERFORM TK-NEXT
        END-IF
        MOVE SPACES TO pname
        MOVE 0 TO plen
        IF cur-len > 0 AND cur-len <= 250
            MOVE cur-len TO plen
            MOVE g-heap(cur-off:cur-len) TO pname(1:cur-len)
        END-IF
        CALL "const_str" USING g-heap(cur-off:1) cur-len n-a(item)
        PERFORM TK-NEXT
        IF cur-type = TK-OP AND cur-text = "="
            PERFORM TK-NEXT
            MOVE 0 TO bp
            CALL "ps_expr" USING bp a
            MOVE a TO n-b(item)
            MOVE 1 TO sawdef
            *> a literal default must match a scalar type hint (null always does)
            IF n-c(item) > 0 AND tylen > 0
                MOVE SPACES TO dkind
                EVALUATE n-kind(a)
                    WHEN N-INT    MOVE "int" TO dkind
                    WHEN N-FLOAT  MOVE "float" TO dkind
                    WHEN N-STR    MOVE "string" TO dkind
                    WHEN N-TRUE   MOVE "bool" TO dkind
                    WHEN N-FALSE  MOVE "bool" TO dkind
                    WHEN N-ARRAY  MOVE "array" TO dkind
                END-EVALUATE
                IF dkind NOT = SPACES
                    AND (tyname(1:tylen) = "object" OR "string" OR "int"
                         OR "float" OR "bool" OR "array")
                    AND dkind NOT = tyname(1:tylen)
                    AND NOT (dkind = "int" AND tyname(1:tylen) = "float")
                    MOVE SPACES TO emsg
                    STRING "Cannot use " FUNCTION TRIM(dkind)
                           " as default value for parameter $"
                           pname(1:plen)
                           " of type " tyname(1:tylen) "\"
                        DELIMITED BY SIZE INTO emsg
                    CALL "rt_fatal_msg" USING emsg
                    GOBACK
                END-IF
            END-IF
            PERFORM TK-LOAD
        ELSE
            IF n-v(item) < 2
                COMPUTE fn-nreq(fx) = np + 1
            END-IF
        END-IF
        ADD 1 TO np
        IF head = 0 MOVE item TO head ELSE MOVE item TO n-next(tail) END-IF
        MOVE item TO tail
        IF cur-type = TK-OP AND cur-text = ","
            PERFORM TK-NEXT
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM
    MOVE ")" TO want PERFORM EXPECT
    MOVE np TO fn-nparams(fx)
    MOVE head TO out-head
    GOBACK.
COPY "tkp.cpy".
END PROGRAM ps_params.

*> optional ": type" return annotation
IDENTIFICATION DIVISION.
PROGRAM-ID. ps_rettype.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "tk.cpy".
01 ntok  BINARY-LONG.
01 isstr BINARY-LONG.
01 n-arr BINARY-LONG.
01 n-it  BINARY-LONG.
01 isvoid BINARY-LONG.
01 isnull BINARY-LONG.
LINKAGE SECTION.
01 rt-fx BINARY-LONG.
01 rt-decl BINARY-LONG.
PROCEDURE DIVISION USING rt-fx rt-decl.
    PERFORM TK-LOAD
    IF cur-type = TK-OP AND cur-text = ":"
        PERFORM TK-NEXT
        MOVE 0 TO ntok isstr n-arr n-it isvoid isnull
        PERFORM UNTIL cur-type = TK-EOF OR (cur-type = TK-OP AND (cur-text = "{" OR cur-text = "=>"
                OR cur-text = ";"))
            ADD 1 TO ntok
            IF ntok = 1 AND cur-type = TK-IDENT AND cur-text = "string"
                MOVE 1 TO isstr
            END-IF
            IF ntok = 1 AND cur-type = TK-IDENT AND cur-len = 4
                    AND FUNCTION LOWER-CASE(g-heap(cur-off:cur-len)) = "void"
                MOVE 1 TO isvoid
            END-IF
            *> a type that allows null ("?T", "null", "mixed") may return with a bare "return;"
            IF cur-type = TK-OP AND cur-text = "?"
                MOVE 1 TO isnull
            END-IF
            IF cur-type = TK-IDENT AND cur-len > 0
                IF FUNCTION LOWER-CASE(g-heap(cur-off:cur-len)) = "null"
                        OR FUNCTION LOWER-CASE(g-heap(cur-off:cur-len)) = "mixed"
                    MOVE 1 TO isnull
                END-IF
            END-IF
            *> array and iterable together (or twice) in a union are redundant
            IF cur-type = TK-IDENT AND cur-len > 0
                IF FUNCTION LOWER-CASE(g-heap(cur-off:cur-len)) = "array"
                    ADD 1 TO n-arr
                END-IF
                IF FUNCTION LOWER-CASE(g-heap(cur-off:cur-len)) = "iterable"
                    ADD 1 TO n-it
                END-IF
            END-IF
            *> a plain function (rt-decl = 1) is outside any class
            IF ntok = 1 AND cur-type = TK-IDENT AND rt-decl = 1
                IF cur-text = "parent"
                    CALL "rt_fatal_msg" USING "Cannot use ""parent"" when no class scope is active\"
                END-IF
                IF cur-text = "self"
                    CALL "rt_fatal_msg" USING "Cannot use ""self"" when no class scope is active\"
                END-IF
                IF cur-text = "static"
                    CALL "rt_fatal_msg" USING "Cannot use ""static"" when no class scope is active\"
                END-IF
            END-IF
            PERFORM TK-NEXT
        END-PERFORM
        IF n-arr + n-it >= 2
            CALL "rt_fatal_msg" USING "Duplicate type array is redundant\"
        END-IF
        *> only a plain "string" return type coerces the returned value
        IF ntok = 1 AND isstr = 1 AND rt-fx > 0
            MOVE 1 TO fn-rstr(rt-fx)
        END-IF
        *> a bare "return;" is a compile error unless the type is void
        IF ntok > 0 AND isvoid = 0 AND rt-fx > 0
            IF isnull = 1
                MOVE 2 TO fn-rtyp(rt-fx)
            ELSE
                MOVE 1 TO fn-rtyp(rt-fx)
            END-IF
        END-IF
    END-IF
    GOBACK.
COPY "tkp.cpy".
END PROGRAM ps_rettype.
