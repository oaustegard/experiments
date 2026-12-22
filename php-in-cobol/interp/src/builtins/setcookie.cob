>>SOURCE FORMAT IS FREE
*> setcookie() and setrawcookie()

*> web_httpdate time text: "Thu, 01 Jan 1970 00:00:01 GMT" (29 bytes)
IDENTIFICATION DIVISION.
PROGRAM-ID. web_httpdate.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 days BINARY-DOUBLE SIGNED.
01 secs BINARY-DOUBLE SIGNED.
01 z    BINARY-DOUBLE SIGNED.
01 era  BINARY-DOUBLE SIGNED.
01 doe  BINARY-DOUBLE SIGNED.
01 yoe  BINARY-DOUBLE SIGNED.
01 doy  BINARY-DOUBLE SIGNED.
01 mp   BINARY-DOUBLE SIGNED.
01 a    BINARY-DOUBLE SIGNED.
01 b    BINARY-DOUBLE SIGNED.
01 c    BINARY-DOUBLE SIGNED.
01 wd   BINARY-DOUBLE SIGNED.
01 q    BINARY-DOUBLE SIGNED.
01 y    PIC 9(4).
01 m    PIC 99.
01 mn   BINARY-LONG.
01 d    PIC 99.
01 hh   PIC 99.
01 mi   PIC 99.
01 ss   PIC 99.
01 dnames PIC X(21) VALUE "SunMonTueWedThuFriSat".
01 mnames PIC X(36) VALUE "JanFebMarAprMayJunJulAugSepOctNovDec".
LINKAGE SECTION.
01 p-time BINARY-DOUBLE SIGNED.
01 p-text PIC X(29).
PROCEDURE DIVISION USING p-time p-text.
    DIVIDE p-time BY 86400 GIVING days REMAINDER secs
    DIVIDE secs BY 3600 GIVING q
    MOVE q TO hh
    COMPUTE a = secs - q * 3600
    DIVIDE a BY 60 GIVING q
    MOVE q TO mi
    COMPUTE ss = a - q * 60
    COMPUTE a = days + 4
    DIVIDE a BY 7 GIVING q REMAINDER wd
    COMPUTE z = days + 719468
    DIVIDE z BY 146097 GIVING era
    COMPUTE doe = z - era * 146097
    DIVIDE doe BY 1460 GIVING a
    DIVIDE doe BY 36524 GIVING b
    DIVIDE doe BY 146096 GIVING c
    COMPUTE q = doe - a + b - c
    DIVIDE q BY 365 GIVING yoe
    DIVIDE yoe BY 4 GIVING a
    DIVIDE yoe BY 100 GIVING b
    COMPUTE doy = doe - (365 * yoe + a - b)
    COMPUTE q = 5 * doy + 2
    DIVIDE q BY 153 GIVING mp
    COMPUTE q = 153 * mp + 2
    DIVIDE q BY 5 GIVING a
    COMPUTE d = doy - a + 1
    IF mp < 10 COMPUTE mn = mp + 3 ELSE COMPUTE mn = mp - 9 END-IF
    MOVE mn TO m
    COMPUTE y = yoe + era * 400
    IF mn <= 2 ADD 1 TO y END-IF
    STRING dnames(wd * 3 + 1:3) ", " d " " mnames(mn * 3 - 2:3) " " y " "
        hh ":" mi ":" ss " GMT" DELIMITED BY SIZE INTO p-text
    GOBACK.
END PROGRAM web_httpdate.

