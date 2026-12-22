>>SOURCE FORMAT IS FREE
*> Stack machine. Locals of frame f are the cells fr-base(f) .. and the
*> operand stack grows above them. A cell of type T-REF holds a box index in
*> its handle field.

*> vm_main: set up the main frame and run the program
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_main.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i BINARY-LONG.
PROCEDURE DIVISION.
    MOVE 1 TO g-fp
    MOVE 1 TO fr-func(1) fr-base(1)
    MOVE 0 TO fr-retpc(1) fr-argc(1) fr-extra(1) fr-dyn(1) fr-flags(1) fr-closure(1)
    MOVE 0 TO fr-this(1) fr-class(1) fr-static(1) fr-gen(1)
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > fn-nlocals(1)
        MOVE T-UNDEF TO sk-t(i)
        MOVE 0 TO sk-h(i) sk-i(i)
    END-PERFORM
    MOVE fn-nlocals(1) TO g-sp fr-nl(1)
    CALL "web_globals"
    MOVE 0 TO g-ncl
    MOVE fn-entry(1) TO g-pc
    CALL "vm_run"
    *> shutdown functions also run after a fatal error or uncaught exception
    *> (the message is already printed); a fatal inside one stops the rest
    MOVE 0 TO g-halt
    CALL "shutdown_run"
    GOBACK.
END PROGRAM vm_main.

*> ---------------------------------------------------------------------------
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_run IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 zero-n BINARY-LONG VALUE 0.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 four-n BINARY-LONG VALUE 4.
LOCAL-STORAGE SECTION.
01 pcv    BINARY-LONG.
01 vop    BINARY-LONG.
01 va     BINARY-LONG.
01 vb     BINARY-LONG.
01 ix     BINARY-LONG.
01 j      BINARY-LONG.
01 k      BINARY-LONG.
01 bx     BINARY-LONG.
01 flag   BINARY-LONG.
01 clo-h BINARY-LONG.
01 sw-cell.
   05 sw-t  BINARY-LONG.
   05 sw-h  BINARY-LONG.
   05 sw-i  BINARY-DOUBLE SIGNED.
01 h      BINARY-LONG.
01 n      BINARY-LONG.
01 slot   BINARY-LONG.
01 sf-cls BINARY-LONG.
01 sf-n   BINARY-LONG.
01 sx     BINARY-LONG.
01 sj     BINARY-LONG.
01 st     BINARY-LONG.
01 r64    BINARY-DOUBLE SIGNED.
01 cp     USAGE POINTER.
01 tmp.
   05 tmp-t BINARY-LONG.
   05 tmp-h BINARY-LONG.
   05 tmp-i BINARY-DOUBLE SIGNED.
01 kv.
   05 kv-t BINARY-LONG.
   05 kv-h BINARY-LONG.
   05 kv-i BINARY-DOUBLE SIGNED.
01 msg    PIC X(256).
01 nm     PIC X(64).
01 p      BINARY-LONG.
01 l      BINARY-LONG.
01 num-ed PIC -(20)9.
01 ref-msg PIC X(256).
01 fekey  PIC X(16).
LINKAGE SECTION.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION.
DISPATCH.
    IF g-halt NOT = 0 GO TO L-HALTED END-IF
    MOVE g-pc TO pcv
    ADD 1 TO g-pc
    MOVE c-a(pcv) TO va
    MOVE c-b(pcv) TO vb
    IF c-line(pcv) NOT = 0 MOVE c-line(pcv) TO g-line END-IF
    MOVE c-op(pcv) TO vop
    GO TO L-CONST L-LOAD L-LOADQ L-STORE L-STOREP L-POP L-DUP L-BIN L-UN L-JMP
          L-JMPF L-JMPT L-JMPFK L-JMPTK L-JMPNNK L-BOOL L-ECHO L-CAST L-NEWARR
          L-APPENDLIT L-SETLIT L-SPREADLIT L-FETCHDIM L-FETCHDIMQ L-BASEL
          L-ASSIGNDIM L-OPDIM L-INCDECDIM L-UNSETDIM L-REFDIM L-APPENDKEY
          L-LOADREF L-BINDREF L-ASSIGNREFDIM L-INCDEC L-CONCATL L-INITF
          L-INITDYN L-SENDVAL L-SENDVAR L-SENDREF L-SENDSPREAD L-CHKREF
          L-DOCALL L-RET L-RETNULL L-RECVDEF L-STATICCHK L-STATICSET
          L-STATICBIND L-GLOBALBIND L-FERESET L-FEFETCH L-FERESETREF
          L-FEFETCHREF L-ISSET L-EMPTY L-UNSETVAR L-SILENCE L-UNSILENCE L-EXIT
          L-CONSTFETCH L-CLOSURE L-BINDUSE L-LOADVV L-BASEVV L-CASEEQ
          L-MATCHERR L-DECLFUNC L-DECLCONST L-LISTFETCH L-HALT L-BASEG
          L-LOADGLOBALS L-UNSUPPORTED L-TRYBEGIN L-TRYEND L-CATCHTEST
          L-RETHROW L-THROW L-UNSUPPORTED L-UNSUPPORTED L-INSTANCEOF L-TAKERET
          L-THROWERR L-OBJCLASS L-UNSUPPORTED L-DECLCLASS L-UNSUPPORTED L-PROPGET
          L-PROPSET L-PROPLOC L-SPROPLOC L-SPROPGET L-UNSETPROP
          L-CLSCONST L-CLSNAME L-NEW L-INITCTOR L-INITM L-INITS L-CLONE
          L-UNSUPPORTED L-INCDECPROP L-DUP2 L-GENSTART L-YIELD L-YFSTART
          L-YFROM L-MAKECLOS L-CLSCONSTD
        DEPENDING ON vop
    GO TO DISPATCH.

L-CONST.
    ADD 1 TO g-sp
    MOVE g-const(va) TO g-stk(g-sp)
    GO TO DISPATCH.

