>>SOURCE FORMAT IS FREE
*> PHP subset interpreter in GnuCOBOL.
*> phpcob is the entry program. php-core does all the work. It is recursive:
*> each mode (statement, expression, simple statement, function invoke) is a
*> fresh invocation with its own LOCAL-STORAGE, so PHP recursion maps onto
*> CALL recursion. All interpreter state lives in php-core WORKING-STORAGE.
IDENTIFICATION DIVISION.
PROGRAM-ID. phpcob.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 ws-mode PIC 9 VALUE 0.
PROCEDURE DIVISION.
main-start.
    MOVE 0 TO ws-mode
    CALL "php-core" USING ws-mode
    MOVE 1 TO ws-mode
    CALL "php-core" USING ws-mode
    STOP RUN.
END PROGRAM phpcob.

IDENTIFICATION DIVISION.
PROGRAM-ID. php-core IS RECURSIVE.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT php-file ASSIGN TO ws-path
        ORGANIZATION IS LINE SEQUENTIAL
        FILE STATUS IS ws-status.
DATA DIVISION.
FILE SECTION.
FD php-file.
01 php-line PIC X(1000).
WORKING-STORAGE SECTION.
01 ws-path   PIC X(500).
01 ws-status PIC XX.
01 ws-eof    PIC X VALUE "N".
01 src-buf   PIC X(200000).
01 srcn      PIC 9(6).
01 spos      PIC 9(6).
01 sp        PIC 9(6).
01 ps        PIC 9(5).
01 pe        PIC 9(5).
01 pb        PIC 9(5).
01 tk-count  PIC 9(5) VALUE 0.
01 chr       PIC X.
   88 is-ws       VALUE SPACE X"0A" X"09" X"0D".
   88 is-digit    VALUE "0" THRU "9".
   88 is-id-start VALUE "a" THRU "z" "A" THRU "Z" "_".
   88 is-idchar   VALUE "a" THRU "z" "A" THRU "Z" "_" "0" THRU "9".
01 two      PIC XX.
   88 is-two-op VALUE "==" "!=" "<=" ">=" "&&" "||" "++" "--" "+=" "-=" ".=" "=>" "->" "<>" "**".
01 three    PIC XXX.
01 w-type   PIC 9.
01 w-len    PIC 9(4).
01 w-text   PIC X(256).

*> Token table
01 tok-tab.
   05 tok OCCURS 3000 TIMES.
      10 tk-type PIC 9.
      10 tk-len  PIC 9(4).
      10 tk-text PIC X(256).
      10 tk-num  PIC S9(18).

*> Runtime state
01 rt.
   05 req-mode   PIC 9.
   05 req-minp   PIC 9(2).
   05 tp         PIC 9(5).
   05 ex-on      PIC 9.
   05 ret-flag   PIC 9.
   05 cur-fn     PIC 9(4).
   05 call-fn    PIC 9(4).
   05 cur-argc   PIC 9(3).
   05 gname      PIC X(64).
   05 gidx       PIC 9(4).
   05 tr-res     PIC 9.
   05 rv-t       PIC 9.
   05 rv-n       PIC S9(18).
   05 rv-len     PIC 9(4).
   05 rv-s       PIC X(512).
   05 ret-t      PIC 9.
   05 ret-n      PIC S9(18).
   05 ret-len    PIC 9(4).
   05 ret-s      PIC X(512).
   05 bo-op      PIC X(3).
   05 bl-t       PIC 9.
   05 bl-n       PIC S9(18).
   05 bl-len     PIC 9(4).
   05 bl-s       PIC X(512).
   05 br-t       PIC 9.
   05 br-n       PIC S9(18).
   05 br-len     PIC 9(4).
   05 br-s       PIC X(512).
   05 ca-count   PIC 9(3).
   05 ca-tab OCCURS 10 TIMES.
      10 ca-t    PIC 9.
      10 ca-n    PIC S9(18).
      10 ca-len  PIC 9(4).
      10 ca-s    PIC X(512).
   05 var-count  PIC 9(4).
   05 var-base   PIC 9(4).
   05 var-tab OCCURS 300 TIMES.
      10 v-name  PIC X(64).
      10 v-ref   PIC 9.
      10 v-sidx  PIC 9(4).
      10 v-t     PIC 9.
      10 v-n     PIC S9(18).
      10 v-len   PIC 9(4).
      10 v-s     PIC X(512).
   05 st-count   PIC 9(4).
   05 st-tab OCCURS 100 TIMES.
      10 st-fn   PIC 9(4).
      10 st-name PIC X(64).
      10 st-t    PIC 9.
      10 st-n    PIC S9(18).
      10 st-len  PIC 9(4).
      10 st-s    PIC X(512).
   05 fn-count   PIC 9(4).
   05 fn-tab OCCURS 100 TIMES.
      10 fn-name   PIC X(64).
      10 fn-pstart PIC 9(5).
      10 fn-pend   PIC 9(5).
      10 fn-body   PIC 9(5).

*> Helper scratch (not recursion-sensitive)
01 ws-i     PIC 9(4).
01 ws-edit  PIC -(18)9.
01 wa       PIC S9(18).
01 wb       PIC S9(18).
01 wcmp     PIC S9.
01 wl       PIC 9.
01 wr       PIC 9.

LOCAL-STORAGE SECTION.
01 ls-mode   PIC 9.
01 ls-minp   PIC 9(2).
01 ls-np     PIC 9(2) VALUE 0.
01 ls-more   PIC 9.
01 ls-p      PIC 9.
01 ls-op     PIC X(3).
01 ls-cop    PIC XX.
01 ls-l.
   05 l-t    PIC 9.
   05 l-n    PIC S9(18).
   05 l-len  PIC 9(4).
   05 l-s    PIC X(512).
01 ls-sv.
   05 sv-t   PIC 9.
   05 sv-n   PIC S9(18).
   05 sv-len PIC 9(4).
   05 sv-s   PIC X(512).
01 ls-argc   PIC 9(3).
01 ls-args.
   05 la OCCURS 10 TIMES.
      10 la-t   PIC 9.
      10 la-n   PIC S9(18).
      10 la-len PIC 9(4).
      10 la-s   PIC X(512).
01 ls-name   PIC X(64).
01 ls-k      PIC 9(5).
01 ls-i      PIC 9(5).
01 ls-go     PIC 9.
01 ls-out    PIC X(512).
01 ls-outlen PIC 9(4).
01 ls-c      PIC X.
   88 c-id-start VALUE "a" THRU "z" "A" THRU "Z" "_".
   88 c-idchar   VALUE "a" THRU "z" "A" THRU "Z" "_" "0" THRU "9".
