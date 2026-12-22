>>SOURCE FORMAT IS FREE
*> filter_var(value, filter = FILTER_DEFAULT, options = 0): the INT, BOOLEAN,
*> FLOAT, URL, EMAIL, IP and DOMAIN validators and the sanitizers. Options are
*> flags, or ['flags' => .., 'options' => [default, min_range, max_range,
*> decimal]]. REGEXP, MAC, CALLBACK and the array flags are unsupported.

*> flt_ip text len flags ok: an IPv4 or IPv6 address, within the flags
IDENTIFICATION DIVISION.
PROGRAM-ID. flt_ip.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 zc     PIC X.
01 dg     PIC 9.
01 v4     BINARY-LONG.
01 v6     BINARY-LONG.
01 oct    BINARY-LONG OCCURS 4 TIMES.
01 noct   BINARY-LONG.
01 nd     BINARY-LONG.
01 num    BINARY-LONG.
01 start4 BINARY-LONG.
01 ngrp   BINARY-LONG.
01 dcol   BINARY-LONG.
01 grp    BINARY-LONG OCCURS 9 TIMES.
01 full   BINARY-LONG OCCURS 8 TIMES.
01 gap-at BINARY-LONG.
01 hv     BINARY-LONG.
01 q      BINARY-LONG.
01 r      BINARY-LONG.
01 bit4   BINARY-LONG.
01 bit6   BINARY-LONG.
01 nores  BINARY-LONG.
01 nopriv BINARY-LONG.
01 done-f BINARY-LONG.
LINKAGE SECTION.
01 p-txt PIC X(8192).
01 p-len BINARY-LONG.
01 p-flags BINARY-DOUBLE SIGNED.
01 p-ok  BINARY-LONG.
PROCEDURE DIVISION USING p-txt p-len p-flags p-ok.
    MOVE 0 TO p-ok
    DIVIDE p-flags BY 1048576 GIVING q
    DIVIDE q BY 2 GIVING q REMAINDER bit4
    DIVIDE q BY 2 GIVING q REMAINDER bit6
    DIVIDE q BY 2 GIVING q REMAINDER nores
    DIVIDE q BY 2 GIVING q REMAINDER nopriv
    IF p-len < 2 OR p-len > 45 GOBACK END-IF
    MOVE 0 TO n
    INSPECT p-txt(1:p-len) TALLYING n FOR ALL ":"
    IF n = 0
        IF bit6 = 1 AND bit4 = 0 GOBACK END-IF
        MOVE 1 TO start4
        PERFORM QUAD
        IF v4 = 0 GOBACK END-IF
        IF nopriv = 1 AND (oct(1) = 10 OR (oct(1) = 172 AND oct(2) >= 16 AND oct(2) <= 31)
                OR (oct(1) = 192 AND oct(2) = 168))
            GOBACK
        END-IF
        IF nores = 1 AND (oct(1) = 0 OR oct(1) >= 240 OR oct(1) = 127
                OR (oct(1) = 169 AND oct(2) = 254))
            GOBACK
        END-IF
        MOVE 1 TO p-ok
    ELSE
        IF bit4 = 1 AND bit6 = 0 GOBACK END-IF
        PERFORM SIX
        IF v6 = 0 GOBACK END-IF
        IF nopriv = 1 AND (full(1) >= 64512 AND full(1) <= 65023) GOBACK END-IF
        IF nores = 1
            IF full(1) >= 65152 AND full(1) <= 65215 GOBACK END-IF
            IF full(1) = 0 AND full(2) = 0 AND full(3) = 0 AND full(4) = 0 AND full(5) = 0
                IF full(6) = 0 AND full(7) = 0 AND (full(8) = 0 OR full(8) = 1) GOBACK END-IF
            END-IF
            IF (full(1) = 8193 AND (full(2) = 3512 OR (full(2) >= 16 AND full(2) <= 31)))
                    OR full(1) = 16371
                GOBACK
            END-IF
        END-IF
        MOVE 1 TO p-ok
    END-IF
    GOBACK.

*> dotted quad from start4 to the end
QUAD.
    MOVE 0 TO v4 noct nd num
    MOVE start4 TO i
    MOVE 0 TO done-f
    PERFORM UNTIL done-f = 1
        IF i > p-len
            MOVE "." TO zc
            MOVE 1 TO done-f
        ELSE
            MOVE p-txt(i:1) TO zc
        END-IF
        EVALUATE TRUE
            WHEN zc >= "0" AND zc <= "9"
                IF (nd = 1 AND num = 0) OR nd >= 3 GOBACK END-IF
                MOVE zc TO dg
                COMPUTE num = num * 10 + dg
                ADD 1 TO nd
            WHEN zc = "."
                IF nd = 0 OR num > 255 OR noct >= 4 GOBACK END-IF
                ADD 1 TO noct
                MOVE num TO oct(noct)
                MOVE 0 TO nd num
            WHEN OTHER
                GOBACK
        END-EVALUATE
        ADD 1 TO i
    END-PERFORM
    IF noct = 4 MOVE 1 TO v4 END-IF.