L-LOAD.
    COMPUTE ix = fr-base(g-fp) + va - 1
    ADD 1 TO g-sp
    EVALUATE sk-t(ix)
        WHEN T-REF
            MOVE sk-h(ix) TO bx
            MOVE g-box(bx) TO g-stk(g-sp)
        WHEN T-UNDEF
            PERFORM WARN-UNDEF
            MOVE T-NULL TO sk-t(g-sp)
            MOVE 0 TO sk-h(g-sp) sk-i(g-sp)
        WHEN OTHER
            MOVE g-stk(ix) TO g-stk(g-sp)
    END-EVALUATE
    GO TO DISPATCH.

L-LOADQ.
    COMPUTE ix = fr-base(g-fp) + va - 1
    ADD 1 TO g-sp
    EVALUATE sk-t(ix)
        WHEN T-REF
            MOVE sk-h(ix) TO bx
            MOVE g-box(bx) TO g-stk(g-sp)
        WHEN T-UNDEF
            MOVE T-NULL TO sk-t(g-sp)
            MOVE 0 TO sk-h(g-sp) sk-i(g-sp)
        WHEN OTHER
            MOVE g-stk(ix) TO g-stk(g-sp)
    END-EVALUATE
    GO TO DISPATCH.

L-STORE.
    PERFORM STORE-LOCAL
    GO TO DISPATCH.

L-STOREP.
    PERFORM STORE-LOCAL
    SUBTRACT 1 FROM g-sp
    GO TO DISPATCH.

L-POP.
    SUBTRACT 1 FROM g-sp
    GO TO DISPATCH.

L-DUP.
    MOVE g-stk(g-sp) TO g-stk(g-sp + 1)
    ADD 1 TO g-sp
    GO TO DISPATCH.

L-BIN.
    COMPUTE j = g-sp - 1
    *> vb 1: the right operand was pushed first (a plain variable on the left
    *> is read after it, as PHP does), so swap the two operands back
    IF vb = 1
        MOVE g-stk(j) TO sw-cell
        MOVE g-stk(g-sp) TO g-stk(j)
        MOVE sw-cell TO g-stk(g-sp)
    END-IF
    IF sk-t(j) = T-INT AND sk-t(g-sp) = T-INT
        EVALUATE va
            WHEN B-LT
                IF sk-i(j) < sk-i(g-sp) MOVE T-TRUE TO sk-t(j) ELSE MOVE T-FALSE TO sk-t(j) END-IF
                MOVE 0 TO sk-i(j)
                SUBTRACT 1 FROM g-sp
                GO TO DISPATCH
            WHEN B-LE
                IF sk-i(j) <= sk-i(g-sp) MOVE T-TRUE TO sk-t(j) ELSE MOVE T-FALSE TO sk-t(j) END-IF
                MOVE 0 TO sk-i(j)
                SUBTRACT 1 FROM g-sp
                GO TO DISPATCH
            WHEN B-ADD
                *> fast path only for small values, which cannot overflow
                IF sk-i(j) < 1000000000000000 AND sk-i(j) > -1000000000000000
                        AND sk-i(g-sp) < 1000000000000000 AND sk-i(g-sp) > -1000000000000000
                    ADD sk-i(g-sp) TO sk-i(j)
                    SUBTRACT 1 FROM g-sp
                    GO TO DISPATCH
                END-IF
            WHEN B-SUB
                IF sk-i(j) < 1000000000000000 AND sk-i(j) > -1000000000000000
                        AND sk-i(g-sp) < 1000000000000000 AND sk-i(g-sp) > -1000000000000000
                    SUBTRACT sk-i(g-sp) FROM sk-i(j)
                    SUBTRACT 1 FROM g-sp
                    GO TO DISPATCH
                END-IF
        END-EVALUATE
    END-IF
    CALL "op_binary" USING va g-stk(j) g-stk(g-sp) g-stk(j)
    SUBTRACT 1 FROM g-sp
    GO TO DISPATCH.

L-UN.
    CALL "op_unary" USING va g-stk(g-sp)
    GO TO DISPATCH.

L-JMP.
    MOVE va TO g-pc
    GO TO DISPATCH.

L-JMPF.
    PERFORM TOP-BOOL
    SUBTRACT 1 FROM g-sp
    IF flag = 0 MOVE va TO g-pc END-IF
    GO TO DISPATCH.

L-JMPT.
    PERFORM TOP-BOOL
    SUBTRACT 1 FROM g-sp
    IF flag = 1 MOVE va TO g-pc END-IF
    GO TO DISPATCH.

L-JMPFK.
    PERFORM TOP-BOOL
    IF flag = 0
        MOVE va TO g-pc
    ELSE
        SUBTRACT 1 FROM g-sp
    END-IF
    GO TO DISPATCH.

L-JMPTK.
    PERFORM TOP-BOOL
    IF flag = 1
        MOVE va TO g-pc
    ELSE
        SUBTRACT 1 FROM g-sp
    END-IF
    GO TO DISPATCH.

L-JMPNNK.
    IF sk-t(g-sp) = T-NULL OR sk-t(g-sp) = T-UNDEF
        SUBTRACT 1 FROM g-sp
    ELSE
        MOVE va TO g-pc
    END-IF
    GO TO DISPATCH.

L-BOOL.
    PERFORM TOP-BOOL
    IF flag = 1 MOVE T-TRUE TO sk-t(g-sp) ELSE MOVE T-FALSE TO sk-t(g-sp) END-IF
    MOVE 0 TO sk-h(g-sp) sk-i(g-sp)
    GO TO DISPATCH.

L-ECHO.
    IF sk-t(g-sp) = T-STRING
        CALL "out_str" USING g-stk(g-sp)
    ELSE
        CALL "val_str" USING g-stk(g-sp) tmp
        CALL "out_str" USING tmp
    END-IF
    SUBTRACT 1 FROM g-sp
    GO TO DISPATCH.