01 ls-c2     PIC X.
   88 c2-id-start VALUE "a" THRU "z" "A" THRU "Z" "_".
01 ls-saved  PIC 9.
01 ls-ex     PIC 9.
01 ls-kw     PIC X(16).
01 ls-taken  PIC 9.
01 ls-cond   PIC 9.
01 ls-x      PIC 9.
01 ls-cp     PIC 9(5).
01 ls-bp     PIC 9(5).
01 ls-end    PIC 9(5).
01 ls-sp     PIC 9(5).
01 ls-si     PIC 9(4).
01 ls-d      PIC 9(4).
01 ls-tp     PIC 9(5).
01 ls-base   PIC 9(4).
01 ls-cnt    PIC 9(4).
01 ls-fn     PIC 9(4).
01 ls-alt    PIC 9.
01 ls-oargc  PIC 9(3).

LINKAGE SECTION.
01 lk-mode PIC 9.

PROCEDURE DIVISION USING lk-mode.
    IF lk-mode = 0
        PERFORM load-source
    END-IF
    MOVE req-minp TO ls-minp
    EVALUATE lk-mode
        WHEN 0
            CONTINUE
        WHEN 1
            PERFORM top-run
        WHEN 2
            PERFORM main-expr
        WHEN 3
            PERFORM main-stmt
        WHEN 4
            PERFORM main-simple
        WHEN 5
            PERFORM main-invoke
    END-EVALUATE
    GOBACK.

*> ---------- recursion entry points ----------
call-expr.
    MOVE 2 TO req-mode
    MOVE ls-np TO req-minp
    CALL "php-core" USING req-mode.
call-stmt.
    MOVE 3 TO req-mode
    CALL "php-core" USING req-mode.
call-simple.
    MOVE 4 TO req-mode
    CALL "php-core" USING req-mode.
call-invoke.
    MOVE 5 TO req-mode
    CALL "php-core" USING req-mode.

top-run.
    MOVE 1 TO ex-on
    PERFORM UNTIL tk-type(tp) = 7
        PERFORM call-stmt
    END-PERFORM.

*> ---------- source loading and tokenizer ----------
load-source.
    ACCEPT ws-path FROM ARGUMENT-VALUE
    OPEN INPUT php-file
    IF ws-status NOT = "00"
        DISPLAY "cannot open " FUNCTION TRIM(ws-path) UPON SYSERR
        STOP RUN RETURNING 1
    END-IF
    MOVE 1 TO spos
    MOVE "N" TO ws-eof
    PERFORM UNTIL ws-eof = "Y"
        READ php-file
            AT END
                MOVE "Y" TO ws-eof
            NOT AT END
                STRING FUNCTION TRIM(php-line TRAILING) DELIMITED BY SIZE
                       X"0A" DELIMITED BY SIZE
                    INTO src-buf WITH POINTER spos
                END-STRING
        END-READ
    END-PERFORM
    CLOSE php-file
    COMPUTE srcn = spos - 1
    PERFORM find-open
    PERFORM tokenize
    PERFORM prescan
    MOVE 1 TO tp.

find-open.
    MOVE 1 TO sp
    PERFORM UNTIL sp > srcn OR FUNCTION UPPER-CASE(src-buf(sp:5)) = "<?PHP"
        ADD 1 TO sp
    END-PERFORM
    ADD 5 TO sp.

tokenize.
    MOVE 0 TO tk-count
    PERFORM UNTIL sp > srcn
        MOVE src-buf(sp:1) TO chr
        EVALUATE TRUE
            WHEN is-ws
                ADD 1 TO sp
            WHEN chr = "#" OR (chr = "/" AND src-buf(sp + 1:1) = "/")
                PERFORM UNTIL sp > srcn OR src-buf(sp:1) = X"0A"
                    ADD 1 TO sp
                END-PERFORM
            WHEN chr = "/" AND src-buf(sp + 1:1) = "*"
                ADD 2 TO sp
                PERFORM UNTIL sp > srcn OR src-buf(sp:2) = "*/"
                    ADD 1 TO sp
                END-PERFORM
                ADD 2 TO sp
            WHEN chr = "?" AND src-buf(sp + 1:1) = ">"
                COMPUTE sp = srcn + 1
            WHEN chr = "$"
                ADD 1 TO sp
                PERFORM read-ident
                MOVE 1 TO w-type
                PERFORM emit
            WHEN is-digit
                PERFORM read-ident
                MOVE 2 TO w-type
                PERFORM emit
            WHEN is-id-start
                PERFORM read-ident
                MOVE 5 TO w-type
                PERFORM emit
            WHEN chr = '"'
                PERFORM read-dq
            WHEN chr = "'"
                PERFORM read-sq
            WHEN OTHER
                PERFORM read-op
        END-EVALUATE
    END-PERFORM
    MOVE 7 TO w-type
    MOVE 0 TO w-len
    MOVE SPACES TO w-text
    PERFORM emit.

read-ident.
    MOVE SPACES TO w-text
    MOVE 0 TO w-len
    PERFORM UNTIL sp > srcn
        MOVE src-buf(sp:1) TO chr
        IF NOT is-idchar
            EXIT PERFORM
        END-IF
        ADD 1 TO w-len
        MOVE chr TO w-text(w-len:1)
        ADD 1 TO sp
    END-PERFORM.

read-dq.
    ADD 1 TO sp
    MOVE SPACES TO w-text
    MOVE 0 TO w-len
    PERFORM UNTIL sp > srcn OR src-buf(sp:1) = '"'
        MOVE src-buf(sp:1) TO chr
        IF chr = "\" AND sp < srcn
            ADD 1 TO sp
            MOVE src-buf(sp:1) TO chr
            EVALUATE chr
                WHEN "n"
                    MOVE X"0A" TO chr
                WHEN "t"
                    MOVE X"09" TO chr
                WHEN "r"
                    MOVE X"0D" TO chr
                WHEN OTHER
                    CONTINUE
            END-EVALUATE
        END-IF
        ADD 1 TO w-len
        MOVE chr TO w-text(w-len:1)
        ADD 1 TO sp
    END-PERFORM
    ADD 1 TO sp
    MOVE 4 TO w-type
    PERFORM emit.

