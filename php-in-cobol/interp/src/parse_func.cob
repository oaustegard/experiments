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
    CALL "ps_nopromo" USING n-a(me)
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
    CALL "ps_genret" USING fx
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
    CALL "ps_nopromo" USING n-a(fnode)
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
    CALL "ps_genret" USING fx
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
            IF cur-type = TK-IDENT AND cur-len = 6
                AND FUNCTION LOWER-CASE(g-heap(cur-off:6)) = "static"
                MOVE SPACES TO emsg
                STRING "Cannot use the static modifier on a parameter\"
                    DELIMITED BY SIZE INTO emsg
                CALL "rt_fatal_msg" USING emsg
                GOBACK
            END-IF
            IF cur-type = TK-IDENT AND cur-len = 6 AND g-curcls NOT = 0
                    AND FUNCTION LOWER-CASE(g-heap(cur-off:cur-len)) = "parent"
                    AND uc-pname(g-curcls) = 0 AND uc-kind(g-curcls) NOT = CK-TRAIT
                CALL "rt_fatal_msg" USING "Cannot use ""parent"" when current class scope has no parent\"
            END-IF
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
        *> "?mixed": mixed already includes null
        IF ttl = 6 AND FUNCTION LOWER-CASE(ttext(1:6)) = "?mixed"
            MOVE SPACES TO emsg
            STRING "Type mixed cannot be marked as nullable since mixed already includes null\"
                DELIMITED BY SIZE INTO emsg
            CALL "rt_fatal_msg" USING emsg
            GOBACK
        END-IF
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

*> ps_nopromo head: a promoted parameter (n-d not 0) is only allowed in a
*> constructor; the callers that are not constructors check it with this
IDENTIFICATION DIVISION.
PROGRAM-ID. ps_nopromo IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 pitem BINARY-LONG.
01 emsg  PIC X(4096).
LINKAGE SECTION.
01 head  BINARY-LONG.
PROCEDURE DIVISION USING head.
    MOVE head TO pitem
    PERFORM UNTIL pitem = 0 OR g-halt NOT = 0
        IF n-d(pitem) NOT = 0
            MOVE SPACES TO emsg
            STRING "Cannot declare promoted property outside a constructor\"
                DELIMITED BY SIZE INTO emsg
            CALL "rt_fatal_msg" USING emsg
            GOBACK
        END-IF
        MOVE n-next(pitem) TO pitem
    END-PERFORM
    GOBACK.
END PROGRAM ps_nopromo.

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
01 rt-tok-off BINARY-LONG.
01 rt-tok-len BINARY-LONG.
01 n-arr BINARY-LONG.
01 n-it  BINARY-LONG.
01 isvoid BINARY-LONG.
01 isnull BINARY-LONG.
01 anyvoid BINARY-LONG.
01 rt-start BINARY-LONG.
01 rt-last BINARY-LONG.
01 okgen BINARY-LONG.
01 n-obj BINARY-LONG.
01 n-cls BINARY-LONG.
01 rtmsg PIC X(4096).
01 rtsrc PIC X(4096).
01 rtouts PIC X(4096).
01 rtlen BINARY-LONG.
01 rti BINARY-LONG.
01 rtdep BINARY-LONG.
01 rtms BINARY-LONG.
01 rtnm BINARY-LONG.
01 rtk BINARY-LONG.
01 rtp BINARY-LONG.
01 rtpos BINARY-LONG.
01 rtmst BINARY-LONG OCCURS 64.
01 rtmen BINARY-LONG OCCURS 64.
01 rtisobj BINARY-LONG OCCURS 64.
*> DNF return type: groups "(A&B)" separated by "|", their member names
01 ng BINARY-LONG.
01 ingrp BINARY-LONG.
01 grp-over BINARY-LONG.
01 grp-done BINARY-LONG.
01 grp-tab.
   05 grp-e OCCURS 16 TIMES.
      10 grp-cnt BINARY-LONG.
      10 grp-m OCCURS 8 TIMES.
         15 gm-off BINARY-LONG.
         15 gm-len BINARY-LONG.