*> web_cookie BI-CALL raw
IDENTIFICATION DIVISION.
PROGRAM-ID. web_cookie.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "web.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==opt==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
01 one-n BINARY-LONG VALUE 1.
01 seven-n BINARY-LONG VALUE 7.
01 zero-n BINARY-LONG VALUE 0.
01 ok    BINARY-LONG.
01 n     BINARY-LONG.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 h     BINARY-LONG.
01 slot  BINARY-LONG.
01 l     BINARY-LONG.
01 bv    BINARY-LONG.
01 hi    BINARY-LONG.
01 lo    BINARY-LONG.
01 nm    PIC X(1024).
01 nml   BINARY-LONG.
01 val-v PIC X(4096).
01 vall  BINARY-LONG.
01 cpath PIC X(1024).
01 pathl BINARY-LONG.
01 dom   PIC X(1024).
01 doml  BINARY-LONG.
01 site  PIC X(64).
01 sitel BINARY-LONG.
01 expires BINARY-DOUBLE SIGNED.
01 age   BINARY-DOUBLE SIGNED.
01 secure-f BINARY-LONG.
01 only-f   BINARY-LONG.
01 line-v PIC X(4096).
01 lp    BINARY-LONG.
01 date-v PIC X(29).
01 ed    PIC Z(17)9.
01 msg   PIC X(256).
01 opt-name PIC X(64).
01 fname PIC X(16).
01 hexd  PIC X(16) VALUE "0123456789ABCDEF".
01 onech    PIC X.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-raw BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-raw.
    CALL "bi_argc" USING BI-CALL one-n seven-n ok
    IF ok = 0 GOBACK END-IF
    IF p-raw = 1 MOVE "setrawcookie" TO fname ELSE MOVE "setcookie" TO fname END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE FUNCTION MIN(s-i, 1024) TO nml
    IF nml = 0
        MOVE SPACES TO msg
        STRING FUNCTION TRIM(fname) "(): Argument #1 ($name) cannot be empty"
            DELIMITED BY SIZE INTO msg
        CALL "web_throw_n" USING msg
        GOBACK
    END-IF
    MOVE g-heap(s-h:nml) TO nm
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > nml
        MOVE nm(i:1) TO onech
        IF onech = "=" OR "," OR ";" OR " " OR x"09" OR x"0D" OR x"0A" OR x"0B" OR x"0C"
            MOVE SPACES TO msg
            STRING FUNCTION TRIM(fname) '(): Argument #1 ($name) cannot contain "=", ",", ";", " ", "'
                x"5C" 't", "' x"5C" 'r", "' x"5C" 'n", "' x"5C" '013", or "' x"5C" '014"'
                DELIMITED BY SIZE INTO msg
            CALL "web_throw_n" USING msg
            GOBACK
        END-IF
    END-PERFORM
    MOVE 0 TO vall pathl doml sitel expires secure-f only-f
    IF BI-ARGC >= 2
        MOVE 2 TO n
        CALL "bi_str" USING BI-CALL n s
        MOVE FUNCTION MIN(s-i, 4096) TO vall
        IF vall > 0 MOVE g-heap(s-h:vall) TO val-v END-IF
    END-IF
    MOVE T-NULL TO opt-t
    IF BI-ARGC >= 3
        MOVE 3 TO n
        CALL "bi_arg" USING BI-CALL n opt
        IF opt-t = T-ARRAY
            PERFORM READ-OPTS
            IF g-halt NOT = 0 GOBACK END-IF
        ELSE
            CALL "bi_int" USING BI-CALL n expires
        END-IF
    END-IF
    IF BI-ARGC >= 4 AND opt-t NOT = T-ARRAY
        MOVE 4 TO n
        CALL "bi_str" USING BI-CALL n s
        PERFORM TAKE-PATH
    END-IF
    IF BI-ARGC >= 5
        MOVE 5 TO n
        CALL "bi_str" USING BI-CALL n s
        PERFORM TAKE-DOMAIN
    END-IF
    IF BI-ARGC >= 6
        MOVE 6 TO n
        CALL "bi_arg" USING BI-CALL n v
        CALL "val_bool" USING v secure-f
    END-IF
    IF BI-ARGC >= 7
        MOVE 7 TO n
        CALL "bi_arg" USING BI-CALL n v
        CALL "val_bool" USING v only-f
    END-IF
    CALL "web_hdr_check" USING ok
    IF ok = 0
        CALL "bi_ret_bool" USING BI-CALL zero-n
        GOBACK
    END-IF
    MOVE SPACES TO line-v
    MOVE 1 TO lp
    STRING "Set-Cookie: " nm(1:nml) "=" DELIMITED BY SIZE INTO line-v WITH POINTER lp
    IF vall = 0
        STRING "deleted; expires=Thu, 01 Jan 1970 00:00:01 GMT; Max-Age=0"
            DELIMITED BY SIZE INTO line-v WITH POINTER lp
    ELSE
        IF p-raw = 1
            STRING val-v(1:vall) DELIMITED BY SIZE INTO line-v WITH POINTER lp
        ELSE
            PERFORM ENCODE
        END-IF
        IF expires > 0
            CALL "web_httpdate" USING expires date-v
            CALL "web_clock"
            COMPUTE age = expires - wb-time
            IF age < 0 MOVE 0 TO age END-IF
            MOVE age TO ed
            STRING "; expires=" date-v "; Max-Age=" FUNCTION TRIM(ed)
                DELIMITED BY SIZE INTO line-v WITH POINTER lp
        END-IF
    END-IF
    IF pathl > 0
        STRING "; path=" cpath(1:pathl) DELIMITED BY SIZE INTO line-v WITH POINTER lp
    END-IF
    IF doml > 0
        STRING "; domain=" dom(1:doml) DELIMITED BY SIZE INTO line-v WITH POINTER lp
    END-IF
    IF secure-f = 1
        STRING "; secure" DELIMITED BY SIZE INTO line-v WITH POINTER lp
    END-IF
    IF only-f = 1
        STRING "; HttpOnly" DELIMITED BY SIZE INTO line-v WITH POINTER lp
    END-IF
    IF sitel > 0
        STRING "; SameSite=" site(1:sitel) DELIMITED BY SIZE INTO line-v WITH POINTER lp
    END-IF
    COMPUTE l = lp - 1
    CALL "web_hdr_add" USING line-v l zero-n
    CALL "bi_ret_bool" USING BI-CALL one-n
    GOBACK.

