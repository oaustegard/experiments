>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_md5.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sb==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok BINARY-LONG.
01 i BINARY-LONG.
01 j BINARY-LONG.
01 k BINARY-LONG.
01 l BINARY-LONG.
01 nfull BINARY-LONG.
01 rem BINARY-LONG.
01 nb BINARY-LONG.
01 t BINARY-LONG.
01 blk BINARY-LONG.
01 base BINARY-LONG.
01 rj BINARY-LONG.
01 gi BINARY-LONG.
01 sh BINARY-LONG.
01 raw BINARY-LONG.
01 o BINARY-LONG.
01 b BINARY-LONG.
01 hi BINARY-LONG.
01 lo BINARY-LONG.
01 hexdigits PIC X(16) VALUE "0123456789abcdef".
01 md-src PIC X(64).
01 md-tail PIC X(128).
01 md-dig PIC X(16).
01 md-tb PIC X(4).
01 md-ba PIC X(4).
01 md-bb PIC X(4).
01 md-tabs.
   05 md-m BINARY-DOUBLE UNSIGNED OCCURS 16.
   05 md-kt BINARY-DOUBLE UNSIGNED OCCURS 64.
   05 md-sht BINARY-LONG OCCURS 16.
01 w-a BINARY-DOUBLE UNSIGNED.
01 w-b BINARY-DOUBLE UNSIGNED.
01 w-c BINARY-DOUBLE UNSIGNED.
01 w-d BINARY-DOUBLE UNSIGNED.
01 w-aa BINARY-DOUBLE UNSIGNED.
01 w-bb BINARY-DOUBLE UNSIGNED.
01 w-cc BINARY-DOUBLE UNSIGNED.
01 w-dd BINARY-DOUBLE UNSIGNED.
01 w-f BINARY-DOUBLE UNSIGNED.
01 w-x BINARY-DOUBLE UNSIGNED.
01 w-y BINARY-DOUBLE UNSIGNED.
01 w-z BINARY-DOUBLE UNSIGNED.
01 w-t BINARY-DOUBLE UNSIGNED.
01 w-v BINARY-DOUBLE UNSIGNED.
01 w-op BINARY-LONG.
01 md-pk-k BINARY-LONG.
01 md-pk-j BINARY-LONG.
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
    PERFORM md-init-tabs
    MOVE 1732584193 TO w-a
    MOVE 4023233417 TO w-b
    MOVE 2562383102 TO w-c
    MOVE 271733878 TO w-d
    COMPUTE nfull = l / 64
    PERFORM VARYING blk FROM 0 BY 1 UNTIL blk >= nfull
        COMPUTE base = s-h + blk * 64
        MOVE g-heap(base:64) TO md-src
        PERFORM md-block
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
    COMPUTE w-v = l * 8
    PERFORM VARYING k FROM 0 BY 1 UNTIL k > 7
        COMPUTE j = FUNCTION MOD(w-v, 256)
        MOVE FUNCTION CHAR(j + 1) TO md-tail(t - 7 + k:1)
        DIVIDE w-v BY 256 GIVING w-v
    END-PERFORM
    MOVE md-tail(1:64) TO md-src
    PERFORM md-block
    IF nb = 2
        MOVE md-tail(65:64) TO md-src
        PERFORM md-block
    END-IF
    MOVE w-a TO w-v
    PERFORM md-pack4
    MOVE md-tb TO md-dig(1:4)
    MOVE w-b TO w-v
    PERFORM md-pack4
    MOVE md-tb TO md-dig(5:4)
    MOVE w-c TO w-v
    PERFORM md-pack4
    MOVE md-tb TO md-dig(9:4)
    MOVE w-d TO w-v
    PERFORM md-pack4
    MOVE md-tb TO md-dig(13:4)
    MOVE g-htop TO o
    IF raw = 1
        MOVE md-dig TO g-heap(g-htop:16)
        ADD 16 TO g-htop
        MOVE T-STRING TO R-T
        MOVE o TO R-H
        MOVE 16 TO R-I
    ELSE
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > 16
            COMPUTE b = FUNCTION ORD(md-dig(i:1)) - 1
            DIVIDE b BY 16 GIVING hi REMAINDER lo
            MOVE hexdigits(hi + 1:1) TO g-heap(g-htop:1)
            ADD 1 TO g-htop
            MOVE hexdigits(lo + 1:1) TO g-heap(g-htop:1)
            ADD 1 TO g-htop
        END-PERFORM
        MOVE T-STRING TO R-T
        MOVE o TO R-H
        MOVE 32 TO R-I
    END-IF
    GOBACK.