L-CAST.
    IF sk-t(g-sp) = T-REF
        *> a reference (by-reference return): the cast changes the box it names
        CALL "op_cast" USING va g-box(sk-h(g-sp))
    ELSE
        CALL "op_cast" USING va g-stk(g-sp)
    END-IF
    GO TO DISPATCH.

L-NEWARR.
    ADD 1 TO g-sp
    CALL "arr_new_cell" USING g-stk(g-sp)
    GO TO DISPATCH.

L-APPENDLIT.
    COMPUTE j = g-sp - 1
    MOVE sk-h(j) TO h
    PERFORM SHARE-TOP
    CALL "arr_append" USING h g-stk(g-sp) st
    SUBTRACT 1 FROM g-sp
    GO TO DISPATCH.

L-SETLIT.
    COMPUTE j = g-sp - 2
    COMPUTE k = g-sp - 1
    MOVE sk-h(j) TO h
    PERFORM SHARE-TOP
    CALL "arr_norm_key" USING g-stk(k) kv st
    IF st NOT = 0
        CALL "rt_throw" USING "TypeError\" "Illegal offset type\"
    ELSE
        CALL "arr_set" USING h kv g-stk(g-sp)
    END-IF
    SUBTRACT 2 FROM g-sp
    GO TO DISPATCH.

L-SPREADLIT.
    IF sk-t(g-sp) = T-UOBJ CALL "vm_unpack" END-IF
    CALL "vm_spread" USING va
    GO TO DISPATCH.

L-FETCHDIM.
    COMPUTE j = g-sp - 1
    CALL "vm_fetch" USING g-stk(j) g-stk(g-sp) zero-n g-stk(j)
    SUBTRACT 1 FROM g-sp
    GO TO DISPATCH.

L-FETCHDIMQ.
    COMPUTE j = g-sp - 1
    COMPUTE k = 1 + va
    CALL "vm_fetch" USING g-stk(j) g-stk(g-sp) k g-stk(j)
    SUBTRACT 1 FROM g-sp
    GO TO DISPATCH.

L-BASEL.
    COMPUTE ix = fr-base(g-fp) + va - 1
    ADD 1 TO g-sp
    MOVE T-LOC TO sk-t(g-sp)
    MOVE 1 TO sk-h(g-sp)
    MOVE ix TO sk-i(g-sp)
    GO TO DISPATCH.

L-ASSIGNDIM.
    CALL "vm_assign_dim" USING va
    GO TO DISPATCH.

L-OPDIM.
    CALL "vm_op_dim" USING va vb
    GO TO DISPATCH.

L-INCDECDIM.
    CALL "vm_incdec_dim" USING va vb
    GO TO DISPATCH.

L-UNSETDIM.
    CALL "vm_unset_dim" USING va
    GO TO DISPATCH.

L-REFDIM.
    CALL "vm_ref_dim" USING va
    GO TO DISPATCH.

L-APPENDKEY.
    ADD 1 TO g-sp
    MOVE T-APPEND TO sk-t(g-sp)
    MOVE 0 TO sk-h(g-sp) sk-i(g-sp)
    GO TO DISPATCH.

L-LOADREF.
    COMPUTE ix = fr-base(g-fp) + va - 1
    CALL "vm_box" USING g-stk(ix)
    ADD 1 TO g-sp
    MOVE g-stk(ix) TO g-stk(g-sp)
    GO TO DISPATCH.

L-BINDREF.
    COMPUTE ix = fr-base(g-fp) + va - 1
    IF sk-t(g-sp) NOT = T-REF
        CALL "vm_box" USING g-stk(g-sp)
    END-IF
    MOVE g-stk(g-sp) TO g-stk(ix)
    MOVE sk-h(ix) TO bx
    MOVE g-box(bx) TO g-stk(g-sp)
    GO TO DISPATCH.

L-ASSIGNREFDIM.
    CALL "vm_assign_ref_dim" USING va
    GO TO DISPATCH.

L-INCDEC.
    COMPUTE ix = fr-base(g-fp) + va - 1
    DIVIDE vb BY 4 GIVING k REMAINDER n
    IF sk-t(ix) = T-REF
        MOVE sk-h(ix) TO bx
        SET cp TO ADDRESS OF g-box(bx)
    ELSE
        SET cp TO ADDRESS OF g-stk(ix)
    END-IF
    SET ADDRESS OF cell TO cp
    IF c-t = T-UNDEF
        PERFORM WARN-UNDEF
        MOVE T-NULL TO c-t
    END-IF
    ADD 1 TO g-sp
    CALL "vm_incdec" USING cell n g-stk(g-sp)
    IF k = 1 SUBTRACT 1 FROM g-sp END-IF
    GO TO DISPATCH.

L-CONCATL.
    COMPUTE ix = fr-base(g-fp) + va - 1
    IF sk-t(ix) = T-REF
        MOVE sk-h(ix) TO bx
        SET cp TO ADDRESS OF g-box(bx)
    ELSE
        SET cp TO ADDRESS OF g-stk(ix)
    END-IF
    SET ADDRESS OF cell TO cp
    IF c-t = T-UNDEF
        PERFORM WARN-UNDEF
        MOVE T-NULL TO c-t
    END-IF
    IF c-t NOT = T-STRING
        CALL "val_str" USING cell cell
    END-IF
    IF sk-t(g-sp) NOT = T-STRING
        CALL "val_str" USING g-stk(g-sp) g-stk(g-sp)
    END-IF
    CALL "str_concat" USING cell g-stk(g-sp) cell
    IF vb = 1
        SUBTRACT 1 FROM g-sp
    ELSE
        MOVE cell TO g-stk(g-sp)
    END-IF
    GO TO DISPATCH.