read-sq.
    ADD 1 TO sp
    MOVE SPACES TO w-text
    MOVE 0 TO w-len
    PERFORM UNTIL sp > srcn OR src-buf(sp:1) = "'"
        MOVE src-buf(sp:1) TO chr
        IF chr = "\" AND sp < srcn
            IF src-buf(sp + 1:1) = "'" OR src-buf(sp + 1:1) = "\"
                ADD 1 TO sp
                MOVE src-buf(sp:1) TO chr
            END-IF
        END-IF
        ADD 1 TO w-len
        MOVE chr TO w-text(w-len:1)
        ADD 1 TO sp
    END-PERFORM
    ADD 1 TO sp
    MOVE 3 TO w-type
    PERFORM emit.

read-op.
    MOVE 6 TO w-type
    MOVE src-buf(sp:2) TO two
    MOVE src-buf(sp:3) TO three
    IF three = "===" OR three = "!=="
        MOVE 3 TO w-len
    ELSE
        IF is-two-op
            MOVE 2 TO w-len
        ELSE
            MOVE 1 TO w-len
        END-IF
    END-IF
    MOVE SPACES TO w-text
    MOVE src-buf(sp:w-len) TO w-text
    ADD w-len TO sp
    PERFORM emit.

emit.
    ADD 1 TO tk-count
    MOVE w-type TO tk-type(tk-count)
    MOVE w-len TO tk-len(tk-count)
    MOVE w-text TO tk-text(tk-count)
    MOVE 0 TO tk-num(tk-count)
    IF w-type = 2
        COMPUTE tk-num(tk-count) = FUNCTION NUMVAL(w-text(1:w-len))
    END-IF.

*> Register every function declaration (hoisting) before running.
prescan.
    PERFORM VARYING ps FROM 1 BY 1 UNTIL ps > tk-count
        IF tk-type(ps) = 5 AND FUNCTION UPPER-CASE(tk-text(ps)) = "FUNCTION"
           AND tk-type(ps + 1) = 5
           AND tk-type(ps + 2) = 6 AND tk-text(ps + 2) = "("
            ADD 1 TO fn-count
            MOVE FUNCTION UPPER-CASE(tk-text(ps + 1)) TO fn-name(fn-count)
            COMPUTE fn-pstart(fn-count) = ps + 3
            MOVE ps TO pe
            ADD 3 TO pe
            PERFORM UNTIL pe > tk-count OR (tk-type(pe) = 6 AND tk-text(pe) = ")")
                ADD 1 TO pe
            END-PERFORM
            MOVE pe TO fn-pend(fn-count)
            MOVE pe TO pb
            PERFORM UNTIL pb > tk-count OR (tk-type(pb) = 6 AND tk-text(pb) = "{")
                ADD 1 TO pb
            END-PERFORM
            MOVE pb TO fn-body(fn-count)
        END-IF
    END-PERFORM.

*> ---------- variables ----------
*> Search the current frame (var-base+1 .. var-count) for gname -> gidx.
find-var.
    MOVE 0 TO gidx
    MOVE var-count TO ws-i
    PERFORM UNTIL ws-i <= var-base OR gidx > 0
        IF v-name(ws-i) = gname
            MOVE ws-i TO gidx
        ELSE
            SUBTRACT 1 FROM ws-i
        END-IF
    END-PERFORM.

get-var.
    PERFORM find-var
    IF gidx = 0
        MOVE 0 TO rv-t
        MOVE 0 TO rv-len
    ELSE
        IF v-ref(gidx) = 1
            MOVE st-t(v-sidx(gidx)) TO rv-t
            MOVE st-n(v-sidx(gidx)) TO rv-n
            MOVE st-len(v-sidx(gidx)) TO rv-len
            MOVE st-s(v-sidx(gidx)) TO rv-s
        ELSE
            MOVE v-t(gidx) TO rv-t
            MOVE v-n(gidx) TO rv-n
            MOVE v-len(gidx) TO rv-len
            MOVE v-s(gidx) TO rv-s
        END-IF
    END-IF.

set-var.
    PERFORM find-var
    IF gidx = 0
        ADD 1 TO var-count
        MOVE var-count TO gidx
        MOVE gname TO v-name(gidx)
        MOVE 0 TO v-ref(gidx)
    END-IF
    IF v-ref(gidx) = 1
        MOVE rv-t TO st-t(v-sidx(gidx))
        MOVE rv-n TO st-n(v-sidx(gidx))
        MOVE rv-len TO st-len(v-sidx(gidx))
        MOVE rv-s TO st-s(v-sidx(gidx))
    ELSE
        MOVE rv-t TO v-t(gidx)
        MOVE rv-n TO v-n(gidx)
        MOVE rv-len TO v-len(gidx)
        MOVE rv-s TO v-s(gidx)
    END-IF.

*> Convert rv to its string form (rv-t becomes 2).
to-str.
    IF rv-t NOT = 2
        IF rv-t = 1
            MOVE rv-n TO ws-edit
            MOVE FUNCTION TRIM(ws-edit) TO rv-s
            MOVE FUNCTION LENGTH(FUNCTION TRIM(ws-edit)) TO rv-len
        ELSE
            IF rv-t = 3 AND rv-n = 1
                MOVE "1" TO rv-s
                MOVE 1 TO rv-len
            ELSE
                MOVE SPACES TO rv-s
                MOVE 0 TO rv-len
            END-IF
        END-IF
        MOVE 2 TO rv-t
    END-IF.

*> Truthiness of rv into tr-res.
truth.
    MOVE 0 TO tr-res
    EVALUATE rv-t
        WHEN 1
            IF rv-n NOT = 0
                MOVE 1 TO tr-res
            END-IF
        WHEN 3
            IF rv-n = 1
                MOVE 1 TO tr-res
            END-IF
        WHEN 2
            IF rv-len > 0
                IF NOT (rv-len = 1 AND rv-s(1:1) = "0")
                    MOVE 1 TO tr-res
                END-IF
            END-IF
    END-EVALUATE.

