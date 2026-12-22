>>SOURCE FORMAT IS FREE
*> Web request runtime: phpcob SCRIPT REQUEST-FILE. The request file holds
*> KEY=VALUE lines (CGI names), an empty line, then the raw body. This file
*> reads it, fills the superglobals, makes them visible in every function,
*> formats errors as HTML and writes the response file at the end.

*> web_init path: read and split the request file (blank path: a CLI run)
IDENTIFICATION DIVISION.
PROGRAM-ID. web_init.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT req-file ASSIGN TO ws-path
        ORGANIZATION IS SEQUENTIAL
        FILE STATUS IS ws-st.
DATA DIVISION.
FILE SECTION.
FD req-file.
01 req-rec PIC X.
WORKING-STORAGE SECTION.
COPY "web.cpy".
01 ws-path PIC X(1024).
01 ws-st   PIC XX.
01 p       BINARY-LONG.
01 e       BINARY-LONG.
01 q       BINARY-LONG.
01 l       BINARY-LONG.
01 kl      BINARY-LONG.
01 vl      BINARY-LONG.
LINKAGE SECTION.
01 p-path PIC X(1024).
PROCEDURE DIVISION USING p-path.
    CALL "web_clock"
    IF p-path = SPACES GOBACK END-IF
    MOVE p-path TO ws-path
    OPEN INPUT req-file
    IF ws-st NOT = "00"
        DISPLAY "Could not open request file: " FUNCTION TRIM(ws-path) UPON SYSERR
        MOVE 1 TO RETURN-CODE
        STOP RUN
    END-IF
    MOVE 1 TO wb-on
    MOVE 200 TO wb-status
    PERFORM UNTIL ws-st NOT = "00"
        READ req-file
        IF ws-st = "00" AND wb-reqlen < 2097152
            ADD 1 TO wb-reqlen
            MOVE req-rec TO g-webreq(wb-reqlen:1)
        END-IF
    END-PERFORM
    CLOSE req-file
    MOVE 1 TO p
    PERFORM UNTIL p > wb-reqlen
        MOVE p TO e
        PERFORM UNTIL e > wb-reqlen
            IF g-webreq(e:1) = x"0A" EXIT PERFORM END-IF
            ADD 1 TO e
        END-PERFORM
        COMPUTE l = e - p
        IF l > 0
            IF g-webreq(p + l - 1:1) = x"0D" SUBTRACT 1 FROM l END-IF
        END-IF
        IF l = 0
            COMPUTE p = e + 1
            EXIT PERFORM
        END-IF
        PERFORM ONE-LINE
        COMPUTE p = e + 1
    END-PERFORM
    MOVE p TO wb-bodyoff
    IF p <= wb-reqlen
        COMPUTE wb-bodylen = wb-reqlen - p + 1
    END-IF
    GOBACK.

ONE-LINE.
    MOVE p TO q
    PERFORM UNTIL q >= p + l
        IF g-webreq(q:1) = "=" EXIT PERFORM END-IF
        ADD 1 TO q
    END-PERFORM
    COMPUTE kl = q - p
    COMPUTE vl = p + l - q - 1
    IF vl < 0 MOVE 0 TO vl END-IF
    IF kl = 0 EXIT PARAGRAPH END-IF
    IF kl > 7
        IF g-webreq(p:7) = "PHPCOB_"
            IF g-webreq(p:kl) = "PHPCOB_RESPONSE_FILE" AND vl > 0 AND vl <= 1024
                MOVE g-webreq(q + 1:vl) TO wb-resp
                MOVE vl TO wb-respl
            END-IF
            IF g-webreq(p:kl) = "PHPCOB_SESSION_FILE" AND vl > 0 AND vl <= 1024
                MOVE g-webreq(q + 1:vl) TO wb-sfile
                MOVE vl TO wb-sfl
            END-IF
            EXIT PARAGRAPH
        END-IF
    END-IF
    IF wb-npair < 200
        ADD 1 TO wb-npair
        MOVE p TO wp-koff(wb-npair)
        MOVE kl TO wp-klen(wb-npair)
        COMPUTE wp-voff(wb-npair) = q + 1
        MOVE vl TO wp-vlen(wb-npair)
    END-IF.
END PROGRAM web_init.

*> web_clock: the request time from the current date and UTC offset
IDENTIFICATION DIVISION.
PROGRAM-ID. web_clock.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "web.cpy".
01 now.
   05 n-date PIC 9(8).
   05 n-hh   PIC 99.
   05 n-mi   PIC 99.
   05 n-ss   PIC 99.
   05 n-hs   PIC 99.
   05 n-sign PIC X.
   05 n-oh   PIC 99.
   05 n-om   PIC 99.
01 days BINARY-LONG.
01 offs BINARY-LONG.
PROCEDURE DIVISION.
    MOVE FUNCTION CURRENT-DATE TO now
    COMPUTE days = FUNCTION INTEGER-OF-DATE(n-date)
                 - FUNCTION INTEGER-OF-DATE(19700101)
    MOVE 0 TO offs
    IF n-sign = "+" OR n-sign = "-"
        COMPUTE offs = n-oh * 3600 + n-om * 60
        IF n-sign = "-" COMPUTE offs = 0 - offs END-IF
    END-IF
    COMPUTE wb-time = days * 86400 + n-hh * 3600 + n-mi * 60 + n-ss - offs
    MOVE n-hs TO wb-hund
    GOBACK.
