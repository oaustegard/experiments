>>SOURCE FORMAT IS FREE
*> Sessions. The data of the session lives in PHPCOB_SESSION_FILE, the
*> serialize() form of the $_SESSION array.

*> web_sess_var mode cell: the main script's $_SESSION (1 reads, 2 writes)
IDENTIFICATION DIVISION.
PROGRAM-ID. web_sess_var.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 eight-n BINARY-LONG VALUE 8.
01 one-n BINARY-LONG VALUE 1.
01 slot BINARY-LONG.
01 ix   BINARY-LONG.
01 bx   BINARY-LONG.
LINKAGE SECTION.
01 p-mode BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-cell==.
PROCEDURE DIVISION USING p-mode p-cell.
    *> web_prologue made this variable before the run
    CALL "web_slot" USING one-n eight-n slot
    COMPUTE ix = fr-base(1) + slot - 1
    IF sk-t(ix) = T-REF
        MOVE sk-h(ix) TO bx
        IF p-mode = 1
            MOVE g-box(bx) TO p-cell
        ELSE
            MOVE p-cell TO g-box(bx)
        END-IF
    ELSE
        IF p-mode = 1
            MOVE g-stk(ix) TO p-cell
        ELSE
            MOVE p-cell TO g-stk(ix)
        END-IF
    END-IF
    GOBACK.
END PROGRAM web_sess_var.

*> web_newid: a random 32 character session id into wb-sid
IDENTIFICATION DIVISION.
PROGRAM-ID. web_newid.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT OPTIONAL rnd-file ASSIGN TO rnd-path
        ORGANIZATION IS SEQUENTIAL
        FILE STATUS IS ws-st.
DATA DIVISION.
FILE SECTION.
FD rnd-file.
01 rnd-rec PIC X.
WORKING-STORAGE SECTION.
COPY "web.cpy".
01 rnd-path PIC X(32) VALUE "/dev/urandom".
01 ws-st PIC XX.
01 i     BINARY-LONG.
01 n     BINARY-LONG.
01 seed  BINARY-LONG.
01 r     USAGE COMP-2.
01 hexd  PIC X(16) VALUE "0123456789abcdef".
01 have  BINARY-LONG.
PROCEDURE DIVISION.
    MOVE 0 TO have
    OPEN INPUT rnd-file
    IF ws-st = "00" MOVE 1 TO have END-IF
    IF have = 0
        CALL "web_clock"
        COMPUTE seed = FUNCTION MOD(wb-time * 100 + wb-hund, 1000000000)
        COMPUTE r = FUNCTION RANDOM(seed)
    END-IF
    MOVE SPACES TO wb-sid
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > 32
        MOVE 0 TO n
        IF have = 1
            READ rnd-file
            IF ws-st = "00" COMPUTE n = FUNCTION MOD(FUNCTION ORD(rnd-rec) - 1, 16) END-IF
        ELSE
            COMPUTE n = FUNCTION RANDOM * 16
        END-IF
        MOVE hexd(n + 1:1) TO wb-sid(i:1)
    END-PERFORM
    IF have = 1 CLOSE rnd-file END-IF
    MOVE 32 TO wb-sidl
    GOBACK.
END PROGRAM web_newid.

*> web_sess_cookie: the Set-Cookie header for the current id
IDENTIFICATION DIVISION.
PROGRAM-ID. web_sess_cookie.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "web.cpy".
01 i BINARY-LONG.
01 n BINARY-LONG.
01 line-v PIC X(4096).
01 lp BINARY-LONG.
01 zero-n BINARY-LONG VALUE 0.
PROCEDURE DIVISION.
    MOVE 0 TO n
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > wb-nhdr
        IF wh-text(i)(1:22) NOT = "Set-Cookie: PHPSESSID="
            ADD 1 TO n
            IF n NOT = i
                MOVE wh-len(i) TO wh-len(n)
                MOVE wh-text(i) TO wh-text(n)
            END-IF
        END-IF
    END-PERFORM
    MOVE n TO wb-nhdr
    MOVE SPACES TO line-v
    MOVE 1 TO lp
    STRING "Set-Cookie: PHPSESSID=" wb-sid(1:wb-sidl) "; path=/"
        DELIMITED BY SIZE INTO line-v WITH POINTER lp
    SUBTRACT 1 FROM lp
    CALL "web_hdr_add" USING line-v lp zero-n
    GOBACK.
END PROGRAM web_sess_cookie.