*> ---------- binary operators: bl-* op br-* -> rv ----------
binop.
    EVALUATE bo-op
        WHEN "+"
        WHEN "-"
        WHEN "*"
        WHEN "/"
        WHEN "%"
            PERFORM num-both
            EVALUATE bo-op
                WHEN "+"
                    COMPUTE rv-n = wa + wb
                WHEN "-"
                    COMPUTE rv-n = wa - wb
                WHEN "*"
                    COMPUTE rv-n = wa * wb
                WHEN "/"
                    IF wb = 0
                        MOVE 0 TO rv-n
                    ELSE
                        COMPUTE rv-n = wa / wb
                    END-IF
                WHEN "%"
                    IF wb = 0
                        MOVE 0 TO rv-n
                    ELSE
                        COMPUTE rv-n = FUNCTION REM(wa, wb)
                    END-IF
            END-EVALUATE
            MOVE 1 TO rv-t
        WHEN "."
            PERFORM to-str-l
            PERFORM to-str-r
            MOVE SPACES TO rv-s
            MOVE 0 TO rv-len
            IF bl-len > 0
                MOVE bl-s(1:bl-len) TO rv-s(1:bl-len)
            END-IF
            IF br-len > 0
                MOVE br-s(1:br-len) TO rv-s(bl-len + 1:br-len)
            END-IF
            COMPUTE rv-len = bl-len + br-len
            MOVE 2 TO rv-t
        WHEN "&&"
        WHEN "||"
            PERFORM logic-op
        WHEN "=="
        WHEN "!="
        WHEN "==="
        WHEN "!=="
        WHEN "<"
        WHEN ">"
        WHEN "<="
        WHEN ">="
            PERFORM compare-op
    END-EVALUATE.

num-both.
    EVALUATE bl-t
        WHEN 1
        WHEN 3
            MOVE bl-n TO wa
        WHEN 2
            IF bl-len > 0
                COMPUTE wa = FUNCTION NUMVAL(bl-s(1:bl-len))
            ELSE
                MOVE 0 TO wa
            END-IF
        WHEN OTHER
            MOVE 0 TO wa
    END-EVALUATE
    EVALUATE br-t
        WHEN 1
        WHEN 3
            MOVE br-n TO wb
        WHEN 2
            IF br-len > 0
                COMPUTE wb = FUNCTION NUMVAL(br-s(1:br-len))
            ELSE
                MOVE 0 TO wb
            END-IF
        WHEN OTHER
            MOVE 0 TO wb
    END-EVALUATE.

to-str-l.
    IF bl-t NOT = 2
        MOVE bl-t TO rv-t
        MOVE bl-n TO rv-n
        MOVE bl-len TO rv-len
        MOVE bl-s TO rv-s
        PERFORM to-str
        MOVE rv-t TO bl-t
        MOVE rv-n TO bl-n
        MOVE rv-len TO bl-len
        MOVE rv-s TO bl-s
    END-IF.

to-str-r.
    IF br-t NOT = 2
        MOVE br-t TO rv-t
        MOVE br-n TO rv-n
        MOVE br-len TO rv-len
        MOVE br-s TO rv-s
        PERFORM to-str
        MOVE rv-t TO br-t
        MOVE rv-n TO br-n
        MOVE rv-len TO br-len
        MOVE rv-s TO br-s
    END-IF.

logic-op.
    MOVE bl-t TO rv-t
    MOVE bl-n TO rv-n
    MOVE bl-len TO rv-len
    MOVE bl-s TO rv-s
    PERFORM truth
    MOVE tr-res TO wl
    MOVE br-t TO rv-t
    MOVE br-n TO rv-n
    MOVE br-len TO rv-len
    MOVE br-s TO rv-s
    PERFORM truth
    MOVE tr-res TO wr
    MOVE 3 TO rv-t
    IF bo-op(1:1) = "&"
        IF wl = 1 AND wr = 1
            MOVE 1 TO rv-n
        ELSE
            MOVE 0 TO rv-n
        END-IF
    ELSE
        IF wl = 1 OR wr = 1
            MOVE 1 TO rv-n
        ELSE
            MOVE 0 TO rv-n
        END-IF
    END-IF.

compare-op.
    MOVE 0 TO wcmp
    IF bo-op(3:1) = "=" AND bl-t NOT = br-t
        MOVE 1 TO wcmp
    ELSE
        IF bl-t = 2 AND br-t = 2
            IF bl-s = br-s
                MOVE 0 TO wcmp
            ELSE
                IF bl-s < br-s
                    MOVE -1 TO wcmp
                ELSE
                    MOVE 1 TO wcmp
                END-IF
            END-IF
        ELSE
            PERFORM num-both
            IF wa = wb
                MOVE 0 TO wcmp
            ELSE
                IF wa < wb
                    MOVE -1 TO wcmp
                ELSE
                    MOVE 1 TO wcmp
                END-IF
            END-IF
        END-IF
    END-IF
    MOVE 3 TO rv-t
    MOVE 0 TO rv-n
    EVALUATE bo-op
        WHEN "=="
        WHEN "==="
            IF wcmp = 0
                MOVE 1 TO rv-n
            END-IF
        WHEN "!="
        WHEN "!=="
            IF wcmp NOT = 0
                MOVE 1 TO rv-n
            END-IF
        WHEN "<"
            IF wcmp < 0
                MOVE 1 TO rv-n
            END-IF
        WHEN ">"
            IF wcmp > 0
                MOVE 1 TO rv-n
            END-IF
        WHEN "<="
            IF wcmp <= 0
                MOVE 1 TO rv-n
            END-IF
        WHEN ">="
            IF wcmp >= 0
                MOVE 1 TO rv-n
            END-IF
    END-EVALUATE.

*> ---------- expressions (mode 2, minimum precedence in ls-minp) ----------
main-expr.
    PERFORM parse-unary
    MOVE 1 TO ls-more
    PERFORM UNTIL ls-more = 0
        PERFORM get-prec
        IF ls-p = 0 OR ls-p < ls-minp
            MOVE 0 TO ls-more
        ELSE
            ADD 1 TO tp
            MOVE rv-t TO l-t
            MOVE rv-n TO l-n
            MOVE rv-len TO l-len
            MOVE rv-s TO l-s
            COMPUTE ls-np = ls-p + 1
            PERFORM call-expr
            MOVE l-t TO bl-t
            MOVE l-n TO bl-n
            MOVE l-len TO bl-len
            MOVE l-s TO bl-s
            MOVE rv-t TO br-t
            MOVE rv-n TO br-n
            MOVE rv-len TO br-len
            MOVE rv-s TO br-s
            MOVE ls-op TO bo-op
            PERFORM binop
        END-IF
    END-PERFORM
    GOBACK.

