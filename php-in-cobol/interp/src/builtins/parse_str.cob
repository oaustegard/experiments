>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_parse_str.
*> parse_str(string, &result): split "a=1&b[]=2" into a new array, decoding
*> %XX and '+', and nesting bracketed names as PHP does. Result: null.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==sc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==vc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ko==.
COPY "cell.cpy" REPLACING ==:X:== BY ==rc==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 soff  BINARY-LONG.
01 slen  BINARY-LONG.
01 pp    BINARY-LONG.
01 pend  BINARY-LONG.
01 peq   BINARY-LONG.
01 nend  BINARY-LONG.
01 drf   BINARY-LONG.
01 drt   BINARY-LONG.
01 dlen  BINARY-LONG.
01 xx    BINARY-LONG.
01 ch1   PIC X.
01 hc    PIC X.
01 hv    BINARY-LONG.
01 hv1   BINARY-LONG.
01 hv2   BINARY-LONG.
01 escok BINARY-LONG.
01 bv    BINARY-LONG.
01 nl    BINARY-LONG.
01 nst   BINARY-LONG.
01 bpos  BINARY-LONG.
01 bl    BINARY-LONG.
01 jj    BINARY-LONG.
01 kk    BINARY-LONG.
01 nidx  BINARY-LONG.
01 goon  BINARY-LONG.
01 flat  BINARY-LONG.
01 vl    BINARY-LONG.
01 mm    BINARY-LONG.
01 app   BINARY-LONG.
01 slot  BINARY-LONG.
01 st2   BINARY-LONG.
01 cu    BINARY-LONG.
01 nh    BINARY-LONG.
01 bb    BINARY-LONG.
01 boxn  BINARY-LONG.
01 ixs-tab.
   05 ixs BINARY-LONG OCCURS 32 TIMES.
   05 ixl BINARY-LONG OCCURS 32 TIMES.
01 dbuf PIC X(4194304).
01 nbuf PIC X(4194304).
01 vbuf PIC X(4194304).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 2 TO BI-REFMASK        *> parameter 2 is by reference
        GOBACK
    END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n sc
    MOVE sc-h TO soff
    MOVE sc-i TO slen
    CALL "arr_alloc" USING nh
    MOVE T-ARRAY TO rc-t
    MOVE nh TO rc-h
    MOVE 0 TO rc-i
    MOVE 1 TO pp
    PERFORM UNTIL pp > slen
        *> the pair runs to the next '&'
        MOVE pp TO pend
        PERFORM UNTIL pend > slen
            IF g-heap(soff + pend - 1 : 1) = "&" EXIT PERFORM END-IF
            ADD 1 TO pend
        END-PERFORM
        *> the first '=' in the pair, if any
        MOVE 0 TO peq
        MOVE pp TO xx
        PERFORM UNTIL xx >= pend
            IF g-heap(soff + xx - 1 : 1) = "=" MOVE xx TO peq EXIT PERFORM END-IF
            ADD 1 TO xx
        END-PERFORM
        IF peq > 0
            COMPUTE nend = peq - 1
        ELSE
            COMPUTE nend = pend - 1
        END-IF
        MOVE pp TO drf
        MOVE nend TO drt
        PERFORM DECODE-RANGE
        IF dlen > 0
            MOVE dlen TO nl
            MOVE dbuf(1:nl) TO nbuf(1:nl)
            PERFORM PARSE-NAME
            IF bl > 0
                IF peq > 0
                    COMPUTE drf = peq + 1
                    COMPUTE drt = pend - 1
                    PERFORM DECODE-RANGE
                ELSE
                    MOVE 0 TO dlen
                END-IF
                MOVE dlen TO vl
                IF vl > 0
                    MOVE dbuf(1:vl) TO vbuf(1:vl)
                END-IF
                CALL "str_make" USING vbuf vl vc
                PERFORM STORE-VALUE
            END-IF
        END-IF
        COMPUTE pp = pend + 1
    END-PERFORM
    *> the variable receives the new array
    COMPUTE bb = BI-BASE + two-n - 1
    IF sk-t(bb) = T-REF
        MOVE sk-h(bb) TO boxn
        MOVE rc TO g-box(boxn)
    ELSE
        MOVE rc TO g-stk(bb)
    END-IF
    GOBACK.

*> DECODE-RANGE: the source bytes drf..drt (1-based, inclusive) with %XX
*> and '+' decoded, into dbuf(1:dlen)
DECODE-RANGE.
    MOVE 0 TO dlen
    MOVE drf TO xx
    PERFORM UNTIL xx > drt
        MOVE g-heap(soff + xx - 1 : 1) TO ch1
        MOVE 0 TO escok
        IF ch1 = "%" AND xx + 2 <= drt
            MOVE g-heap(soff + xx : 1) TO hc
            PERFORM HEXVAL
            MOVE hv TO hv1
            MOVE g-heap(soff + xx + 1 : 1) TO hc
            PERFORM HEXVAL
            MOVE hv TO hv2
            IF hv1 >= 0 AND hv2 >= 0
                MOVE 1 TO escok
            END-IF
        END-IF
        IF escok = 1
            COMPUTE bv = hv1 * 16 + hv2
            ADD 1 TO dlen
            MOVE FUNCTION CHAR(bv + 1) TO dbuf(dlen:1)
            ADD 3 TO xx
        ELSE
            ADD 1 TO dlen
            IF ch1 = "+"
                MOVE " " TO dbuf(dlen:1)
            ELSE
                MOVE ch1 TO dbuf(dlen:1)
            END-IF
            ADD 1 TO xx
        END-IF
    END-PERFORM.

