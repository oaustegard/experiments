>>SOURCE FORMAT IS FREE
*> IEEE-754 binary64 in COBOL. A float is its 64 bit pattern in a
*> BINARY-DOUBLE UNSIGNED. GnuCOBOL's own COMP-2 arithmetic and comparison
*> are not IEEE exact, so all float work goes through these programs.
*>   fp_add / fp_sub / fp_mul / fp_div  a b r
*>   fp_from_int  int r            fp_to_int  a int (truncates)
*>   fp_cmp       a b res          res -1 0 1, 2 when unordered
*>   fp_trunc_floor a mode r       mode 1 floor, 2 ceil, 3 round half away, 0 trunc
*>   fp_format    a precision out-buf out-len   precision 14 (echo) or -1 (shortest); out-buf 800
*>   fp_parse     text len r       decimal text to nearest double
*>   fp_exact     m ex digits ndig k        m*2**ex = 0.digits * 10**k

IDENTIFICATION DIVISION.
PROGRAM-ID. fp_unpack.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 q    BINARY-DOUBLE UNSIGNED.
LINKAGE SECTION.
01 a    BINARY-DOUBLE UNSIGNED.
01 sgn  BINARY-LONG.
01 ex   BINARY-LONG.
01 man  BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING a sgn ex man.
    MOVE 0 TO sgn
    IF a >= 9223372036854775808
        MOVE 1 TO sgn
        COMPUTE q = a - 9223372036854775808
    ELSE
        MOVE a TO q
    END-IF
    DIVIDE q BY 4503599627370496 GIVING ex REMAINDER man
    GOBACK.
END PROGRAM fp_unpack.

*> round and pack: value = r * 2**(e - 1078), r has three guard bits.
IDENTIFICATION DIVISION.
PROGRAM-ID. fp_pack.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 rr    PIC 9(38).
01 qq    PIC 9(38).
01 rm    PIC 9(38).
01 ee    BINARY-LONG.
01 g     BINARY-LONG.
01 m     BINARY-DOUBLE UNSIGNED.
01 odd-b BINARY-LONG.
LINKAGE SECTION.
01 sgn    BINARY-LONG.
01 e      BINARY-LONG.
01 r      PIC 9(38).
01 sticky BINARY-LONG.
01 out    BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING sgn e r sticky out.
    MOVE r TO rr
    MOVE e TO ee
    IF rr = 0 AND sticky = 0
        IF sgn = 1 MOVE 9223372036854775808 TO out ELSE MOVE 0 TO out END-IF
        GOBACK
    END-IF
    PERFORM UNTIL rr < 72057594037927936
        DIVIDE rr BY 2 GIVING qq REMAINDER rm
        IF rm NOT = 0 MOVE 1 TO sticky END-IF
        MOVE qq TO rr
        ADD 1 TO ee
    END-PERFORM
    PERFORM UNTIL rr >= 36028797018963968 OR ee <= 1
        MULTIPLY 2 BY rr
        SUBTRACT 1 FROM ee
    END-PERFORM
    PERFORM UNTIL ee >= 1
        DIVIDE rr BY 2 GIVING qq REMAINDER rm
        IF rm NOT = 0 MOVE 1 TO sticky END-IF
        MOVE qq TO rr
        ADD 1 TO ee
    END-PERFORM
    IF sticky = 1
        DIVIDE rr BY 2 GIVING qq REMAINDER rm
        IF rm = 0 ADD 1 TO rr END-IF
    END-IF
    DIVIDE rr BY 8 GIVING qq REMAINDER rm
    MOVE rm TO g
    MOVE qq TO m
    DIVIDE qq BY 2 GIVING qq REMAINDER rm
    MOVE rm TO odd-b
    IF g > 4 OR (g = 4 AND odd-b = 1)
        ADD 1 TO m
    END-IF
    IF m >= 9007199254740992
        DIVIDE m BY 2 GIVING m
        ADD 1 TO ee
    END-IF
    IF m < 4503599627370496
        MOVE 0 TO ee
    ELSE
        SUBTRACT 4503599627370496 FROM m
    END-IF
    IF ee >= 2047
        MOVE 2047 TO ee
        MOVE 0 TO m
    END-IF
    COMPUTE out = ee * 4503599627370496 + m
    IF sgn = 1
        ADD 9223372036854775808 TO out
    END-IF
    GOBACK.
END PROGRAM fp_pack.

