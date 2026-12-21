>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_sha1.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sb==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok BINARY-LONG.
01 l BINARY-LONG.
01 nfull BINARY-LONG.
01 rem BINARY-LONG.
01 nb BINARY-LONG.
01 t BINARY-LONG.
01 blk BINARY-LONG.
01 base BINARY-LONG.
01 raw BINARY-LONG.
01 o BINARY-LONG.
01 i BINARY-LONG.
01 hi BINARY-LONG.
01 lo BINARY-LONG.
01 b BINARY-LONG.
01 j BINARY-LONG.
01 k BINARY-LONG.
01 hexdigits PIC X(16) VALUE "0123456789abcdef".
01 md-src PIC X(64).
01 md-tail PIC X(128).
01 md-dig PIC X(20).
01 md-tb PIC X(4).
01 md-ba PIC X(4).
01 md-bb PIC X(4).
01 s1-w BINARY-DOUBLE UNSIGNED OCCURS 80.
01 s1-h0 BINARY-DOUBLE UNSIGNED.
01 s1-h1 BINARY-DOUBLE UNSIGNED.
01 s1-h2 BINARY-DOUBLE UNSIGNED.
01 s1-h3 BINARY-DOUBLE UNSIGNED.
01 s1-h4 BINARY-DOUBLE UNSIGNED.
01 s1-a BINARY-DOUBLE UNSIGNED.
01 s1-b BINARY-DOUBLE UNSIGNED.
01 s1-c BINARY-DOUBLE UNSIGNED.
01 s1-d BINARY-DOUBLE UNSIGNED.
01 s1-e BINARY-DOUBLE UNSIGNED.
01 s1-f BINARY-DOUBLE UNSIGNED.
01 s1-kk BINARY-DOUBLE UNSIGNED.
01 s1-tmp BINARY-DOUBLE UNSIGNED.
01 s1-x BINARY-DOUBLE UNSIGNED.
01 s1-y BINARY-DOUBLE UNSIGNED.
01 s1-z BINARY-DOUBLE UNSIGNED.
01 s1-v BINARY-DOUBLE UNSIGNED.
01 s1-op BINARY-LONG.
01 s1-n BINARY-LONG.
01 s1-t BINARY-LONG.
01 s1-j BINARY-LONG.
01 s1-k BINARY-LONG.
01 s1-pk BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE 0 TO raw
    IF BI-ARGC >= 2
        CALL "bi_arg" USING BI-CALL two-n sb
        IF sb-t = T-TRUE OR (sb-t = T-INT AND sb-i <> 0)
            MOVE 1 TO raw
        END-IF
    END-IF
    MOVE s-i TO l
    MOVE 1732584193 TO s1-h0
    MOVE 4023233417 TO s1-h1
    MOVE 2562383102 TO s1-h2
    MOVE 271733878 TO s1-h3
    MOVE 3285377520 TO s1-h4
    COMPUTE nfull = l / 64
    PERFORM VARYING blk FROM 0 BY 1 UNTIL blk >= nfull
        COMPUTE base = s-h + blk * 64
        MOVE g-heap(base:64) TO md-src
        PERFORM s1-block
    END-PERFORM
    COMPUTE rem = l - nfull * 64
    MOVE LOW-VALUES TO md-tail
    IF rem > 0
        COMPUTE base = s-h + nfull * 64
        MOVE g-heap(base:rem) TO md-tail(1:rem)
    END-IF
    MOVE FUNCTION CHAR(129) TO md-tail(rem + 1:1)
    IF rem <= 55
        MOVE 1 TO nb
    ELSE
        MOVE 2 TO nb
    END-IF
    COMPUTE t = nb * 64
    COMPUTE s1-v = l * 8
    PERFORM VARYING k FROM 0 BY 1 UNTIL k > 7
        COMPUTE j = FUNCTION MOD(s1-v, 256)
        MOVE FUNCTION CHAR(j + 1) TO md-tail(t - k:1)
        DIVIDE s1-v BY 256 GIVING s1-v
    END-PERFORM
    MOVE md-tail(1:64) TO md-src
    PERFORM s1-block
    IF nb = 2
        MOVE md-tail(65:64) TO md-src
        PERFORM s1-block
    END-IF
    MOVE s1-h0 TO s1-v
    PERFORM s1-pack-be
    MOVE md-tb TO md-dig(1:4)
    MOVE s1-h1 TO s1-v
    PERFORM s1-pack-be
    MOVE md-tb TO md-dig(5:4)
    MOVE s1-h2 TO s1-v
    PERFORM s1-pack-be
    MOVE md-tb TO md-dig(9:4)
    MOVE s1-h3 TO s1-v
    PERFORM s1-pack-be
    MOVE md-tb TO md-dig(13:4)
    MOVE s1-h4 TO s1-v
    PERFORM s1-pack-be
    MOVE md-tb TO md-dig(17:4)
    MOVE g-htop TO o
    IF raw = 1
        MOVE md-dig TO g-heap(g-htop:20)
        ADD 20 TO g-htop
        MOVE T-STRING TO R-T
        MOVE o TO R-H
        MOVE 20 TO R-I
    ELSE
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > 20
            COMPUTE b = FUNCTION ORD(md-dig(i:1)) - 1
            DIVIDE b BY 16 GIVING hi REMAINDER lo
            MOVE hexdigits(hi + 1:1) TO g-heap(g-htop:1)
            ADD 1 TO g-htop
            MOVE hexdigits(lo + 1:1) TO g-heap(g-htop:1)
            ADD 1 TO g-htop
        END-PERFORM
        MOVE T-STRING TO R-T
        MOVE o TO R-H
        MOVE 40 TO R-I
    END-IF
    GOBACK.