END PROGRAM web_clock.

*> web_sg name len number: which superglobal a variable name is (0: none)
IDENTIFICATION DIVISION.
PROGRAM-ID. web_sg.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "state.cpy".
LINKAGE SECTION.
01 p-v  BINARY-LONG.
01 p-no BINARY-LONG.
PROCEDURE DIVISION USING p-v p-no.
    MOVE 0 TO p-no
    IF vn-len(p-v) < 4 OR vn-len(p-v) > 8 GOBACK END-IF
    IF g-heap(vn-off(p-v):1) NOT = "_" GOBACK END-IF
    EVALUATE g-heap(vn-off(p-v):vn-len(p-v))
        WHEN "_SERVER"  MOVE 1 TO p-no
        WHEN "_GET"     MOVE 2 TO p-no
        WHEN "_POST"    MOVE 3 TO p-no
        WHEN "_COOKIE"  MOVE 4 TO p-no
        WHEN "_REQUEST" MOVE 5 TO p-no
        WHEN "_FILES"   MOVE 6 TO p-no
        WHEN "_ENV"     MOVE 7 TO p-no
        WHEN "_SESSION" MOVE 8 TO p-no
    END-EVALUATE
    GOBACK.
END PROGRAM web_sg.

*> web_slot f number slot: the local of function f holding superglobal
*> number, added when missing
IDENTIFICATION DIVISION.
PROGRAM-ID. web_slot.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 names-v.
   05 filler PIC X(8) VALUE "_SERVER".
   05 filler PIC X(8) VALUE "_GET".
   05 filler PIC X(8) VALUE "_POST".
   05 filler PIC X(8) VALUE "_COOKIE".
   05 filler PIC X(8) VALUE "_REQUEST".
   05 filler PIC X(8) VALUE "_FILES".
   05 filler PIC X(8) VALUE "_ENV".
   05 filler PIC X(8) VALUE "_SESSION".
01 names-t REDEFINES names-v.
   05 sg-name PIC X(8) OCCURS 8.
01 i    BINARY-LONG.
01 v    BINARY-LONG.
01 no-v BINARY-LONG.
01 l    BINARY-LONG.
01 oldb BINARY-LONG.
01 nm   PIC X(8).
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
LINKAGE SECTION.
01 p-f    BINARY-LONG.
01 p-no   BINARY-LONG.
01 p-slot BINARY-LONG.
PROCEDURE DIVISION USING p-f p-no p-slot.
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > fn-nlocals(p-f)
        COMPUTE v = fn-vars(p-f) + i - 1
        CALL "web_sg" USING v no-v
        IF no-v = p-no
            MOVE i TO p-slot
            GOBACK
        END-IF
    END-PERFORM
    *> a function's names are contiguous in g-vn: move them to the end first
    IF fn-vars(p-f) + fn-nlocals(p-f) - 1 NOT = g-nvn
        MOVE fn-vars(p-f) TO oldb
        COMPUTE fn-vars(p-f) = g-nvn + 1
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > fn-nlocals(p-f)
            COMPUTE v = oldb + i - 1
            ADD 1 TO g-nvn
            MOVE vn-off(v) TO vn-off(g-nvn)
            MOVE vn-len(v) TO vn-len(g-nvn)
            MOVE vn-tc(v) TO vn-tc(g-nvn)
        END-PERFORM
    END-IF
    MOVE sg-name(p-no) TO nm
    MOVE 0 TO l
    INSPECT nm TALLYING l FOR CHARACTERS BEFORE INITIAL SPACE
    CALL "str_make" USING nm l s
    ADD 1 TO g-nvn
    MOVE s-h TO vn-off(g-nvn)
    MOVE l TO vn-len(g-nvn)
    MOVE 0 TO vn-tc(g-nvn)
    ADD 1 TO fn-nlocals(p-f)
    MOVE fn-nlocals(p-f) TO p-slot
    GOBACK.
END PROGRAM web_slot.

*> web_prologue: after compiling, give the main script a variable for each
*> superglobal and put a `global` prologue before every function that names one
IDENTIFICATION DIVISION.
PROGRAM-ID. web_prologue.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "web.cpy".
01 f     BINARY-LONG.
01 i     BINARY-LONG.
01 v     BINARY-LONG.
01 no-v  BINARY-LONG.
01 slot  BINARY-LONG.
01 gslot BINARY-LONG.
01 start-pc BINARY-LONG.
01 old-pc BINARY-LONG.
01 n-found BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 zero-n BINARY-LONG VALUE 0.
01 used-t.
   05 used-sg BINARY-LONG OCCURS 8.
01 found-t.
   05 fnd OCCURS 8.
      10 fnd-slot BINARY-LONG.
      10 fnd-no   BINARY-LONG.