IDENTIFICATION DIVISION.
PROGRAM-ID. fp_add IS RECURSIVE.
DATA DIVISION.
LOCAL-STORAGE SECTION.
01 sa BINARY-LONG.
01 sb BINARY-LONG.
01 ea BINARY-LONG.
01 eb BINARY-LONG.
01 ma BINARY-DOUBLE UNSIGNED.
01 mb BINARY-DOUBLE UNSIGNED.
01 ta BINARY-DOUBLE UNSIGNED.
01 ts BINARY-LONG.
01 te BINARY-LONG.
01 ra PIC 9(38).
01 rb PIC 9(38).
01 rq PIC 9(38).
01 rm PIC 9(38).
01 pw PIC 9(38).
01 d  BINARY-LONG.
01 sticky BINARY-LONG.
LINKAGE SECTION.
01 a BINARY-DOUBLE UNSIGNED.
01 b BINARY-DOUBLE UNSIGNED.
01 r BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING a b r.
    CALL "fp_unpack" USING a sa ea ma
    CALL "fp_unpack" USING b sb eb mb
    IF ea = 2047
        IF ma NOT = 0 OR (eb = 2047 AND (mb NOT = 0 OR sa NOT = sb))
            MOVE 9221120237041090560 TO r
        ELSE
            MOVE a TO r
        END-IF
        GOBACK
    END-IF
    IF eb = 2047
        IF mb NOT = 0 MOVE 9221120237041090560 TO r ELSE MOVE b TO r END-IF
        GOBACK
    END-IF
    IF ea = 0 MOVE 1 TO ea ELSE ADD 4503599627370496 TO ma END-IF
    IF eb = 0 MOVE 1 TO eb ELSE ADD 4503599627370496 TO mb END-IF
    IF eb > ea OR (eb = ea AND mb > ma)
        MOVE sa TO ts MOVE sb TO sa MOVE ts TO sb
        MOVE ea TO te MOVE eb TO ea MOVE te TO eb
        MOVE ma TO ta MOVE mb TO ma MOVE ta TO mb
    END-IF
    COMPUTE ra = ma * 8
    COMPUTE rb = mb * 8
    COMPUTE d = ea - eb
    MOVE 0 TO sticky
    IF d > 0
        IF d >= 60
            IF rb > 0 MOVE 1 TO rb ELSE MOVE 0 TO rb END-IF
        ELSE
            COMPUTE pw = 2 ** d
            DIVIDE rb BY pw GIVING rq REMAINDER rm
            MOVE rq TO rb
            IF rm NOT = 0
                DIVIDE rb BY 2 GIVING rq REMAINDER rm
                IF rm = 0 ADD 1 TO rb END-IF
            END-IF
        END-IF
    END-IF
    IF sa = sb
        ADD rb TO ra
    ELSE
        SUBTRACT rb FROM ra
        IF ra = 0 MOVE 0 TO sa END-IF
    END-IF
    *> value = ra * 2**(ea - 1078)
    CALL "fp_pack" USING sa ea ra sticky r
    GOBACK.
END PROGRAM fp_add.

IDENTIFICATION DIVISION.
PROGRAM-ID. fp_sub.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 nb BINARY-DOUBLE UNSIGNED.
LINKAGE SECTION.
01 a BINARY-DOUBLE UNSIGNED.
01 b BINARY-DOUBLE UNSIGNED.
01 r BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING a b r.
    IF b >= 9223372036854775808
        COMPUTE nb = b - 9223372036854775808
    ELSE
        COMPUTE nb = b + 9223372036854775808
    END-IF
    CALL "fp_add" USING a nb r
    GOBACK.
END PROGRAM fp_sub.

IDENTIFICATION DIVISION.
PROGRAM-ID. fp_mul.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 sa BINARY-LONG.
01 sb BINARY-LONG.
01 s  BINARY-LONG.
01 ea BINARY-LONG.
01 eb BINARY-LONG.
01 e  BINARY-LONG.
01 ma BINARY-DOUBLE UNSIGNED.
01 mb BINARY-DOUBLE UNSIGNED.
01 p  PIC 9(38).
01 rq PIC 9(38).
01 rm PIC 9(38).
01 sticky BINARY-LONG.
LINKAGE SECTION.
01 a BINARY-DOUBLE UNSIGNED.
01 b BINARY-DOUBLE UNSIGNED.
01 r BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING a b r.
    CALL "fp_unpack" USING a sa ea ma
    CALL "fp_unpack" USING b sb eb mb
    MOVE 0 TO s
    IF sa NOT = sb MOVE 1 TO s END-IF
    IF ea = 2047 OR eb = 2047
        IF (ea = 2047 AND ma NOT = 0) OR (eb = 2047 AND mb NOT = 0)
                OR (ea = 0 AND ma = 0) OR (eb = 0 AND mb = 0)
            MOVE 9221120237041090560 TO r
        ELSE
            MOVE 9218868437227405312 TO r
            IF s = 1 ADD 9223372036854775808 TO r END-IF
        END-IF
        GOBACK
    END-IF
    IF (ea = 0 AND ma = 0) OR (eb = 0 AND mb = 0)
        MOVE 0 TO r
        IF s = 1 MOVE 9223372036854775808 TO r END-IF
        GOBACK
    END-IF
    IF ea = 0 MOVE 1 TO ea ELSE ADD 4503599627370496 TO ma END-IF
    IF eb = 0 MOVE 1 TO eb ELSE ADD 4503599627370496 TO mb END-IF
    PERFORM UNTIL ma >= 4503599627370496
        MULTIPLY 2 BY ma  SUBTRACT 1 FROM ea
    END-PERFORM
    PERFORM UNTIL mb >= 4503599627370496
        MULTIPLY 2 BY mb  SUBTRACT 1 FROM eb
    END-PERFORM
    COMPUTE p = ma * mb
    COMPUTE e = ea + eb - 1023
    *> 2**105 = 40564819207303340847894502572032
    IF p >= 40564819207303340847894502572032
        DIVIDE p BY 1125899906842624 GIVING rq REMAINDER rm
        ADD 1 TO e
    ELSE
        DIVIDE p BY 562949953421312 GIVING rq REMAINDER rm
    END-IF
    MOVE 0 TO sticky
    IF rm NOT = 0 MOVE 1 TO sticky END-IF
    CALL "fp_pack" USING s e rq sticky r
    GOBACK.
END PROGRAM fp_mul.