*> web_sess_write: save and close an active session
IDENTIFICATION DIVISION.
PROGRAM-ID. web_sess_write.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT sess-file ASSIGN TO ws-path
        ORGANIZATION IS SEQUENTIAL
        FILE STATUS IS ws-st.
DATA DIVISION.
FILE SECTION.
FD sess-file.
01 sess-rec PIC X.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "web.cpy".
01 ws-path PIC X(1024).
01 ws-st PIC XX.
01 one-n BINARY-LONG VALUE 1.
01 i BINARY-LONG.
01 h BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
PROCEDURE DIVISION.
    IF wb-sess = 0 GOBACK END-IF
    MOVE 0 TO wb-sess
    IF wb-sfl = 0 GOBACK END-IF
    CALL "web_sess_var" USING one-n v
    IF v-t NOT = T-ARRAY
        CALL "arr_alloc" USING h
        MOVE T-ARRAY TO v-t
        MOVE h TO v-h
        MOVE 0 TO v-i
    END-IF
    CALL "ob_push"
    CALL "ser_value" USING v
    CALL "ob_pop_string" USING s
    MOVE wb-sfile TO ws-path
    OPEN OUTPUT sess-file
    IF ws-st NOT = "00"
        CALL "rt_warn" USING "session_write_close(): Failed to write session data (files)\"
        GOBACK
    END-IF
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= s-i
        WRITE sess-rec FROM g-heap(s-h + i:1)
    END-PERFORM
    CLOSE sess-file
    GOBACK.
END PROGRAM web_sess_write.

*> web_unser buf len pos value ok depth: one serialized value at pos
IDENTIFICATION DIVISION.
PROGRAM-ID. web_unser IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 bits  BINARY-DOUBLE UNSIGNED.
01 bits-s REDEFINES bits BINARY-DOUBLE SIGNED.
01 ftxt  PIC X(64).
LOCAL-STORAGE SECTION.
01 ty    PIC X.
01 num   BINARY-DOUBLE SIGNED.
01 neg   BINARY-LONG.
01 n     BINARY-LONG.
01 i     BINARY-LONG.
01 l     BINARY-LONG.
01 h     BINARY-LONG.
01 st    BINARY-LONG.
01 cls   BINARY-LONG.
01 obj   BINARY-LONG.
01 nm    PIC X(48).
COPY "cell.cpy" REPLACING ==:X:== BY ==k==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kk==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
LINKAGE SECTION.
01 buf    PIC X(1048576).
01 p-len  BINARY-LONG.
01 p-pos  BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-out==.
01 p-ok   BINARY-LONG.
01 p-depth BINARY-LONG.
PROCEDURE DIVISION USING buf p-len p-pos p-out p-ok p-depth.
    MOVE T-NULL TO p-out-t
    MOVE 0 TO p-out-h p-out-i
    IF p-pos + 1 > p-len OR p-depth > 200
        MOVE 0 TO p-ok
        GOBACK
    END-IF
    MOVE buf(p-pos:1) TO ty
    ADD 2 TO p-pos
    EVALUATE ty
        WHEN "N"
            CONTINUE
        WHEN "b"
            PERFORM READ-NUM
            IF num = 0 MOVE T-FALSE TO p-out-t ELSE MOVE T-TRUE TO p-out-t END-IF
            ADD 1 TO p-pos
        WHEN "i"
            PERFORM READ-NUM
            MOVE T-INT TO p-out-t
            MOVE num TO p-out-i
            ADD 1 TO p-pos
        WHEN "d"
            PERFORM READ-FLOAT
        WHEN "s"
            PERFORM READ-STRING
            ADD 1 TO p-pos
        WHEN "a"
            PERFORM READ-NUM
            ADD 2 TO p-pos
            MOVE num TO n
            CALL "arr_alloc" USING h
            MOVE T-ARRAY TO p-out-t
            MOVE h TO p-out-h
            PERFORM READ-ITEMS
        WHEN "O"
            PERFORM READ-NUM
            MOVE num TO l
            ADD 2 TO p-pos
            MOVE SPACES TO nm
            IF l < 1 OR l > 48 OR p-pos + l > p-len
                MOVE 0 TO p-ok
                GOBACK
            END-IF
            MOVE buf(p-pos:l) TO nm
            COMPUTE p-pos = p-pos + l + 2
            CALL "cls_find" USING nm cls
            IF cls = 0 MOVE 2 TO cls END-IF
            PERFORM READ-NUM
            ADD 2 TO p-pos
            MOVE num TO n
            CALL "arr_alloc" USING h
            IF g-nuobj >= 300000
                MOVE 0 TO p-ok
                GOBACK
            END-IF
            ADD 1 TO g-nuobj
            MOVE g-nuobj TO obj
            MOVE cls TO uo-cls(obj)
            MOVE 0 TO uo-ts(obj)
            MOVE h TO uo-props(obj)
            MOVE T-UOBJ TO p-out-t
            MOVE obj TO p-out-h
            PERFORM READ-ITEMS
        WHEN OTHER
            MOVE 0 TO p-ok
    END-EVALUATE
    GOBACK.