PROCEDURE DIVISION.
    IF g-halt NOT = 0 GOBACK END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > 8
        MOVE wb-on TO used-sg(i)
    END-PERFORM
    *> session_start needs somewhere to put the data even if nothing names it
    MOVE 1 TO used-sg(8)
    PERFORM VARYING v FROM 1 BY 1 UNTIL v > g-nvn
        CALL "web_sg" USING v no-v
        IF no-v > 0 MOVE 1 TO used-sg(no-v) END-IF
    END-PERFORM
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > 8
        IF used-sg(i) = 1
            CALL "web_slot" USING one-n i gslot
        END-IF
    END-PERFORM
    PERFORM VARYING f FROM 2 BY 1 UNTIL f > g-nfunc
        MOVE 0 TO n-found
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > fn-nlocals(f)
            COMPUTE v = fn-vars(f) + i - 1
            CALL "web_sg" USING v no-v
            IF no-v > 0 AND n-found < 8
                ADD 1 TO n-found
                MOVE i TO fnd-slot(n-found)
                MOVE no-v TO fnd-no(n-found)
            END-IF
        END-PERFORM
        IF n-found > 0
            MOVE fn-entry(f) TO old-pc
            COMPUTE start-pc = g-ncode + 1
            MOVE 0 TO g-lineref
            PERFORM VARYING i FROM 1 BY 1 UNTIL i > n-found
                MOVE fnd-slot(i) TO slot
                CALL "web_slot" USING one-n fnd-no(i) gslot
                CALL "emit" USING OP-GLOBALBIND slot gslot
            END-PERFORM
            CALL "emit" USING OP-JMP old-pc zero-n
            MOVE start-pc TO fn-entry(f)
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM web_prologue.

*> web_eval_bind: eval'd code inside a function sees the superglobals too
IDENTIFICATION DIVISION.
PROGRAM-ID. web_eval_bind.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "web.cpy".
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 gslot BINARY-LONG.
01 f     BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
PROCEDURE DIVISION.
    IF wb-on = 0 OR g-compfn = 1 GOBACK END-IF
    MOVE g-compfn TO f
    MOVE 0 TO g-lineref
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > 8
        CALL "web_slot" USING f i slot
        CALL "web_slot" USING one-n i gslot
        CALL "emit" USING OP-GLOBALBIND slot gslot
    END-PERFORM
    GOBACK.
END PROGRAM web_eval_bind.

*> web_parse string array: PHP's query string rules (parse_str)
IDENTIFICATION DIVISION.
PROGRAM-ID. web_parse.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "bicall.cpy".
01 b BINARY-LONG.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-str==.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-out==.
PROCEDURE DIVISION USING p-str p-out.
    COMPUTE b = g-sp + 1
    MOVE p-str TO g-stk(b)
    MOVE T-NULL TO sk-t(b + 1)
    MOVE 0 TO sk-h(b + 1) sk-i(b + 1)
    MOVE 0 TO BI-MODE BI-REFMASK
    MOVE 2 TO BI-ARGC
    MOVE b TO BI-BASE
    MOVE "parse_str" TO BI-NAME
    CALL "bi_parse_str" USING BI-CALL
    MOVE g-stk(b + 1) TO p-out
    GOBACK.
END PROGRAM web_parse.

*> web_merge dest src: PHP's merge of GET and POST into $_REQUEST: arrays
*> under the same key merge element by element, anything else replaces
IDENTIFICATION DIVISION.
PROGRAM-ID. web_merge IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 j    BINARY-LONG.
01 slot BINARY-LONG.
01 ds   BINARY-LONG.
01 done BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==val==.
LINKAGE SECTION.
01 p-dst BINARY-LONG.
01 p-src BINARY-LONG.
PROCEDURE DIVISION USING p-dst p-src.
    PERFORM VARYING j FROM 0 BY 1 UNTIL j >= a-used(p-src)
        COMPUTE slot = a-base(p-src) + j
        IF e-kt(slot) NOT = 0
            CALL "arr_key" USING slot kv
            MOVE 0 TO done
            IF e-t(slot) = T-ARRAY
                CALL "arr_find" USING p-dst kv ds
                IF ds > 0
                    IF e-t(ds) = T-ARRAY
                        CALL "arr_sep" USING e-val(ds)
                        CALL "web_merge" USING e-h(ds) e-h(slot)
                        MOVE 1 TO done
                    END-IF
                END-IF
            END-IF
            IF done = 0
                CALL "arr_share" USING e-val(slot)
                MOVE e-val(slot) TO val
                CALL "arr_set" USING p-dst kv val
            END-IF
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM web_merge.

*> web_put array name len value-cell: array[name] = value
IDENTIFICATION DIVISION.
PROGRAM-ID. web_put.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==k==.
01 l  BINARY-LONG.
01 st BINARY-LONG.
LINKAGE SECTION.
01 p-h    BINARY-LONG.
01 p-name PIC X(1024).
01 p-len  BINARY-LONG.
01 p-val  PIC X(16).
PROCEDURE DIVISION USING p-h p-name p-len p-val.
    MOVE p-len TO l
    CALL "str_make" USING p-name l s
    CALL "arr_norm_key" USING s k st
    CALL "arr_set" USING p-h k p-val
    GOBACK.