IDENTIFICATION DIVISION.
PROGRAM-ID. fp_div.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 sa BINARY-LONG.
01 sb BINARY-LONG.
01 s  BINARY-LONG.
01 ea BINARY-LONG.
01 eb BINARY-LONG.
01 e  BINARY-LONG.
01 ma BINARY-DOUBLE UNSIGNED.
01 mb BINARY-DOUBLE UNSIGNED.
01 p  PIC 9(38).
01 rq PIC 9(38).
01 rm PIC 9(38).
01 h  PIC 9(38).
01 sticky BINARY-LONG.
LINKAGE SECTION.
01 a BINARY-DOUBLE UNSIGNED.
01 b BINARY-DOUBLE UNSIGNED.
01 r BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING a b r.
    CALL "fp_unpack" USING a sa ea ma
    CALL "fp_unpack" USING b sb eb mb
    MOVE 0 TO s
    IF sa NOT = sb MOVE 1 TO s END-IF
    IF (ea = 2047 AND ma NOT = 0) OR (eb = 2047 AND mb NOT = 0)
            OR (ea = 2047 AND eb = 2047) OR (ea = 0 AND ma = 0 AND eb = 0 AND mb = 0)
        MOVE 9221120237041090560 TO r
        GOBACK
    END-IF
    IF ea = 2047 OR (eb = 0 AND mb = 0)
        MOVE 9218868437227405312 TO r
        IF s = 1 ADD 9223372036854775808 TO r END-IF
        GOBACK
    END-IF
    IF eb = 2047 OR (ea = 0 AND ma = 0)
        MOVE 0 TO r
        IF s = 1 MOVE 9223372036854775808 TO r END-IF
        GOBACK
    END-IF
    IF ea = 0 MOVE 1 TO ea ELSE ADD 4503599627370496 TO ma END-IF
    IF eb = 0 MOVE 1 TO eb ELSE ADD 4503599627370496 TO mb END-IF
    PERFORM UNTIL ma >= 4503599627370496
        MULTIPLY 2 BY ma  SUBTRACT 1 FROM ea
    END-PERFORM
    PERFORM UNTIL mb >= 4503599627370496
        MULTIPLY 2 BY mb  SUBTRACT 1 FROM eb
    END-PERFORM
    COMPUTE p = ma * 72057594037927936
    DIVIDE p BY mb GIVING rq REMAINDER rm
    MOVE 0 TO sticky
    IF rm NOT = 0 MOVE 1 TO sticky END-IF
    IF rq >= 72057594037927936
        DIVIDE rq BY 2 GIVING h REMAINDER rm
        IF rm NOT = 0 MOVE 1 TO sticky END-IF
        MOVE h TO rq
        COMPUTE e = ea - eb + 1023
    ELSE
        COMPUTE e = ea - eb + 1022
    END-IF
    CALL "fp_pack" USING s e rq sticky r
    GOBACK.
END PROGRAM fp_div.

IDENTIFICATION DIVISION.
PROGRAM-ID. fp_from_int.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 s  BINARY-LONG.
01 e  BINARY-LONG.
01 rr PIC 9(38).
01 v  PIC S9(20).
01 sticky BINARY-LONG.
LINKAGE SECTION.
01 i BINARY-DOUBLE SIGNED.
01 r BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING i r.
    MOVE i TO v
    MOVE 0 TO s sticky
    IF v < 0
        MOVE 1 TO s
        COMPUTE v = 0 - v
    END-IF
    IF v = 0
        MOVE 0 TO r
        GOBACK
    END-IF
    COMPUTE rr = v * 8
    MOVE 1075 TO e
    CALL "fp_pack" USING s e rr sticky r
    GOBACK.
END PROGRAM fp_from_int.

IDENTIFICATION DIVISION.
PROGRAM-ID. fp_to_int.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 s  BINARY-LONG.
01 e  BINARY-LONG.
01 m  BINARY-DOUBLE UNSIGNED.
01 sh BINARY-LONG.
01 v  PIC 9(38).
01 pw PIC 9(38).
01 sv PIC S9(38).
LINKAGE SECTION.
01 a BINARY-DOUBLE UNSIGNED.
01 r BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING a r.
    CALL "fp_unpack" USING a s e m
    MOVE 0 TO r
    IF e = 2047 OR e < 1023
        GOBACK
    END-IF
    ADD 4503599627370496 TO m
    COMPUTE sh = e - 1075
    IF sh > 40
        GOBACK
    END-IF
    IF sh >= 0
        COMPUTE pw = 2 ** sh
        COMPUTE v = m * pw
    ELSE
        COMPUTE sh = 0 - sh
        COMPUTE pw = 2 ** sh
        DIVIDE m BY pw GIVING v
    END-IF
    MOVE v TO sv
    IF s = 1 COMPUTE sv = 0 - sv END-IF
    IF sv > 9223372036854775807 OR sv < -9223372036854775808
        *> out of range: wrap modulo 2**64 like PHP on 64-bit platforms
        COMPUTE sv = FUNCTION MOD(sv + 9223372036854775808, 18446744073709551616)
                     - 9223372036854775808
    END-IF
    MOVE sv TO r
    GOBACK.
END PROGRAM fp_to_int.