READ-ITEMS.
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > n OR p-ok = 0
        ADD 1 TO p-depth
        CALL "web_unser" USING buf p-len p-pos k p-ok p-depth
        IF p-ok = 1
            CALL "web_unser" USING buf p-len p-pos v p-ok p-depth
        END-IF
        SUBTRACT 1 FROM p-depth
        IF p-ok = 1
            CALL "arr_norm_key" USING k kk st
            CALL "arr_set" USING h kk v
        END-IF
    END-PERFORM
    *> the closing brace
    ADD 1 TO p-pos.

READ-NUM.
    MOVE 0 TO num neg
    IF p-pos <= p-len
        IF buf(p-pos:1) = "-" MOVE 1 TO neg ADD 1 TO p-pos END-IF
    END-IF
    PERFORM UNTIL p-pos > p-len
        IF buf(p-pos:1) NOT NUMERIC EXIT PERFORM END-IF
        IF neg = 0
            COMPUTE num = num * 10 + FUNCTION ORD(buf(p-pos:1)) - 49
        ELSE
            COMPUTE num = num * 10 - (FUNCTION ORD(buf(p-pos:1)) - 49)
        END-IF
        ADD 1 TO p-pos
    END-PERFORM.

*> s:<len>:"<bytes>" leaves p-pos after the closing quote
READ-STRING.
    PERFORM READ-NUM
    MOVE num TO l
    ADD 2 TO p-pos
    IF l < 0 OR p-pos + l - 1 > p-len
        MOVE 0 TO p-ok
    ELSE
        MOVE T-STRING TO p-out-t
        MOVE 1 TO p-out-h
        IF l > 0 CALL "str_make" USING buf(p-pos:l) l p-out END-IF
        COMPUTE p-pos = p-pos + l + 1
    END-IF.

READ-FLOAT.
    MOVE 0 TO l neg
    MOVE SPACES TO ftxt
    PERFORM UNTIL p-pos > p-len OR l >= 63
        IF buf(p-pos:1) = ";" EXIT PERFORM END-IF
        ADD 1 TO l
        MOVE buf(p-pos:1) TO ftxt(l:1)
        ADD 1 TO p-pos
    END-PERFORM
    ADD 1 TO p-pos
    MOVE T-FLOAT TO p-out-t
    EVALUATE ftxt
        WHEN "INF" MOVE 9218868437227405312 TO bits
        WHEN "-INF" MOVE 18442240474082181120 TO bits
        WHEN "NAN" MOVE 9221120237041090560 TO bits
        WHEN OTHER
            IF ftxt(1:1) = "-"
                MOVE ftxt(2:63) TO ftxt
                SUBTRACT 1 FROM l
                MOVE 1 TO neg
            END-IF
            CALL "fp_parse" USING ftxt l bits
            IF neg = 1 ADD 9223372036854775808 TO bits END-IF
    END-EVALUATE
    MOVE bits-s TO p-out-i.
END PROGRAM web_unser.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_session_start.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT OPTIONAL sess-file ASSIGN TO ws-path
        ORGANIZATION IS SEQUENTIAL
        FILE STATUS IS ws-st.