END PROGRAM web_put.

*> web_globals: fill the main script's superglobals (vm_main calls this)
IDENTIFICATION DIVISION.
PROGRAM-ID. web_globals.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "web.cpy".
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 v     BINARY-LONG.
01 ix    BINARY-LONG.
01 no-v  BINARY-LONG.
01 srv-h BINARY-LONG.
01 h     BINARY-LONG.
01 slot  BINARY-LONG.
01 st    BINARY-LONG.
01 l     BINARY-LONG.
01 sl    BINARY-LONG.
01 p     BINARY-LONG.
01 e     BINARY-LONG.
01 q     BINARY-LONG.
01 nl    BINARY-LONG.
01 vl    BINARY-LONG.
01 slash BINARY-LONG.
01 dup-v BINARY-LONG.
01 nm    PIC X(32).
01 env-v PIC X(4096).
01 num-t PIC X(32).
01 num-e PIC Z(17)9.
01 bits  BINARY-DOUBLE UNSIGNED.
01 bits-s REDEFINES bits BINARY-DOUBLE SIGNED.
01 cbuf  PIC X(65536).
01 clen  BINARY-LONG.
01 script-n PIC X(1025).
01 script-l BINARY-LONG.
01 env-list.
   05 filler PIC X(32) VALUE "PATH".
   05 filler PIC X(32) VALUE "HOME".
   05 filler PIC X(32) VALUE "USER".
   05 filler PIC X(32) VALUE "SHELL".
   05 filler PIC X(32) VALUE "LANG".
   05 filler PIC X(32) VALUE "TERM".
   05 filler PIC X(32) VALUE "PWD".
   05 filler PIC X(32) VALUE "HOSTNAME".
01 env-t REDEFINES env-list.
   05 env-n PIC X(32) OCCURS 8.
COPY "cell.cpy" REPLACING ==:X:== BY ==val==.
COPY "cell.cpy" REPLACING ==:X:== BY ==src==.
COPY "cell.cpy" REPLACING ==:X:== BY ==arr==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==get-a==.
COPY "cell.cpy" REPLACING ==:X:== BY ==post-a==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cookie-a==.
COPY "cell.cpy" REPLACING ==:X:== BY ==req-a==.
COPY "cell.cpy" REPLACING ==:X:== BY ==files-a==.
COPY "cell.cpy" REPLACING ==:X:== BY ==env-a==.
COPY "cell.cpy" REPLACING ==:X:== BY ==srv-a==.
COPY "cell.cpy" REPLACING ==:X:== BY ==qs==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ck==.
01 ct-ok BINARY-LONG.
01 is-post BINARY-LONG.
PROCEDURE DIVISION.
    *> nothing to do when the main script has no superglobal
    MOVE 0 TO j
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > fn-nlocals(1)
        COMPUTE v = fn-vars(1) + i - 1
        CALL "web_sg" USING v no-v
        IF no-v > 0 AND no-v < 8 MOVE 1 TO j END-IF
    END-PERFORM
    IF j = 0 GOBACK END-IF
    PERFORM NEW-ARRAY MOVE arr TO srv-a
    MOVE h TO srv-h
    PERFORM NEW-ARRAY MOVE arr TO get-a
    PERFORM NEW-ARRAY MOVE arr TO post-a
    PERFORM NEW-ARRAY MOVE arr TO cookie-a
    PERFORM NEW-ARRAY MOVE arr TO files-a
    PERFORM NEW-ARRAY MOVE arr TO env-a
    MOVE T-STRING TO qs-t ck-t
    MOVE 1 TO qs-h ck-h
    MOVE 0 TO qs-i ck-i is-post
    MOVE 1 TO ct-ok
    MOVE g-filepath TO script-n
    MOVE g-filelen TO script-l
    IF wb-on = 1
        PERFORM SERVER-WEB
    ELSE
        PERFORM SERVER-CLI
    END-IF
    PERFORM SERVER-COMMON
    IF wb-on = 1
        IF qs-i > 0 CALL "web_parse" USING qs get-a END-IF
        IF is-post = 1 AND ct-ok = 1 AND wb-bodylen > 0
            CALL "str_make" USING g-webreq(wb-bodyoff:wb-bodylen) wb-bodylen src
            CALL "web_parse" USING src post-a
        END-IF
        IF ck-i > 0 PERFORM COOKIES END-IF
    END-IF
    *> $_REQUEST: GET, then POST over it
    PERFORM NEW-ARRAY MOVE arr TO req-a
    CALL "web_merge" USING req-a-h get-a-h
    CALL "web_merge" USING req-a-h post-a-h
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > fn-nlocals(1)
        COMPUTE v = fn-vars(1) + i - 1
        CALL "web_sg" USING v no-v
        COMPUTE ix = fr-base(1) + i - 1
        EVALUATE no-v
            WHEN 1 MOVE srv-a TO g-stk(ix)
            WHEN 2 MOVE get-a TO g-stk(ix)
            WHEN 3 MOVE post-a TO g-stk(ix)
            WHEN 4 MOVE cookie-a TO g-stk(ix)
            WHEN 5 MOVE req-a TO g-stk(ix)
            WHEN 6 MOVE files-a TO g-stk(ix)
            WHEN 7 MOVE env-a TO g-stk(ix)
        END-EVALUATE
    END-PERFORM
    GOBACK.