IDENTIFICATION DIVISION.
PROGRAM-ID. fp_cmp.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 s  BINARY-LONG.
01 e  BINARY-LONG.
01 m  BINARY-DOUBLE UNSIGNED.
01 ka PIC S9(38).
01 kb PIC S9(38).
01 nan-f BINARY-LONG.
LINKAGE SECTION.
01 a   BINARY-DOUBLE UNSIGNED.
01 b   BINARY-DOUBLE UNSIGNED.
01 res BINARY-LONG.
PROCEDURE DIVISION USING a b res.
    MOVE 0 TO nan-f
    CALL "fp_unpack" USING a s e m
    IF e = 2047 AND m NOT = 0 MOVE 1 TO nan-f END-IF
    IF s = 1
        MOVE a TO ka
        COMPUTE ka = 9223372036854775808 - ka
    ELSE
        MOVE a TO ka
    END-IF
    CALL "fp_unpack" USING b s e m
    IF e = 2047 AND m NOT = 0 MOVE 1 TO nan-f END-IF
    IF s = 1
        MOVE b TO kb
        COMPUTE kb = 9223372036854775808 - kb
    ELSE
        MOVE b TO kb
    END-IF
    IF nan-f = 1
        MOVE 2 TO res
        GOBACK
    END-IF
    EVALUATE TRUE
        WHEN ka < kb MOVE -1 TO res
        WHEN ka > kb MOVE 1 TO res
        WHEN OTHER MOVE 0 TO res
    END-EVALUATE
    GOBACK.
END PROGRAM fp_cmp.

*> round to an integral value: mode 0 trunc, 1 floor, 2 ceil, 3 half away from zero
IDENTIFICATION DIVISION.
PROGRAM-ID. fp_trunc_floor.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 s  BINARY-LONG.
01 e  BINARY-LONG.
01 m  BINARY-DOUBLE UNSIGNED.
01 sh BINARY-LONG.
01 pw BINARY-DOUBLE UNSIGNED.
01 ip BINARY-DOUBLE UNSIGNED.
01 fp BINARY-DOUBLE UNSIGNED.
01 half BINARY-DOUBLE UNSIGNED.
01 rnd-up BINARY-LONG.
01 rr PIC 9(38).
01 sticky BINARY-LONG.
01 ee BINARY-LONG.
LINKAGE SECTION.
01 a    BINARY-DOUBLE UNSIGNED.
01 md   BINARY-LONG.
01 r    BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING a md r.
    MOVE a TO r
    CALL "fp_unpack" USING a s e m
    IF e >= 1075 OR (e = 0 AND m = 0)
        GOBACK
    END-IF
    IF e > 0 ADD 4503599627370496 TO m ELSE MOVE 1 TO e END-IF
    COMPUTE sh = 1075 - e
    IF sh > 60
        MOVE 0 TO ip
        MOVE 1 TO fp
        MOVE 2 TO half
    ELSE
        COMPUTE pw = 2 ** sh
        DIVIDE m BY pw GIVING ip REMAINDER fp
        DIVIDE pw BY 2 GIVING half
    END-IF
    IF fp = 0
        GOBACK
    END-IF
    MOVE 0 TO rnd-up
    EVALUATE md
        WHEN 1 IF s = 1 MOVE 1 TO rnd-up END-IF
        WHEN 2 IF s = 0 MOVE 1 TO rnd-up END-IF
        WHEN 3 IF fp >= half MOVE 1 TO rnd-up END-IF
    END-EVALUATE
    IF rnd-up = 1 ADD 1 TO ip END-IF
    IF ip = 0
        IF s = 1 MOVE 9223372036854775808 TO r ELSE MOVE 0 TO r END-IF
        GOBACK
    END-IF
    COMPUTE rr = ip * 8
    MOVE 0 TO sticky
    MOVE 1075 TO ee
    CALL "fp_pack" USING s ee rr sticky r
    GOBACK.
END PROGRAM fp_trunc_floor.

*> exact decimal expansion: m * 2**ex = 0.d1 d2 ... dn * 10**k
IDENTIFICATION DIVISION.
PROGRAM-ID. fp_exact.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 limbs.
   05 lm BINARY-DOUBLE SIGNED OCCURS 140 TIMES.
01 nl    BINARY-LONG.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 carry BINARY-DOUBLE SIGNED.
01 t     BINARY-DOUBLE SIGNED.
01 mult  BINARY-DOUBLE SIGNED.
01 left-n BINARY-LONG.
01 stp  BINARY-LONG.
01 dexp  BINARY-LONG.
01 chunk PIC 9(9).
01 lead  BINARY-LONG.
LINKAGE SECTION.
01 m      BINARY-DOUBLE UNSIGNED.
01 ex     BINARY-LONG.
01 digits-out PIC X(1200).
01 nd     BINARY-LONG.
01 k      BINARY-LONG.
PROCEDURE DIVISION USING m ex digits-out nd k.
    IF m = 0
        MOVE "0" TO digits-out(1:1)
        MOVE 1 TO nd
        MOVE 1 TO k
        GOBACK
    END-IF
    MOVE 1 TO nl
    DIVIDE m BY 1000000000 GIVING t REMAINDER lm(1)
    PERFORM UNTIL t = 0
        ADD 1 TO nl
        DIVIDE t BY 1000000000 GIVING t REMAINDER lm(nl)
    END-PERFORM
    MOVE 0 TO dexp
    IF ex >= 0
        MOVE ex TO left-n
        PERFORM UNTIL left-n = 0
            IF left-n >= 30 MOVE 30 TO stp ELSE MOVE left-n TO stp END-IF
            COMPUTE mult = 2 ** stp
            PERFORM MUL-BIG
            SUBTRACT stp FROM left-n
        END-PERFORM
    ELSE
        MOVE ex TO dexp
        COMPUTE left-n = 0 - ex
        PERFORM UNTIL left-n = 0
            IF left-n >= 13 MOVE 13 TO stp ELSE MOVE left-n TO stp END-IF
            COMPUTE mult = 5 ** stp
            PERFORM MUL-BIG
            SUBTRACT stp FROM left-n
        END-PERFORM
    END-IF
    *> to digit string
    MOVE 0 TO nd
    MOVE lm(nl) TO chunk
    MOVE 1 TO lead
    PERFORM UNTIL lead > 8 OR chunk(lead:1) NOT = "0"
        ADD 1 TO lead
    END-PERFORM
    COMPUTE j = 10 - lead
    MOVE chunk(lead:j) TO digits-out(1:j)
    MOVE j TO nd
    PERFORM VARYING i FROM nl BY -1 UNTIL i <= 1
        MOVE lm(i - 1) TO chunk
        MOVE chunk TO digits-out(nd + 1:9)
        ADD 9 TO nd
    END-PERFORM
    COMPUTE k = nd + dexp
    PERFORM UNTIL nd <= 1 OR digits-out(nd:1) NOT = "0"
        SUBTRACT 1 FROM nd
    END-PERFORM
    GOBACK.

