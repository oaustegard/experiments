>>SOURCE FORMAT IS FREE
*> The Mersenne Twister of PHP 8.3 (MT_RAND_MT19937). mt_engine op x:
*> op 1 seed with x, 2 next 32-bit value into x. Unseeded use seeds from the
*> clock and /dev/urandom. mt_range lo hi out: uniform in [lo, hi] as PHP.
IDENTIFICATION DIVISION.
PROGRAM-ID. mt_engine.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 mt    BINARY-LONG UNSIGNED OCCURS 624 TIMES.
01 idx   BINARY-LONG VALUE 625.
01 seeded BINARY-LONG VALUE 0.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 k     BINARY-LONG.
01 t     BINARY-DOUBLE UNSIGNED.
01 u     BINARY-LONG UNSIGNED.
01 v     BINARY-LONG UNSIGNED.
01 y     BINARY-LONG UNSIGNED.
01 z     BINARY-LONG UNSIGNED.
01 sdv    BINARY-DOUBLE SIGNED.
01 matrix-a BINARY-LONG UNSIGNED VALUE 2567483615.
01 mask-hi  BINARY-LONG UNSIGNED VALUE 2147483648.
01 mask-lo  BINARY-LONG UNSIGNED VALUE 2147483647.
01 mask-b   BINARY-LONG UNSIGNED VALUE 2636928640.
01 mask-c   BINARY-LONG UNSIGNED VALUE 4022730752.
LINKAGE SECTION.
01 p-op BINARY-LONG.
01 p-x  BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-op p-x.
    IF p-op = 1
        MOVE p-x TO sdv
        PERFORM SEED-IT
        GOBACK
    END-IF
    IF seeded = 0
        CALL "rnd_bytes4" USING u
        MOVE u TO sdv
        PERFORM SEED-IT
    END-IF
    IF idx > 624
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > 624
            COMPUTE j = i + 1
            IF j > 624 MOVE 1 TO j END-IF
            COMPUTE k = i + 397
            IF k > 624 SUBTRACT 624 FROM k END-IF
            MOVE mt(i) TO u
            MOVE mt(j) TO v
            CALL "CBL_AND" USING mask-hi u BY VALUE 4
            MOVE v TO y
            CALL "CBL_AND" USING mask-lo y BY VALUE 4
            ADD u TO y
            DIVIDE y BY 2 GIVING z
            CALL "CBL_XOR" USING mt(k) z BY VALUE 4
            DIVIDE v BY 2 GIVING u REMAINDER v
            IF v = 1
                CALL "CBL_XOR" USING matrix-a z BY VALUE 4
            END-IF
            MOVE z TO mt(i)
        END-PERFORM
        MOVE 1 TO idx
    END-IF
    MOVE mt(idx) TO y
    ADD 1 TO idx
    DIVIDE y BY 2048 GIVING z
    CALL "CBL_XOR" USING z y BY VALUE 4
    COMPUTE t = y * 128
    COMPUTE z = FUNCTION MOD(t, 4294967296)
    CALL "CBL_AND" USING mask-b z BY VALUE 4
    CALL "CBL_XOR" USING z y BY VALUE 4
    COMPUTE t = y * 32768
    COMPUTE z = FUNCTION MOD(t, 4294967296)
    CALL "CBL_AND" USING mask-c z BY VALUE 4
    CALL "CBL_XOR" USING z y BY VALUE 4
    DIVIDE y BY 262144 GIVING z
    CALL "CBL_XOR" USING z y BY VALUE 4
    MOVE y TO p-x
    GOBACK.

SEED-IT.
    COMPUTE mt(1) = FUNCTION MOD(sdv, 4294967296)
    PERFORM VARYING i FROM 2 BY 1 UNTIL i > 624
        MOVE mt(i - 1) TO u
        DIVIDE u BY 1073741824 GIVING v
        CALL "CBL_XOR" USING u v BY VALUE 4
        COMPUTE t = 1812433253 * v + i - 1
        COMPUTE mt(i) = FUNCTION MOD(t, 4294967296)
    END-PERFORM
    MOVE 625 TO idx
    MOVE 1 TO seeded.
END PROGRAM mt_engine.

IDENTIFICATION DIVISION.
PROGRAM-ID. mt_range.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 nxt    BINARY-LONG VALUE 2.
01 x      BINARY-DOUBLE SIGNED.
01 lo32   PIC 9(20).
01 umax   PIC 9(20).
01 res    PIC 9(20).
01 lim    PIC 9(20).
01 span   PIC 9(20).
01 q      PIC 9(20).
01 rm     PIC 9(20).
01 wide   BINARY-LONG.
01 full-v PIC 9(20).
01 sres   PIC S9(20).
LINKAGE SECTION.
01 p-lo  BINARY-DOUBLE SIGNED.
01 p-hi  BINARY-DOUBLE SIGNED.
01 p-out BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-lo p-hi p-out.
    COMPUTE sres = p-hi - p-lo
    MOVE sres TO umax
    MOVE 0 TO wide
    MOVE 4294967295 TO full-v
    IF umax > 4294967295
        MOVE 1 TO wide
        MOVE 18446744073709551615 TO full-v
    END-IF
    PERFORM DRAW
    IF umax NOT = full-v
        COMPUTE span = umax + 1
        DIVIDE full-v BY span GIVING q REMAINDER rm
        COMPUTE lim = full-v - rm - 1
        DIVIDE span BY 2 GIVING q REMAINDER rm
        *> a power of two needs no rejection
        MOVE span TO q
        PERFORM UNTIL FUNCTION MOD(q, 2) NOT = 0
            DIVIDE q BY 2 GIVING q
        END-PERFORM
        IF q NOT = 1
            PERFORM UNTIL res <= lim
                PERFORM DRAW
            END-PERFORM
        END-IF
        DIVIDE res BY span GIVING q REMAINDER res
    END-IF
    COMPUTE sres = p-lo + res
    IF sres > 9223372036854775807
        SUBTRACT 18446744073709551616 FROM sres
    END-IF
    MOVE sres TO p-out
    GOBACK.

DRAW.
    CALL "mt_engine" USING nxt x
    MOVE x TO res
    IF wide = 1
        *> two words, the first one is the low half
        CALL "mt_engine" USING nxt x
        COMPUTE res = res + x * 4294967296
    END-IF.
END PROGRAM mt_range.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_mt_rand.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 0.
01 max-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.

01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 nxt   BINARY-LONG VALUE 2.
01 lo    BINARY-DOUBLE SIGNED.
01 hi    BINARY-DOUBLE SIGNED.
01 x     BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF

    IF BI-ARGC = 0
        CALL "mt_engine" USING nxt x
        DIVIDE x BY 2 GIVING x
    ELSE
        IF BI-ARGC = 1
            CALL "rt_throw" USING "ArgumentCountError\" "mt_rand() expects exactly 2 arguments, 1 given\"
            GOBACK
        END-IF
        CALL "bi_int" USING BI-CALL one-n lo
        CALL "bi_int" USING BI-CALL two-n hi
        IF hi < lo
            CALL "rt_throw" USING "ValueError\" "mt_rand(): Argument #2 ($max) must be greater than or equal to argument #1 ($min)\"
            GOBACK
        END-IF
        CALL "mt_range" USING lo hi x
    END-IF
    CALL "bi_ret_int" USING BI-CALL x
    GOBACK.
END PROGRAM bi_mt_rand.