NEW-ARRAY.
    CALL "arr_alloc" USING h
    MOVE T-ARRAY TO arr-t
    MOVE h TO arr-h
    MOVE 0 TO arr-i.

*> server[nm] = the string env-v(1:vl)
PUT-TEXT.
    CALL "str_make" USING env-v vl val
    PERFORM PUT-CELL.

PUT-CELL.
    MOVE 0 TO nl
    INSPECT nm TALLYING nl FOR CHARACTERS BEFORE INITIAL SPACE
    CALL "web_put" USING srv-h nm nl val.

*> has the request already given this key?
FIND-PAIR.
    MOVE 0 TO dup-v
    MOVE 0 TO nl
    INSPECT nm TALLYING nl FOR CHARACTERS BEFORE INITIAL SPACE
    PERFORM VARYING j FROM 1 BY 1 UNTIL j > wb-npair OR dup-v > 0
        IF wp-klen(j) = nl
            IF g-webreq(wp-koff(j):nl) = nm(1:nl) MOVE j TO dup-v END-IF
        END-IF
    END-PERFORM.

SERVER-WEB.
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > wb-npair
        MOVE T-STRING TO val-t
        MOVE 1 TO val-h
        MOVE 0 TO val-i
        IF wp-vlen(i) > 0
            CALL "str_make" USING g-webreq(wp-voff(i):wp-vlen(i)) wp-vlen(i) val
        END-IF
        CALL "web_put" USING srv-h g-webreq(wp-koff(i):wp-klen(i)) wp-klen(i) val
        EVALUATE g-webreq(wp-koff(i):wp-klen(i))
            WHEN "QUERY_STRING" MOVE val TO qs
            WHEN "HTTP_COOKIE" MOVE val TO ck
            WHEN "REQUEST_METHOD"
                IF wp-vlen(i) = 4
                    IF g-webreq(wp-voff(i):4) = "POST" MOVE 1 TO is-post END-IF
                END-IF
            WHEN "CONTENT_TYPE"
                IF wp-vlen(i) > 0
                    MOVE 0 TO ct-ok
                    IF wp-vlen(i) >= 33
                        IF FUNCTION LOWER-CASE(g-webreq(wp-voff(i):33))
                                = "application/x-www-form-urlencoded"
                            MOVE 1 TO ct-ok
                        END-IF
                    END-IF
                END-IF
        END-EVALUATE
    END-PERFORM
    *> the script as the server sees it: /name, its directory the root
    MOVE 0 TO slash
    PERFORM VARYING p FROM 1 BY 1 UNTIL p > script-l
        IF script-n(p:1) = "/" MOVE p TO slash END-IF
    END-PERFORM
    MOVE "SERVER_PROTOCOL" TO nm
    PERFORM FIND-PAIR
    IF dup-v = 0
        MOVE "HTTP/1.1" TO env-v
        MOVE 8 TO vl
        PERFORM PUT-TEXT
    END-IF
    MOVE "DOCUMENT_ROOT" TO nm
    PERFORM FIND-PAIR
    IF dup-v = 0
        EVALUATE slash
            WHEN 0 MOVE "." TO env-v MOVE 1 TO vl
            WHEN 1 MOVE "/" TO env-v MOVE 1 TO vl
            WHEN OTHER
                COMPUTE vl = slash - 1
                MOVE script-n(1:vl) TO env-v
        END-EVALUATE
        PERFORM PUT-TEXT
    END-IF
    MOVE SPACES TO env-v
    MOVE "/" TO env-v(1:1)
    COMPUTE vl = script-l - slash
    IF vl > 0 MOVE script-n(slash + 1:vl) TO env-v(2:vl) END-IF
    ADD 1 TO vl
    MOVE "SCRIPT_NAME" TO nm
    PERFORM FIND-PAIR
    IF dup-v > 0
        MOVE FUNCTION MIN(wp-vlen(dup-v), 4000) TO vl
        IF vl > 0 MOVE g-webreq(wp-voff(dup-v):vl) TO env-v END-IF
    ELSE
        PERFORM PUT-TEXT
    END-IF
    MOVE "PHP_SELF" TO nm
    PERFORM FIND-PAIR
    IF dup-v = 0
        MOVE "PATH_INFO" TO nm
        PERFORM FIND-PAIR
        IF dup-v > 0
            MOVE FUNCTION MIN(wp-vlen(dup-v), 4000) TO l
            IF l > 0 AND vl + l <= 4096
                MOVE g-webreq(wp-voff(dup-v):l) TO env-v(vl + 1:l)
                ADD l TO vl
            END-IF
        END-IF
        MOVE "PHP_SELF" TO nm
        PERFORM PUT-TEXT
    END-IF
    MOVE "SCRIPT_FILENAME" TO nm
    PERFORM FIND-PAIR
    IF dup-v = 0
        MOVE script-n(1:script-l) TO env-v
        MOVE script-l TO vl
        PERFORM PUT-TEXT
    END-IF.

