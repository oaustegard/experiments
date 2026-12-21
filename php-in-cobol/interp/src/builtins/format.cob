>>SOURCE FORMAT IS FREE
*> printf family.

*> fp_fixed bits ndec out-buf out-len: fixed notation, round half even on the
*> exact binary value
IDENTIFICATION DIVISION.
PROGRAM-ID. fp_fixed.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 s      BINARY-LONG.
01 e      BINARY-LONG.
01 m      BINARY-DOUBLE UNSIGNED.
01 ex     BINARY-LONG.
01 dg     PIC X(1200).
01 nd     BINARY-LONG.
01 kk     BINARY-LONG.
01 keep   BINARY-LONG.
01 i      BINARY-LONG.
01 j      BINARY-LONG.
01 rnd    BINARY-LONG.
01 rest   BINARY-LONG.
01 kbuf   PIC X(2600).
01 kn     BINARY-LONG.
01 ipos   BINARY-LONG.
01 nonzero BINARY-LONG.
01 d      PIC X.
LINKAGE SECTION.
01 p-bits BINARY-DOUBLE UNSIGNED.
01 p-ndec BINARY-LONG.
01 p-out  PIC X(2600).
01 p-len  BINARY-LONG.
PROCEDURE DIVISION USING p-bits p-ndec p-out p-len.
    CALL "fp_unpack" USING p-bits s e m
    MOVE 0 TO p-len
    IF e = 2047
        IF m NOT = 0
            MOVE "NaN" TO p-out MOVE 3 TO p-len
        ELSE
            IF s = 1
                MOVE "-inf" TO p-out MOVE 4 TO p-len
            ELSE
                MOVE "inf" TO p-out MOVE 3 TO p-len
            END-IF
        END-IF
        GOBACK
    END-IF
    IF e = 0 AND m = 0
        MOVE "0" TO dg
        MOVE 1 TO nd
        MOVE 1 TO kk
        MOVE 0 TO s
    ELSE
        IF e > 0
            ADD 4503599627370496 TO m
            COMPUTE ex = e - 1075
        ELSE
            MOVE -1074 TO ex
        END-IF
        CALL "fp_exact" USING m ex dg nd kk
    END-IF
    *> digits to keep, counted from the first significant one
    COMPUTE keep = kk + p-ndec
    MOVE 0 TO rnd kn
    IF keep >= 0
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > keep
            ADD 1 TO kn
            IF i <= nd
                MOVE dg(i:1) TO kbuf(kn:1)
            ELSE
                MOVE "0" TO kbuf(kn:1)
            END-IF
        END-PERFORM
        IF keep < nd
            MOVE dg(keep + 1:1) TO d
            MOVE 0 TO rest
            PERFORM VARYING i FROM keep BY 1 UNTIL i + 2 > nd
                IF dg(i + 2:1) NOT = "0" MOVE 1 TO rest END-IF
            END-PERFORM
            IF d > "5" OR (d = "5" AND rest = 1)
                MOVE 1 TO rnd
            END-IF
            IF d = "5" AND rest = 0 AND keep > 0
                IF FUNCTION MOD(FUNCTION NUMVAL(kbuf(keep:1)), 2) = 1
                    MOVE 1 TO rnd
                END-IF
            END-IF
        END-IF
    END-IF
    IF rnd = 1
        MOVE kn TO i
        PERFORM UNTIL i < 1 OR kbuf(i:1) NOT = "9"
            MOVE "0" TO kbuf(i:1)
            SUBTRACT 1 FROM i
        END-PERFORM
        IF i < 1
            IF kn > 0
                MOVE kbuf(1:kn) TO dg
                MOVE dg(1:kn) TO kbuf(2:kn)
            END-IF
            MOVE "1" TO kbuf(1:1)
            ADD 1 TO kn
            ADD 1 TO kk
        ELSE
            ADD 1 TO FUNCTION NUMVAL(kbuf(i:1)) GIVING j
            MOVE FUNCTION CHAR(49 + j) TO kbuf(i:1)
        END-IF
    END-IF
    MOVE 0 TO nonzero
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > kn
        IF kbuf(i:1) NOT = "0" MOVE 1 TO nonzero END-IF
    END-PERFORM
    IF s = 1
        ADD 1 TO p-len
        MOVE "-" TO p-out(p-len:1)
    END-IF
    IF kk <= 0 OR kn = 0
        ADD 1 TO p-len
        MOVE "0" TO p-out(p-len:1)
    ELSE
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > kk
            ADD 1 TO p-len
            IF i <= kn MOVE kbuf(i:1) TO p-out(p-len:1) ELSE MOVE "0" TO p-out(p-len:1) END-IF
        END-PERFORM
    END-IF
    IF p-ndec > 0
        ADD 1 TO p-len
        MOVE "." TO p-out(p-len:1)
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > p-ndec
            COMPUTE ipos = kk + i
            ADD 1 TO p-len
            IF ipos >= 1 AND ipos <= kn
                MOVE kbuf(ipos:1) TO p-out(p-len:1)
            ELSE
                MOVE "0" TO p-out(p-len:1)
            END-IF
        END-PERFORM
    END-IF
    GOBACK.