DATA DIVISION.
FILE SECTION.
FD sess-file.
01 sess-rec PIC X.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "web.cpy".
01 ws-path PIC X(1024).
01 ws-st PIC XX.
01 zero-n BINARY-LONG VALUE 0.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok BINARY-LONG.
01 h BINARY-LONG.
01 i BINARY-LONG.
01 slot BINARY-LONG.
01 buf PIC X(1048576).
01 blen BINARY-LONG.
01 bpos BINARY-LONG.
01 depth BINARY-LONG.
01 read-close BINARY-LONG.
01 msg PIC X(1200).
01 ed PIC Z(9)9.
01 line-v PIC X(4096).
01 lp BINARY-LONG.
01 onech PIC X.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==opt==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL zero-n one-n ok
    IF ok = 0 GOBACK END-IF
    IF wb-sess = 1
        IF g-silence = 0
            MOVE wb-sessline TO ed
            MOVE SPACES TO msg
            STRING "session_start(): Ignoring session_start() because a session is already active (started from "
                g-filepath(1:g-filelen) " on line " FUNCTION TRIM(ed) ")\"
                DELIMITED BY SIZE INTO msg
            CALL "rt_message" USING "Notice\" msg g-line
        END-IF
        CALL "bi_ret_bool" USING BI-CALL one-n
        GOBACK
    END-IF
    IF wb-sent = 1
        CALL "rt_warn" USING "session_start(): Session cannot be started after headers have already been sent\"
        CALL "bi_ret_bool" USING BI-CALL zero-n
        GOBACK
    END-IF
    MOVE 0 TO read-close
    IF BI-ARGC = 1
        CALL "bi_arg" USING BI-CALL one-n opt
        IF opt-t = T-ARRAY
            MOVE opt-h TO h
            PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
                COMPUTE slot = a-base(h) + i
                IF e-kt(slot) NOT = 0
                    CALL "arr_key" USING slot kv
                    IF kv-t = T-STRING AND kv-i = 14
                        IF g-heap(kv-h:14) = "read_and_close"
                            CALL "val_bool" USING e-val(slot) read-close
                        END-IF
                    END-IF
                END-IF
            END-PERFORM
        END-IF
    END-IF
    *> the id: one set by session_id(), else the browser's cookie, else new
    IF wb-sidl = 0 AND wb-csidl > 0
        MOVE 1 TO ok
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > wb-csidl
            MOVE wb-csid(i:1) TO onech
            IF NOT ((onech >= "a" AND onech <= "z") OR (onech >= "A" AND onech <= "Z")
                    OR (onech >= "0" AND onech <= "9") OR onech = "," OR onech = "-")
                MOVE 0 TO ok
            END-IF
        END-PERFORM
        IF ok = 1
            MOVE wb-csid TO wb-sid
            MOVE wb-csidl TO wb-sidl
        END-IF
    END-IF
    IF wb-sidl = 0 CALL "web_newid" END-IF
    IF wb-sidl NOT = wb-csidl
        CALL "web_sess_cookie"
    ELSE
        IF wb-sid(1:wb-sidl) NOT = wb-csid(1:wb-sidl)
            CALL "web_sess_cookie"
        END-IF
    END-IF
    MOVE "Expires: Thu, 19 Nov 1981 08:52:00 GMT" TO line-v
    MOVE 38 TO lp
    CALL "web_hdr_add" USING line-v lp one-n
    MOVE "Cache-Control: no-store, no-cache, must-revalidate" TO line-v
    MOVE 50 TO lp
    CALL "web_hdr_add" USING line-v lp one-n
    MOVE "Pragma: no-cache" TO line-v
    MOVE 16 TO lp
    CALL "web_hdr_add" USING line-v lp one-n
    PERFORM LOAD-DATA
    CALL "web_sess_var" USING two-n v
    MOVE 1 TO wb-sess
    MOVE g-line TO wb-sessline
    IF read-close = 1 MOVE 0 TO wb-sess END-IF
    CALL "bi_ret_bool" USING BI-CALL one-n
    GOBACK.

LOAD-DATA.
    MOVE 0 TO blen
    IF wb-sfl > 0
        MOVE wb-sfile TO ws-path
        OPEN INPUT sess-file
        IF ws-st = "00" OR ws-st = "05"
            MOVE "00" TO ws-st
            PERFORM UNTIL ws-st NOT = "00"
                READ sess-file
                IF ws-st = "00" AND blen < 1048576
                    ADD 1 TO blen
                    MOVE sess-rec TO buf(blen:1)
                END-IF
            END-PERFORM
            CLOSE sess-file
        END-IF
    END-IF
    MOVE 1 TO bpos ok
    MOVE 0 TO depth
    MOVE T-NULL TO v-t
    IF blen > 0
        CALL "web_unser" USING buf blen bpos v ok depth
        IF ok = 0 MOVE T-NULL TO v-t END-IF
    END-IF
    IF v-t NOT = T-ARRAY
        CALL "arr_alloc" USING h
        MOVE T-ARRAY TO v-t
        MOVE h TO v-h
        MOVE 0 TO v-i
    END-IF.