SERVER-CLI.
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > 8
        MOVE SPACES TO env-v
        ACCEPT env-v FROM ENVIRONMENT env-n(i)
            ON EXCEPTION CONTINUE
        END-ACCEPT
        IF env-v NOT = SPACES
            MOVE FUNCTION LENGTH(FUNCTION TRIM(env-v TRAILING)) TO vl
            MOVE env-n(i) TO nm
            PERFORM PUT-TEXT
        END-IF
    END-PERFORM
    MOVE script-n(1:script-l) TO env-v
    MOVE script-l TO vl
    MOVE "PHP_SELF" TO nm
    PERFORM PUT-TEXT
    MOVE "SCRIPT_NAME" TO nm
    PERFORM PUT-TEXT
    MOVE "SCRIPT_FILENAME" TO nm
    PERFORM PUT-TEXT
    MOVE "PATH_TRANSLATED" TO nm
    PERFORM PUT-TEXT
    MOVE 0 TO vl
    MOVE "DOCUMENT_ROOT" TO nm
    PERFORM PUT-TEXT
    CALL "str_make" USING script-n script-l val
    CALL "arr_alloc" USING h
    CALL "arr_append" USING h val st
    MOVE T-ARRAY TO val-t
    MOVE h TO val-h
    MOVE 0 TO val-i
    MOVE "argv" TO nm
    PERFORM PUT-CELL
    MOVE T-INT TO val-t
    MOVE 0 TO val-h
    MOVE 1 TO val-i
    MOVE "argc" TO nm
    PERFORM PUT-CELL.

SERVER-COMMON.
    MOVE wb-time TO num-e
    MOVE FUNCTION TRIM(num-e) TO num-t
    MOVE 0 TO l
    INSPECT num-t TALLYING l FOR CHARACTERS BEFORE INITIAL SPACE
    MOVE "." TO num-t(l + 1:1)
    DIVIDE wb-hund BY 10 GIVING p REMAINDER q
    MOVE FUNCTION CHAR(p + 49) TO num-t(l + 2:1)
    MOVE FUNCTION CHAR(q + 49) TO num-t(l + 3:1)
    ADD 3 TO l
    CALL "fp_parse" USING num-t l bits
    MOVE T-FLOAT TO val-t
    MOVE 0 TO val-h
    MOVE bits-s TO val-i
    MOVE "REQUEST_TIME_FLOAT" TO nm
    PERFORM PUT-CELL
    MOVE T-INT TO val-t
    MOVE wb-time TO val-i
    MOVE "REQUEST_TIME" TO nm
    PERFORM PUT-CELL.

*> HTTP_COOKIE as PHP reads it: split at ';', values %XX-decoded ('+' stays),
*> names kept raw, the first of two equal names wins. Built as a query string.
COOKIES.
    MOVE 0 TO clen
    MOVE 1 TO p
    PERFORM UNTIL p > ck-i OR clen > 60000
        PERFORM UNTIL p > ck-i
            IF g-heap(ck-h + p - 1:1) NOT = " " EXIT PERFORM END-IF
            ADD 1 TO p
        END-PERFORM
        MOVE p TO e
        MOVE 0 TO q
        PERFORM UNTIL e > ck-i
            IF g-heap(ck-h + e - 1:1) = ";" EXIT PERFORM END-IF
            IF g-heap(ck-h + e - 1:1) = "=" AND q = 0 MOVE e TO q END-IF
            ADD 1 TO e
        END-PERFORM
        IF e > p AND q NOT = p
            IF q = 0 MOVE e TO slash ELSE MOVE q TO slash END-IF
            PERFORM SEEN-BEFORE
            IF dup-v = 0
                IF clen > 0
                    ADD 1 TO clen
                    MOVE "&" TO cbuf(clen:1)
                END-IF
                PERFORM VARYING j FROM p BY 1 UNTIL j >= e OR clen > 60000
                    EVALUATE g-heap(ck-h + j - 1:1)
                        WHEN "&" MOVE "%26" TO cbuf(clen + 1:3) ADD 3 TO clen
                        WHEN "+" MOVE "%2B" TO cbuf(clen + 1:3) ADD 3 TO clen
                        WHEN "%"
                            IF j < slash
                                MOVE "%25" TO cbuf(clen + 1:3) ADD 3 TO clen
                            ELSE
                                ADD 1 TO clen MOVE "%" TO cbuf(clen:1)
                            END-IF
                        WHEN OTHER
                            ADD 1 TO clen
                            MOVE g-heap(ck-h + j - 1:1) TO cbuf(clen:1)
                    END-EVALUATE
                END-PERFORM
            END-IF
            *> the session id the browser sent
            COMPUTE l = slash - p
            IF l = 9 AND wb-csidl = 0 AND q > 0
                IF g-heap(ck-h + p - 1:9) = "PHPSESSID"
                    COMPUTE l = e - q - 1
                    IF l > 0 AND l <= 256
                        MOVE g-heap(ck-h + q:l) TO wb-csid
                        MOVE l TO wb-csidl
                    END-IF
                END-IF
            END-IF
        END-IF
        COMPUTE p = e + 1
    END-PERFORM
    IF clen > 0
        CALL "str_make" USING cbuf clen src
        CALL "web_parse" USING src cookie-a
    END-IF.