SIX.
    MOVE 0 TO v6 ngrp nd hv dcol gap-at
    MOVE 1 TO i
    IF p-txt(1:1) = ":"
        IF p-txt(2:1) NOT = ":" GOBACK END-IF
        MOVE 1 TO dcol
        MOVE 3 TO i
    END-IF
    PERFORM UNTIL i > p-len
        MOVE p-txt(i:1) TO zc
        EVALUATE TRUE
            WHEN (zc >= "0" AND zc <= "9") OR (zc >= "a" AND zc <= "f")
                    OR (zc >= "A" AND zc <= "F")
                IF nd >= 4 GOBACK END-IF
                IF nd = 0 MOVE i TO start4 END-IF
                IF zc >= "0" AND zc <= "9"
                    MOVE zc TO dg
                    COMPUTE hv = hv * 16 + dg
                ELSE
                    COMPUTE hv = hv * 16 + FUNCTION ORD(FUNCTION LOWER-CASE(zc)) - 88
                END-IF
                ADD 1 TO nd
                ADD 1 TO i
            WHEN zc = ":"
                IF nd = 0 GOBACK END-IF
                IF ngrp >= 8 GOBACK END-IF
                ADD 1 TO ngrp
                MOVE hv TO grp(ngrp)
                MOVE 0 TO nd hv
                ADD 1 TO i
                IF i > p-len GOBACK END-IF
                IF p-txt(i:1) = ":"
                    IF dcol = 1 GOBACK END-IF
                    MOVE 1 TO dcol
                    MOVE ngrp TO gap-at
                    ADD 1 TO i
                END-IF
            WHEN zc = "." AND nd > 0
                PERFORM QUAD
                IF v4 = 0 OR ngrp > 6 GOBACK END-IF
                ADD 1 TO ngrp
                COMPUTE grp(ngrp) = oct(1) * 256 + oct(2)
                ADD 1 TO ngrp
                COMPUTE grp(ngrp) = oct(3) * 256 + oct(4)
                MOVE 0 TO nd
                COMPUTE i = p-len + 1
            WHEN OTHER
                GOBACK
        END-EVALUATE
    END-PERFORM
    IF nd > 0
        IF ngrp >= 8 GOBACK END-IF
        ADD 1 TO ngrp
        MOVE hv TO grp(ngrp)
    END-IF
    IF (dcol = 0 AND ngrp NOT = 8) OR (dcol = 1 AND ngrp > 7) GOBACK END-IF
    PERFORM VARYING n FROM 1 BY 1 UNTIL n > 8
        MOVE 0 TO full(n)
    END-PERFORM
    IF dcol = 0 MOVE ngrp TO gap-at END-IF
    PERFORM VARYING n FROM 1 BY 1 UNTIL n > ngrp
        IF n <= gap-at
            MOVE grp(n) TO full(n)
        ELSE
            COMPUTE q = 8 - ngrp + n
            MOVE grp(n) TO full(q)
        END-IF
    END-PERFORM
    MOVE 1 TO v6.
END PROGRAM flt_ip.

*> flt_domain text len underscore ok: dot-separated labels of letters, digits
*> and hyphens (not first or last), labels to 63 bytes, 253 in all
IDENTIFICATION DIVISION.
PROGRAM-ID. flt_domain.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 i    BINARY-LONG.
01 n    BINARY-LONG.
01 lab  BINARY-LONG.
01 zc   PIC X.
01 prev PIC X.
LINKAGE SECTION.
01 p-txt PIC X(8192).
01 p-len BINARY-LONG.
01 p-us  BINARY-LONG.
01 p-ok  BINARY-LONG.
PROCEDURE DIVISION USING p-txt p-len p-us p-ok.
    MOVE 0 TO p-ok lab
    MOVE p-len TO n
    IF n < 1 GOBACK END-IF
    IF p-txt(n:1) = "." SUBTRACT 1 FROM n END-IF
    IF n < 1 OR n > 253 GOBACK END-IF
    MOVE "." TO prev
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > n
        MOVE p-txt(i:1) TO zc
        EVALUATE TRUE
            WHEN zc = "."
                IF prev = "." OR prev = "-" GOBACK END-IF
                MOVE 0 TO lab
            WHEN zc = "-"
                IF prev = "." GOBACK END-IF
                ADD 1 TO lab
            WHEN (zc >= "a" AND zc <= "z") OR (zc >= "A" AND zc <= "Z")
                    OR (zc >= "0" AND zc <= "9") OR (zc = "_" AND p-us = 1)
                ADD 1 TO lab
            WHEN OTHER
                GOBACK
        END-EVALUATE
        IF lab > 63 GOBACK END-IF
        MOVE zc TO prev
    END-PERFORM
    IF prev = "-" OR prev = "." GOBACK END-IF
    MOVE 1 TO p-ok
    GOBACK.