get-prec.
    MOVE 0 TO ls-p
    IF tk-type(tp) = 6
        MOVE tk-text(tp) TO ls-op
        EVALUATE ls-op
            WHEN "||"
                MOVE 1 TO ls-p
            WHEN "&&"
                MOVE 2 TO ls-p
            WHEN "=="
            WHEN "!="
            WHEN "==="
            WHEN "!=="
            WHEN "<"
            WHEN ">"
            WHEN "<="
            WHEN ">="
                MOVE 4 TO ls-p
            WHEN "."
                MOVE 5 TO ls-p
            WHEN "+"
            WHEN "-"
                MOVE 6 TO ls-p
            WHEN "*"
            WHEN "/"
            WHEN "%"
                MOVE 7 TO ls-p
        END-EVALUATE
    END-IF.

parse-unary.
    IF tk-type(tp) = 6
        MOVE tk-text(tp) TO ls-op
        EVALUATE ls-op
            WHEN "!"
                ADD 1 TO tp
                MOVE 9 TO ls-np
                PERFORM call-expr
                PERFORM truth
                MOVE 3 TO rv-t
                IF tr-res = 1
                    MOVE 0 TO rv-n
                ELSE
                    MOVE 1 TO rv-n
                END-IF
            WHEN "-"
                ADD 1 TO tp
                MOVE 9 TO ls-np
                PERFORM call-expr
                PERFORM to-number-rv
                COMPUTE rv-n = 0 - rv-n
            WHEN "("
                ADD 1 TO tp
                MOVE 0 TO ls-np
                PERFORM call-expr
                ADD 1 TO tp
            WHEN "++"
            WHEN "--"
                ADD 1 TO tp
                MOVE tk-text(tp) TO ls-name
                ADD 1 TO tp
                MOVE ls-name TO gname
                PERFORM get-var
                IF ex-on = 1
                    PERFORM incdec-var
                END-IF
            WHEN OTHER
                ADD 1 TO tp
                MOVE 0 TO rv-t
        END-EVALUATE
    ELSE
        PERFORM parse-primary
    END-IF.

parse-primary.
    EVALUATE tk-type(tp)
        WHEN 2
            MOVE 1 TO rv-t
            MOVE tk-num(tp) TO rv-n
            ADD 1 TO tp
        WHEN 3
            MOVE 2 TO rv-t
            MOVE tk-len(tp) TO rv-len
            MOVE tk-text(tp) TO rv-s
            ADD 1 TO tp
        WHEN 4
            PERFORM interpolate
        WHEN 1
            MOVE tk-text(tp) TO ls-name
            ADD 1 TO tp
            MOVE ls-name TO gname
            PERFORM get-var
            IF tk-type(tp) = 6 AND (tk-text(tp) = "++" OR tk-text(tp) = "--")
                MOVE tk-text(tp) TO ls-op
                ADD 1 TO tp
                IF ex-on = 1
                    PERFORM incdec-var
                    MOVE sv-t TO rv-t
                    MOVE sv-n TO rv-n
                    MOVE sv-len TO rv-len
                    MOVE sv-s TO rv-s
                END-IF
            END-IF
        WHEN 5
            PERFORM parse-ident
        WHEN 7
            MOVE 0 TO rv-t
        WHEN OTHER
            ADD 1 TO tp
            MOVE 0 TO rv-t
    END-EVALUATE.

*> rv holds the variable's current value (name in ls-name, op in ls-op).
*> Stores the new value; sv keeps the old one and rv becomes the new one.
incdec-var.
    MOVE rv-t TO sv-t
    MOVE rv-n TO sv-n
    MOVE rv-len TO sv-len
    MOVE rv-s TO sv-s
    IF sv-t = 1 OR sv-t = 3
        MOVE sv-n TO rv-n
    ELSE
        MOVE 0 TO rv-n
    END-IF
    MOVE 1 TO rv-t
    IF ls-op(1:1) = "+"
        ADD 1 TO rv-n
    ELSE
        SUBTRACT 1 FROM rv-n
    END-IF
    MOVE ls-name TO gname
    PERFORM set-var.

to-number-rv.
    IF rv-t = 2
        IF rv-len > 0
            COMPUTE rv-n = FUNCTION NUMVAL(rv-s(1:rv-len))
        ELSE
            MOVE 0 TO rv-n
        END-IF
    END-IF
    IF rv-t = 0
        MOVE 0 TO rv-n
    END-IF
    MOVE 1 TO rv-t.

parse-ident.
    MOVE FUNCTION UPPER-CASE(tk-text(tp)) TO ls-name
    IF tk-type(tp + 1) = 6 AND tk-text(tp + 1) = "("
        PERFORM call-user
    ELSE
        ADD 1 TO tp
        EVALUATE ls-name
            WHEN "TRUE"
                MOVE 3 TO rv-t
                MOVE 1 TO rv-n
            WHEN "FALSE"
                MOVE 3 TO rv-t
                MOVE 0 TO rv-n
            WHEN OTHER
                MOVE 0 TO rv-t
        END-EVALUATE
    END-IF.

call-user.
    MOVE FUNCTION UPPER-CASE(tk-text(tp)) TO ls-name
    ADD 2 TO tp
    MOVE 0 TO ls-argc
    IF tk-type(tp) = 6 AND tk-text(tp) = ")"
        ADD 1 TO tp
    ELSE
        MOVE 1 TO ls-go
        PERFORM UNTIL ls-go = 0
            ADD 1 TO ls-argc
            MOVE 0 TO ls-np
            PERFORM call-expr
            IF ls-argc <= 10
                MOVE rv-t TO la-t(ls-argc)
                MOVE rv-n TO la-n(ls-argc)
                MOVE rv-len TO la-len(ls-argc)
                MOVE rv-s TO la-s(ls-argc)
            END-IF
            IF tk-type(tp) = 6 AND tk-text(tp) = ","
                ADD 1 TO tp
            ELSE
                MOVE 0 TO ls-go
                ADD 1 TO tp
            END-IF
        END-PERFORM
    END-IF
    MOVE 0 TO rv-t
    MOVE 0 TO rv-len
    IF ls-name = "VAR_DUMP" OR ls-name = "PRINT_R"
        IF ex-on = 1 AND ls-argc > 0
            MOVE la-t(1) TO rv-t
            MOVE la-n(1) TO rv-n
            MOVE la-len(1) TO rv-len
            MOVE la-s(1) TO rv-s
            IF ls-name = "VAR_DUMP"
                PERFORM dump-rv
            ELSE
                PERFORM emit-rv
            END-IF
        END-IF
    ELSE
    IF ls-name = "FUNC_NUM_ARGS"
        MOVE 1 TO rv-t
        MOVE cur-argc TO rv-n
    ELSE
    IF ex-on = 1
        MOVE 0 TO ls-i
        PERFORM VARYING ls-k FROM 1 BY 1 UNTIL ls-k > fn-count OR ls-i > 0
            IF fn-name(ls-k) = ls-name
                MOVE ls-k TO ls-i
            END-IF
        END-PERFORM
        IF ls-i > 0
            MOVE ls-i TO call-fn
            IF ls-argc > 10
                MOVE 10 TO ca-count
            ELSE
                MOVE ls-argc TO ca-count
            END-IF
            PERFORM VARYING ls-k FROM 1 BY 1 UNTIL ls-k > ca-count
                MOVE la-t(ls-k) TO ca-t(ls-k)
                MOVE la-n(ls-k) TO ca-n(ls-k)
                MOVE la-len(ls-k) TO ca-len(ls-k)
                MOVE la-s(ls-k) TO ca-s(ls-k)
            END-PERFORM
            PERFORM call-invoke
        END-IF
    END-IF
    END-IF
    END-IF.