MUL-BIG.
    MOVE 0 TO carry
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > nl
        COMPUTE t = lm(i) * mult + carry
        DIVIDE t BY 1000000000 GIVING carry REMAINDER lm(i)
    END-PERFORM
    PERFORM UNTIL carry = 0
        ADD 1 TO nl
        DIVIDE carry BY 1000000000 GIVING carry REMAINDER lm(nl)
    END-PERFORM.
END PROGRAM fp_exact.

*> format like PHP (zend_gcvt): precision > 0 rounds the exact decimal value
*> of the double to that many significant digits (fp_exact gives all of them;
*> trailing zeros dropped); precision <= 0 is the shortest round trip.
*> out-buf must hold 800 bytes: a double has at most 767 exact digits.
IDENTIFICATION DIVISION.
PROGRAM-ID. fp_format.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 s   BINARY-LONG.
01 e   BINARY-LONG.
01 m   BINARY-DOUBLE UNSIGNED.
01 ex  BINARY-LONG.
01 dg  PIC X(1200).
01 nd  BINARY-LONG.
01 kk  BINARY-LONG.
01 lo-d PIC X(1200).
01 lo-n BINARY-LONG.
01 lo-k BINARY-LONG.
01 hi-d PIC X(1200).
01 hi-n BINARY-LONG.
01 hi-k BINARY-LONG.
01 bm  BINARY-DOUBLE UNSIGNED.
01 bex BINARY-LONG.
01 even-m BINARY-LONG.
01 h   BINARY-DOUBLE UNSIGNED.
01 p   BINARY-LONG.
01 cand PIC X(1200).
01 cand-k BINARY-LONG.
01 c-n  BINARY-LONG.
01 i    BINARY-LONG.
01 j    BINARY-LONG.
01 cmp-a PIC X(40).
01 cmp-b PIC X(40).
01 round-up BINARY-LONG.
01 rest-nz BINARY-LONG.
01 dchar PIC X.
01 dnum  BINARY-LONG.
01 outp  BINARY-LONG.
01 expo  BINARY-LONG.
01 expo-ed PIC -(6)9.
01 prec  BINARY-LONG.
01 ok-lo BINARY-LONG.
01 ok-hi BINARY-LONG.
01 found BINARY-LONG.
01 cmpres BINARY-LONG.
01 x-d   PIC X(1200).
01 x-n   BINARY-LONG.
01 x-k   BINARY-LONG.
01 y-n   BINARY-LONG.
LINKAGE SECTION.
01 a         BINARY-DOUBLE UNSIGNED.
01 precision-in BINARY-LONG.
01 out-buf   PIC X(800).
01 out-len   BINARY-LONG.
PROCEDURE DIVISION USING a precision-in out-buf out-len.
    CALL "fp_unpack" USING a s e m
    MOVE SPACES TO out-buf
    IF e = 2047
        IF m NOT = 0
            MOVE "NAN" TO out-buf MOVE 3 TO out-len
        ELSE
            IF s = 1
                MOVE "-INF" TO out-buf MOVE 4 TO out-len
            ELSE
                MOVE "INF" TO out-buf MOVE 3 TO out-len
            END-IF
        END-IF
        GOBACK
    END-IF
    IF e = 0 AND m = 0
        IF s = 1
            MOVE "-0" TO out-buf MOVE 2 TO out-len
        ELSE
            MOVE "0" TO out-buf MOVE 1 TO out-len
        END-IF
        GOBACK
    END-IF
    MOVE 0 TO even-m
    IF FUNCTION MOD(m, 2) = 0 MOVE 1 TO even-m END-IF
    IF e > 0
        ADD 4503599627370496 TO m
        COMPUTE ex = e - 1075
    ELSE
        MOVE -1074 TO ex
    END-IF
    CALL "fp_exact" USING m ex dg nd kk
    IF precision-in > 0
        MOVE precision-in TO p
        PERFORM ROUND-TO-P
        MOVE precision-in TO prec
    ELSE
        MOVE 17 TO prec
        *> shortest digits that round-trip
        COMPUTE bm = m * 2 + 1
        COMPUTE bex = ex - 1
        CALL "fp_exact" USING bm bex hi-d hi-n hi-k
        IF m = 4503599627370496 AND e > 1
            COMPUTE bm = m * 4 - 1
            COMPUTE bex = ex - 2
        ELSE
            COMPUTE bm = m * 2 - 1
        END-IF
        CALL "fp_exact" USING bm bex lo-d lo-n lo-k
        MOVE 0 TO found
        PERFORM VARYING p FROM 1 BY 1 UNTIL p > 17 OR found = 1
            PERFORM ROUND-TO-P
            PERFORM CHECK-INSIDE
            IF ok-lo = 1 AND ok-hi = 1
                MOVE 1 TO found
            END-IF
        END-PERFORM
    END-IF
    PERFORM FORMAT-DIGITS
    GOBACK.