*> process the 64-byte block md-src into w-a..w-d
md-block.
    PERFORM VARYING j FROM 1 BY 1 UNTIL j > 16
        MOVE 0 TO md-m(j)
        PERFORM VARYING k FROM 4 BY -1 UNTIL k < 1
            COMPUTE md-m(j) = md-m(j) * 256 + FUNCTION ORD(md-src(4 * (j - 1) + k:1)) - 1
        END-PERFORM
    END-PERFORM
    MOVE w-a TO w-aa
    MOVE w-b TO w-bb
    MOVE w-c TO w-cc
    MOVE w-d TO w-dd
    PERFORM VARYING i FROM 0 BY 1 UNTIL i > 63
        COMPUTE rj = i / 16
        PERFORM md-f
        EVALUATE rj
            WHEN 0 COMPUTE gi = i
            WHEN 1 COMPUTE gi = FUNCTION MOD(5 * i + 1, 16)
            WHEN 2 COMPUTE gi = FUNCTION MOD(3 * i + 5, 16)
            WHEN OTHER COMPUTE gi = FUNCTION MOD(7 * i, 16)
        END-EVALUATE
        COMPUTE w-f = FUNCTION MOD(w-f + w-a + md-kt(i + 1) + md-m(gi + 1), 4294967296)
        COMPUTE sh = md-sht(rj * 4 + FUNCTION MOD(i, 4) + 1)
        MOVE w-d TO w-a
        MOVE w-c TO w-d
        MOVE w-b TO w-c
        COMPUTE w-z = w-f / (2 ** (32 - sh))
        COMPUTE w-t = FUNCTION MOD(w-f * (2 ** sh), 4294967296) + w-z
        COMPUTE w-b = FUNCTION MOD(w-b + w-t, 4294967296)
    END-PERFORM
    COMPUTE w-a = FUNCTION MOD(w-a + w-aa, 4294967296)
    COMPUTE w-b = FUNCTION MOD(w-b + w-bb, 4294967296)
    COMPUTE w-c = FUNCTION MOD(w-c + w-cc, 4294967296)
    COMPUTE w-d = FUNCTION MOD(w-d + w-dd, 4294967296).

*> little-endian: w-v -> md-tb
md-pack4.
    PERFORM VARYING md-pk-k FROM 1 BY 1 UNTIL md-pk-k > 4
        COMPUTE md-pk-j = FUNCTION MOD(w-v, 256)
        MOVE FUNCTION CHAR(md-pk-j + 1) TO md-tb(md-pk-k:1)
        DIVIDE w-v BY 256 GIVING w-v
    END-PERFORM.

*> little-endian md-tb -> w-z
md-unpack4.
    MOVE 0 TO w-z
    PERFORM VARYING md-pk-k FROM 4 BY -1 UNTIL md-pk-k < 1
        COMPUTE w-z = w-z * 256 + FUNCTION ORD(md-bb(md-pk-k:1)) - 1
    END-PERFORM.

*> w-z = w-x (op w-op) w-y, op 1 and, 2 or, 3 xor
md-bit-op.
    MOVE w-x TO w-v
    PERFORM md-pack4
    MOVE md-tb TO md-ba
    MOVE w-y TO w-v
    PERFORM md-pack4
    MOVE md-tb TO md-bb
    EVALUATE w-op
        WHEN 1 CALL "CBL_AND" USING md-ba md-bb BY VALUE 4
        WHEN 2 CALL "CBL_OR" USING md-ba md-bb BY VALUE 4
        WHEN 3 CALL "CBL_XOR" USING md-ba md-bb BY VALUE 4
    END-EVALUATE
    PERFORM md-unpack4.

*> w-f = round function of (w-b, w-c, w-d) for round rj
md-f.
    EVALUATE rj
        WHEN 0
            MOVE w-c TO w-x
            MOVE w-d TO w-y
            MOVE 3 TO w-op
            PERFORM md-bit-op
            MOVE w-b TO w-x
            MOVE w-z TO w-y
            MOVE 1 TO w-op
            PERFORM md-bit-op
            MOVE w-z TO w-x
            MOVE w-d TO w-y
            MOVE 3 TO w-op
            PERFORM md-bit-op
            MOVE w-z TO w-f
        WHEN 1
            MOVE w-b TO w-x
            MOVE w-c TO w-y
            MOVE 3 TO w-op
            PERFORM md-bit-op
            MOVE w-d TO w-x
            MOVE w-z TO w-y
            MOVE 1 TO w-op
            PERFORM md-bit-op
            MOVE w-z TO w-x
            MOVE w-c TO w-y
            MOVE 3 TO w-op
            PERFORM md-bit-op
            MOVE w-z TO w-f
        WHEN 2
            MOVE w-b TO w-x
            MOVE w-c TO w-y
            MOVE 3 TO w-op
            PERFORM md-bit-op
            MOVE w-z TO w-x
            MOVE w-d TO w-y
            MOVE 3 TO w-op
            PERFORM md-bit-op
            MOVE w-z TO w-f
        WHEN OTHER
            MOVE w-d TO w-x
            MOVE 4294967295 TO w-y
            MOVE 3 TO w-op
            PERFORM md-bit-op
            MOVE w-b TO w-x
            MOVE w-z TO w-y
            MOVE 2 TO w-op
            PERFORM md-bit-op
            MOVE w-z TO w-x
            MOVE w-c TO w-y
            MOVE 3 TO w-op
            PERFORM md-bit-op
            MOVE w-z TO w-f
    END-EVALUATE.