END PROGRAM fp_fixed.

*> format_run BI-CALL fmt-arg out-cell: expand a printf format whose arguments
*> follow argument fmt-arg
IDENTIFICATION DIVISION.
PROGRAM-ID. format_run.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 buf     PIC X(1048576).
01 bl      BINARY-LONG.
01 i       BINARY-LONG.
01 fl      BINARY-LONG.
01 c1      PIC X.
01 argn    BINARY-LONG.
01 next-arg BINARY-LONG.
01 use-arg BINARY-LONG.
01 num     BINARY-LONG.
01 width   BINARY-LONG.
01 prec    BINARY-LONG.
01 left-f  BINARY-LONG.
01 plus-f  BINARY-LONG.
01 padc    PIC X.
01 piece   PIC X(1600).
01 pl      BINARY-LONG.
01 pad-n   BINARY-LONG.
01 iv      BINARY-DOUBLE SIGNED.
01 uv      REDEFINES iv BINARY-DOUBLE UNSIGNED.
01 fv      BINARY-DOUBLE UNSIGNED.
01 ed      PIC -(20)9.
01 radix   BINARY-LONG.
01 q       BINARY-DOUBLE UNSIGNED.
01 r       BINARY-LONG.
01 digs    PIC X(16) VALUE "0123456789abcdef".
01 rev     PIC X(70).
01 rn      BINARY-LONG.
01 j       BINARY-LONG.
01 st      BINARY-LONG.
01 is-num  BINARY-LONG.
01 long-str BINARY-LONG.
01 e-exp   BINARY-LONG.
01 e-ten   BINARY-DOUBLE UNSIGNED VALUE 4621819117588971520.
01 e-one   BINARY-DOUBLE UNSIGNED VALUE 4607182418800017408.
01 e-abs   BINARY-DOUBLE UNSIGNED.
01 cres    BINARY-LONG.
01 e-ed    PIC -(5)9.
01 total   BINARY-LONG.
01 nargs   BINARY-LONG.
01 acnt    BINARY-LONG.
01 aslot   BINARY-LONG.
01 aseen   BINARY-LONG.
01 awant   BINARY-LONG.
01 miss-n  BINARY-LONG.
01 miss-max BINARY-LONG.
01 e-req   PIC -(5)9.
01 e-giv   PIC -(5)9.
01 emsg    PIC X(4096).
COPY "cell.cpy" REPLACING ==:X:== BY ==av==.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-first BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-out==.
01 p-arr   BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-first p-out p-arr.
    CALL "bi_str" USING BI-CALL p-first f
    MOVE f-i TO fl
    MOVE 0 TO bl i miss-n miss-max
    COMPUTE next-arg = p-first + 1
    *> p-arr >= 0: the arguments are the elements of that array (vprintf),
    *> counted from p-first; p-arr < 0: they are the stack arguments
    IF p-arr >= 0
        MOVE 0 TO acnt
        PERFORM VARYING aslot FROM 0 BY 1 UNTIL aslot >= a-used(p-arr)
            IF e-kt(a-base(p-arr) + aslot) NOT = 0 ADD 1 TO acnt END-IF
        END-PERFORM
        COMPUTE nargs = p-first + acnt
    ELSE
        MOVE BI-ARGC TO nargs
    END-IF
    PERFORM UNTIL i >= fl OR g-halt NOT = 0
        MOVE g-heap(f-h + i:1) TO c1
        ADD 1 TO i
        IF c1 NOT = "%"
            IF bl < 1048000 ADD 1 TO bl MOVE c1 TO buf(bl:1) END-IF
        ELSE
            PERFORM SPEC
        END-IF
    END-PERFORM
    IF miss-n = 1
        *> "N arguments are required, M given": N = last stack index used
        MOVE miss-max TO e-req
        MOVE nargs TO e-giv
        MOVE SPACES TO emsg
        STRING FUNCTION TRIM(e-req) DELIMITED BY SIZE
               " arguments are required, " DELIMITED BY SIZE
               FUNCTION TRIM(e-giv) DELIMITED BY SIZE
               " given" DELIMITED BY SIZE
               FUNCTION CHAR(93) DELIMITED BY SIZE
               INTO emsg
        END-STRING
        CALL "rt_throw" USING "ArgumentCountError\" emsg
        GOBACK
    END-IF
    CALL "str_make" USING buf bl p-out
    GOBACK.