TAKE-PATH.
    MOVE FUNCTION MIN(s-i, 1024) TO pathl
    IF pathl > 0 MOVE g-heap(s-h:pathl) TO cpath END-IF.

TAKE-DOMAIN.
    MOVE FUNCTION MIN(s-i, 1024) TO doml
    IF doml > 0 MOVE g-heap(s-h:doml) TO dom END-IF.

READ-OPTS.
    MOVE opt-h TO h
    PERFORM VARYING j FROM 0 BY 1 UNTIL j >= a-used(h) OR g-halt NOT = 0
        COMPUTE slot = a-base(h) + j
        IF e-kt(slot) NOT = 0
            CALL "arr_key" USING slot kv
            MOVE SPACES TO opt-name
            IF kv-t = T-STRING AND kv-i > 0
                MOVE FUNCTION MIN(kv-i, 64) TO l
                MOVE g-heap(kv-h:l) TO opt-name(1:l)
            END-IF
            CALL "val_deref" USING e-val(slot) v
            EVALUATE FUNCTION LOWER-CASE(opt-name)
                WHEN "expires"
                    CALL "val_int" USING v expires
                WHEN "path"
                    CALL "val_str" USING v s
                    PERFORM TAKE-PATH
                WHEN "domain"
                    CALL "val_str" USING v s
                    PERFORM TAKE-DOMAIN
                WHEN "secure"
                    CALL "val_bool" USING v secure-f
                WHEN "httponly"
                    CALL "val_bool" USING v only-f
                WHEN "samesite"
                    CALL "val_str" USING v s
                    MOVE FUNCTION MIN(s-i, 64) TO sitel
                    IF sitel > 0 MOVE g-heap(s-h:sitel) TO site END-IF
                WHEN OTHER
                    MOVE SPACES TO msg
                    STRING FUNCTION TRIM(fname) '(): option "'
                        FUNCTION TRIM(opt-name) '" is invalid' DELIMITED BY SIZE INTO msg
                    CALL "web_throw_n" USING msg
            END-EVALUATE
        END-IF
    END-PERFORM.

*> percent-encode the value (RFC 3986 unreserved bytes stay)
ENCODE.
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > vall OR lp > 4000
        MOVE val-v(i:1) TO onech
        IF (onech >= "A" AND onech <= "Z") OR (onech >= "a" AND onech <= "z")
                OR (onech >= "0" AND onech <= "9") OR onech = "-" OR "_" OR "." OR "~"
            MOVE onech TO line-v(lp:1)
            ADD 1 TO lp
        ELSE
            COMPUTE bv = FUNCTION ORD(onech) - 1
            DIVIDE bv BY 16 GIVING hi REMAINDER lo
            MOVE "%" TO line-v(lp:1)
            MOVE hexd(hi + 1:1) TO line-v(lp + 1:1)
            MOVE hexd(lo + 1:1) TO line-v(lp + 2:1)
            ADD 3 TO lp
        END-IF
    END-PERFORM.
END PROGRAM web_cookie.

*> web_throw_n msg: ValueError with a space-padded message (it may contain
*> backslashes, so its end is found from the right)
IDENTIFICATION DIVISION.
PROGRAM-ID. web_throw_n.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "state.cpy".
01 l BINARY-LONG.
01 idx BINARY-LONG.
01 h BINARY-LONG.
01 zero-code BINARY-DOUBLE SIGNED VALUE 0.
01 nm PIC X(48) VALUE "ValueError".
01 mcell PIC X(16).
LINKAGE SECTION.
01 msg PIC X(256).
PROCEDURE DIVISION USING msg.
    IF g-halt NOT = 0 GOBACK END-IF
    COMPUTE l = FUNCTION LENGTH(FUNCTION TRIM(msg TRAILING))
    CALL "exc_lookup" USING nm idx
    CALL "str_make" USING msg l mcell
    CALL "exc_new" USING idx mcell zero-code h
    CALL "vm_throw" USING h
    GOBACK.
END PROGRAM web_throw_n.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_setcookie.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 raw-n BINARY-LONG VALUE 0.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "web_cookie" USING BI-CALL raw-n
    GOBACK.
END PROGRAM bi_setcookie.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_setrawcookie.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 raw-n BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "web_cookie" USING BI-CALL raw-n
    GOBACK.
END PROGRAM bi_setrawcookie.