*> HEXVAL: hc is a hex digit -> hv 0..15, else hv -1
HEXVAL.
    MOVE -1 TO hv
    IF hc >= "0" AND hc <= "9"
        COMPUTE hv = FUNCTION ORD(hc) - FUNCTION ORD("0")
    END-IF
    IF hc >= "a" AND hc <= "f"
        COMPUTE hv = FUNCTION ORD(hc) - FUNCTION ORD("a") + 10
    END-IF
    IF hc >= "A" AND hc <= "F"
        COMPUTE hv = FUNCTION ORD(hc) - FUNCTION ORD("A") + 10
    END-IF.

*> PARSE-NAME: nbuf(1:nl) is a decoded name. Sets nst (start of the base
*> name), bl (its length), nidx and ixs/ixl (index offsets in nbuf, length 0
*> for "[]"). Mirrors PHP: leading spaces skipped, ' ' and '.' in the base
*> become '_', an unclosed first '[' becomes '_', a later unclosed one ends it.
PARSE-NAME.
    MOVE 1 TO nst
    PERFORM UNTIL nst > nl
        IF nbuf(nst:1) NOT = " " EXIT PERFORM END-IF
        ADD 1 TO nst
    END-PERFORM
    MOVE nst TO bpos
    PERFORM UNTIL bpos > nl
        IF nbuf(bpos:1) = "[" EXIT PERFORM END-IF
        ADD 1 TO bpos
    END-PERFORM
    PERFORM VARYING xx FROM nst BY 1 UNTIL xx >= bpos
        IF nbuf(xx:1) = " " OR nbuf(xx:1) = "."
            MOVE "_" TO nbuf(xx:1)
        END-IF
    END-PERFORM
    MOVE 0 TO nidx
    MOVE 0 TO flat
    MOVE bpos TO jj
    MOVE 1 TO goon
    PERFORM UNTIL jj > nl OR goon = 0
        *> nbuf(jj:1) is '[': find its ']'
        MOVE jj TO kk
        ADD 1 TO kk
        PERFORM UNTIL kk > nl
            IF nbuf(kk:1) = "]" EXIT PERFORM END-IF
            ADD 1 TO kk
        END-PERFORM
        IF kk > nl
            IF nidx = 0
                MOVE 1 TO flat
                PERFORM VARYING xx FROM jj BY 1 UNTIL xx > nl
                    IF nbuf(xx:1) = " " OR nbuf(xx:1) = "." OR nbuf(xx:1) = "["
                        MOVE "_" TO nbuf(xx:1)
                    END-IF
                END-PERFORM
            END-IF
            MOVE 0 TO goon
        ELSE
            IF nidx >= 32
                MOVE 0 TO goon
            ELSE
                ADD 1 TO nidx
                COMPUTE ixs(nidx) = jj + 1
                COMPUTE ixl(nidx) = kk - jj - 1
                MOVE kk TO jj
                ADD 1 TO jj
                IF jj > nl
                    MOVE 0 TO goon
                ELSE
                    IF nbuf(jj:1) NOT = "["
                        MOVE 0 TO goon
                    END-IF
                END-IF
            END-IF
        END-IF
    END-PERFORM
    IF flat = 1
        COMPUTE bl = nl - nst + 1
    ELSE
        COMPUTE bl = bpos - nst
    END-IF.

*> STORE-VALUE: vc is the value; walk from the root through the names,
*> creating arrays on the way, and store vc at the last one
STORE-VALUE.
    MOVE rc-h TO cu
    PERFORM VARYING mm FROM 0 BY 1 UNTIL mm > nidx
        MOVE 0 TO app
        IF mm = 0
            CALL "str_make" USING nbuf(nst:bl) bl kc
        ELSE
            IF ixl(mm) = 0
                MOVE 1 TO app
            ELSE
                CALL "str_make" USING nbuf(ixs(mm):ixl(mm)) ixl(mm) kc
            END-IF
        END-IF
        IF app = 1
            IF mm = nidx
                CALL "arr_append" USING cu vc st2
            ELSE
                CALL "arr_alloc" USING nh
                MOVE T-ARRAY TO nv-t
                MOVE nh TO nv-h
                MOVE 0 TO nv-i
                CALL "arr_append" USING cu nv st2
                MOVE nh TO cu
            END-IF
        ELSE
            CALL "arr_norm_key" USING kc ko st2
            IF mm = nidx
                CALL "arr_set" USING cu ko vc
            ELSE
                CALL "arr_find" USING cu ko slot
                MOVE 0 TO app
                IF slot > 0
                    IF e-t(slot) = T-ARRAY
                        MOVE 1 TO app
                        MOVE e-h(slot) TO cu
                    END-IF
                END-IF
                IF app = 0
                    CALL "arr_alloc" USING nh
                    MOVE T-ARRAY TO nv-t
                    MOVE nh TO nv-h
                    MOVE 0 TO nv-i
                    CALL "arr_set" USING cu ko nv
                    MOVE nh TO cu
                END-IF
            END-IF
        END-IF
    END-PERFORM.

END PROGRAM bi_parse_str.