L-INITF.
    IF g-ncl >= 4999
        CALL "rt_fatal_msg" USING "Call stack too deep\"
        GO TO DISPATCH
    END-IF
    ADD 1 TO g-ncl
    COMPUTE cl-base(g-ncl) = g-sp + 1
    MOVE 0 TO cl-closure(g-ncl)
    MOVE 0 TO cl-this(g-ncl) cl-scope(g-ncl) cl-static(g-ncl) cl-mgh(g-ncl)
    MOVE -1 TO cl-mgl(g-ncl)
    MOVE g-fp TO cl-fp(g-ncl)
    MOVE g-line TO cl-line(g-ncl)
    MOVE -1 TO cl-argc(g-ncl)
    IF vb = 0
        MOVE 1 TO cl-kind(g-ncl)
        MOVE va TO cl-func(g-ncl)
        MOVE fn-refmask(va) TO cl-refmask(g-ncl)
    ELSE
        MOVE 2 TO cl-kind(g-ncl)
        MOVE 0 TO cl-func(g-ncl)
        CALL "vm_builtin_name" USING g-const(va) cl-name(g-ncl) cl-refmask(g-ncl)
    END-IF
    GO TO DISPATCH.

L-INITDYN.
    MOVE g-stk(g-sp) TO tmp
    SUBTRACT 1 FROM g-sp
    CALL "vm_pending" USING tmp
    GO TO DISPATCH.

L-SENDVAL.
    *> va = 1: a function result sent to a by-reference parameter
    IF va = 1 AND g-silence = 0
        CALL "rt_message" USING "Notice\" "Only variables should be passed by reference\" g-line
    END-IF
    PERFORM SEND-SHARE
    GO TO DISPATCH.

L-SENDVAR.
    PERFORM SEND-SHARE
    GO TO DISPATCH.

SEND-SHARE.
    IF sk-t(g-sp) = T-ARRAY AND cl-kind(g-ncl) = 1
        PERFORM SHARE-TOP
    END-IF.

L-SENDREF.
    GO TO DISPATCH.

L-SENDSPREAD.
    IF sk-t(g-sp) = T-UOBJ
        CALL "vm_unpack"
        IF vb = 0 AND sk-t(g-sp) = T-ARRAY
            CALL "vm_warn_unpack" USING va sk-h(g-sp)
        END-IF
    END-IF
    CALL "vm_send_spread" USING va vb
    GO TO DISPATCH.

L-CHKREF.
    *> va = argument number; jump to vb when that parameter is by value
    MOVE 0 TO flag
    IF va <= 31
        COMPUTE n = 2 ** (va - 1)
        DIVIDE cl-refmask(g-ncl) BY n GIVING k
        DIVIDE k BY 2 GIVING k REMAINDER flag
    END-IF
    IF flag = 0 MOVE vb TO g-pc END-IF
    GO TO DISPATCH.

L-DOCALL.
    *> g-retbox names the box of a by-reference return; clear it before the
    *> call, since a method's return runs inside vm_invoke and sets it there
    MOVE 0 TO g-retbox
    *> vb: the call's named-argument table (0 none), read by vm_invoke
    MOVE vb TO g-nmsite
    CALL "vm_invoke" USING zero-n
    GO TO DISPATCH.

L-RET.
    PERFORM UNTIL g-nhnd = 0
        IF hn-fp(g-nhnd) < g-fp EXIT PERFORM END-IF
        SUBTRACT 1 FROM g-nhnd
    END-PERFORM
    MOVE 0 TO g-retbox
    IF sk-t(g-sp) = T-REF
        MOVE sk-h(g-sp) TO g-retbox
        MOVE sk-h(g-sp) TO bx
        MOVE g-box(bx) TO g-stk(g-sp)
    END-IF
    MOVE g-stk(g-sp) TO tmp
    IF g-fp = 1
        GOBACK
    END-IF
    MOVE fr-flags(g-fp) TO flag
    IF flag = 4
        *> a generator's body returned: it is finished
        CALL "gen_return" USING tmp
        GOBACK
    END-IF
    IF flag = 2
        *> the body of an eval: the value stays on top of the stack for bi_eval
        SUBTRACT 1 FROM g-fp
        GOBACK
    END-IF
    IF fn-rtlen(fr-func(g-fp)) > 0
        *> a declared int, float or bool return type converts the value
        CALL "prop_type_check" USING tmp fn-rtoff(fr-func(g-fp))
            fn-rtlen(fr-func(g-fp)) 0 st
    END-IF
    MOVE fr-base(g-fp) TO ix
    MOVE fr-retpc(g-fp) TO g-pc
    MOVE fr-line(g-fp) TO g-line
    SUBTRACT 1 FROM g-fp
    MOVE tmp TO g-stk(ix)
    MOVE ix TO g-sp
    IF flag = 1 OR flag = 5 GOBACK END-IF
    GO TO DISPATCH.

L-RETNULL.
    ADD 1 TO g-sp
    MOVE T-NULL TO sk-t(g-sp)
    MOVE 0 TO sk-h(g-sp) sk-i(g-sp)
    GO TO L-RET.

L-RECVDEF.
    COMPUTE ix = fr-base(g-fp) + va - 1
    IF sk-t(ix) NOT = T-UNDEF MOVE vb TO g-pc END-IF
    GO TO DISPATCH.

L-STATICCHK.
    MOVE fr-class(g-fp) TO sf-cls
    MOVE va TO sf-n
    PERFORM STATIC-FIND
    IF sx NOT = 0
        IF stc-box(sx) NOT = 0 MOVE vb TO g-pc END-IF
    END-IF
    GO TO DISPATCH.

L-STATICSET.
    PERFORM SHARE-TOP
    CALL "vm_box" USING g-stk(g-sp)
    MOVE fr-class(g-fp) TO sf-cls
    MOVE va TO sf-n
    PERFORM STATIC-FIND
    IF sx = 0
        ADD 1 TO g-nstc
        MOVE g-nstc TO sx
        MOVE sf-cls TO stc-cls(sx)
        MOVE sf-n TO stc-n(sx)
    END-IF
    IF stc-box(sx) = 0
        MOVE sk-h(g-sp) TO stc-box(sx)
    END-IF
    SUBTRACT 1 FROM g-sp
    GO TO DISPATCH.

