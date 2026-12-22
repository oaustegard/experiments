>>SOURCE FORMAT IS FREE
*> sin(num). The argument is reduced modulo pi/2 in fixed-point decimal, the
*> sine and cosine series are summed there, and the quadrant picks the sign
*> and which of the two to return. Uses fp_dec / dec_fp from fmath.cob.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_sin.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 1.
01 max-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 a     BINARY-DOUBLE UNSIGNED.
01 r     BINARY-DOUBLE UNSIGNED.
01 okf   BINARY-LONG.
01 s     BINARY-LONG.
01 e     BINARY-LONG.
01 m     BINARY-DOUBLE UNSIGNED.
01 x     PIC S9(5)V9(33).
01 halfpi PIC S9(1)V9(35) VALUE 1.57079632679489661923132169163975144.
01 rr    PIC S9(5)V9(33).
01 kq    BINARY-LONG.
01 k2    BINARY-LONG.
01 qq    BINARY-LONG.
01 q     BINARY-LONG.
01 sacc  PIC S9(5)V9(33).
01 cacc  PIC S9(5)V9(33).
01 t     PIC S9(5)V9(33).
01 res   PIC S9(5)V9(33).
01 i     BINARY-LONG.
01 nan-bits BINARY-DOUBLE UNSIGNED VALUE 9221120237041090560.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_float" USING BI-CALL one-n a okf
    IF okf = 0 GOBACK END-IF
    CALL "fp_unpack" USING a s e m
    IF e = 2047
        *> INF and NAN give NAN
        MOVE nan-bits TO r
        CALL "bi_ret_float" USING BI-CALL r
        GOBACK
    END-IF
    *> zero (keeps its sign) and tiny values: sin(x) rounds to x
    IF e < 996
        MOVE a TO r
        CALL "bi_ret_float" USING BI-CALL r
        GOBACK
    END-IF
    IF e >= 1036
        CALL "unsupported" USING "sin of a value this large\"
        GOBACK
    END-IF
    CALL "fp_dec" USING a x
    COMPUTE kq ROUNDED = x / halfpi
    COMPUTE rr = x - kq * halfpi
    *> quadrant 0..3 of kq, kept non-negative
    COMPUTE k2 = kq + 40000
    COMPUTE qq = k2 / 4
    COMPUTE q = k2 - 4 * qq
    MOVE rr TO sacc
    MOVE rr TO t
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > 20
        COMPUTE t = 0 - t * rr * rr / ((2 * i) * (2 * i + 1))
        COMPUTE sacc = sacc + t
    END-PERFORM
    MOVE 1 TO cacc
    MOVE 1 TO t
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > 20
        COMPUTE t = 0 - t * rr * rr / ((2 * i - 1) * (2 * i))
        COMPUTE cacc = cacc + t
    END-PERFORM
    EVALUATE q
        WHEN 0 MOVE sacc TO res
        WHEN 1 MOVE cacc TO res
        WHEN 2 COMPUTE res = 0 - sacc
        WHEN 3 COMPUTE res = 0 - cacc
    END-EVALUATE
    CALL "dec_fp" USING res r
    CALL "bi_ret_float" USING BI-CALL r
    GOBACK.
END PROGRAM bi_sin.