md-init-tabs.
    MOVE 3614090360 TO md-kt(1)
    MOVE 3905402710 TO md-kt(2)
    MOVE 606105819 TO md-kt(3)
    MOVE 3250441966 TO md-kt(4)
    MOVE 4118548399 TO md-kt(5)
    MOVE 1200080426 TO md-kt(6)
    MOVE 2821735955 TO md-kt(7)
    MOVE 4249261313 TO md-kt(8)
    MOVE 1770035416 TO md-kt(9)
    MOVE 2336552879 TO md-kt(10)
    MOVE 4294925233 TO md-kt(11)
    MOVE 2304563134 TO md-kt(12)
    MOVE 1804603682 TO md-kt(13)
    MOVE 4254626195 TO md-kt(14)
    MOVE 2792965006 TO md-kt(15)
    MOVE 1236535329 TO md-kt(16)
    MOVE 4129170786 TO md-kt(17)
    MOVE 3225465664 TO md-kt(18)
    MOVE 643717713 TO md-kt(19)
    MOVE 3921069994 TO md-kt(20)
    MOVE 3593408605 TO md-kt(21)
    MOVE 38016083 TO md-kt(22)
    MOVE 3634488961 TO md-kt(23)
    MOVE 3889429448 TO md-kt(24)
    MOVE 568446438 TO md-kt(25)
    MOVE 3275163606 TO md-kt(26)
    MOVE 4107603335 TO md-kt(27)
    MOVE 1163531501 TO md-kt(28)
    MOVE 2850285829 TO md-kt(29)
    MOVE 4243563512 TO md-kt(30)
    MOVE 1735328473 TO md-kt(31)
    MOVE 2368359562 TO md-kt(32)
    MOVE 4294588738 TO md-kt(33)
    MOVE 2272392833 TO md-kt(34)
    MOVE 1839030562 TO md-kt(35)
    MOVE 4259657740 TO md-kt(36)
    MOVE 2763975236 TO md-kt(37)
    MOVE 1272893353 TO md-kt(38)
    MOVE 4139469664 TO md-kt(39)
    MOVE 3200236656 TO md-kt(40)
    MOVE 681279174 TO md-kt(41)
    MOVE 3936430074 TO md-kt(42)
    MOVE 3572445317 TO md-kt(43)
    MOVE 76029189 TO md-kt(44)
    MOVE 3654602809 TO md-kt(45)
    MOVE 3873151461 TO md-kt(46)
    MOVE 530742520 TO md-kt(47)
    MOVE 3299628645 TO md-kt(48)
    MOVE 4096336452 TO md-kt(49)
    MOVE 1126891415 TO md-kt(50)
    MOVE 2878612391 TO md-kt(51)
    MOVE 4237533241 TO md-kt(52)
    MOVE 1700485571 TO md-kt(53)
    MOVE 2399980690 TO md-kt(54)
    MOVE 4293915773 TO md-kt(55)
    MOVE 2240044497 TO md-kt(56)
    MOVE 1873313359 TO md-kt(57)
    MOVE 4264355552 TO md-kt(58)
    MOVE 2734768916 TO md-kt(59)
    MOVE 1309151649 TO md-kt(60)
    MOVE 4149444226 TO md-kt(61)
    MOVE 3174756917 TO md-kt(62)
    MOVE 718787259 TO md-kt(63)
    MOVE 3951481745 TO md-kt(64)
    MOVE 7 TO md-sht(1)
    MOVE 12 TO md-sht(2)
    MOVE 17 TO md-sht(3)
    MOVE 22 TO md-sht(4)
    MOVE 5 TO md-sht(5)
    MOVE 9 TO md-sht(6)
    MOVE 14 TO md-sht(7)
    MOVE 20 TO md-sht(8)
    MOVE 4 TO md-sht(9)
    MOVE 11 TO md-sht(10)
    MOVE 16 TO md-sht(11)
    MOVE 23 TO md-sht(12)
    MOVE 6 TO md-sht(13)
    MOVE 10 TO md-sht(14)
    MOVE 15 TO md-sht(15)
    MOVE 21 TO md-sht(16).

END PROGRAM bi_md5.