*> Double-quoted string with $name interpolation.
interpolate.
    MOVE SPACES TO ls-out
    MOVE 0 TO ls-outlen
    MOVE 1 TO ls-k
    PERFORM UNTIL ls-k > tk-len(tp)
        MOVE tk-text(tp)(ls-k:1) TO ls-c
        IF ls-c = "$" AND ls-k < tk-len(tp)
            MOVE tk-text(tp)(ls-k + 1:1) TO ls-c2
        ELSE
            MOVE SPACE TO ls-c2
        END-IF
        IF ls-c = "$" AND c2-id-start
            ADD 1 TO ls-k
            MOVE SPACES TO ls-name
            MOVE 0 TO ls-i
            PERFORM UNTIL ls-k > tk-len(tp)
                MOVE tk-text(tp)(ls-k:1) TO ls-c
                IF NOT c-idchar
                    EXIT PERFORM
                END-IF
                ADD 1 TO ls-i
                MOVE ls-c TO ls-name(ls-i:1)
                ADD 1 TO ls-k
            END-PERFORM
            MOVE ls-name TO gname
            PERFORM get-var
            PERFORM to-str
            IF rv-len > 0
                MOVE rv-s(1:rv-len) TO ls-out(ls-outlen + 1:rv-len)
                ADD rv-len TO ls-outlen
            END-IF
        ELSE
            ADD 1 TO ls-outlen
            MOVE ls-c TO ls-out(ls-outlen:1)
            ADD 1 TO ls-k
        END-IF
    END-PERFORM
    MOVE ls-out TO rv-s
    MOVE ls-outlen TO rv-len
    MOVE 2 TO rv-t
    ADD 1 TO tp.

*> ---------- simple statements: assignment or bare expression (mode 4) ----------
main-simple.
    IF tk-type(tp) = 1 AND tk-type(tp + 1) = 6
       AND (tk-text(tp + 1) = "=" OR tk-text(tp + 1) = "+="
            OR tk-text(tp + 1) = "-=" OR tk-text(tp + 1) = ".=")
        MOVE tk-text(tp) TO ls-name
        MOVE tk-text(tp + 1) TO ls-cop
        ADD 2 TO tp
        IF ls-cop = "= "
            MOVE 0 TO ls-np
            PERFORM call-expr
            IF ex-on = 1
                MOVE ls-name TO gname
                PERFORM set-var
            END-IF
        ELSE
            MOVE ls-name TO gname
            PERFORM get-var
            MOVE rv-t TO bl-t
            MOVE rv-n TO bl-n
            MOVE rv-len TO bl-len
            MOVE rv-s TO bl-s
            MOVE 0 TO ls-np
            PERFORM call-expr
            MOVE rv-t TO br-t
            MOVE rv-n TO br-n
            MOVE rv-len TO br-len
            MOVE rv-s TO br-s
            MOVE SPACES TO bo-op
            MOVE ls-cop(1:1) TO bo-op(1:1)
            PERFORM binop
            IF ex-on = 1
                MOVE ls-name TO gname
                PERFORM set-var
            END-IF
        END-IF
    ELSE
        MOVE 0 TO ls-np
        PERFORM call-expr
    END-IF
    GOBACK.

*> ---------- function invocation (mode 5) ----------
main-invoke.
    MOVE tp TO ls-tp
    MOVE var-base TO ls-base
    MOVE var-count TO ls-cnt
    MOVE cur-fn TO ls-fn
    MOVE ex-on TO ls-ex
    MOVE var-count TO var-base
    MOVE call-fn TO cur-fn
    MOVE 0 TO ls-k
    MOVE fn-pstart(call-fn) TO ls-i
    PERFORM UNTIL ls-i >= fn-pend(call-fn)
        IF tk-type(ls-i) = 1
            ADD 1 TO ls-k
            ADD 1 TO var-count
            MOVE tk-text(ls-i) TO v-name(var-count)
            MOVE 0 TO v-ref(var-count)
            IF ls-k <= ca-count
                MOVE ca-t(ls-k) TO v-t(var-count)
                MOVE ca-n(ls-k) TO v-n(var-count)
                MOVE ca-len(ls-k) TO v-len(var-count)
                MOVE ca-s(ls-k) TO v-s(var-count)
            ELSE
                MOVE 0 TO v-t(var-count)
                MOVE 0 TO v-len(var-count)
            END-IF
        END-IF
        ADD 1 TO ls-i
    END-PERFORM
    MOVE 0 TO ret-flag
    MOVE 0 TO ret-t
    MOVE 0 TO ret-len
    MOVE fn-body(call-fn) TO tp
    MOVE 1 TO ex-on
    MOVE cur-argc TO ls-oargc
    MOVE ca-count TO cur-argc
    PERFORM call-stmt
    MOVE ls-oargc TO cur-argc
    MOVE ret-t TO rv-t
    MOVE ret-n TO rv-n
    MOVE ret-len TO rv-len
    MOVE ret-s TO rv-s
    MOVE 0 TO ret-flag
    MOVE ls-cnt TO var-count
    MOVE ls-base TO var-base
    MOVE ls-tp TO tp
    MOVE ls-fn TO cur-fn
    MOVE ls-ex TO ex-on
    GOBACK.