NEXT-CH.
    IF i < fl
        MOVE g-heap(f-h + i:1) TO c1
        ADD 1 TO i
    ELSE
        MOVE x"00" TO c1
    END-IF.

READ-NUM.
    MOVE 0 TO num
    PERFORM UNTIL c1 < "0" OR c1 > "9" OR num > 100000
        COMPUTE num = num * 10 + FUNCTION NUMVAL(c1)
        PERFORM NEXT-CH
    END-PERFORM.

SPEC.
    MOVE 0 TO use-arg width left-f plus-f
    MOVE -1 TO prec
    MOVE " " TO padc
    IF i >= fl
        CALL "rt_throw" USING "ValueError\" "Missing format specifier at end of string\"
        EXIT PARAGRAPH
    END-IF
    PERFORM NEXT-CH
    IF c1 = "%"
        ADD 1 TO bl
        MOVE "%" TO buf(bl:1)
        EXIT PARAGRAPH
    END-IF
    IF c1 >= "1" AND c1 <= "9"
        PERFORM READ-NUM
        IF c1 = "$"
            COMPUTE use-arg = p-first + num
            PERFORM NEXT-CH
        ELSE
            MOVE num TO width
        END-IF
    END-IF
    IF width = 0
        PERFORM UNTIL c1 NOT = "-" AND c1 NOT = "+" AND c1 NOT = " " AND c1 NOT = "0" AND c1 NOT = "'"
            EVALUATE c1
                WHEN "-" MOVE 1 TO left-f
                WHEN "+" MOVE 1 TO plus-f
                WHEN " " MOVE " " TO padc
                WHEN "0" MOVE "0" TO padc
                WHEN "'"
                    IF i >= fl
                        CALL "rt_throw" USING "ValueError\" "Missing padding character\"
                        EXIT PARAGRAPH
                    END-IF
                    PERFORM NEXT-CH
                    MOVE c1 TO padc
            END-EVALUATE
            PERFORM NEXT-CH
        END-PERFORM
        PERFORM READ-NUM
        MOVE num TO width
    END-IF
    IF c1 = "."
        PERFORM NEXT-CH
        PERFORM READ-NUM
        MOVE num TO prec
    END-IF
    IF c1 = "l" PERFORM NEXT-CH END-IF
    IF use-arg = 0
        MOVE next-arg TO use-arg
        ADD 1 TO next-arg
    END-IF
    IF use-arg > nargs
        *> PHP scans the whole format and reports once, after the loop
        MOVE 1 TO miss-n
        IF use-arg > miss-max MOVE use-arg TO miss-max END-IF
        EXIT PARAGRAPH
    END-IF
    IF p-arr >= 0
        PERFORM GET-ELEM
    ELSE
        CALL "bi_arg" USING BI-CALL use-arg v
    END-IF
    MOVE 0 TO pl is-num long-str
    EVALUATE c1
        WHEN "s"
            CALL "val_str" USING v v
            MOVE v-i TO pl
            IF prec >= 0 AND pl > prec MOVE prec TO pl END-IF
            IF pl > 1600
                MOVE 1 TO long-str
            ELSE
                IF pl > 0 MOVE g-heap(v-h:pl) TO piece END-IF
            END-IF
        WHEN "d" WHEN "i"
            MOVE 1 TO is-num
            CALL "val_int_cast" USING v iv
            MOVE iv TO ed
            MOVE FUNCTION TRIM(ed) TO piece
            MOVE 0 TO pl
            INSPECT piece TALLYING pl FOR CHARACTERS BEFORE INITIAL " "
            IF plus-f = 1 AND iv >= 0
                MOVE piece(1:pl) TO rev
                MOVE "+" TO piece(1:1)
                MOVE rev(1:pl) TO piece(2:pl)
                ADD 1 TO pl
            END-IF
        WHEN "u" WHEN "x" WHEN "X" WHEN "o" WHEN "b"
            MOVE 1 TO is-num
            CALL "val_int_cast" USING v iv
            EVALUATE c1
                WHEN "u" MOVE 10 TO radix
                WHEN "o" MOVE 8 TO radix
                WHEN "b" MOVE 2 TO radix
                WHEN OTHER MOVE 16 TO radix
            END-EVALUATE
            PERFORM TO-RADIX
            IF c1 = "X"
                INSPECT piece(1:pl) CONVERTING "abcdef" TO "ABCDEF"
            END-IF
        WHEN "f" WHEN "F"
            MOVE 1 TO is-num
            CALL "val_float_cast" USING v fv
            IF prec < 0 MOVE 6 TO prec END-IF
            PERFORM CLAMP-PREC
            CALL "fp_fixed" USING fv prec piece pl
            IF plus-f = 1 AND piece(1:1) NOT = "-"
                MOVE piece(1:pl) TO buf(bl + 2:pl)
                MOVE "+" TO piece(1:1)
                MOVE buf(bl + 2:pl) TO piece(2:pl)
                ADD 1 TO pl
            END-IF
        WHEN "e" WHEN "E"
            MOVE 1 TO is-num
            CALL "val_float_cast" USING v fv
            IF prec < 0 MOVE 6 TO prec END-IF
            PERFORM CLAMP-PREC
            PERFORM SCIENTIFIC
        WHEN "%"
            *> a modifier before % ("% %") still takes an argument, as PHP does
            MOVE "%" TO piece(1:1)
            MOVE 1 TO pl
        WHEN "c"
            CALL "val_int_cast" USING v iv
            DIVIDE uv BY 256 GIVING q REMAINDER r
            MOVE FUNCTION CHAR(r + 1) TO piece(1:1)
            MOVE 1 TO pl
            MOVE 0 TO width
        WHEN OTHER
            MOVE SPACES TO emsg
            STRING "Unknown format specifier " DELIMITED BY SIZE
                   FUNCTION CHAR(35) DELIMITED BY SIZE
                   c1 DELIMITED BY SIZE
                   FUNCTION CHAR(35) DELIMITED BY SIZE
                   FUNCTION CHAR(93) DELIMITED BY SIZE
                   INTO emsg
            END-STRING
            CALL "rt_throw" USING "ValueError\" emsg
            EXIT PARAGRAPH
    END-EVALUATE
    PERFORM APPEND-PIECE.

