>>SOURCE FORMAT IS FREE
*> header(), header_remove(), headers_sent(), headers_list(),
*> http_response_code(), after PHP's sapi_header_op.

*> web_hdr_check ok: a warning, and ok = 0, once output has gone out
IDENTIFICATION DIVISION.
PROGRAM-ID. web_hdr_check.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "state.cpy".
COPY "web.cpy".
01 msg PIC X(1200).
01 ed  PIC Z(9)9.
LINKAGE SECTION.
01 p-ok BINARY-LONG.
PROCEDURE DIVISION USING p-ok.
    MOVE 1 TO p-ok
    IF wb-sent = 0 GOBACK END-IF
    MOVE 0 TO p-ok
    MOVE wb-sline TO ed
    MOVE SPACES TO msg
    STRING "Cannot modify header information - headers already sent by (output started at "
        g-filepath(1:g-filelen) ":" FUNCTION TRIM(ed) ")\"
        DELIMITED BY SIZE INTO msg
    CALL "rt_warn" USING msg
    GOBACK.
END PROGRAM web_hdr_check.

*> web_hdr_del name len: drop every header whose name is name (lower case)
IDENTIFICATION DIVISION.
PROGRAM-ID. web_hdr_del.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "web.cpy".
01 i BINARY-LONG.
01 n BINARY-LONG.
01 l BINARY-LONG.
01 hit BINARY-LONG.
LINKAGE SECTION.
01 p-name PIC X(4096).
01 p-len  BINARY-LONG.
PROCEDURE DIVISION USING p-name p-len.
    MOVE p-len TO l
    IF l < 1 OR l > 4095 GOBACK END-IF
    MOVE 0 TO n
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > wb-nhdr
        MOVE 0 TO hit
        IF wh-len(i) > l
            IF wh-text(i)(l + 1:1) = ":"
                IF FUNCTION LOWER-CASE(wh-text(i)(1:l)) = p-name(1:l)
                    MOVE 1 TO hit
                END-IF
            END-IF
        END-IF
        IF hit = 0
            ADD 1 TO n
            IF n NOT = i
                MOVE wh-len(i) TO wh-len(n)
                MOVE wh-text(i) TO wh-text(n)
            END-IF
        END-IF
    END-PERFORM
    MOVE n TO wb-nhdr
    GOBACK.
END PROGRAM web_hdr_del.

*> web_hdr_add text len replace: put a header line in the list
IDENTIFICATION DIVISION.
PROGRAM-ID. web_hdr_add.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "web.cpy".
01 l  BINARY-LONG.
01 nl BINARY-LONG.
01 low PIC X(4096).
LINKAGE SECTION.
01 p-text PIC X(4096).
01 p-len  BINARY-LONG.
01 p-repl BINARY-LONG.
PROCEDURE DIVISION USING p-text p-len p-repl.
    MOVE FUNCTION MIN(p-len, 4096) TO l
    IF l < 1 GOBACK END-IF
    IF p-repl = 1
        MOVE 0 TO nl
        INSPECT p-text(1:l) TALLYING nl FOR CHARACTERS BEFORE INITIAL ":"
        IF nl < l AND nl > 0
            MOVE FUNCTION LOWER-CASE(p-text(1:nl)) TO low
            CALL "web_hdr_del" USING low nl
        END-IF
    END-IF
    IF wb-nhdr < 200
        ADD 1 TO wb-nhdr
        MOVE SPACES TO wh-text(wb-nhdr)
        MOVE p-text(1:l) TO wh-text(wb-nhdr)(1:l)
        MOVE l TO wh-len(wb-nhdr)
    END-IF
    GOBACK.