*> cand/cand-k/c-n := dg rounded half-even to p significant digits
ROUND-TO-P.
    MOVE ALL "0" TO cand
    MOVE kk TO cand-k
    IF nd <= p
        MOVE dg(1:nd) TO cand(1:nd)
        MOVE nd TO c-n
    ELSE
        MOVE dg(1:p) TO cand(1:p)
        MOVE p TO c-n
        MOVE 0 TO round-up
        MOVE dg(p + 1:1) TO dchar
        IF dchar > "5"
            MOVE 1 TO round-up
        ELSE IF dchar = "5"
            MOVE 0 TO rest-nz
            PERFORM VARYING i FROM p BY 1 UNTIL i + 2 > nd
                IF dg(i + 2:1) NOT = "0" MOVE 1 TO rest-nz EXIT PERFORM END-IF
            END-PERFORM
            MOVE cand(p:1) TO dchar
            IF rest-nz = 1 OR dchar = "1" OR dchar = "3" OR dchar = "5"
                    OR dchar = "7" OR dchar = "9"
                MOVE 1 TO round-up
            END-IF
        END-IF END-IF
        IF round-up = 1
            MOVE p TO i
            PERFORM UNTIL i = 0 OR cand(i:1) NOT = "9"
                MOVE "0" TO cand(i:1)
                SUBTRACT 1 FROM i
            END-PERFORM
            IF i = 0
                MOVE ALL "0" TO cand
                MOVE "1" TO cand(1:1)
                MOVE 1 TO c-n
                ADD 1 TO cand-k
            ELSE
                MOVE cand(i:1) TO dchar
                MOVE FUNCTION NUMVAL(dchar) TO dnum
                ADD 1 TO dnum
                MOVE FUNCTION CHAR(dnum + 49) TO cand(i:1)
            END-IF
        END-IF
    END-IF
    PERFORM UNTIL c-n <= 1 OR cand(c-n:1) NOT = "0"
        SUBTRACT 1 FROM c-n
    END-PERFORM.

CHECK-INSIDE.
    *> lower < cand (or <= when the mantissa is even) and cand < upper
    MOVE 0 TO ok-lo ok-hi
    MOVE lo-d TO x-d  MOVE lo-n TO x-n  MOVE lo-k TO x-k
    PERFORM CMP-CAND-X
    IF cmpres > 0 OR (cmpres = 0 AND even-m = 1) MOVE 1 TO ok-lo END-IF
    MOVE hi-d TO x-d  MOVE hi-n TO x-n  MOVE hi-k TO x-k
    PERFORM CMP-CAND-X
    IF cmpres < 0 OR (cmpres = 0 AND even-m = 1) MOVE 1 TO ok-hi END-IF.

*> cmpres = sign(cand - x)
CMP-CAND-X.
    IF cand-k NOT = x-k
        IF cand-k > x-k MOVE 1 TO cmpres ELSE MOVE -1 TO cmpres END-IF
        EXIT PARAGRAPH
    END-IF
    MOVE ALL "0" TO cmp-a cmp-b
    MOVE cand(1:c-n) TO cmp-a(1:c-n)
    IF x-n > 39 MOVE 39 TO y-n ELSE MOVE x-n TO y-n END-IF
    MOVE x-d(1:y-n) TO cmp-b(1:y-n)
    EVALUATE TRUE
        WHEN cmp-a > cmp-b MOVE 1 TO cmpres
        WHEN cmp-a < cmp-b MOVE -1 TO cmpres
        WHEN x-n > 39 MOVE -1 TO cmpres
        WHEN OTHER MOVE 0 TO cmpres
    END-EVALUATE.

FORMAT-DIGITS.
    MOVE 0 TO outp
    IF s = 1
        ADD 1 TO outp
        MOVE "-" TO out-buf(outp:1)
    END-IF
    IF cand-k < -3 OR cand-k > prec
        ADD 1 TO outp
        MOVE cand(1:1) TO out-buf(outp:1)
        ADD 1 TO outp
        MOVE "." TO out-buf(outp:1)
        IF c-n = 1
            ADD 1 TO outp
            MOVE "0" TO out-buf(outp:1)
        ELSE
            MOVE cand(2:c-n - 1) TO out-buf(outp + 1:c-n - 1)
            COMPUTE outp = outp + c-n - 1
        END-IF
        ADD 1 TO outp
        MOVE "E" TO out-buf(outp:1)
        COMPUTE expo = cand-k - 1
        ADD 1 TO outp
        IF expo < 0
            MOVE "-" TO out-buf(outp:1)
            COMPUTE expo = 0 - expo
        ELSE
            MOVE "+" TO out-buf(outp:1)
        END-IF
        MOVE expo TO expo-ed
        COMPUTE j = FUNCTION LENGTH(FUNCTION TRIM(expo-ed))
        MOVE FUNCTION TRIM(expo-ed) TO out-buf(outp + 1:j)
        ADD j TO outp
    ELSE IF cand-k <= 0
        MOVE "0." TO out-buf(outp + 1:2)
        ADD 2 TO outp
        COMPUTE j = 0 - cand-k
        PERFORM j TIMES
            ADD 1 TO outp
            MOVE "0" TO out-buf(outp:1)
        END-PERFORM
        MOVE cand(1:c-n) TO out-buf(outp + 1:c-n)
        ADD c-n TO outp
    ELSE IF cand-k >= c-n
        MOVE cand(1:c-n) TO out-buf(outp + 1:c-n)
        ADD c-n TO outp
        COMPUTE j = cand-k - c-n
        PERFORM j TIMES
            ADD 1 TO outp
            MOVE "0" TO out-buf(outp:1)
        END-PERFORM
    ELSE
        MOVE cand(1:cand-k) TO out-buf(outp + 1:cand-k)
        ADD cand-k TO outp
        ADD 1 TO outp
        MOVE "." TO out-buf(outp:1)
        COMPUTE j = c-n - cand-k
        MOVE cand(cand-k + 1:j) TO out-buf(outp + 1:j)
        ADD j TO outp
    END-IF END-IF END-IF
    MOVE outp TO out-len.