L-STATICBIND.
    COMPUTE ix = fr-base(g-fp) + va - 1
    MOVE fr-class(g-fp) TO sf-cls
    MOVE vb TO sf-n
    PERFORM STATIC-FIND
    MOVE T-REF TO sk-t(ix)
    MOVE stc-box(sx) TO sk-h(ix)
    MOVE 0 TO sk-i(ix)
    GO TO DISPATCH.

*> find the g-stc entry of (sf-cls, sf-n); sx = its index or 0
STATIC-FIND.
    MOVE 0 TO sx
    PERFORM VARYING sj FROM 1 BY 1 UNTIL sj > g-nstc OR sx NOT = 0
        IF stc-cls(sj) = sf-cls AND stc-n(sj) = sf-n
            MOVE sj TO sx
        END-IF
    END-PERFORM.

L-GLOBALBIND.
    COMPUTE j = fr-base(1) + vb - 1
    CALL "vm_box" USING g-stk(j)
    COMPUTE ix = fr-base(g-fp) + va - 1
    MOVE g-stk(j) TO g-stk(ix)
    GO TO DISPATCH.

L-FERESET.
    IF sk-t(g-sp) = T-ARRAY
        PERFORM SHARE-TOP
        MOVE T-ITER TO sk-t(g-sp)
        MOVE 0 TO sk-i(g-sp)
    ELSE
        IF sk-t(g-sp) = T-UOBJ
            CALL "iter_reset"
        ELSE
            PERFORM FOREACH-BAD
            MOVE vb TO g-pc
        END-IF
    END-IF
    GO TO DISPATCH.

L-FEFETCH.
    IF sk-t(g-sp) = T-OITER
        GO TO FEFETCH-OBJ
    END-IF
    IF sk-t(g-sp) = T-GITER
        CALL "iter_fetch" USING va vb
        GO TO DISPATCH
    END-IF
    MOVE sk-h(g-sp) TO h
    MOVE sk-i(g-sp) TO n
    IF sk-t(g-sp) NOT = T-ITER
        MOVE va TO g-pc
        GO TO DISPATCH
    END-IF
    CALL "arr_next" USING h n
    IF n < 0
        MOVE va TO g-pc
        GO TO DISPATCH
    END-IF
    COMPUTE slot = a-base(h) + n
    COMPUTE sk-i(g-sp) = n + 1
    IF vb = 1
        ADD 1 TO g-sp
        CALL "arr_key" USING slot g-stk(g-sp)
    END-IF
    ADD 1 TO g-sp
    IF e-t(slot) = T-REF
        MOVE e-h(slot) TO bx
        MOVE g-box(bx) TO g-stk(g-sp)
    ELSE
        MOVE e-val(slot) TO g-stk(g-sp)
    END-IF
    GO TO DISPATCH.

*> foreach over an object (T-OITER: h = object, i = position): the next
*> public property, as prop_next finds it; then the key (b=1) and the value
FEFETCH-OBJ.
    MOVE sk-h(g-sp) TO h
    MOVE sk-i(g-sp) TO n
    CALL "prop_next" USING h n slot fekey
    IF slot < 0
        MOVE va TO g-pc
        GO TO DISPATCH
    END-IF
    MOVE n TO sk-i(g-sp)
    IF vb = 1
        ADD 1 TO g-sp
        MOVE fekey TO g-stk(g-sp)
    END-IF
    ADD 1 TO g-sp
    IF e-t(slot) = T-REF
        MOVE e-h(slot) TO bx
        MOVE g-box(bx) TO g-stk(g-sp)
    ELSE
        MOVE e-val(slot) TO g-stk(g-sp)
        IF sk-t(g-sp) = T-ARRAY
            CALL "arr_share" USING g-stk(g-sp)
        END-IF
    END-IF
    GO TO DISPATCH.

*> foreach by reference over an object: the next public property is boxed
*> in place (as an array element is) and its box is bound
FEFETCHREF-OBJ.
    MOVE sk-h(g-sp) TO h
    MOVE sk-i(g-sp) TO n
    CALL "prop_next" USING h n slot fekey
    IF slot < 0
        MOVE va TO g-pc
        GO TO DISPATCH
    END-IF
    MOVE n TO sk-i(g-sp)
    IF vb = 1
        ADD 1 TO g-sp
        CALL "arr_key" USING slot g-stk(g-sp)
    END-IF
    CALL "vm_box" USING e-val(slot)
    ADD 1 TO g-sp
    MOVE e-val(slot) TO g-stk(g-sp)
    GO TO DISPATCH.

L-FERESETREF.
    CALL "vm_fereset_ref" USING va
    IF sk-t(g-sp) NOT = T-ITER AND sk-t(g-sp) NOT = T-OITER
        MOVE vb TO g-pc
    END-IF
    GO TO DISPATCH.

L-FEFETCHREF.
    IF sk-t(g-sp) = T-OITER
        GO TO FEFETCHREF-OBJ
    END-IF
    MOVE sk-h(g-sp) TO h
    MOVE sk-i(g-sp) TO n
    IF sk-t(g-sp) NOT = T-ITER
        MOVE va TO g-pc
        GO TO DISPATCH
    END-IF
    CALL "arr_next" USING h n
    IF n < 0
        MOVE va TO g-pc
        GO TO DISPATCH
    END-IF
    COMPUTE slot = a-base(h) + n
    COMPUTE sk-i(g-sp) = n + 1
    IF vb = 1
        ADD 1 TO g-sp
        CALL "arr_key" USING slot g-stk(g-sp)
    END-IF
    CALL "vm_box" USING e-val(slot)
    ADD 1 TO g-sp
    MOVE e-val(slot) TO g-stk(g-sp)
    GO TO DISPATCH.

L-ISSET.
    IF sk-t(g-sp) = T-NULL OR sk-t(g-sp) = T-UNDEF
        MOVE T-FALSE TO sk-t(g-sp)
    ELSE
        MOVE T-TRUE TO sk-t(g-sp)
    END-IF
    MOVE 0 TO sk-h(g-sp) sk-i(g-sp)
    GO TO DISPATCH.