END PROGRAM web_hdr_add.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_header.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "web.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok    BINARY-LONG.
01 repl  BINARY-LONG.
01 code-v BINARY-DOUBLE SIGNED.
01 l     BINARY-LONG.
01 i     BINARY-LONG.
01 p     BINARY-LONG.
01 nl    BINARY-LONG.
01 text-v PIC X(4096).
01 out-v  PIC X(4096).
01 ol    BINARY-LONG.
01 low   PIC X(4096).
01 bad   BINARY-LONG.
01 digits-n BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "web_hdr_check" USING ok
    IF ok = 0 GOBACK END-IF
    MOVE 1 TO repl
    IF BI-ARGC >= 2
        CALL "bi_arg" USING BI-CALL two-n v
        CALL "val_bool" USING v repl
    END-IF
    MOVE 0 TO code-v
    IF BI-ARGC >= 3
        CALL "bi_int" USING BI-CALL three-n code-v
    END-IF
    MOVE FUNCTION MIN(s-i, 4096) TO l
    MOVE SPACES TO text-v
    IF l > 0 MOVE g-heap(s-h:l) TO text-v(1:l) END-IF
    PERFORM UNTIL l < 1
        IF text-v(l:1) NOT = " " AND text-v(l:1) NOT = x"09" AND text-v(l:1) NOT = x"0A"
                AND text-v(l:1) NOT = x"0D" EXIT PERFORM END-IF
        MOVE " " TO text-v(l:1)
        SUBTRACT 1 FROM l
    END-PERFORM
    IF l = 0 GOBACK END-IF
    MOVE 0 TO bad
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > l
        IF text-v(i:1) = x"0A" OR text-v(i:1) = x"0D" MOVE 1 TO bad END-IF
        IF text-v(i:1) = x"00" MOVE 2 TO bad END-IF
    END-PERFORM
    IF bad = 1
        CALL "rt_warn" USING "Header may not contain more than a single header, new line detected\"
        GOBACK
    END-IF
    IF bad = 2
        CALL "rt_warn" USING "Header may not contain NUL bytes\"
        GOBACK
    END-IF
    IF l >= 5
        IF FUNCTION UPPER-CASE(text-v(1:5)) = "HTTP/"
            PERFORM STATUS-LINE
            GOBACK
        END-IF
    END-IF
    MOVE 0 TO nl
    INSPECT text-v(1:l) TALLYING nl FOR CHARACTERS BEFORE INITIAL ":"
    MOVE SPACES TO low
    IF nl < l AND nl > 0
        MOVE FUNCTION LOWER-CASE(text-v(1:nl)) TO low(1:nl)
    END-IF
    EVALUATE low
        WHEN "content-type"
            PERFORM CONTENT-TYPE-LINE
        WHEN "location"
            IF (wb-status < 300 OR wb-status > 399) AND wb-status NOT = 201
                IF code-v = 0 MOVE 302 TO wb-status END-IF
            END-IF
        WHEN "www-authenticate"
            MOVE 401 TO wb-status
    END-EVALUATE
    IF code-v NOT = 0 MOVE code-v TO wb-status END-IF
    CALL "web_hdr_add" USING text-v l repl
    GOBACK.

STATUS-LINE.
    MOVE 0 TO p digits-n
    INSPECT text-v(1:l) TALLYING p FOR CHARACTERS BEFORE INITIAL " "
    ADD 2 TO p
    MOVE 0 TO wb-status
    PERFORM UNTIL p > l OR digits-n >= 3
        IF text-v(p:1) NOT NUMERIC EXIT PERFORM END-IF
        COMPUTE wb-status = wb-status * 10 + FUNCTION ORD(text-v(p:1)) - 49
        ADD 1 TO p digits-n
    END-PERFORM
    IF wb-status = 0 MOVE 200 TO wb-status END-IF
    IF code-v NOT = 0 MOVE code-v TO wb-status END-IF.

*> a text/ type without a charset gets the default one
CONTENT-TYPE-LINE.
    COMPUTE p = nl + 2
    PERFORM UNTIL p > l
        IF text-v(p:1) NOT = " " EXIT PERFORM END-IF
        ADD 1 TO p
    END-PERFORM
    IF p + 4 > l EXIT PARAGRAPH END-IF
    IF FUNCTION LOWER-CASE(text-v(p:5)) NOT = "text/" EXIT PARAGRAPH END-IF
    MOVE 0 TO i
    INSPECT FUNCTION LOWER-CASE(text-v(1:l)) TALLYING i FOR ALL "charset="
    IF i > 0 EXIT PARAGRAPH END-IF
    MOVE SPACES TO out-v
    MOVE 1 TO ol
    STRING "Content-type: " text-v(p:l - p + 1) ";charset=UTF-8"
        DELIMITED BY SIZE INTO out-v WITH POINTER ol
    COMPUTE l = ol - 1
    MOVE out-v TO text-v.