*> a float precision above 53 is cut to 53 with a Notice (PHP's maximum)
CLAMP-PREC.
    IF prec > 53
        MOVE prec TO e-req
        MOVE SPACES TO emsg
        STRING "sprintf(): Requested precision of " DELIMITED BY SIZE
               FUNCTION TRIM(e-req) DELIMITED BY SIZE
               " digits was truncated to PHP maximum of 53 digits" DELIMITED BY SIZE
               FUNCTION CHAR(93) DELIMITED BY SIZE
               INTO emsg
        END-STRING
        CALL "rt_message" USING "Notice\" emsg g-line
        MOVE 53 TO prec
    END-IF.

TO-RADIX.
    MOVE uv TO q
    MOVE 0 TO rn
    PERFORM WITH TEST AFTER UNTIL q = 0
        DIVIDE q BY radix GIVING q REMAINDER r
        ADD 1 TO rn
        MOVE digs(r + 1:1) TO rev(rn:1)
    END-PERFORM
    MOVE rn TO pl
    PERFORM VARYING j FROM 1 BY 1 UNTIL j > rn
        MOVE rev(rn - j + 1:1) TO piece(j:1)
    END-PERFORM.

SCIENTIFIC.
    MOVE 0 TO e-exp
    MOVE fv TO e-abs
    IF e-abs >= 9223372036854775808 SUBTRACT 9223372036854775808 FROM e-abs END-IF
    IF e-abs NOT = 0 AND e-abs < 9218868437227405312
        CALL "fp_cmp" USING e-abs e-ten cres
        PERFORM UNTIL cres < 0
            CALL "fp_div" USING e-abs e-ten e-abs
            ADD 1 TO e-exp
            CALL "fp_cmp" USING e-abs e-ten cres
        END-PERFORM
        CALL "fp_cmp" USING e-abs e-one cres
        PERFORM UNTIL cres >= 0
            CALL "fp_mul" USING e-abs e-ten e-abs
            SUBTRACT 1 FROM e-exp
            CALL "fp_cmp" USING e-abs e-one cres
        END-PERFORM
    END-IF
    CALL "fp_fixed" USING e-abs prec piece pl
    IF piece(1:2) = "10"
        CALL "fp_div" USING e-abs e-ten e-abs
        ADD 1 TO e-exp
        CALL "fp_fixed" USING e-abs prec piece pl
    END-IF
    IF fv >= 9223372036854775808
        MOVE piece(1:pl) TO buf(bl + 2:pl)
        MOVE "-" TO piece(1:1)
        MOVE buf(bl + 2:pl) TO piece(2:pl)
        ADD 1 TO pl
    END-IF
    ADD 1 TO pl
    MOVE c1 TO piece(pl:1)
    ADD 1 TO pl
    IF e-exp < 0
        MOVE "-" TO piece(pl:1)
        COMPUTE e-exp = 0 - e-exp
    ELSE
        MOVE "+" TO piece(pl:1)
    END-IF
    MOVE e-exp TO e-ed
    MOVE FUNCTION TRIM(e-ed) TO rev
    MOVE 0 TO rn
    INSPECT rev TALLYING rn FOR CHARACTERS BEFORE INITIAL " "
    MOVE rev(1:rn) TO piece(pl + 1:rn)
    ADD rn TO pl.

APPEND-PIECE.
    COMPUTE pad-n = width - pl
    IF pad-n < 0 MOVE 0 TO pad-n END-IF
    IF bl + pl + pad-n > 1048000 EXIT PARAGRAPH END-IF
    MOVE 1 TO st
    IF left-f = 0 AND pad-n > 0
        *> zero padding goes after a leading sign
        IF padc = "0" AND is-num = 1 AND pl > 1 AND (piece(1:1) = "-" OR piece(1:1) = "+")
            ADD 1 TO bl
            MOVE piece(1:1) TO buf(bl:1)
            MOVE 2 TO st
        END-IF
        PERFORM PAD-OUT
    END-IF
    IF long-str = 1
        MOVE g-heap(v-h:pl) TO buf(bl + 1:pl)
        ADD pl TO bl
    ELSE
        IF pl >= st
            COMPUTE rn = pl - st + 1
            MOVE piece(st:rn) TO buf(bl + 1:rn)
            ADD rn TO bl
        END-IF
    END-IF
    IF left-f = 1 AND pad-n > 0
        PERFORM PAD-OUT
    END-IF.

PAD-OUT.
    PERFORM VARYING j FROM 1 BY 1 UNTIL j > pad-n
        ADD 1 TO bl
        MOVE padc TO buf(bl:1)
    END-PERFORM.

*> the (use-arg - p-first)th live element of array p-arr into v
GET-ELEM.
    COMPUTE awant = use-arg - p-first
    MOVE 0 TO aseen
    PERFORM VARYING aslot FROM 0 BY 1 UNTIL aslot >= a-used(p-arr)
        IF e-kt(a-base(p-arr) + aslot) NOT = 0
            ADD 1 TO aseen
            IF aseen = awant
                CALL "val_deref" USING e-val(a-base(p-arr) + aslot) v
                EXIT PERFORM
            END-IF
        END-IF
    END-PERFORM.
END PROGRAM format_run.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_sprintf.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 one-n BINARY-LONG VALUE 1.
01 big-n BINARY-LONG VALUE -1.
01 ok    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n big-n ok
    IF ok = 0 GOBACK END-IF
    CALL "format_run" USING BI-CALL one-n BI-RESULT big-n
    GOBACK.
END PROGRAM bi_sprintf.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_printf.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 big-n BINARY-LONG VALUE -1.
01 ok    BINARY-LONG.
01 l     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n big-n ok
    IF ok = 0 GOBACK END-IF
    CALL "format_run" USING BI-CALL one-n v big-n
    IF g-halt NOT = 0 GOBACK END-IF
    CALL "out_str" USING v
    MOVE v-i TO l
    CALL "bi_ret_len" USING BI-CALL l
    GOBACK.
END PROGRAM bi_printf.

*> vprintf(format, array): printf with the array's elements as arguments
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_vprintf.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 l     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL two-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "format_run" USING BI-CALL one-n v h
    IF g-halt NOT = 0 GOBACK END-IF
    CALL "out_str" USING v
    MOVE v-i TO l
    CALL "bi_ret_len" USING BI-CALL l
    GOBACK.
END PROGRAM bi_vprintf.