L-EMPTY.
    PERFORM TOP-BOOL
    IF flag = 1 MOVE T-FALSE TO sk-t(g-sp) ELSE MOVE T-TRUE TO sk-t(g-sp) END-IF
    MOVE 0 TO sk-h(g-sp) sk-i(g-sp)
    GO TO DISPATCH.

L-UNSETVAR.
    COMPUTE ix = fr-base(g-fp) + va - 1
    MOVE T-UNDEF TO sk-t(ix)
    MOVE 0 TO sk-h(ix) sk-i(ix)
    GO TO DISPATCH.

L-SILENCE.
    ADD 1 TO g-silence
    GO TO DISPATCH.

L-UNSILENCE.
    IF g-silence > 0 SUBTRACT 1 FROM g-silence END-IF
    GO TO DISPATCH.

L-EXIT.
    IF va = 1
        IF sk-t(g-sp) = T-INT
            DIVIDE sk-i(g-sp) BY 256 GIVING r64 REMAINDER g-exit
        ELSE
            CALL "val_str" USING g-stk(g-sp) tmp
            CALL "out_str" USING tmp
        END-IF
    END-IF
    MOVE 1 TO g-halt
    GOBACK.

L-CONSTFETCH.
    ADD 1 TO g-sp
    CALL "vm_const" USING g-const(va) g-stk(g-sp)
    GO TO DISPATCH.

L-CLOSURE.
    IF g-nclos >= 99999
        CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
        GO TO DISPATCH
    END-IF
    *> a closure is an object: it takes an object id, as in PHP
    CALL "obj_new" USING CLS-CLOSURE clo-h
    ADD 1 TO g-nclos
    MOVE va TO co-func(g-nclos)
    MOVE 0 TO co-bound(g-nclos) co-this(g-nclos)
    MOVE fr-class(g-fp) TO co-scope(g-nclos)
    MOVE fr-static(g-fp) TO co-stat(g-nclos)
    IF fn-static(va) = 0
        MOVE fr-this(g-fp) TO co-this(g-nclos)
    END-IF
    ADD 1 TO g-sp
    MOVE T-CLOSURE TO sk-t(g-sp)
    MOVE g-nclos TO sk-h(g-sp)
    MOVE 0 TO sk-i(g-sp)
    GO TO DISPATCH.

L-BINDUSE.
    COMPUTE j = g-sp - 1
    MOVE sk-h(j) TO h
    PERFORM SHARE-TOP
    IF co-bound(h) = 0
        CALL "arr_alloc" USING co-bound(h)
    END-IF
    CALL "arr_set" USING co-bound(h) g-const(va) g-stk(g-sp)
    SUBTRACT 1 FROM g-sp
    GO TO DISPATCH.

L-LOADVV.
    CALL "vm_varvar" USING va
    GO TO DISPATCH.

L-BASEVV.
    CALL "vm_varvar" USING two-n
    GO TO DISPATCH.

L-BASEG.
    CALL "vm_varvar" USING four-n
    GO TO DISPATCH.

L-CASEEQ.
    COMPUTE j = g-sp - 1
    IF va = 1
        CALL "val_ident" USING g-stk(j) g-stk(g-sp) flag
    ELSE
        CALL "val_eq" USING g-stk(j) g-stk(g-sp) flag
    END-IF
    IF flag = 1 MOVE T-TRUE TO sk-t(g-sp) ELSE MOVE T-FALSE TO sk-t(g-sp) END-IF
    MOVE 0 TO sk-h(g-sp) sk-i(g-sp)
    GO TO DISPATCH.

L-MATCHERR.
    MOVE SPACES TO msg
    EVALUATE sk-t(g-sp)
        WHEN T-INT
            MOVE sk-i(g-sp) TO num-ed
            STRING "Unhandled match case " FUNCTION TRIM(num-ed) "\"
                DELIMITED BY SIZE INTO msg
        WHEN T-STRING
            MOVE sk-i(g-sp) TO l
            IF l > 100 MOVE 100 TO l END-IF
            IF l > 0
                STRING "Unhandled match case '" g-heap(sk-h(g-sp):l) "'\"
                    DELIMITED BY SIZE INTO msg
            ELSE
                MOVE "Unhandled match case ''\" TO msg
            END-IF
        WHEN T-TRUE
            MOVE "Unhandled match case true\" TO msg
        WHEN T-FALSE
            MOVE "Unhandled match case false\" TO msg
        WHEN T-NULL
            MOVE "Unhandled match case null\" TO msg
        WHEN OTHER
            CALL "val_typename" USING g-stk(g-sp) nm
            STRING "Unhandled match case of type " DELIMITED BY SIZE
                nm DELIMITED BY "\" "\" DELIMITED BY SIZE INTO msg
    END-EVALUATE
    CALL "rt_throw" USING "UnhandledMatchError\" msg
    GO TO DISPATCH.

L-DECLFUNC.
    GO TO DISPATCH.

L-DECLCONST.
    PERFORM SHARE-TOP
    CALL "arr_find" USING g-constarr g-const(va) slot
    IF slot = 0
        CALL "arr_set" USING g-constarr g-const(va) g-stk(g-sp)
    ELSE
        CALL "rt_warn" USING "Constant already defined\"
    END-IF
    SUBTRACT 1 FROM g-sp
    GO TO DISPATCH.

L-LISTFETCH.
    COMPUTE j = g-sp - 1
    IF sk-t(j) = T-ARRAY
        CALL "vm_fetch" USING g-stk(j) g-stk(g-sp) zero-n g-stk(j)
    ELSE
        IF va = 1 AND sk-t(j) = T-STRING
            SUBTRACT 1 FROM g-sp
            CALL "rt_throw" USING "Error\" "Cannot create references to/from string offsets\"
            GO TO DISPATCH
        END-IF
        MOVE T-NULL TO sk-t(j)
        MOVE 0 TO sk-h(j) sk-i(j)
    END-IF
    SUBTRACT 1 FROM g-sp
    GO TO DISPATCH.