*> ---------- statements (mode 3) ----------
*> Runs one statement at tp. ex-on 0 means parse only. A pending return
*> (ret-flag) also switches execution off for the rest of the block.
main-stmt.
    MOVE ex-on TO ls-saved
    IF ret-flag = 1
        MOVE 0 TO ex-on
    END-IF
    MOVE ex-on TO ls-ex
    MOVE FUNCTION UPPER-CASE(tk-text(tp)) TO ls-kw
    EVALUATE TRUE
        WHEN tk-type(tp) = 7
            CONTINUE
        WHEN tk-type(tp) = 6 AND tk-text(tp) = "{"
            PERFORM do-block
        WHEN tk-type(tp) = 6 AND tk-text(tp) = ";"
            ADD 1 TO tp
        WHEN tk-type(tp) = 5 AND ls-kw = "ECHO"
            PERFORM do-echo
        WHEN tk-type(tp) = 5 AND ls-kw = "IF"
            PERFORM do-if
        WHEN tk-type(tp) = 5 AND ls-kw = "WHILE"
            PERFORM do-while
        WHEN tk-type(tp) = 5 AND ls-kw = "FOR"
            PERFORM do-for
        WHEN tk-type(tp) = 5 AND ls-kw = "RETURN"
            PERFORM do-return
        WHEN tk-type(tp) = 5 AND ls-kw = "FUNCTION"
            PERFORM do-fdecl
        WHEN tk-type(tp) = 5 AND ls-kw = "STATIC"
            PERFORM do-static
        WHEN OTHER
            PERFORM call-simple
            PERFORM expect-semi
    END-EVALUATE
    MOVE ls-saved TO ex-on
    GOBACK.

expect-semi.
    IF tk-type(tp) = 6 AND tk-text(tp) = ";"
        ADD 1 TO tp
    END-IF.

do-block.
    ADD 1 TO tp
    PERFORM UNTIL tk-type(tp) = 7 OR (tk-type(tp) = 6 AND tk-text(tp) = "}")
        PERFORM call-stmt
    END-PERFORM
    IF tk-type(tp) NOT = 7
        ADD 1 TO tp
    END-IF.

emit-rv.
    PERFORM to-str
    IF rv-len > 0
        DISPLAY rv-s(1:rv-len) WITH NO ADVANCING
    END-IF.

*> var_dump of a scalar in rv (arrays are not supported yet).
dump-rv.
    EVALUATE rv-t
        WHEN 1
            MOVE rv-n TO ws-edit
            DISPLAY "int(" FUNCTION TRIM(ws-edit) ")" WITH NO ADVANCING
        WHEN 2
            MOVE rv-len TO ws-edit
            DISPLAY "string(" FUNCTION TRIM(ws-edit) ") " '"' WITH NO ADVANCING
            IF rv-len > 0
                DISPLAY rv-s(1:rv-len) WITH NO ADVANCING
            END-IF
            DISPLAY '"' WITH NO ADVANCING
        WHEN 3
            IF rv-n = 1
                DISPLAY "bool(true)" WITH NO ADVANCING
            ELSE
                DISPLAY "bool(false)" WITH NO ADVANCING
            END-IF
        WHEN OTHER
            DISPLAY "NULL" WITH NO ADVANCING
    END-EVALUATE
    DISPLAY X"0A" WITH NO ADVANCING.

do-echo.
    ADD 1 TO tp
    MOVE 1 TO ls-more
    PERFORM UNTIL ls-more = 0
        MOVE 0 TO ls-np
        PERFORM call-expr
        IF ex-on = 1
            PERFORM emit-rv
        END-IF
        IF tk-type(tp) = 6 AND tk-text(tp) = ","
            ADD 1 TO tp
        ELSE
            MOVE 0 TO ls-more
        END-IF
    END-PERFORM
    PERFORM expect-semi.

*> A branch body: one statement, or with alternative syntax (if (...): ... endif;)
*> every statement up to elseif / else / endif.
run-branch.
    IF ls-alt = 1
        PERFORM UNTIL tk-type(tp) = 7
                   OR (tk-type(tp) = 5 AND (FUNCTION UPPER-CASE(tk-text(tp)) = "ELSEIF"
                       OR FUNCTION UPPER-CASE(tk-text(tp)) = "ELSE"
                       OR FUNCTION UPPER-CASE(tk-text(tp)) = "ENDIF"))
            PERFORM call-stmt
        END-PERFORM
    ELSE
        PERFORM call-stmt
    END-IF.

do-if.
    ADD 2 TO tp
    MOVE 0 TO ls-np
    PERFORM call-expr
    ADD 1 TO tp
    MOVE 0 TO ls-alt
    IF tk-type(tp) = 6 AND tk-text(tp) = ":"
        MOVE 1 TO ls-alt
        ADD 1 TO tp
    END-IF
    PERFORM truth
    MOVE tr-res TO ls-cond
    MOVE 0 TO ls-taken
    MOVE 1 TO ls-go
    PERFORM UNTIL ls-go = 0
        MOVE 0 TO ls-go
        IF ls-ex = 1 AND ls-taken = 0 AND ls-cond = 1
            MOVE 1 TO ls-taken
            MOVE 1 TO ls-x
        ELSE
            MOVE 0 TO ls-x
        END-IF
        MOVE ls-x TO ex-on
        PERFORM run-branch
        MOVE ls-ex TO ex-on
        IF tk-type(tp) = 5
            MOVE FUNCTION UPPER-CASE(tk-text(tp)) TO ls-kw
            IF ls-kw = "ELSEIF"
                ADD 2 TO tp
                IF ls-taken = 1 OR ls-ex = 0
                    MOVE 0 TO ex-on
                ELSE
                    MOVE 1 TO ex-on
                END-IF
                MOVE 0 TO ls-np
                PERFORM call-expr
                PERFORM truth
                MOVE tr-res TO ls-cond
                ADD 1 TO tp
                IF tk-type(tp) = 6 AND tk-text(tp) = ":"
                    MOVE 1 TO ls-alt
                    ADD 1 TO tp
                END-IF
                MOVE ls-ex TO ex-on
                MOVE 1 TO ls-go
            ELSE
                IF ls-kw = "ELSE"
                    ADD 1 TO tp
                    IF tk-type(tp) = 6 AND tk-text(tp) = ":"
                        MOVE 1 TO ls-alt
                        ADD 1 TO tp
                    END-IF
                    MOVE 1 TO ls-cond
                    MOVE 1 TO ls-go
                END-IF
            END-IF
        END-IF
    END-PERFORM.
    IF tk-type(tp) = 5 AND FUNCTION UPPER-CASE(tk-text(tp)) = "ENDIF"
        ADD 1 TO tp
        PERFORM expect-semi
    END-IF.