END PROGRAM bi_header.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_header_remove.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "web.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 zero-n BINARY-LONG VALUE 0.
01 ok    BINARY-LONG.
01 l     BINARY-LONG.
01 low   PIC X(4096).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL zero-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "web_hdr_check" USING ok
    IF ok = 0 GOBACK END-IF
    MOVE T-NULL TO s-t
    IF BI-ARGC >= 1 CALL "bi_arg" USING BI-CALL one-n s END-IF
    IF s-t = T-NULL
        MOVE 0 TO wb-nhdr
        GOBACK
    END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE FUNCTION MIN(s-i, 4095) TO l
    IF l > 0
        MOVE FUNCTION LOWER-CASE(g-heap(s-h:l)) TO low
        CALL "web_hdr_del" USING low l
    END-IF
    GOBACK.
END PROGRAM bi_header_remove.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_headers_sent.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "web.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 b  BINARY-LONG.
01 bx BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 3 TO BI-REFMASK
        GOBACK
    END-IF
    IF BI-ARGC >= 1
        MOVE T-STRING TO v-t
        MOVE 1 TO v-h
        MOVE 0 TO v-i
        IF wb-sent = 1 CALL "str_make" USING g-filepath g-filelen v END-IF
        MOVE BI-BASE TO b
        PERFORM STORE-REF
    END-IF
    IF BI-ARGC >= 2
        MOVE T-INT TO v-t
        MOVE 0 TO v-h v-i
        IF wb-sent = 1 MOVE wb-sline TO v-i END-IF
        COMPUTE b = BI-BASE + 1
        PERFORM STORE-REF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL wb-sent
    GOBACK.

STORE-REF.
    IF sk-t(b) = T-REF
        MOVE sk-h(b) TO bx
        MOVE v TO g-box(bx)
    ELSE
        MOVE v TO g-stk(b)
    END-IF.
END PROGRAM bi_headers_sent.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_headers_list.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "web.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 h  BINARY-LONG.
01 i  BINARY-LONG.
01 st BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "arr_alloc" USING h
    *> the CLI has no response headers
    IF wb-on = 1
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > wb-nhdr
            CALL "str_make" USING wh-text(i) wh-len(i) v
            CALL "arr_append" USING h v st
        END-PERFORM
    END-IF
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    MOVE 0 TO R-I
    GOBACK.
END PROGRAM bi_headers_list.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_http_response_code.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "web.cpy".
01 one-n BINARY-LONG VALUE 1.
01 zero-n BINARY-LONG VALUE 0.
01 ok    BINARY-LONG.
01 code-v BINARY-DOUBLE SIGNED.
01 msg PIC X(1200).
01 ed  PIC Z(9)9.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL zero-n one-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO code-v
    IF BI-ARGC = 1 CALL "bi_int" USING BI-CALL one-n code-v END-IF
    IF code-v NOT = 0 AND wb-sent = 1
        MOVE wb-sline TO ed
        MOVE SPACES TO msg
        STRING "http_response_code(): Cannot set response code - headers already sent (output started at "
            g-filepath(1:g-filelen) ":" FUNCTION TRIM(ed) ")\"
            DELIMITED BY SIZE INTO msg
        CALL "rt_warn" USING msg
        CALL "bi_ret_bool" USING BI-CALL zero-n
        GOBACK
    END-IF
    IF wb-status = 0
        *> never set: false when reading, true when setting
        IF code-v = 0
            CALL "bi_ret_bool" USING BI-CALL zero-n
        ELSE
            CALL "bi_ret_bool" USING BI-CALL one-n
        END-IF
    ELSE
        MOVE T-INT TO R-T
        MOVE 0 TO R-H
        MOVE wb-status TO R-I
    END-IF
    IF code-v NOT = 0 MOVE code-v TO wb-status END-IF
    GOBACK.
END PROGRAM bi_http_response_code.