L-HALT.
    GOBACK.

L-LOADGLOBALS.
    ADD 1 TO g-sp
    CALL "vm_globals" USING g-stk(g-sp)
    GO TO DISPATCH.

*> ---- classes and objects (src/objs.cob, calls.cob) ------------------------
L-DECLCLASS.
    CALL "vm_declclass" USING va
    GO TO DISPATCH.

L-PROPGET.
    CALL "vm_propget" USING va
    GO TO DISPATCH.

L-PROPSET.
    CALL "vm_propset"
    GO TO DISPATCH.

L-PROPLOC.
    CALL "vm_proploc" USING va
    GO TO DISPATCH.

L-SPROPLOC.
    CALL "vm_sproploc" USING va
    GO TO DISPATCH.

L-SPROPGET.
    CALL "vm_spropget" USING va vb
    GO TO DISPATCH.

L-CLSCONST.
    CALL "vm_clsconst" USING va vb
    GO TO DISPATCH.

L-CLSCONSTD.
    CALL "vm_clsconstd" USING va
    GO TO DISPATCH.

L-CLSNAME.
    CALL "vm_clsname" USING va
    GO TO DISPATCH.

L-NEW.
    CALL "vm_new" USING va
    GO TO DISPATCH.

L-INITCTOR.
    CALL "vm_initctor"
    GO TO DISPATCH.

L-INITM.
    CALL "vm_initm" USING va
    GO TO DISPATCH.

L-INITS.
    CALL "vm_inits" USING va vb
    GO TO DISPATCH.

L-CLONE.
    CALL "vm_clone"
    GO TO DISPATCH.

L-INCDECPROP.
    CALL "vm_incdecprop" USING va
    GO TO DISPATCH.

L-DUP2.
    COMPUTE j = g-sp - 1
    MOVE g-stk(j) TO g-stk(g-sp + 1)
    MOVE g-stk(g-sp) TO g-stk(g-sp + 2)
    ADD 2 TO g-sp
    GO TO DISPATCH.

*> the body of a generator function: its frame, as it is now, becomes a
*> Generator object, which the call returns
L-GENSTART.
    CALL "gen_create"
    GO TO L-RET.

*> yield: the frame is saved in its generator and this vm_run ends
L-YIELD.
    CALL "gen_yield" USING va
    GOBACK.

L-YFSTART.
    CALL "gen_yfstart"
    GO TO DISPATCH.

L-YFROM.
    CALL "gen_yfrom" USING flag
    IF flag = 1 GOBACK END-IF
    GO TO DISPATCH.

L-MAKECLOS.
    CALL "vm_makeclos"
    GO TO DISPATCH.

L-UNSUPPORTED.
    EVALUATE va
        WHEN 1 CALL "unsupported" USING "class declarations\"
        WHEN 2 CALL "unsupported" USING "goto\"
        WHEN 3 CALL "unsupported" USING "objects\"
        WHEN 4 CALL "unsupported" USING "assignment target\"
        WHEN 5 CALL "unsupported" USING "exceptions\"
        WHEN 6 CALL "unsupported" USING "include and require\"
        WHEN 7 CALL "unsupported" USING "generators\"
        WHEN 9 CALL "unsupported" USING "named arguments\"
        WHEN 10 CALL "rt_fatal_msg" USING "$GLOBALS can only be modified using the $GLOBALS[$name] = $value syntax\"
        WHEN 11 CALL "rt_fatal_msg" USING "Cannot re-assign $this\"
        WHEN OTHER CALL "unsupported" USING "expression\"
    END-EVALUATE
    GO TO DISPATCH.

*> ---- exceptions -----------------------------------------------------------
L-HALTED.
    *> 2 = unwinding: resume at the innermost try if this vm_run opened it
    IF g-halt NOT = 2 OR g-nhnd = 0 GOBACK END-IF
    IF hn-depth(g-nhnd) NOT = g-vmdepth GOBACK END-IF
    MOVE hn-target(g-nhnd) TO g-pc
    MOVE hn-fp(g-nhnd) TO g-fp
    MOVE hn-sp(g-nhnd) TO g-sp
    MOVE hn-ncl(g-nhnd) TO g-ncl
    MOVE hn-silence(g-nhnd) TO g-silence
    SUBTRACT 1 FROM g-nhnd
    ADD 1 TO g-sp
    MOVE T-UOBJ TO sk-t(g-sp)
    MOVE g-excobj TO sk-h(g-sp)
    MOVE 0 TO sk-i(g-sp)
    MOVE 0 TO g-halt
    GO TO DISPATCH.

L-TRYBEGIN.
    IF g-nhnd >= 10000
        CALL "rt_fatal_msg" USING "Too many nested try blocks\"
        GO TO DISPATCH
    END-IF
    ADD 1 TO g-nhnd
    MOVE va TO hn-target(g-nhnd)
    MOVE g-fp TO hn-fp(g-nhnd)
    MOVE g-sp TO hn-sp(g-nhnd)
    MOVE g-ncl TO hn-ncl(g-nhnd)
    MOVE g-vmdepth TO hn-depth(g-nhnd)
    MOVE g-silence TO hn-silence(g-nhnd)
    GO TO DISPATCH.

L-TRYEND.
    IF g-nhnd > 0 SUBTRACT 1 FROM g-nhnd END-IF
    GO TO DISPATCH.

L-CATCHTEST.
    *> va: constant "TypeA|TypeB"; vb: where to go when none matches
    MOVE sk-h(g-sp) TO h
    MOVE kn-h(va) TO j
    COMPUTE k = kn-h(va) + kn-i(va)
    MOVE 0 TO flag
    PERFORM UNTIL j >= k OR flag = 1
        MOVE SPACES TO nm
        MOVE 0 TO l
        PERFORM UNTIL j >= k
            IF g-heap(j:1) = "|" EXIT PERFORM END-IF
            IF l < 48
                ADD 1 TO l
                MOVE g-heap(j:1) TO nm(l:1)
            END-IF
            ADD 1 TO j
        END-PERFORM
        ADD 1 TO j
        IF nm(1:1) = "\"
            MOVE nm(2:47) TO nm
        END-IF
        CALL "obj_instanceof" USING h nm flag
    END-PERFORM
    IF flag = 0 MOVE vb TO g-pc END-IF
    GO TO DISPATCH.