01 ii BINARY-LONG.
01 jj BINARY-LONG.
01 kk BINARY-LONG.
01 mm BINARY-LONG.
01 sub-ok BINARY-LONG.
01 mem-found BINARY-LONG.
01 gptr BINARY-LONG.
01 emsg PIC X(4096).
LINKAGE SECTION.
01 rt-fx BINARY-LONG.
01 rt-decl BINARY-LONG.
PROCEDURE DIVISION USING rt-fx rt-decl.
    PERFORM TK-LOAD
    IF cur-type = TK-OP AND cur-text = ":"
        PERFORM TK-NEXT
        MOVE 0 TO ntok isstr n-arr n-it isvoid isnull anyvoid rt-tok-len okgen n-obj n-cls
        MOVE 0 TO ng ingrp grp-over grp-done
        PERFORM UNTIL cur-type = TK-EOF OR (cur-type = TK-OP AND (cur-text = "{" OR cur-text = "=>"
                OR cur-text = ";"))
            ADD 1 TO ntok
            IF ntok = 1 MOVE cur-off TO rt-start END-IF
            COMPUTE rt-last = cur-off + cur-len - 1
            *> a Generator can be returned as iterable, Traversable, Iterator, Generator, mixed or object
            IF cur-type = TK-IDENT AND cur-len > 0
                EVALUATE FUNCTION LOWER-CASE(g-heap(cur-off:cur-len))
                    WHEN "iterable" WHEN "traversable" WHEN "iterator" WHEN "generator"
                    WHEN "mixed" WHEN "object"
                        MOVE 1 TO okgen
                END-EVALUATE
            END-IF
            IF ntok = 1 AND cur-type = TK-IDENT AND cur-text = "string"
                MOVE 1 TO isstr
            END-IF
            IF ntok = 1 AND cur-type = TK-IDENT
                MOVE cur-off TO rt-tok-off
                MOVE cur-len TO rt-tok-len
            END-IF
            IF ntok = 1 AND cur-type = TK-IDENT AND cur-len = 4
                    AND FUNCTION LOWER-CASE(g-heap(cur-off:cur-len)) = "void"
                MOVE 1 TO isvoid
            END-IF
            IF cur-type = TK-IDENT AND cur-len = 4
                    AND FUNCTION LOWER-CASE(g-heap(cur-off:cur-len)) = "void"
                MOVE 1 TO anyvoid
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
            *> object with a class type in the same type is redundant
            IF cur-type = TK-IDENT AND cur-len > 0
                EVALUATE FUNCTION LOWER-CASE(g-heap(cur-off:cur-len))
                    WHEN "object"
                        ADD 1 TO n-obj
                    WHEN "iterable" WHEN "traversable" WHEN "iterator" WHEN "generator"
                    WHEN "mixed" WHEN "int" WHEN "float" WHEN "string" WHEN "bool"
                    WHEN "array" WHEN "callable" WHEN "null" WHEN "false" WHEN "true"
                    WHEN "void" WHEN "never"
                        CONTINUE
                    WHEN OTHER
                        ADD 1 TO n-cls
                END-EVALUATE
            END-IF
            *> "parent" needs a parent class (traits are checked when used)
            IF cur-type = TK-IDENT AND cur-len = 6 AND g-curcls NOT = 0
                    AND FUNCTION LOWER-CASE(g-heap(cur-off:cur-len)) = "parent"
                    AND uc-pname(g-curcls) = 0 AND uc-kind(g-curcls) NOT = CK-TRAIT
                CALL "rt_fatal_msg" USING "Cannot use ""parent"" when current class scope has no parent\"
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
            IF cur-type = TK-OP AND cur-text = "("
                ADD 1 TO ng
                MOVE 1 TO ingrp
                IF ng > 16
                    MOVE 1 TO grp-over
                ELSE
                    MOVE 0 TO grp-cnt(ng)
                END-IF
            END-IF
            IF cur-type = TK-OP AND cur-text = ")"
                MOVE 0 TO ingrp
            END-IF
            IF ingrp = 1 AND cur-type = TK-IDENT AND cur-len > 0 AND grp-over = 0
                IF grp-cnt(ng) >= 8
                    MOVE 1 TO grp-over
                ELSE
                    ADD 1 TO grp-cnt(ng)
                    MOVE cur-off TO gm-off(ng, grp-cnt(ng))
                    MOVE cur-len TO gm-len(ng, grp-cnt(ng))
                END-IF
            END-IF
            PERFORM TK-NEXT
        END-PERFORM
        IF n-arr + n-it >= 2
            CALL "rt_fatal_msg" USING "Duplicate type array is redundant\"
        END-IF
        IF n-obj > 0 AND n-cls > 0
            *> the message prints the members of the type with "object" last
            MOVE SPACES TO rtsrc rtouts
            COMPUTE rtlen = rt-last - rt-start + 1
            MOVE g-heap(rt-start:rtlen) TO rtsrc(1:rtlen)
            MOVE 0 TO rtnm rtdep
            MOVE 1 TO rtms
            PERFORM VARYING rti FROM 1 BY 1 UNTIL rti > rtlen
                IF rtsrc(rti:1) = "(" ADD 1 TO rtdep END-IF
                IF rtsrc(rti:1) = ")" SUBTRACT 1 FROM rtdep END-IF
                IF rtsrc(rti:1) = "|" AND rtdep = 0
                    ADD 1 TO rtnm
                    MOVE rtms TO rtmst(rtnm)
                    COMPUTE rtmen(rtnm) = rti - rtms
                    COMPUTE rtms = rti + 1
                END-IF
            END-PERFORM
            ADD 1 TO rtnm
            MOVE rtms TO rtmst(rtnm)
            COMPUTE rtmen(rtnm) = rtlen - rtms + 1
            PERFORM VARYING rtk FROM 1 BY 1 UNTIL rtk > rtnm
                MOVE 0 TO rtisobj(rtk)
                IF FUNCTION LOWER-CASE(FUNCTION TRIM(rtsrc(rtmst(rtk):rtmen(rtk)))) = "object"
                    MOVE 1 TO rtisobj(rtk)
                END-IF
            END-PERFORM
            MOVE 1 TO rtpos
            PERFORM VARYING rtp FROM 1 BY 1 UNTIL rtp > 2
                PERFORM VARYING rtk FROM 1 BY 1 UNTIL rtk > rtnm
                    IF (rtp = 1 AND rtisobj(rtk) = 0) OR (rtp = 2 AND rtisobj(rtk) = 1)
                        IF rtpos > 1
                            STRING "|" DELIMITED BY SIZE INTO rtouts WITH POINTER rtpos
                        END-IF
                        STRING FUNCTION TRIM(rtsrc(rtmst(rtk):rtmen(rtk)))
                            DELIMITED BY SIZE INTO rtouts WITH POINTER rtpos
                    END-IF
                END-PERFORM
            END-PERFORM
            MOVE SPACES TO rtmsg
            STRING "Type " rtouts(1:rtpos - 1)
                " contains both object and a class type, which is redundant\"
                DELIMITED BY SIZE INTO rtmsg
            CALL "rt_fatal_msg" USING rtmsg
        END-IF
        *> (A&B)|(A&B&C): a group whose members are a strict subset of another group's is redundant
        IF ng >= 2 AND grp-over = 0
            PERFORM VARYING ii FROM 1 BY 1 UNTIL ii > ng OR grp-done = 1
                PERFORM VARYING jj FROM 1 BY 1 UNTIL jj > ng OR grp-done = 1
                    IF ii <> jj AND grp-cnt(ii) >= 1 AND grp-cnt(ii) < grp-cnt(jj)
                        MOVE 1 TO sub-ok
                        PERFORM VARYING kk FROM 1 BY 1 UNTIL kk > grp-cnt(ii)
                            MOVE 0 TO mem-found
                            PERFORM VARYING mm FROM 1 BY 1 UNTIL mm > grp-cnt(jj)
                                IF FUNCTION LOWER-CASE(g-heap(gm-off(ii, kk):gm-len(ii, kk)))
                                        = FUNCTION LOWER-CASE(g-heap(gm-off(jj, mm):gm-len(jj, mm)))
                                    MOVE 1 TO mem-found
                                END-IF
                            END-PERFORM
                            IF mem-found = 0
                                MOVE 0 TO sub-ok
                            END-IF
                        END-PERFORM
                        IF sub-ok = 1
                            MOVE 1 TO grp-done
                            MOVE SPACES TO emsg
                            MOVE 1 TO gptr
                            STRING "Type " DELIMITED BY SIZE INTO emsg WITH POINTER gptr
                            PERFORM VARYING mm FROM 1 BY 1 UNTIL mm > grp-cnt(jj)
                                IF mm > 1
                                    STRING "&" DELIMITED BY SIZE INTO emsg WITH POINTER gptr
                                END-IF
                                STRING g-heap(gm-off(jj, mm):gm-len(jj, mm)) DELIMITED BY SIZE
                                    INTO emsg WITH POINTER gptr
                            END-PERFORM
                            STRING " is redundant as it is more restrictive than type "
                                DELIMITED BY SIZE INTO emsg WITH POINTER gptr
                            PERFORM VARYING mm FROM 1 BY 1 UNTIL mm > grp-cnt(ii)
                                IF mm > 1
                                    STRING "&" DELIMITED BY SIZE INTO emsg WITH POINTER gptr
                                END-IF
                                STRING g-heap(gm-off(ii, mm):gm-len(ii, mm)) DELIMITED BY SIZE
                                    INTO emsg WITH POINTER gptr
                            END-PERFORM
                            *> rt_message ends the text at a backslash
                            STRING x"5C" DELIMITED BY SIZE INTO emsg WITH POINTER gptr
                            CALL "rt_fatal_msg" USING emsg
                        END-IF
                    END-IF
                END-PERFORM
            END-PERFORM
        END-IF
        *> void is only valid as the whole return type: not "?void" and not in a union
        IF anyvoid = 1 AND ntok > 1
            CALL "rt_fatal_msg" USING "Void can only be used as a standalone type\"
        END-IF
        *> only a plain "string" return type coerces the returned value
        IF ntok = 1 AND isstr = 1 AND rt-fx > 0
            MOVE 1 TO fn-rstr(rt-fx)
        END-IF
        *> a single "int", "float" or "bool" return type converts the returned value
        IF ntok = 1 AND rt-fx > 0 AND rt-tok-len > 0
            IF FUNCTION LOWER-CASE(g-heap(rt-tok-off:rt-tok-len)) = "int"
                    OR FUNCTION LOWER-CASE(g-heap(rt-tok-off:rt-tok-len)) = "float"
                    OR FUNCTION LOWER-CASE(g-heap(rt-tok-off:rt-tok-len)) = "bool"
                MOVE rt-tok-off TO fn-rtoff(rt-fx)
                MOVE rt-tok-len TO fn-rtlen(rt-fx)
            END-IF
        END-IF
        *> a generator needs a return type that is a supertype of Generator (checked by ps_genret)
        IF ntok > 0 AND okgen = 0 AND rt-fx > 0
            MOVE 1 TO fn-rgbad(rt-fx)
            MOVE rt-start TO fn-rgoff(rt-fx)
            COMPUTE fn-rglen(rt-fx) = rt-last - rt-start + 1
        END-IF
        IF ntok > 0 AND rt-fx > 0
            MOVE rt-start TO fn-rtxo(rt-fx)
            COMPUTE fn-rtxl(rt-fx) = rt-last - rt-start + 1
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

*> fatal error when a generator (fn-gen) declares a return type that cannot hold a Generator
IDENTIFICATION DIVISION.
PROGRAM-ID. ps_genret.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 gmsg PIC X(4096).
LINKAGE SECTION.
01 gr-fx BINARY-LONG.
PROCEDURE DIVISION USING gr-fx.
    IF fn-gen(gr-fx) = 1 AND fn-rgbad(gr-fx) = 1 AND fn-rglen(gr-fx) > 0
        MOVE SPACES TO gmsg
        STRING "Generator return type must be a supertype of Generator, "
            g-heap(fn-rgoff(gr-fx):fn-rglen(gr-fx)) " given\" DELIMITED BY SIZE INTO gmsg
        CALL "rt_fatal_msg" USING gmsg
    END-IF
    GOBACK.
END PROGRAM ps_genret.