END PROGRAM fp_format.

*> decimal text "[+-]digits[.digits][e[+-]digits]" to the nearest double
IDENTIFICATION DIVISION.
PROGRAM-ID. fp_parse.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 s    BINARY-LONG.
01 i    BINARY-LONG.
01 c    PIC X.
01 sig  PIC X(40).
01 nsig BINARY-LONG.
01 dexp BINARY-LONG.
01 eexp BINARY-LONG.
01 esgn BINARY-LONG.
01 seen-dot BINARY-LONG.
01 mant BINARY-DOUBLE SIGNED.
01 fm   BINARY-DOUBLE UNSIGNED.
01 fp10 BINARY-DOUBLE UNSIGNED.
01 ten  BINARY-DOUBLE UNSIGNED VALUE 4621819117588971520.
01 k    BINARY-LONG.
01 trunc-f BINARY-LONG.
01 q    BINARY-LONG.
01 lbs.
   05 lb BINARY-DOUBLE SIGNED OCCURS 120 TIMES.
01 nlb   BINARY-LONG.
01 bexp  BINARY-LONG.
01 bstk  BINARY-LONG.
01 bj    BINARY-LONG.
01 bk    BINARY-LONG.
01 bsh   BINARY-LONG.
01 bst   BINARY-LONG.
01 bmul  BINARY-DOUBLE SIGNED.
01 bdiv  BINARY-DOUBLE SIGNED.
01 bcar  BINARY-DOUBLE SIGNED.
01 bt    BINARY-DOUBLE SIGNED.
01 bcur  BINARY-DOUBLE SIGNED.
01 brem  BINARY-DOUBLE SIGNED.
01 bn    BINARY-LONG.
01 bq    PIC 9(38).
01 zero-n BINARY-LONG VALUE 0.
LINKAGE SECTION.
01 txt  PIC X(65536).
01 tlen BINARY-LONG.
01 r    BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING txt tlen r.
    MOVE 0 TO s nsig dexp eexp seen-dot mant trunc-f
    MOVE 1 TO esgn
    MOVE 1 TO i
    PERFORM UNTIL i > tlen
        MOVE txt(i:1) TO c
        IF c NOT = " " AND c NOT = x"09" AND c NOT = x"0A" AND c NOT = x"0D"
            EXIT PERFORM
        END-IF
        ADD 1 TO i
    END-PERFORM
    IF i <= tlen AND (txt(i:1) = "-" OR txt(i:1) = "+")
        IF txt(i:1) = "-" MOVE 1 TO s END-IF
        ADD 1 TO i
    END-IF
    PERFORM UNTIL i > tlen
        MOVE txt(i:1) TO c
        IF c >= "0" AND c <= "9"
            IF nsig = 0 AND c = "0"
                IF seen-dot = 1 SUBTRACT 1 FROM dexp END-IF
            ELSE
                IF nsig < 18
                    ADD 1 TO nsig
                    COMPUTE mant = mant * 10 + FUNCTION NUMVAL(c)
                    IF seen-dot = 1 SUBTRACT 1 FROM dexp END-IF
                ELSE
                    IF seen-dot = 0 ADD 1 TO dexp END-IF
                    IF c NOT = "0" MOVE 1 TO trunc-f END-IF
                END-IF
            END-IF
        ELSE IF c = "." AND seen-dot = 0
            MOVE 1 TO seen-dot
        ELSE IF c = "_"
            CONTINUE
        ELSE
            EXIT PERFORM
        END-IF END-IF END-IF
        ADD 1 TO i
    END-PERFORM
    IF i <= tlen AND (txt(i:1) = "e" OR txt(i:1) = "E")
        ADD 1 TO i
        IF i <= tlen AND (txt(i:1) = "-" OR txt(i:1) = "+")
            IF txt(i:1) = "-" MOVE -1 TO esgn END-IF
            ADD 1 TO i
        END-IF
        PERFORM UNTIL i > tlen
            MOVE txt(i:1) TO c
            IF c < "0" OR c > "9" EXIT PERFORM END-IF
            IF eexp < 100000
                COMPUTE eexp = eexp * 10 + FUNCTION NUMVAL(c)
            END-IF
            ADD 1 TO i
        END-PERFORM
        COMPUTE dexp = dexp + esgn * eexp
    END-IF
    IF mant = 0
        MOVE 0 TO r
        IF s = 1 MOVE 9223372036854775808 TO r END-IF
        GOBACK
    END-IF
    CALL "fp_from_int" USING mant fm
    IF dexp > 330
        MOVE 9218868437227405312 TO r
        IF s = 1 ADD 9223372036854775808 TO r END-IF
        GOBACK
    END-IF
    IF dexp < -360
        MOVE 0 TO r
        IF s = 1 MOVE 9223372036854775808 TO r END-IF
        GOBACK
    END-IF
    *> exact when the mantissa fits 53 bits and |exponent| <= 22 (one operation);
    *> otherwise the exact big-integer path rounds correctly
    IF dexp > 22 OR dexp < -22 OR mant >= 9007199254740992
        PERFORM BIG-PARSE
        GOBACK
    END-IF
    MOVE dexp TO k
    IF k < 0 COMPUTE k = 0 - k END-IF
    PERFORM UNTIL k = 0
        IF k >= 22 MOVE 22 TO q ELSE MOVE k TO q END-IF
        PERFORM POW10
        IF dexp > 0
            CALL "fp_mul" USING fm fp10 r
        ELSE
            CALL "fp_div" USING fm fp10 r
        END-IF
        MOVE r TO fm
        SUBTRACT q FROM k
    END-PERFORM
    MOVE fm TO r
    IF s = 1
        IF r >= 9223372036854775808
            SUBTRACT 9223372036854775808 FROM r
        ELSE
            ADD 9223372036854775808 TO r
        END-IF
    END-IF
    GOBACK.