L-RETHROW.
    MOVE sk-h(g-sp) TO h
    SUBTRACT 1 FROM g-sp
    CALL "vm_throw" USING h
    GO TO DISPATCH.

L-THROW.
    IF sk-t(g-sp) = T-REF
        MOVE sk-h(g-sp) TO bx
        MOVE g-box(bx) TO g-stk(g-sp)
    END-IF
    IF sk-t(g-sp) NOT = T-UOBJ
        CALL "rt_throw" USING "Error\" "Can only throw objects\"
        GO TO DISPATCH
    END-IF
    MOVE sk-h(g-sp) TO h
    MOVE CLS-THROWABLE TO k
    CALL "cls_isa" USING uo-cls(h) k flag
    IF flag = 0
        CALL "rt_throw" USING "Error\" "Cannot throw objects that do not implement Throwable\"
        GO TO DISPATCH
    END-IF
    CALL "vm_throw" USING h
    GO TO DISPATCH.

*> UNSETPROP: stack obj name -> (nothing); unset($o->name)
L-UNSETPROP.
    COMPUTE j = g-sp - 1
    CALL "prop_unset" USING g-stk(j) g-stk(g-sp)
    SUBTRACT 2 FROM g-sp
    GO TO DISPATCH.

*> TAKERET a: 0 = assign by reference from a call, 1 = return by reference
*> of a call, 2 = return of a non-variable. Binds to the box of a by-reference
*> return when there is one (g-retbox), else boxes the value with a notice.
L-TAKERET.
    IF va NOT = 2 AND va NOT = 3 AND g-retbox > 0
        MOVE T-REF TO sk-t(g-sp)
        MOVE g-retbox TO sk-h(g-sp)
        MOVE 0 TO sk-i(g-sp)
        MOVE 0 TO g-retbox
    ELSE
        IF g-silence = 0
            IF va = 0
                CALL "rt_message" USING "Notice\"
                    "Only variables should be assigned by reference\" g-line
            ELSE
                IF va = 3
                    CALL "rt_message" USING "Notice\"
                        "Only variable references should be yielded by reference\" g-line
                ELSE
                    CALL "rt_message" USING "Notice\"
                        "Only variable references should be returned by reference\" g-line
                END-IF
            END-IF
        END-IF
        CALL "vm_box" USING g-stk(g-sp)
    END-IF
    GO TO DISPATCH.

L-THROWERR.
    *> va: constant holding the message of an Error for a by-reference argument
    MOVE SPACES TO ref-msg
    MOVE kn-i(va) TO l
    IF l > 0 AND l < 256
        MOVE g-heap(kn-h(va):l) TO ref-msg(1:l)
    END-IF
    MOVE "\" TO ref-msg(l + 1:1)
    *> no call of this function was made yet: drop the frames that INITF
    *> pushed for the pending calls (they were pushed by the current function)
    PERFORM UNTIL g-ncl = 0 OR cl-fp(g-ncl) NOT = g-fp
        SUBTRACT 1 FROM g-ncl
    END-PERFORM
    CALL "rt_throw" USING "Error\" ref-msg
    GO TO DISPATCH.

L-OBJCLASS.
    *> $obj::class: the top value becomes the class name of the object
    MOVE CO-STACK TO k
    CALL "vm_clsname" USING k
    GO TO DISPATCH.

*> INSTANCEOF a: class operand; CO-STACK: the name or object is on top
L-INSTANCEOF.
    CALL "vm_instanceof" USING va
    GO TO DISPATCH.

*> ---- helpers --------------------------------------------------------------
STORE-LOCAL.
    PERFORM SHARE-TOP
    COMPUTE ix = fr-base(g-fp) + va - 1
    IF sk-t(ix) = T-REF
        MOVE sk-h(ix) TO bx
        MOVE g-stk(g-sp) TO g-box(bx)
    ELSE
        MOVE g-stk(g-sp) TO g-stk(ix)
    END-IF.

SHARE-TOP.
    IF sk-t(g-sp) = T-ARRAY
        MOVE sk-h(g-sp) TO n
        IF a-flags(n) = 0 OR a-flags(n) = 2
            ADD 1 TO a-flags(n)
        END-IF
    END-IF.

TOP-BOOL.
    EVALUATE sk-t(g-sp)
        WHEN T-TRUE MOVE 1 TO flag
        WHEN T-FALSE MOVE 0 TO flag
        WHEN OTHER CALL "val_bool" USING g-stk(g-sp) flag
    END-EVALUATE.

*> va is the slot number of the current function
WARN-UNDEF.
    MOVE fr-func(g-fp) TO n
    COMPUTE k = fn-vars(n) + va - 1
    MOVE vn-len(k) TO l
    IF va = fn-this(n)
        CALL "rt_throw" USING "Error\" "Using $this when not in object context\"
        EXIT PARAGRAPH
    END-IF
    IF l > 200 MOVE 200 TO l END-IF
    MOVE SPACES TO msg
    IF l > 0
        STRING "Undefined variable $" g-heap(vn-off(k):l) "\" DELIMITED BY SIZE INTO msg
    ELSE
        MOVE "Undefined variable\" TO msg
    END-IF
    CALL "rt_warn" USING msg
    DIVIDE vb BY 4 GIVING k REMAINDER n.

FOREACH-BAD.
    CALL "val_typename" USING g-stk(g-sp) nm
    MOVE SPACES TO msg
    STRING "foreach() argument must be of type array|object, " DELIMITED BY SIZE
        nm DELIMITED BY "\"
        " given\" DELIMITED BY SIZE INTO msg
    CALL "rt_warn" USING msg.
END PROGRAM vm_run.