END PROGRAM bi_session_start.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_session_write_close.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "web.cpy".
01 flag BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    MOVE wb-sess TO flag
    CALL "web_sess_write"
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_session_write_close.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_session_commit.
DATA DIVISION.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_session_write_close" USING BI-CALL
    GOBACK.
END PROGRAM bi_session_commit.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_session_abort.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "web.cpy".
01 flag BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    MOVE wb-sess TO flag
    MOVE 0 TO wb-sess
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_session_abort.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_session_unset.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "web.cpy".
01 two-n BINARY-LONG VALUE 2.
01 flag BINARY-LONG.
01 h BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    MOVE wb-sess TO flag
    IF wb-sess = 1
        CALL "arr_alloc" USING h
        MOVE T-ARRAY TO v-t
        MOVE h TO v-h
        MOVE 0 TO v-i
        CALL "web_sess_var" USING two-n v
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_session_unset.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_session_destroy.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "web.cpy".
01 zero-n BINARY-LONG VALUE 0.
01 one-n BINARY-LONG VALUE 1.
01 ws-path PIC X(1024).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    IF wb-sess = 0
        CALL "rt_warn" USING "session_destroy(): Trying to destroy uninitialized session\"
        CALL "bi_ret_bool" USING BI-CALL zero-n
        GOBACK
    END-IF
    IF wb-sfl > 0
        MOVE wb-sfile TO ws-path
        CALL "CBL_DELETE_FILE" USING ws-path
        MOVE 0 TO RETURN-CODE
    END-IF
    MOVE 0 TO wb-sess wb-sidl wb-csidl
    CALL "bi_ret_bool" USING BI-CALL one-n
    GOBACK.
END PROGRAM bi_session_destroy.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_session_status.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "web.cpy".
01 n BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    COMPUTE n = wb-sess + 1
    CALL "bi_ret_int" USING BI-CALL n
    GOBACK.
END PROGRAM bi_session_status.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_session_name.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 nm PIC X(9) VALUE "PHPSESSID".
01 l  BINARY-LONG VALUE 9.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "str_make" USING nm l BI-RESULT
    GOBACK.
END PROGRAM bi_session_name.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_session_id.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "web.cpy".
01 zero-n BINARY-LONG VALUE 0.
01 one-n BINARY-LONG VALUE 1.
01 ok BINARY-LONG.
01 l BINARY-LONG.
01 old-v PIC X(256).
01 oldl BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL zero-n one-n ok
    IF ok = 0 GOBACK END-IF
    MOVE wb-sid TO old-v
    MOVE wb-sidl TO oldl
    MOVE T-NULL TO s-t
    IF BI-ARGC = 1 CALL "bi_arg" USING BI-CALL one-n s END-IF
    IF s-t NOT = T-NULL
        IF wb-sess = 1
            CALL "rt_warn" USING "session_id(): Session ID cannot be changed when a session is active\"
            CALL "bi_ret_bool" USING BI-CALL zero-n
            GOBACK
        END-IF
        IF wb-sent = 1
            CALL "rt_warn" USING "session_id(): Session ID cannot be changed after headers have already been sent\"
            CALL "bi_ret_bool" USING BI-CALL zero-n
            GOBACK
        END-IF
        CALL "bi_str" USING BI-CALL one-n s
        MOVE FUNCTION MIN(s-i, 256) TO l
        MOVE SPACES TO wb-sid
        IF l > 0 MOVE g-heap(s-h:l) TO wb-sid(1:l) END-IF
        MOVE l TO wb-sidl
    END-IF
    CALL "str_make" USING old-v oldl BI-RESULT
    GOBACK.
END PROGRAM bi_session_id.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_session_regenerate_id.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "web.cpy".
01 zero-n BINARY-LONG VALUE 0.
01 one-n BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    IF wb-sess = 0
        CALL "rt_warn" USING "session_regenerate_id(): Session ID cannot be regenerated when there is no active session\"
        CALL "bi_ret_bool" USING BI-CALL zero-n
        GOBACK
    END-IF
    IF wb-sent = 1
        CALL "rt_warn" USING "session_regenerate_id(): Session ID cannot be regenerated after headers have already been sent\"
        CALL "bi_ret_bool" USING BI-CALL zero-n
        GOBACK
    END-IF
    CALL "web_newid"
    CALL "web_sess_cookie"
    CALL "bi_ret_bool" USING BI-CALL one-n
    GOBACK.
END PROGRAM bi_session_regenerate_id.