*> is there an earlier cookie with the same plain name (p .. slash-1)?
SEEN-BEFORE.
    MOVE 0 TO dup-v
    COMPUTE l = slash - p
    PERFORM VARYING j FROM p BY 1 UNTIL j >= slash
        IF g-heap(ck-h + j - 1:1) = "[" EXIT PARAGRAPH END-IF
    END-PERFORM
    PERFORM VARYING j FROM 1 BY 1 UNTIL j + l > p OR dup-v = 1
        IF g-heap(ck-h + j - 1:l) = g-heap(ck-h + p - 1:l)
            IF j + l > ck-i OR g-heap(ck-h + j + l - 1:1) = "=" OR g-heap(ck-h + j + l - 1:1) = ";"
                IF j = 1
                    MOVE 1 TO dup-v
                ELSE
                    IF g-heap(ck-h + j - 2:1) = " " OR g-heap(ck-h + j - 2:1) = ";"
                        MOVE 1 TO dup-v
                    END-IF
                END-IF
            END-IF
        END-IF
    END-PERFORM.
END PROGRAM web_globals.

*> web_sent: the first byte of output is leaving; headers are now fixed
IDENTIFICATION DIVISION.
PROGRAM-ID. web_sent.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "state.cpy".
COPY "web.cpy".
PROCEDURE DIVISION.
    IF wb-sent = 1 GOBACK END-IF
    MOVE 1 TO wb-sent
    MOVE g-line TO wb-sline
    IF wb-on = 1 CALL "web_ctype" END-IF
    GOBACK.
END PROGRAM web_sent.

*> web_ctype: PHP's default Content-type, when the script set none
IDENTIFICATION DIVISION.
PROGRAM-ID. web_ctype.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "web.cpy".
01 i BINARY-LONG.
PROCEDURE DIVISION.
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > wb-nhdr
        IF FUNCTION LOWER-CASE(wh-text(i)(1:13)) = "content-type:" GOBACK END-IF
    END-PERFORM
    IF wb-nhdr < 200
        ADD 1 TO wb-nhdr
        MOVE "Content-type: text/html; charset=UTF-8" TO wh-text(wb-nhdr)
        MOVE 38 TO wh-len(wb-nhdr)
    END-IF
    GOBACK.
END PROGRAM web_ctype.

*> web_finish: the script has ended, however it ended
IDENTIFICATION DIVISION.
PROGRAM-ID. web_finish.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT resp-file ASSIGN TO ws-path
        ORGANIZATION IS SEQUENTIAL
        FILE STATUS IS ws-st.
DATA DIVISION.
FILE SECTION.
FD resp-file.
01 resp-rec PIC X.
WORKING-STORAGE SECTION.
COPY "web.cpy".
01 ws-path PIC X(1024).
01 ws-st   PIC XX.
01 i       BINARY-LONG.
01 j       BINARY-LONG.
01 code-e  PIC 999.
01 head    PIC X(11).
PROCEDURE DIVISION.
    CALL "web_sess_write"
    IF wb-on = 0 OR wb-respl = 0 GOBACK END-IF
    CALL "web_ctype"
    MOVE wb-resp TO ws-path
    OPEN OUTPUT resp-file
    IF ws-st NOT = "00"
        DISPLAY "Could not write response file: " FUNCTION TRIM(ws-path) UPON SYSERR
        GOBACK
    END-IF
    MOVE wb-status TO code-e
    STRING "Status: " code-e DELIMITED BY SIZE INTO head
    PERFORM VARYING j FROM 1 BY 1 UNTIL j > 11
        WRITE resp-rec FROM head(j:1)
    END-PERFORM
    WRITE resp-rec FROM x"0A"
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > wb-nhdr
        PERFORM VARYING j FROM 1 BY 1 UNTIL j > wh-len(i)
            WRITE resp-rec FROM wh-text(i)(j:1)
        END-PERFORM
        WRITE resp-rec FROM x"0A"
    END-PERFORM
    CLOSE resp-file
    GOBACK.
END PROGRAM web_finish.

*> ---- errors as HTML (html_errors=1) -------------------------------------
*> web_err_begin / web_err_end surround code that prints one error in the
*> text format; in a web run it is captured and rewritten.
IDENTIFICATION DIVISION.
PROGRAM-ID. web_err_begin.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "web.cpy".
PROCEDURE DIVISION.
    IF wb-on = 1 CALL "ob_push" END-IF
    GOBACK.
END PROGRAM web_err_begin.