*> 10**q for q <= 22 is exact in binary64
POW10.
    MOVE ten TO fp10
    PERFORM VARYING i FROM 2 BY 1 UNTIL i > q
        CALL "fp_mul" USING fp10 ten fp10
    END-PERFORM.

*> exact: value = mant * 10**dexp as a big binary integer lb (base 2**16,
*> little end first) times 2**bexp; the low limbs are dropped into bstk
BIG-PARSE.
    MOVE 0 TO bstk nlb bexp
    MOVE mant TO bt
    PERFORM UNTIL bt = 0
        ADD 1 TO nlb
        DIVIDE bt BY 65536 GIVING bt REMAINDER lb(nlb)
    END-PERFORM
    IF dexp >= 0
        MOVE dexp TO bj
        PERFORM UNTIL bj = 0
            IF bj >= 13 MOVE 13 TO bst ELSE MOVE bj TO bst END-IF
            COMPUTE bmul = 5 ** bst
            PERFORM BIG-MUL
            SUBTRACT bst FROM bj
        END-PERFORM
        MOVE dexp TO bexp
    ELSE
        COMPUTE bj = 0 - dexp
        COMPUTE bsh = (233 * bj) / 100 + 60
        COMPUTE bexp = 0 - bsh - bj
        MOVE bsh TO bk
        PERFORM UNTIL bk = 0
            IF bk >= 16 MOVE 16 TO bst ELSE MOVE bk TO bst END-IF
            COMPUTE bmul = 2 ** bst
            PERFORM BIG-MUL
            SUBTRACT bst FROM bk
        END-PERFORM
        PERFORM UNTIL bj = 0
            IF bj >= 13 MOVE 13 TO bst ELSE MOVE bj TO bst END-IF
            COMPUTE bdiv = 5 ** bst
            PERFORM BIG-DIV
            SUBTRACT bst FROM bj
        END-PERFORM
    END-IF
    IF trunc-f = 1 MOVE 1 TO bstk END-IF
    PERFORM UNTIL nlb <= 7
        IF lb(1) NOT = 0 MOVE 1 TO bstk END-IF
        PERFORM VARYING bn FROM 1 BY 1 UNTIL bn >= nlb
            MOVE lb(bn + 1) TO lb(bn)
        END-PERFORM
        SUBTRACT 1 FROM nlb
        ADD 16 TO bexp
    END-PERFORM
    MOVE 0 TO bq
    PERFORM VARYING bn FROM nlb BY -1 UNTIL bn < 1
        COMPUTE bq = bq * 65536 + lb(bn)
    END-PERFORM
    COMPUTE bexp = bexp + 1078
    CALL "fp_pack" USING zero-n bexp bq bstk r
    IF s = 1 ADD 9223372036854775808 TO r END-IF.

*> lb = lb * bmul
BIG-MUL.
    MOVE 0 TO bcar
    PERFORM VARYING bn FROM 1 BY 1 UNTIL bn > nlb
        COMPUTE bt = lb(bn) * bmul + bcar
        DIVIDE bt BY 65536 GIVING bcar REMAINDER lb(bn)
    END-PERFORM
    PERFORM UNTIL bcar = 0
        ADD 1 TO nlb
        DIVIDE bcar BY 65536 GIVING bcar REMAINDER lb(nlb)
    END-PERFORM.

*> lb = lb / bdiv (truncated); a nonzero remainder sets bstk
BIG-DIV.
    MOVE 0 TO brem
    PERFORM VARYING bn FROM nlb BY -1 UNTIL bn < 1
        COMPUTE bcur = brem * 65536 + lb(bn)
        DIVIDE bcur BY bdiv GIVING lb(bn) REMAINDER brem
    END-PERFORM
    IF brem NOT = 0 MOVE 1 TO bstk END-IF
    PERFORM UNTIL nlb = 0 OR lb(nlb) NOT = 0
        SUBTRACT 1 FROM nlb
    END-PERFORM.
END PROGRAM fp_parse.