END PROGRAM flt_domain.

IDENTIFICATION DIVISION.
PROGRAM-ID. flt_email.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 i     BINARY-LONG.
01 at-p  BINARY-LONG.
01 ll    BINARY-LONG.
01 dl    BINARY-LONG.
01 n     BINARY-LONG.
01 last-dot BINARY-LONG.
01 zc    PIC X.
01 prev  PIC X.
01 dom   PIC X(8192).
01 zero-n BINARY-LONG VALUE 0.
01 ipf   BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-txt PIC X(8192).
01 p-len BINARY-LONG.
01 p-ok  BINARY-LONG.
PROCEDURE DIVISION USING p-txt p-len p-ok.
    MOVE 0 TO p-ok at-p
    IF p-len < 3 OR p-len > 320 GOBACK END-IF
    PERFORM VARYING i FROM p-len BY -1 UNTIL i < 1 OR at-p > 0
        IF p-txt(i:1) = "@" MOVE i TO at-p END-IF
    END-PERFORM
    COMPUTE ll = at-p - 1
    COMPUTE dl = p-len - at-p
    IF at-p = 0 OR ll < 1 OR ll > 64 OR dl < 1 OR dl > 255 GOBACK END-IF
    IF p-txt(1:1) = """"
        IF ll < 2 GOBACK END-IF
        IF p-txt(ll:1) NOT = """" GOBACK END-IF
        PERFORM VARYING i FROM 2 BY 1 UNTIL i >= ll
            MOVE p-txt(i:1) TO zc
            IF zc = """" OR zc > x"7E" OR zc <= " " GOBACK END-IF
            IF zc = "\"
                ADD 1 TO i
                IF i >= ll GOBACK END-IF
            END-IF
        END-PERFORM
    ELSE
        MOVE "." TO prev
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > ll
            MOVE p-txt(i:1) TO zc
            MOVE 0 TO n
            INSPECT "!#$%&'*+-/=?^_`{|}~" TALLYING n FOR ALL zc
            EVALUATE TRUE
                WHEN zc = "."
                    IF prev = "." GOBACK END-IF
                WHEN n > 0 OR (zc >= "a" AND zc <= "z") OR (zc >= "A" AND zc <= "Z")
                        OR (zc >= "0" AND zc <= "9")
                    CONTINUE
                WHEN OTHER
                    GOBACK
            END-EVALUATE
            MOVE zc TO prev
        END-PERFORM
        IF prev = "." GOBACK END-IF
    END-IF
    MOVE SPACES TO dom
    MOVE p-txt(at-p + 1:dl) TO dom(1:dl)
    IF dom(1:1) = "["
        IF dom(dl:1) NOT = "]" OR dl < 4 GOBACK END-IF
        MOVE 0 TO ipf
        IF FUNCTION UPPER-CASE(dom(2:5)) = "IPV6:"
            COMPUTE n = dl - 7
            MOVE p-txt(at-p + 7:n) TO dom
            MOVE 2097152 TO ipf
        ELSE
            COMPUTE n = dl - 2
            MOVE p-txt(at-p + 2:n) TO dom
            MOVE 1048576 TO ipf
        END-IF
        CALL "flt_ip" USING dom n ipf p-ok
        GOBACK
    END-IF
    *> at least two labels, the last one starting with a letter
    MOVE 0 TO last-dot
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > dl
        IF dom(i:1) = "." MOVE i TO last-dot END-IF
    END-PERFORM
    IF last-dot = 0 OR last-dot = dl GOBACK END-IF
    MOVE dom(last-dot + 1:1) TO zc
    IF NOT ((zc >= "a" AND zc <= "z") OR (zc >= "A" AND zc <= "Z")) GOBACK END-IF
    CALL "flt_domain" USING dom dl zero-n p-ok
    GOBACK.
END PROGRAM flt_email.

IDENTIFICATION DIVISION.
PROGRAM-ID. flt_url.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 zc     PIC X.
01 scheme PIC X(32).
01 sl     BINARY-LONG.
01 rest-at BINARY-LONG.
01 auth-end BINARY-LONG.
01 host-at BINARY-LONG.
01 host-end BINARY-LONG.
01 port-at BINARY-LONG.
01 hl     BINARY-LONG.
01 host   PIC X(8192).
01 path-f BINARY-LONG.
01 query-f BINARY-LONG.
01 qp     BINARY-LONG.
01 q      BINARY-DOUBLE SIGNED.
01 req-path BINARY-LONG.
01 req-query BINARY-LONG.
01 no-us  BINARY-LONG VALUE 0.
01 v6     BINARY-DOUBLE SIGNED VALUE 2097152.
01 ok     BINARY-LONG.
01 port   BINARY-LONG.
01 dg     PIC 9.
LINKAGE SECTION.
01 p-txt PIC X(8192).
01 p-len BINARY-LONG.
01 p-flags BINARY-DOUBLE SIGNED.
01 p-ok  BINARY-LONG.
PROCEDURE DIVISION USING p-txt p-len p-flags p-ok.
    MOVE 0 TO p-ok sl
    IF p-len < 1 GOBACK END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > p-len
        MOVE p-txt(i:1) TO zc
        IF zc <= " " OR zc > x"7E" GOBACK END-IF
    END-PERFORM
    *> scheme: a letter, then letters, digits, + - .
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > p-len OR sl > 0
        MOVE p-txt(i:1) TO zc
        EVALUATE TRUE
            WHEN zc = ":" AND i > 1
                COMPUTE sl = i - 1
            WHEN (zc >= "a" AND zc <= "z") OR (zc >= "A" AND zc <= "Z")
                CONTINUE
            WHEN ((zc >= "0" AND zc <= "9") OR zc = "+" OR zc = "-" OR zc = ".") AND i > 1
                CONTINUE
            WHEN OTHER
                GOBACK
        END-EVALUATE
    END-PERFORM
    IF sl = 0 OR sl > 32 GOBACK END-IF
    MOVE SPACES TO scheme host
    MOVE FUNCTION LOWER-CASE(p-txt(1:sl)) TO scheme(1:sl)
    COMPUTE rest-at = sl + 2
    MOVE 0 TO hl
    IF rest-at + 1 <= p-len AND p-txt(rest-at:2) = "//"
        ADD 2 TO rest-at
        COMPUTE auth-end = p-len + 1
        PERFORM VARYING i FROM rest-at BY 1 UNTIL i > p-len
            IF p-txt(i:1) = "/" OR p-txt(i:1) = "?" OR p-txt(i:1) = "#"
                MOVE i TO auth-end
                EXIT PERFORM
            END-IF
        END-PERFORM
        MOVE rest-at TO host-at
        PERFORM VARYING i FROM rest-at BY 1 UNTIL i >= auth-end
            IF p-txt(i:1) = "@" COMPUTE host-at = i + 1 END-IF
        END-PERFORM
        *> user and password: no bare delimiters
        PERFORM VARYING i FROM rest-at BY 1 UNTIL i >= host-at - 1
            MOVE p-txt(i:1) TO zc
            MOVE 0 TO n
            INSPECT "-._~!$&'()*+,;=:%" TALLYING n FOR ALL zc
            IF n = 0 AND NOT ((zc >= "a" AND zc <= "z") OR (zc >= "A" AND zc <= "Z")
                    OR (zc >= "0" AND zc <= "9"))
                GOBACK
            END-IF
        END-PERFORM
        MOVE 0 TO port-at
        MOVE auth-end TO host-end
        PERFORM VARYING i FROM host-at BY 1 UNTIL i >= auth-end
            IF p-txt(i:1) = ":" MOVE i TO port-at END-IF
            IF p-txt(i:1) = "]" MOVE 0 TO port-at END-IF
        END-PERFORM
        IF port-at > 0
            MOVE port-at TO host-end
            MOVE 0 TO port
            PERFORM VARYING i FROM port-at BY 1 UNTIL i >= auth-end - 1
                IF p-txt(i + 1:1) < "0" OR p-txt(i + 1:1) > "9" GOBACK END-IF
                MOVE p-txt(i + 1:1) TO dg
                COMPUTE port = port * 10 + dg
                IF port > 65535 GOBACK END-IF
            END-PERFORM
        END-IF
        COMPUTE hl = host-end - host-at
        IF hl > 0 MOVE p-txt(host-at:hl) TO host(1:hl) END-IF
        MOVE auth-end TO rest-at
        IF hl = 0 AND scheme NOT = "file" GOBACK END-IF
    END-IF
    IF scheme = "http" OR scheme = "https"
        IF hl = 0 GOBACK END-IF
        IF host(1:1) = "["
            IF host(hl:1) NOT = "]" OR hl < 3 GOBACK END-IF
            COMPUTE n = hl - 2
            MOVE p-txt(host-at + 1:n) TO host
            CALL "flt_ip" USING host n v6 ok
        ELSE
            CALL "flt_domain" USING host hl no-us ok
        END-IF
        IF ok = 0 GOBACK END-IF
    ELSE
        IF hl = 0 AND scheme NOT = "mailto" AND scheme NOT = "news" AND scheme NOT = "file"
            GOBACK
        END-IF
    END-IF
    MOVE 0 TO path-f query-f
    IF rest-at <= p-len
        IF p-txt(rest-at:1) NOT = "?" AND p-txt(rest-at:1) NOT = "#"
            MOVE 1 TO path-f
        END-IF
        MOVE 0 TO qp
        PERFORM VARYING i FROM rest-at BY 1 UNTIL i > p-len
            IF p-txt(i:1) = "#" EXIT PERFORM END-IF
            IF p-txt(i:1) = "?" MOVE 1 TO query-f END-IF
        END-PERFORM
    END-IF
    DIVIDE p-flags BY 262144 GIVING q
    DIVIDE q BY 2 GIVING q REMAINDER req-path
    DIVIDE q BY 2 GIVING q REMAINDER req-query
    IF (req-path = 1 AND path-f = 0) OR (req-query = 1 AND query-f = 0) GOBACK END-IF
    MOVE 1 TO p-ok
    GOBACK.
END PROGRAM flt_url.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_filter_var.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
COPY "cell.cpy" REPLACING ==:X:== BY ==o==.
COPY "cell.cpy" REPLACING ==:X:== BY ==inner==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==dflt==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok      BINARY-LONG.
01 filt    BINARY-DOUBLE SIGNED.
01 flags   BINARY-DOUBLE SIGNED.
01 has-dflt BINARY-LONG.
01 has-min BINARY-LONG.
01 has-max BINARY-LONG.
01 min-c.
   05 min-t BINARY-LONG.
   05 min-h BINARY-LONG.
   05 min-i BINARY-DOUBLE SIGNED.
01 max-c.
   05 max-t BINARY-LONG.
   05 max-h BINARY-LONG.
   05 max-i BINARY-DOUBLE SIGNED.
01 dec-ch  PIC X.
01 h       BINARY-LONG.
01 slot    BINARY-LONG.
01 kname   PIC X(12).
01 kl      BINARY-LONG.
01 found   BINARY-LONG.
01 v       PIC X(8192).
01 l       BINARY-LONG.
01 s1      BINARY-LONG.
01 e1      BINARY-LONG.
01 i       BINARY-LONG.
01 n       BINARY-LONG.
01 zc      PIC X.
01 zb      REDEFINES zc BINARY-CHAR UNSIGNED.
01 q       BINARY-DOUBLE SIGNED.
01 r       BINARY-LONG.
01 good    BINARY-LONG.
01 acc     PIC 9(38).
01 sacc    PIC S9(38).
01 radix   BINARY-LONG.
01 dv      BINARY-LONG.
01 neg     BINARY-LONG.
01 num     PIC X(8192).
01 nl      BINARY-LONG.
01 nd      BINARY-LONG.
01 bits    BINARY-DOUBLE UNSIGNED.
01 bits-s  REDEFINES bits BINARY-DOUBLE SIGNED.
01 b2      BINARY-DOUBLE UNSIGNED.
01 cres    BINARY-LONG.
01 sstat   BINARY-LONG.
01 o-off   BINARY-LONG.
01 ent     PIC X(8).
01 el      BINARY-LONG.
01 ed      PIC ZZ9.
01 inner-call.
   05 ic-mode    BINARY-LONG.
   05 ic-argc    BINARY-LONG.
   05 ic-base    BINARY-LONG.
   05 ic-refmask BINARY-LONG.
   05 ic-result  PIC X(16).
   05 ic-name    PIC X(64).
   05 ic-prefer  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n a
    MOVE 516 TO filt
    IF BI-ARGC >= 2
        CALL "bi_int" USING BI-CALL two-n filt
    END-IF
    MOVE 0 TO flags has-dflt has-min has-max
    MOVE "." TO dec-ch
    IF BI-ARGC >= 3
        PERFORM READ-OPTIONS
    END-IF
    IF NOT (filt = 257 OR filt = 258 OR filt = 259 OR filt = 273 OR filt = 274
            OR filt = 275 OR filt = 277 OR (filt >= 515 AND filt <= 520)
            OR filt = 522 OR filt = 523)
        CALL "unsupported" USING "filter_var with this filter\"
        GOBACK
    END-IF
    DIVIDE flags BY 16777216 GIVING q
    DIVIDE q BY 2 GIVING q REMAINDER r
    IF r = 1
        CALL "unsupported" USING "filter_var with FILTER_REQUIRE_ARRAY\"
        GOBACK
    END-IF
    DIVIDE q BY 2 GIVING q REMAINDER r
    DIVIDE q BY 2 GIVING q REMAINDER r
    IF r = 1
        CALL "unsupported" USING "filter_var with FILTER_FORCE_ARRAY\"
        GOBACK
    END-IF
    IF a-t = T-ARRAY OR a-t = T-CLOSURE
        PERFORM FAIL
        GOBACK
    END-IF
    IF a-t NOT = T-STRING
        CALL "val_str" USING a a
        IF g-halt NOT = 0 GOBACK END-IF
    END-IF
    IF a-i > 8192
        CALL "unsupported" USING "filter_var of a string over 8192 bytes\"
        GOBACK
    END-IF
    MOVE a-i TO l
    MOVE SPACES TO v
    IF l > 0 MOVE g-heap(a-h:l) TO v(1:l) END-IF
    EVALUATE filt
        WHEN 257 PERFORM DO-INT
        WHEN 258 PERFORM DO-BOOL
        WHEN 259 PERFORM DO-FLOAT
        WHEN 273
            CALL "flt_url" USING v l flags good
            PERFORM KEEP-OR-FAIL
        WHEN 274
            CALL "flt_email" USING v l good
            PERFORM KEEP-OR-FAIL
        WHEN 275
            CALL "flt_ip" USING v l flags good
            PERFORM KEEP-OR-FAIL
        WHEN 277
            DIVIDE flags BY 1048576 GIVING q
            DIVIDE q BY 2 GIVING q REMAINDER r
            IF r = 1
                CALL "flt_domain" USING v l neg good
            ELSE
                IF l > 0 AND l <= 253 MOVE 1 TO good ELSE MOVE 0 TO good END-IF
            END-IF
            PERFORM KEEP-OR-FAIL
        WHEN 522
            *> htmlentities with its default flags, ENT_QUOTES among them
            MOVE BI-CALL TO inner-call
            MOVE 1 TO ic-argc
            CALL "bi_htmlentities" USING inner-call
            MOVE ic-result TO BI-RESULT
        WHEN OTHER
            PERFORM SANITIZE
    END-EVALUATE
    GOBACK.

READ-OPTIONS.
    CALL "bi_arg" USING BI-CALL three-n o
    IF o-t NOT = T-ARRAY
        CALL "val_int" USING o flags
    ELSE
        MOVE o-h TO h
        MOVE "flags" TO kname
        MOVE 5 TO kl
        PERFORM LOOKUP
        IF found = 1 CALL "val_int" USING inner flags END-IF
        MOVE "options" TO kname
        MOVE 7 TO kl
        PERFORM LOOKUP
        IF found = 1 AND inner-t = T-ARRAY
            MOVE inner-h TO h
            MOVE "default" TO kname
            MOVE 7 TO kl
            PERFORM LOOKUP
            IF found = 1
                MOVE 1 TO has-dflt
                MOVE inner TO dflt
            END-IF
            MOVE "min_range" TO kname
            MOVE 9 TO kl
            PERFORM LOOKUP
            IF found = 1
                MOVE 1 TO has-min
                MOVE inner TO min-c
            END-IF
            MOVE "max_range" TO kname
            MOVE 9 TO kl
            PERFORM LOOKUP
            IF found = 1
                MOVE 1 TO has-max
                MOVE inner TO max-c
            END-IF
            MOVE "decimal" TO kname
            MOVE 7 TO kl
            PERFORM LOOKUP
            IF found = 1 AND inner-t = T-STRING AND inner-i = 1
                MOVE g-heap(inner-h:1) TO dec-ch
            END-IF
        END-IF
    END-IF.

*> inner := h[kname]
LOOKUP.
    MOVE 0 TO found
    CALL "str_make" USING kname kl kc
    CALL "arr_find" USING h kc slot
    IF slot NOT = 0
        CALL "val_deref" USING e-val(slot) inner
        MOVE 1 TO found
    END-IF.

*> the default option, or false (null with FILTER_NULL_ON_FAILURE)
FAIL.
    IF has-dflt = 1
        MOVE dflt-t TO R-T
        MOVE dflt-h TO R-H
        MOVE dflt-i TO R-I
    ELSE
        DIVIDE flags BY 134217728 GIVING q
        DIVIDE q BY 2 GIVING q REMAINDER r
        IF r = 1 MOVE T-NULL TO R-T ELSE MOVE T-FALSE TO R-T END-IF
        MOVE 0 TO R-H R-I
    END-IF.

KEEP-OR-FAIL.
    IF good = 1
        MOVE T-STRING TO R-T
        MOVE a-h TO R-H
        MOVE a-i TO R-I
    ELSE
        PERFORM FAIL
    END-IF.

*> s1..e1 := the value without surrounding white space
TRIM-VALUE.
    MOVE 1 TO s1
    MOVE l TO e1
    PERFORM UNTIL s1 > e1
        MOVE v(s1:1) TO zc
        IF zc NOT = " " AND zc NOT = x"09" AND zc NOT = x"0D" AND zc NOT = x"0B" AND zc NOT = x"0A"
            EXIT PERFORM
        END-IF
        ADD 1 TO s1
    END-PERFORM
    PERFORM UNTIL e1 < s1
        MOVE v(e1:1) TO zc
        IF zc NOT = " " AND zc NOT = x"09" AND zc NOT = x"0D" AND zc NOT = x"0B" AND zc NOT = x"0A"
            EXIT PERFORM
        END-IF
        SUBTRACT 1 FROM e1
    END-PERFORM.

DO-INT.
    PERFORM TRIM-VALUE
    MOVE 1 TO good
    MOVE 0 TO neg acc nd
    MOVE 10 TO radix
    MOVE s1 TO i
    IF i <= e1 AND (v(i:1) = "+" OR v(i:1) = "-")
        IF v(i:1) = "-" MOVE 1 TO neg END-IF
        ADD 1 TO i
    END-IF
    IF i > e1
        MOVE 0 TO good
    ELSE
        IF v(i:1) = "0" AND i < e1
            MOVE 0 TO good
            DIVIDE flags BY 2 GIVING q REMAINDER r
            IF i = s1 AND (v(i + 1:1) = "x" OR v(i + 1:1) = "X")
                DIVIDE q BY 2 GIVING q REMAINDER r
                IF r = 1 AND i + 2 <= e1
                    MOVE 1 TO good
                    MOVE 16 TO radix
                    ADD 2 TO i
                END-IF
            ELSE
                IF i = s1 AND r = 1
                    MOVE 1 TO good
                    MOVE 8 TO radix
                    ADD 1 TO i
                    IF v(i:1) = "o" OR v(i:1) = "O" ADD 1 TO i END-IF
                    IF i > e1 MOVE 0 TO good END-IF
                END-IF
            END-IF
        END-IF
    END-IF
    PERFORM UNTIL i > e1 OR good = 0
        MOVE v(i:1) TO zc
        EVALUATE TRUE
            WHEN zc >= "0" AND zc <= "9" COMPUTE dv = zb - 48
            WHEN zc >= "a" AND zc <= "f" COMPUTE dv = zb - 87
            WHEN zc >= "A" AND zc <= "F" COMPUTE dv = zb - 55
            WHEN OTHER MOVE 99 TO dv
        END-EVALUATE
        IF dv >= radix
            MOVE 0 TO good
        ELSE
            COMPUTE acc = acc * radix + dv
            IF acc > 9223372036854775808 MOVE 0 TO good END-IF
        END-IF
        ADD 1 TO i
    END-PERFORM
    IF good = 1
        MOVE acc TO sacc
        IF neg = 1 COMPUTE sacc = 0 - sacc END-IF
        IF sacc > 9223372036854775807 MOVE 0 TO good END-IF
    END-IF
    IF good = 1 AND has-min = 1
        CALL "val_int" USING min-c q
        IF sacc < q MOVE 0 TO good END-IF
    END-IF
    IF good = 1 AND has-max = 1
        CALL "val_int" USING max-c q
        IF sacc > q MOVE 0 TO good END-IF
    END-IF
    IF good = 1
        MOVE T-INT TO R-T
        MOVE 0 TO R-H
        MOVE sacc TO R-I
    ELSE
        PERFORM FAIL
    END-IF.

DO-BOOL.
    PERFORM TRIM-VALUE
    COMPUTE n = e1 - s1 + 1
    MOVE SPACES TO kname
    MOVE 2 TO good
    IF n >= 1 AND n <= 5
        MOVE FUNCTION LOWER-CASE(v(s1:n)) TO kname(1:n)
    END-IF
    EVALUATE TRUE
        WHEN n < 1 MOVE 0 TO good
        WHEN n > 5 CONTINUE
        WHEN kname = "1" OR kname = "true" OR kname = "on" OR kname = "yes" MOVE 1 TO good
        WHEN kname = "0" OR kname = "false" OR kname = "off" OR kname = "no" MOVE 0 TO good
    END-EVALUATE
    EVALUATE good
        WHEN 1 MOVE T-TRUE TO R-T
        WHEN 0 MOVE T-FALSE TO R-T
        WHEN OTHER PERFORM FAIL
    END-EVALUATE.

DO-FLOAT.
    PERFORM TRIM-VALUE
    MOVE SPACES TO num
    MOVE 0 TO nl nd
    MOVE 1 TO good
    MOVE s1 TO i
    IF i <= e1 AND (v(i:1) = "+" OR v(i:1) = "-")
        PERFORM TAKE
    END-IF
    DIVIDE flags BY 8192 GIVING q
    DIVIDE q BY 2 GIVING q REMAINDER r
    PERFORM UNTIL i > e1
        IF v(i:1) >= "0" AND v(i:1) <= "9"
            PERFORM TAKE
            ADD 1 TO nd
        ELSE
            IF r = 1 AND v(i:1) = "," AND nd > 0
                ADD 1 TO i
            ELSE
                EXIT PERFORM
            END-IF
        END-IF
    END-PERFORM
    IF i <= e1 AND v(i:1) = dec-ch
        ADD 1 TO nl
        MOVE "." TO num(nl:1)
        ADD 1 TO i
        PERFORM TAKE-DIGITS
    END-IF
    IF nd = 0 MOVE 0 TO good END-IF
    IF good = 1 AND i <= e1 AND (v(i:1) = "e" OR v(i:1) = "E")
        PERFORM TAKE
        IF i <= e1 AND (v(i:1) = "+" OR v(i:1) = "-")
            PERFORM TAKE
        END-IF
        MOVE nd TO n
        PERFORM TAKE-DIGITS
        IF nd = n MOVE 0 TO good END-IF
    END-IF
    IF i <= e1 MOVE 0 TO good END-IF
    IF good = 1
        CALL "fp_parse" USING num nl bits
        IF has-min = 1
            CALL "val_float" USING min-c b2
            CALL "fp_cmp" USING bits b2 cres
            IF cres = -1 MOVE 0 TO good END-IF
        END-IF
        IF has-max = 1
            CALL "val_float" USING max-c b2
            CALL "fp_cmp" USING bits b2 cres
            IF cres = 1 MOVE 0 TO good END-IF
        END-IF
    END-IF
    IF good = 1
        MOVE T-FLOAT TO R-T
        MOVE 0 TO R-H
        MOVE bits-s TO R-I
    ELSE
        PERFORM FAIL
    END-IF.

TAKE.
    ADD 1 TO nl
    MOVE v(i:1) TO num(nl:1)
    ADD 1 TO i.

TAKE-DIGITS.
    PERFORM UNTIL i > e1
        IF v(i:1) < "0" OR v(i:1) > "9" EXIT PERFORM END-IF
        PERFORM TAKE
        ADD 1 TO nd
    END-PERFORM.

SANITIZE.
    MOVE g-htop TO o-off
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > l
        MOVE v(i:1) TO zc
        EVALUATE filt
            WHEN 516 PERFORM KEEP
            WHEN 517 WHEN 518
                MOVE 0 TO n
                IF filt = 517
                    INSPECT "!#$%&'*+-=?^_`{|}~@.[]" TALLYING n FOR ALL zc
                ELSE
                    INSPECT "$-_.+!*'(),{}|\^~[]`<>#%"";/?:@&=" TALLYING n FOR ALL zc
                END-IF
                IF n > 0 OR (zc >= "a" AND zc <= "z") OR (zc >= "A" AND zc <= "Z")
                        OR (zc >= "0" AND zc <= "9")
                    PERFORM KEEP
                END-IF
            WHEN 519
                IF (zc >= "0" AND zc <= "9") OR zc = "+" OR zc = "-"
                    PERFORM KEEP
                END-IF
            WHEN 520
                MOVE 0 TO n
                DIVIDE flags BY 4096 GIVING q
                DIVIDE q BY 2 GIVING q REMAINDER r
                IF r = 1 AND zc = "." MOVE 1 TO n END-IF
                DIVIDE q BY 2 GIVING q REMAINDER r
                IF r = 1 AND zc = "," MOVE 1 TO n END-IF
                DIVIDE q BY 2 GIVING q REMAINDER r
                IF r = 1 AND (zc = "e" OR zc = "E") MOVE 1 TO n END-IF
                IF n > 0 OR (zc >= "0" AND zc <= "9") OR zc = "+" OR zc = "-"
                    PERFORM KEEP
                END-IF
            WHEN 515
                IF zc = "'" OR zc = """" OR zc = "<" OR zc = ">" OR zc = "&" OR zb < 32
                    MOVE zb TO ed
                    MOVE SPACES TO ent
                    STRING "&#" FUNCTION TRIM(ed) ";" DELIMITED BY SIZE INTO ent
                    PERFORM PUT-ENT
                ELSE
                    PERFORM KEEP
                END-IF
            WHEN 523
                IF zc = "'" OR zc = """" OR zc = "\" OR zb = 0
                    MOVE "\" TO g-heap(g-htop:1)
                    ADD 1 TO g-htop
                    IF zb = 0 MOVE "0" TO zc END-IF
                END-IF
                PERFORM KEEP
        END-EVALUATE
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o-off TO R-H
    COMPUTE R-I = g-htop - o-off.

KEEP.
    MOVE zc TO g-heap(g-htop:1)
    ADD 1 TO g-htop.

PUT-ENT.
    MOVE 0 TO el
    INSPECT ent TALLYING el FOR CHARACTERS BEFORE INITIAL SPACE
    MOVE ent(1:el) TO g-heap(g-htop:el)
    ADD el TO g-htop.
END PROGRAM bi_filter_var.