IDENTIFICATION DIVISION.
PROGRAM-ID. web_err_end.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "state.cpy".
COPY "web.cpy".
01 buf PIC X(65536).
01 l   BINARY-LONG.
PROCEDURE DIVISION.
    IF wb-on = 0 OR g-oblvl = 0 GOBACK END-IF
    COMPUTE l = g-obtop - g-obs(g-oblvl)
    IF l > 65536 MOVE 65536 TO l END-IF
    IF l > 0 MOVE g-ob(g-obs(g-oblvl) + 1:l) TO buf END-IF
    MOVE g-obs(g-oblvl) TO g-obtop
    SUBTRACT 1 FROM g-oblvl
    IF l > 0 CALL "web_error_out" USING buf l END-IF
    GOBACK.
END PROGRAM web_err_end.

*> web_error_out text len: text is "\n<Kind>: <msg> in <file> on line <n>\n"
IDENTIFICATION DIVISION.
PROGRAM-ID. web_error_out.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "state.cpy".
COPY "web.cpy".
01 l     BINARY-LONG.
01 i     BINARY-LONG.
01 kend  BINARY-LONG.
01 mend  BINARY-LONG.
01 lpos  BINARY-LONG.
01 nlen  BINARY-LONG.
01 bstart BINARY-LONG.
01 blen  BINARY-LONG.
01 esc   BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 onech    PIC X.
LINKAGE SECTION.
01 txt    PIC X(65536).
01 len-in BINARY-LONG.
PROCEDURE DIVISION USING txt len-in.
    MOVE len-in TO l
    IF wb-on = 0 OR l < 4
        CALL "out_bytes" USING txt len-in
        GOBACK
    END-IF
    MOVE 0 TO kend lpos
    PERFORM VARYING i FROM 2 BY 1 UNTIL i >= l OR kend > 0
        IF txt(i:2) = ": " MOVE i TO kend END-IF
    END-PERFORM
    PERFORM VARYING i FROM l BY -1 UNTIL i < 1 OR lpos > 0
        IF i + 8 <= l
            IF txt(i:9) = " on line " MOVE i TO lpos END-IF
        END-IF
    END-PERFORM
    IF kend = 0 OR lpos = 0
        CALL "out_bytes" USING txt len-in
        GOBACK
    END-IF
    *> " in <file>": the file is the script, else what follows the last " in "
    MOVE 0 TO mend
    COMPUTE i = lpos - g-filelen - 4
    IF i > kend
        IF txt(i:4) = " in " COMPUTE mend = i - 1 END-IF
    END-IF
    IF mend = 0
        PERFORM VARYING i FROM lpos BY -1 UNTIL i <= kend OR mend > 0
            IF txt(i:4) = " in " COMPUTE mend = i - 1 END-IF
        END-PERFORM
    END-IF
    IF mend < kend + 1
        CALL "out_bytes" USING txt len-in
        GOBACK
    END-IF
    CALL "out_text" USING "<br />" & x"0A" & "<b>\"
    COMPUTE blen = kend - 2
    CALL "out_bytes" USING txt(2:blen) blen
    CALL "out_text" USING "</b>:  \"
    COMPUTE bstart = kend + 2
    COMPUTE blen = mend - bstart + 1
    *> fatal and parse errors are escaped whole; warnings only when they are
    *> a function's own ("name(args): text")
    MOVE 0 TO esc
    IF txt(2:11) = "Fatal error" OR txt(2:11) = "Parse error"
        MOVE 1 TO esc
    ELSE
        PERFORM VARYING i FROM bstart BY 1 UNTIL i > mend
            MOVE txt(i:1) TO onech
            IF onech = "(" AND i > bstart
                MOVE 1 TO esc
                EXIT PERFORM
            END-IF
            IF NOT ((onech >= "a" AND onech <= "z") OR (onech >= "0" AND onech <= "9") OR onech = "_")
                EXIT PERFORM
            END-IF
        END-PERFORM
    END-IF
    IF blen > 0
        IF esc = 0
            CALL "out_bytes" USING txt(bstart:blen) blen
        ELSE
            PERFORM VARYING i FROM bstart BY 1 UNTIL i > mend
                EVALUATE txt(i:1)
                    WHEN "&" CALL "out_text" USING "&amp;\"
                    WHEN "<" CALL "out_text" USING "&lt;\"
                    WHEN ">" CALL "out_text" USING "&gt;\"
                    WHEN '"' CALL "out_text" USING "&quot;\"
                    WHEN OTHER CALL "out_bytes" USING txt(i:1) one-n
                END-EVALUATE
            END-PERFORM
        END-IF
    END-IF
    CALL "out_text" USING " in <b>\"
    COMPUTE nlen = lpos - mend - 5
    IF nlen > 0 CALL "out_bytes" USING txt(mend + 5:nlen) nlen END-IF
    CALL "out_text" USING "</b> on line <b>\"
    COMPUTE nlen = l - lpos - 9
    IF nlen > 0 CALL "out_bytes" USING txt(lpos + 9:nlen) nlen END-IF
    CALL "out_text" USING "</b><br />" & x"0A" & "\"
    GOBACK.
END PROGRAM web_error_out.