*> process the 64-byte block md-src into h0..h4
s1-block.
    PERFORM VARYING s1-j FROM 1 BY 1 UNTIL s1-j > 16
        MOVE 0 TO s1-w(s1-j)
        PERFORM VARYING s1-k FROM 1 BY 1 UNTIL s1-k > 4
            COMPUTE s1-w(s1-j) = s1-w(s1-j) * 256
                + FUNCTION ORD(md-src(4 * (s1-j - 1) + s1-k:1)) - 1
        END-PERFORM
    END-PERFORM
    PERFORM VARYING s1-t FROM 16 BY 1 UNTIL s1-t > 79
        MOVE s1-w(s1-t - 2) TO s1-x
        MOVE s1-w(s1-t - 7) TO s1-y
        MOVE 3 TO s1-op
        PERFORM s1-bop
        MOVE s1-z TO s1-x
        MOVE s1-w(s1-t - 13) TO s1-y
        PERFORM s1-bop
        MOVE s1-z TO s1-x
        MOVE s1-w(s1-t - 15) TO s1-y
        PERFORM s1-bop
        MOVE s1-z TO s1-x
        MOVE 1 TO s1-n
        PERFORM s1-rotl
        MOVE s1-z TO s1-w(s1-t + 1)
    END-PERFORM
    MOVE s1-h0 TO s1-a
    MOVE s1-h1 TO s1-b
    MOVE s1-h2 TO s1-c
    MOVE s1-h3 TO s1-d
    MOVE s1-h4 TO s1-e
    PERFORM VARYING s1-t FROM 0 BY 1 UNTIL s1-t > 79
        PERFORM s1-fk
        MOVE s1-a TO s1-x
        MOVE 5 TO s1-n
        PERFORM s1-rotl
        COMPUTE s1-tmp = FUNCTION MOD(s1-z + s1-f + s1-e + s1-kk
            + s1-w(s1-t + 1), 4294967296)
        MOVE s1-d TO s1-e
        MOVE s1-c TO s1-d
        MOVE s1-b TO s1-x
        MOVE 30 TO s1-n
        PERFORM s1-rotl
        MOVE s1-z TO s1-c
        MOVE s1-a TO s1-b
        MOVE s1-tmp TO s1-a
    END-PERFORM
    COMPUTE s1-h0 = FUNCTION MOD(s1-h0 + s1-a, 4294967296)
    COMPUTE s1-h1 = FUNCTION MOD(s1-h1 + s1-b, 4294967296)
    COMPUTE s1-h2 = FUNCTION MOD(s1-h2 + s1-c, 4294967296)
    COMPUTE s1-h3 = FUNCTION MOD(s1-h3 + s1-d, 4294967296)
    COMPUTE s1-h4 = FUNCTION MOD(s1-h4 + s1-e, 4294967296).