do-while.
    ADD 2 TO tp
    MOVE tp TO ls-cp
    MOVE 0 TO ex-on
    MOVE 0 TO ls-np
    PERFORM call-expr
    ADD 1 TO tp
    MOVE tp TO ls-bp
    PERFORM call-stmt
    MOVE tp TO ls-end
    MOVE ls-ex TO ex-on
    IF ls-ex = 1
        MOVE 1 TO ls-go
        PERFORM UNTIL ls-go = 0
            MOVE ls-cp TO tp
            MOVE 0 TO ls-np
            PERFORM call-expr
            PERFORM truth
            MOVE ls-bp TO tp
            IF tr-res = 0
                MOVE 0 TO ls-go
            ELSE
                PERFORM call-stmt
                IF ret-flag = 1
                    MOVE 0 TO ls-go
                END-IF
            END-IF
        END-PERFORM
    END-IF
    MOVE ls-end TO tp.

do-for.
    ADD 2 TO tp
    IF tk-type(tp) = 6 AND tk-text(tp) = ";"
        CONTINUE
    ELSE
        PERFORM call-simple
    END-IF
    ADD 1 TO tp
    MOVE tp TO ls-cp
    MOVE 0 TO ex-on
    IF tk-type(tp) = 6 AND tk-text(tp) = ";"
        CONTINUE
    ELSE
        MOVE 0 TO ls-np
        PERFORM call-expr
    END-IF
    ADD 1 TO tp
    MOVE tp TO ls-sp
    PERFORM UNTIL tk-type(tp) = 7 OR (tk-type(tp) = 6 AND tk-text(tp) = ")")
        ADD 1 TO tp
    END-PERFORM
    ADD 1 TO tp
    MOVE tp TO ls-bp
    PERFORM call-stmt
    MOVE tp TO ls-end
    MOVE ls-ex TO ex-on
    IF ls-ex = 1
        MOVE 1 TO ls-go
        PERFORM UNTIL ls-go = 0
            MOVE ls-cp TO tp
            IF tk-type(tp) = 6 AND tk-text(tp) = ";"
                MOVE 1 TO ls-cond
            ELSE
                MOVE 0 TO ls-np
                PERFORM call-expr
                PERFORM truth
                MOVE tr-res TO ls-cond
            END-IF
            IF ls-cond = 0
                MOVE 0 TO ls-go
            ELSE
                MOVE ls-bp TO tp
                PERFORM call-stmt
                IF ret-flag = 1
                    MOVE 0 TO ls-go
                ELSE
                    MOVE ls-sp TO tp
                    PERFORM call-simple
                END-IF
            END-IF
        END-PERFORM
    END-IF
    MOVE ls-end TO tp.

do-return.
    ADD 1 TO tp
    IF tk-type(tp) = 6 AND tk-text(tp) = ";"
        MOVE 0 TO rv-t
        MOVE 0 TO rv-len
    ELSE
        MOVE 0 TO ls-np
        PERFORM call-expr
    END-IF
    PERFORM expect-semi
    IF ex-on = 1
        MOVE rv-t TO ret-t
        MOVE rv-n TO ret-n
        MOVE rv-len TO ret-len
        MOVE rv-s TO ret-s
        MOVE 1 TO ret-flag
    END-IF.

*> Function declarations were registered by prescan; skip the body here.
do-fdecl.
    PERFORM UNTIL tk-type(tp) = 7 OR (tk-type(tp) = 6 AND tk-text(tp) = "{")
        ADD 1 TO tp
    END-PERFORM
    MOVE 0 TO ls-d
    PERFORM WITH TEST AFTER UNTIL ls-d = 0 OR tk-type(tp) = 7
        IF tk-type(tp) = 6 AND tk-text(tp) = "{"
            ADD 1 TO ls-d
        END-IF
        IF tk-type(tp) = 6 AND tk-text(tp) = "}"
            SUBTRACT 1 FROM ls-d
        END-IF
        ADD 1 TO tp
    END-PERFORM.

*> static $a = init, $b;  The value lives in st-tab per function; the
*> frame entry is a reference (v-ref = 1) to that slot.
do-static.
    ADD 1 TO tp
    MOVE 1 TO ls-more
    PERFORM UNTIL ls-more = 0
        MOVE tk-text(tp) TO ls-name
        ADD 1 TO tp
        MOVE 0 TO ls-si
        PERFORM VARYING ls-k FROM 1 BY 1 UNTIL ls-k > st-count OR ls-si > 0
            IF st-fn(ls-k) = cur-fn AND st-name(ls-k) = ls-name
                MOVE ls-k TO ls-si
            END-IF
        END-PERFORM
        IF tk-type(tp) = 6 AND tk-text(tp) = "="
            ADD 1 TO tp
            IF ls-si = 0 AND ls-ex = 1
                MOVE 0 TO ls-np
                PERFORM call-expr
            ELSE
                MOVE 0 TO ex-on
                MOVE 0 TO ls-np
                PERFORM call-expr
                MOVE ls-ex TO ex-on
            END-IF
        ELSE
            MOVE 0 TO rv-t
            MOVE 0 TO rv-len
        END-IF
        IF ls-si = 0 AND ls-ex = 1
            ADD 1 TO st-count
            MOVE st-count TO ls-si
            MOVE cur-fn TO st-fn(ls-si)
            MOVE ls-name TO st-name(ls-si)
            MOVE rv-t TO st-t(ls-si)
            MOVE rv-n TO st-n(ls-si)
            MOVE rv-len TO st-len(ls-si)
            MOVE rv-s TO st-s(ls-si)
        END-IF
        IF ls-ex = 1
            ADD 1 TO var-count
            MOVE ls-name TO v-name(var-count)
            MOVE 1 TO v-ref(var-count)
            MOVE ls-si TO v-sidx(var-count)
        END-IF
        IF tk-type(tp) = 6 AND tk-text(tp) = ","
            ADD 1 TO tp
        ELSE
            MOVE 0 TO ls-more
        END-IF
    END-PERFORM
    PERFORM expect-semi.

END PROGRAM php-core.