*> round function f and constant kk for round s1-t
s1-fk.
    EVALUATE TRUE
        WHEN s1-t < 20
            MOVE s1-c TO s1-x
            MOVE s1-d TO s1-y
            MOVE 3 TO s1-op
            PERFORM s1-bop
            MOVE s1-b TO s1-x
            MOVE s1-z TO s1-y
            MOVE 1 TO s1-op
            PERFORM s1-bop
            MOVE s1-z TO s1-x
            MOVE s1-d TO s1-y
            MOVE 3 TO s1-op
            PERFORM s1-bop
            MOVE s1-z TO s1-f
            MOVE 1518500249 TO s1-kk
        WHEN s1-t < 40
            PERFORM s1-xor3
            MOVE 1859775393 TO s1-kk
        WHEN s1-t < 60
            MOVE s1-b TO s1-x
            MOVE s1-c TO s1-y
            MOVE 1 TO s1-op
            PERFORM s1-bop
            MOVE s1-z TO s1-f
            MOVE s1-b TO s1-x
            MOVE s1-c TO s1-y
            MOVE 2 TO s1-op
            PERFORM s1-bop
            MOVE s1-z TO s1-x
            MOVE s1-d TO s1-y
            MOVE 1 TO s1-op
            PERFORM s1-bop
            MOVE s1-z TO s1-x
            MOVE s1-f TO s1-y
            MOVE 2 TO s1-op
            PERFORM s1-bop
            MOVE s1-z TO s1-f
            MOVE 2400959708 TO s1-kk
        WHEN OTHER
            PERFORM s1-xor3
            MOVE 3395469782 TO s1-kk
    END-EVALUATE.

*> s1-f = b xor c xor d
s1-xor3.
    MOVE s1-b TO s1-x
    MOVE s1-c TO s1-y
    MOVE 3 TO s1-op
    PERFORM s1-bop
    MOVE s1-z TO s1-x
    MOVE s1-d TO s1-y
    MOVE 3 TO s1-op
    PERFORM s1-bop
    MOVE s1-z TO s1-f.

*> s1-z = s1-x rotated left by s1-n (32-bit)
s1-rotl.
    COMPUTE s1-z = FUNCTION MOD(s1-x * (2 ** s1-n), 4294967296)
        + s1-x / (2 ** (32 - s1-n)).

*> s1-z = s1-x (op s1-op) s1-y, op 1 and, 2 or, 3 xor
s1-bop.
    MOVE s1-x TO s1-v
    PERFORM s1-pack
    MOVE md-tb TO md-ba
    MOVE s1-y TO s1-v
    PERFORM s1-pack
    MOVE md-tb TO md-bb
    EVALUATE s1-op
        WHEN 1 CALL "CBL_AND" USING md-ba md-bb BY VALUE 4
        WHEN 2 CALL "CBL_OR" USING md-ba md-bb BY VALUE 4
        WHEN 3 CALL "CBL_XOR" USING md-ba md-bb BY VALUE 4
    END-EVALUATE
    MOVE 0 TO s1-z
    PERFORM VARYING s1-pk FROM 4 BY -1 UNTIL s1-pk < 1
        COMPUTE s1-z = s1-z * 256 + FUNCTION ORD(md-bb(s1-pk:1)) - 1
    END-PERFORM.

*> little-endian: s1-v -> md-tb (used only for bitwise ops)
s1-pack.
    PERFORM VARYING s1-pk FROM 1 BY 1 UNTIL s1-pk > 4
        COMPUTE j = FUNCTION MOD(s1-v, 256)
        MOVE FUNCTION CHAR(j + 1) TO md-tb(s1-pk:1)
        DIVIDE s1-v BY 256 GIVING s1-v
    END-PERFORM.

*> big-endian: s1-v -> md-tb (digest output)
s1-pack-be.
    PERFORM VARYING s1-pk FROM 4 BY -1 UNTIL s1-pk < 1
        COMPUTE j = FUNCTION MOD(s1-v, 256)
        MOVE FUNCTION CHAR(j + 1) TO md-tb(s1-pk:1)
        DIVIDE s1-v BY 256 GIVING s1-v
    END-PERFORM.

END PROGRAM bi_sha1.
