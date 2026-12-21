>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_crypt.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sl==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok BINARY-LONG.
01 i BINARY-LONG.
01 j BINARY-LONG.
01 k BINARY-LONG.
01 nb BINARY-LONG.
01 tot BINARY-LONG.
01 blk BINARY-LONG.
01 base BINARY-LONG.
01 rj BINARY-LONG.
01 rr BINARY-LONG.
01 gi BINARY-LONG.
01 sh BINARY-LONG.
01 kl BINARY-LONG.
01 sn BINARY-LONG.
01 ml BINARY-LONG.
01 ol BINARY-LONG.
01 o BINARY-LONG.
01 pr BINARY-LONG.
01 ps BINARY-LONG.
01 cnt BINARY-LONG.
01 ev-a BINARY-LONG.
01 ev-b BINARY-LONG.
01 ev-c BINARY-LONG.
01 ev-w BINARY-LONG.
01 gp1 BINARY-LONG.
01 gp2 BINARY-LONG.
01 gp3 BINARY-LONG.
01 pk-k BINARY-LONG.
01 pk-j BINARY-LONG.
01 cr-key PIC X(1024).
01 cr-salt PIC X(8).
01 cr-msg PIC X(4200).
01 cr-pad PIC X(4224).
01 cr-dig PIC X(16).
01 cr-alt PIC X(16).
01 cr-fin PIC X(16).
01 cr-out PIC X(128).
01 cr-tb PIC X(4).
01 cr-ba PIC X(4).
01 cr-bb PIC X(4).
01 cr-b64 PIC X(64) VALUE "./0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz".
01 cr-tabs.
   05 cr-m BINARY-DOUBLE UNSIGNED OCCURS 16.
   05 cr-kt BINARY-DOUBLE UNSIGNED OCCURS 64.
   05 cr-sht BINARY-LONG OCCURS 16.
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
01 sq-kl BINARY-LONG.
01 sq-sl BINARY-LONG.
01 sq-p0 BINARY-LONG.
01 sq-rspec BINARY-LONG.
01 sq-bad BINARY-LONG.
01 sq-dg BINARY-LONG.
01 sq-rounds BINARY-DOUBLE.
01 sq-rn9 PIC 9(9).
01 sq-rd PIC X(9).
01 sq-rz BINARY-LONG.
01 sq-rr BINARY-LONG.
01 sq-cnt BINARY-LONG.
01 sq-x BINARY-LONG.
01 sq-g1 BINARY-LONG.
01 sq-g2 BINARY-LONG.
01 sq-g3 BINARY-LONG.
01 sq-nc BINARY-LONG.
01 sq-cy BINARY-LONG.
01 sq-ea BINARY-LONG.
01 sq-eb BINARY-LONG.
01 sq-ec BINARY-LONG.
01 sq-w BINARY-LONG.
01 sq-s PIC X(16).
01 sq-sseq PIC X(16).
01 sq-pseq PIC X(1024).
01 sq-b PIC X(32).
01 sq-a PIC X(32).
01 sq-c PIC X(32).
01 sq-dp PIC X(32).
01 sq-ds PIC X(32).
*> SHA-256 core (used by $5$ crypt only)
01 sx-kdata.
   05 FILLER PIC 9(10) VALUE 1116352408.
   05 FILLER PIC 9(10) VALUE 1899447441.
   05 FILLER PIC 9(10) VALUE 3049323471.
   05 FILLER PIC 9(10) VALUE 3921009573.
   05 FILLER PIC 9(10) VALUE 961987163.
   05 FILLER PIC 9(10) VALUE 1508970993.
   05 FILLER PIC 9(10) VALUE 2453635748.
   05 FILLER PIC 9(10) VALUE 2870763221.
   05 FILLER PIC 9(10) VALUE 3624381080.
   05 FILLER PIC 9(10) VALUE 310598401.
   05 FILLER PIC 9(10) VALUE 607225278.
   05 FILLER PIC 9(10) VALUE 1426881987.
   05 FILLER PIC 9(10) VALUE 1925078388.
   05 FILLER PIC 9(10) VALUE 2162078206.
   05 FILLER PIC 9(10) VALUE 2614888103.
   05 FILLER PIC 9(10) VALUE 3248222580.
   05 FILLER PIC 9(10) VALUE 3835390401.
   05 FILLER PIC 9(10) VALUE 4022224774.
   05 FILLER PIC 9(10) VALUE 264347078.
   05 FILLER PIC 9(10) VALUE 604807628.
   05 FILLER PIC 9(10) VALUE 770255983.
   05 FILLER PIC 9(10) VALUE 1249150122.
   05 FILLER PIC 9(10) VALUE 1555081692.
   05 FILLER PIC 9(10) VALUE 1996064986.
   05 FILLER PIC 9(10) VALUE 2554220882.
   05 FILLER PIC 9(10) VALUE 2821834349.
   05 FILLER PIC 9(10) VALUE 2952996808.
   05 FILLER PIC 9(10) VALUE 3210313671.
   05 FILLER PIC 9(10) VALUE 3336571891.
   05 FILLER PIC 9(10) VALUE 3584528711.
   05 FILLER PIC 9(10) VALUE 113926993.
   05 FILLER PIC 9(10) VALUE 338241895.
   05 FILLER PIC 9(10) VALUE 666307205.
   05 FILLER PIC 9(10) VALUE 773529912.
   05 FILLER PIC 9(10) VALUE 1294757372.
   05 FILLER PIC 9(10) VALUE 1396182291.
   05 FILLER PIC 9(10) VALUE 1695183700.
   05 FILLER PIC 9(10) VALUE 1986661051.
   05 FILLER PIC 9(10) VALUE 2177026350.
   05 FILLER PIC 9(10) VALUE 2456956037.
   05 FILLER PIC 9(10) VALUE 2730485921.
   05 FILLER PIC 9(10) VALUE 2820302411.
   05 FILLER PIC 9(10) VALUE 3259730800.
   05 FILLER PIC 9(10) VALUE 3345764771.
   05 FILLER PIC 9(10) VALUE 3516065817.
   05 FILLER PIC 9(10) VALUE 3600352804.
   05 FILLER PIC 9(10) VALUE 4094571909.
   05 FILLER PIC 9(10) VALUE 275423344.
   05 FILLER PIC 9(10) VALUE 430227734.
   05 FILLER PIC 9(10) VALUE 506948616.
   05 FILLER PIC 9(10) VALUE 659060556.
   05 FILLER PIC 9(10) VALUE 883997877.
   05 FILLER PIC 9(10) VALUE 958139571.
   05 FILLER PIC 9(10) VALUE 1322822218.
   05 FILLER PIC 9(10) VALUE 1537002063.
   05 FILLER PIC 9(10) VALUE 1747873779.
   05 FILLER PIC 9(10) VALUE 1955562222.
   05 FILLER PIC 9(10) VALUE 2024104815.
   05 FILLER PIC 9(10) VALUE 2227730452.
   05 FILLER PIC 9(10) VALUE 2361852424.
   05 FILLER PIC 9(10) VALUE 2428436474.
   05 FILLER PIC 9(10) VALUE 2756734187.
   05 FILLER PIC 9(10) VALUE 3204031479.
   05 FILLER PIC 9(10) VALUE 3329325298.
01 sx-kt REDEFINES sx-kdata.
   05 sx-k PIC 9(10) OCCURS 64.
01 sx-h BINARY-DOUBLE UNSIGNED OCCURS 8.
01 sx-v BINARY-DOUBLE UNSIGNED OCCURS 8.
01 sx-w BINARY-DOUBLE UNSIGNED OCCURS 64.
01 sx-pw BINARY-DOUBLE UNSIGNED OCCURS 33.
01 sx-blk PIC X(64).
01 sx-src PIC X(1100).
01 sx-dig PIC X(32).
01 sx-bl BINARY-LONG.
01 sx-tot BINARY-DOUBLE UNSIGNED.
01 sx-bits BINARY-DOUBLE UNSIGNED.
01 sx-c PIC X(1).
01 sx-len BINARY-LONG.
01 sx-ff BINARY-LONG.
01 sx-t BINARY-LONG.
01 sx-i BINARY-LONG.
01 sx-n BINARY-LONG.
01 sx-op BINARY-LONG.
01 sx-x BINARY-DOUBLE UNSIGNED.
01 sx-q BINARY-DOUBLE UNSIGNED.
01 sx-r BINARY-DOUBLE UNSIGNED.
01 sx-z BINARY-DOUBLE UNSIGNED.
01 sx-acc BINARY-DOUBLE UNSIGNED.
01 sx-s0 BINARY-DOUBLE UNSIGNED.
01 sx-s1 BINARY-DOUBLE UNSIGNED.
01 sx-t1 BINARY-DOUBLE UNSIGNED.
01 sx-t2 BINARY-DOUBLE UNSIGNED.
01 sx-mj BINARY-DOUBLE UNSIGNED.
01 sx-m2 BINARY-DOUBLE UNSIGNED.
01 sx-bp BINARY-DOUBLE UNSIGNED.
01 sx-bpx REDEFINES sx-bp PIC X(8).
01 sx-bq BINARY-DOUBLE UNSIGNED.
01 sx-bqx REDEFINES sx-bq PIC X(8).
*> ---- SHA-512 (for $6$) state; constants in copy/sha512k.cpy ----
COPY "sha512k.cpy".
01 sy-k BINARY-DOUBLE UNSIGNED OCCURS 80.
01 sy-h BINARY-DOUBLE UNSIGNED OCCURS 8.
01 sy-v BINARY-DOUBLE UNSIGNED OCCURS 8.
01 sy-w BINARY-DOUBLE UNSIGNED OCCURS 80.
01 sy-pw BINARY-DOUBLE UNSIGNED OCCURS 64.
01 sy-blk PIC X(128).
01 sy-dig PIC X(64).
01 sy-bl BINARY-LONG.
01 sy-tot BINARY-DOUBLE UNSIGNED.
01 sy-bits BINARY-DOUBLE UNSIGNED.
01 sy-c PIC X(1).
01 sy-t BINARY-LONG.
01 sy-i BINARY-LONG.
01 sy-ff BINARY-LONG.
01 sy-n BINARY-LONG.
01 sy-a1 BINARY-LONG.
01 sy-a2 BINARY-LONG.
01 sy-a3 BINARY-LONG.
01 sy-shf BINARY-LONG.
01 sy-op BINARY-LONG.
01 sy-x BINARY-DOUBLE UNSIGNED.
01 sy-q BINARY-DOUBLE UNSIGNED.
01 sy-r BINARY-DOUBLE UNSIGNED.
01 sy-z BINARY-DOUBLE UNSIGNED.
01 sy-acc BINARY-DOUBLE UNSIGNED.
01 sy-s0 BINARY-DOUBLE UNSIGNED.
01 sy-s1 BINARY-DOUBLE UNSIGNED.
01 sy-ch BINARY-DOUBLE UNSIGNED.
01 sy-mj BINARY-DOUBLE UNSIGNED.
01 sy-m2 BINARY-DOUBLE UNSIGNED.
01 sy-t1 BINARY-DOUBLE UNSIGNED.
01 sy-t2 BINARY-DOUBLE UNSIGNED.
01 sy-bp BINARY-DOUBLE UNSIGNED.
01 sy-bpx REDEFINES sy-bp PIC X(8).
01 sy-bq BINARY-DOUBLE UNSIGNED.
01 sy-bqx REDEFINES sy-bq PIC X(8).
01 s6-kh BINARY-LONG.
01 s6-kl BINARY-LONG.
01 s6-b PIC X(64).
01 s6-a PIC X(64).
01 s6-c PIC X(64).
01 s6-dp PIC X(64).
01 s6-ds PIC X(64).
01 s6-src PIC X(64).
01 s6-len BINARY-LONG.
01 s6-cnt BINARY-LONG.
01 s6-rr BINARY-LONG.
01 s6-j BINARY-LONG.
01 s6-m BINARY-LONG.
01 s6-g BINARY-LONG.
01 s6-p1 BINARY-LONG.
01 s6-p2 BINARY-LONG.
01 s6-p3 BINARY-LONG.
01 s6-x BINARY-LONG.
01 s6-cy BINARY-LONG.
01 s6-w BINARY-LONG.
01 s6-rn PIC 9(9).
01 s6-rd REDEFINES s6-rn PIC X(9).
01 s6-rz BINARY-LONG.
01 s6-nc BINARY-LONG.
*> Blowfish state for bcrypt ($2a$/$2b$/$2y$): P-array then S-boxes, one table
COPY "bfinit.cpy".
01 bf-st.
    05 bf-st-w PIC S9(18) COMP-5 OCCURS 1042.
01 bf-xl PIC S9(18) COMP-5.
01 bf-xl-by REDEFINES bf-xl.
    05 bf-xl-b BINARY-CHAR UNSIGNED OCCURS 8.
01 bf-xr PIC S9(18) COMP-5.
01 bf-fv PIC S9(18) COMP-5.
01 bf-ta PIC S9(18) COMP-5.
01 bf-tb PIC S9(18) COMP-5.
01 bf-t PIC S9(18) COMP-5.
01 bf-w PIC S9(18) COMP-5.
01 bf-w2 PIC S9(18) COMP-5.
01 bf-a PIC S9(18) COMP-5.
01 bf-b PIC S9(18) COMP-5.
01 bf-c PIC S9(18) COMP-5.
01 bf-d PIC S9(18) COMP-5.
01 bf-q1 PIC S9(18) COMP-5.
01 bf-q2 PIC S9(18) COMP-5.
01 bf-qq PIC S9(18) COMP-5.
01 bf-rm PIC S9(18) COMP-5.
01 bf-i BINARY-LONG.
01 bf-j BINARY-LONG.
01 bf-q BINARY-LONG.
01 bf-r BINARY-LONG.
01 bf-k PIC S9(18) COMP-5.
01 bf-rounds PIC S9(18) COMP-5.
01 bf-cost BINARY-LONG.
01 bf-buf PIC X(72).
01 bf-bl BINARY-LONG.
01 bf-bp BINARY-LONG.
01 bf-sflag BINARY-LONG.
01 bf-kbuf PIC X(72).
01 bf-kl BINARY-LONG.
01 bf-salt PIC X(16).
01 bf-sb PIC X(22).
01 bf-ct PIC X(24) VALUE "OrpheanBeholderScryDoubt".
01 bf-cd-g.
    05 bf-cd PIC S9(18) COMP-5 OCCURS 6.
01 bf-hb PIC X(24).
01 bf-eb PIC X(24).
01 bf-en BINARY-LONG.
01 bf-eo PIC X(40).
01 bf-eol BINARY-LONG.
01 bf-v BINARY-LONG.
01 bf-c1 BINARY-LONG.
01 bf-c2 BINARY-LONG.
01 bf-c3 BINARY-LONG.
01 bf-p1 BINARY-LONG.
01 bf-dk BINARY-LONG.
01 bf-ch PIC X.
01 bf-cv BINARY-LONG.
01 bf-sx-i BINARY-LONG.
01 bf-b64 PIC X(64) VALUE "./ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789".
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_str" USING BI-CALL two-n sl
    IF sl-i >= 3
        IF g-heap(sl-h:3) = "$1$"
            PERFORM md5-crypt-main
            PERFORM emit
            GOBACK
        END-IF
    END-IF
    IF sl-i >= 3
        IF g-heap(sl-h:3) = "$5$"
            PERFORM sq-crypt-main
            PERFORM emit
            GOBACK
        END-IF
    END-IF
    IF sl-i >= 3
        IF g-heap(sl-h:3) = "$6$"
            PERFORM s6-crypt-main
            PERFORM emit
            GOBACK
        END-IF
    END-IF
    IF sl-i >= 2
        IF g-heap(sl-h:2) = "*0"
            MOVE "*1" TO cr-out(1:2)
            MOVE 2 TO ol
            PERFORM emit
            GOBACK
        END-IF
    END-IF
    IF sl-i >= 4
        IF g-heap(sl-h:2) = "$2"
            IF g-heap(sl-h + 2:1) = "a" OR g-heap(sl-h + 2:1) = "b"
                OR g-heap(sl-h + 2:1) = "y"
                PERFORM bfp-main
                PERFORM emit
                GOBACK
            END-IF
        END-IF
    END-IF
    CALL "unsupported" USING "crypt algorithm\"
    GOBACK.

emit.
    MOVE g-htop TO o
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > ol
        MOVE cr-out(i:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    MOVE ol TO R-I.

md5-crypt-main.
    MOVE s-i TO kl
    IF kl > 1024 MOVE 1024 TO kl END-IF
    IF kl > 0 MOVE g-heap(s-h:kl) TO cr-key(1:kl) END-IF
    MOVE 0 TO sn
    MOVE 4 TO i
    PERFORM UNTIL i > sl-i OR sn >= 8
        IF g-heap(sl-h + i - 1:1) = "$" EXIT PERFORM END-IF
        ADD 1 TO sn
        MOVE g-heap(sl-h + i - 1:1) TO cr-salt(sn:1)
        ADD 1 TO i
    END-PERFORM
    PERFORM init-tabs
    *> alt = md5(key salt key)
    MOVE 0 TO ml
    PERFORM add-key
    PERFORM add-salt
    PERFORM add-key
    PERFORM md5-run
    MOVE cr-dig TO cr-alt
    *> ctx = key "$1$" salt, alt bytes, then the bit loop
    MOVE 0 TO ml
    PERFORM add-key
    MOVE "$1$" TO cr-msg(ml + 1:3)
    ADD 3 TO ml
    PERFORM add-salt
    MOVE kl TO pr
    PERFORM UNTIL pr <= 0
        IF pr > 16 MOVE 16 TO k ELSE MOVE pr TO k END-IF
        MOVE cr-alt(1:k) TO cr-msg(ml + 1:k)
        ADD k TO ml
        SUBTRACT k FROM pr
    END-PERFORM
    MOVE kl TO j
    PERFORM UNTIL j <= 0
        IF FUNCTION MOD(j, 2) = 1
            MOVE FUNCTION CHAR(1) TO cr-msg(ml + 1:1)
        ELSE
            IF kl > 0
                MOVE cr-key(1:1) TO cr-msg(ml + 1:1)
            ELSE
                MOVE FUNCTION CHAR(1) TO cr-msg(ml + 1:1)
            END-IF
        END-IF
        ADD 1 TO ml
        DIVIDE j BY 2 GIVING j
    END-PERFORM
    PERFORM md5-run
    MOVE cr-dig TO cr-fin
    *> 1000 rounds
    PERFORM VARYING rr FROM 0 BY 1 UNTIL rr >= 1000
        MOVE 0 TO ml
        IF FUNCTION MOD(rr, 2) = 1
            PERFORM add-key
        ELSE
            PERFORM add-fin
        END-IF
        IF FUNCTION MOD(rr, 3) NOT = 0
            PERFORM add-salt
        END-IF
        IF FUNCTION MOD(rr, 7) NOT = 0
            PERFORM add-key
        END-IF
        IF FUNCTION MOD(rr, 2) = 1
            PERFORM add-fin
        ELSE
            PERFORM add-key
        END-IF
        PERFORM md5-run
        MOVE cr-dig TO cr-fin
    END-PERFORM
    *> output: "$1$" salt "$" then 22 base64 characters
    MOVE "$1$" TO cr-out(1:3)
    IF sn > 0 MOVE cr-salt(1:sn) TO cr-out(4:sn) END-IF
    COMPUTE ps = sn + 4
    MOVE "$" TO cr-out(ps:1)
    ADD 1 TO ps
    COMPUTE ol = ps + 21
    MOVE 1 TO gp1
    MOVE 7 TO gp2
    MOVE 13 TO gp3
    PERFORM enc-grp-fin
    MOVE 2 TO gp1
    MOVE 8 TO gp2
    MOVE 14 TO gp3
    PERFORM enc-grp-fin
    MOVE 3 TO gp1
    MOVE 9 TO gp2
    MOVE 15 TO gp3
    PERFORM enc-grp-fin
    MOVE 4 TO gp1
    MOVE 10 TO gp2
    MOVE 16 TO gp3
    PERFORM enc-grp-fin
    MOVE 5 TO gp1
    MOVE 11 TO gp2
    MOVE 6 TO gp3
    PERFORM enc-grp-fin
    MOVE 0 TO gp1
    MOVE 0 TO gp2
    MOVE 12 TO gp3
    MOVE 2 TO cnt
    PERFORM enc-grp-fin.

enc-grp-fin.
    IF gp1 = 0 MOVE 0 TO ev-a ELSE COMPUTE ev-a = FUNCTION ORD(cr-fin(gp1:1)) - 1 END-IF
    IF gp2 = 0 MOVE 0 TO ev-b ELSE COMPUTE ev-b = FUNCTION ORD(cr-fin(gp2:1)) - 1 END-IF
    COMPUTE ev-c = FUNCTION ORD(cr-fin(gp3:1)) - 1
    IF gp1 = 0 AND gp2 = 0
        MOVE 2 TO cnt
    ELSE
        MOVE 4 TO cnt
    END-IF
    COMPUTE ev-w = ev-a * 65536 + ev-b * 256 + ev-c
    PERFORM VARYING pk-k FROM 0 BY 1 UNTIL pk-k >= cnt
        COMPUTE pk-j = FUNCTION MOD(ev-w, 64)
        MOVE cr-b64(pk-j + 1:1) TO cr-out(ps + pk-k:1)
        DIVIDE ev-w BY 64 GIVING ev-w
    END-PERFORM
    ADD cnt TO ps.

add-key.
    IF kl > 0
        MOVE cr-key(1:kl) TO cr-msg(ml + 1:kl)
        ADD kl TO ml
    END-IF.

add-salt.
    IF sn > 0
        MOVE cr-salt(1:sn) TO cr-msg(ml + 1:sn)
        ADD sn TO ml
    END-IF.

add-fin.
    MOVE cr-fin TO cr-msg(ml + 1:16)
    ADD 16 TO ml.

*> MD5 of cr-msg(1:ml), digest in cr-dig
md5-run.
    COMPUTE nb = (ml + 8) / 64 + 1
    COMPUTE tot = nb * 64
    MOVE LOW-VALUES TO cr-pad(1:tot)
    IF ml > 0 MOVE cr-msg(1:ml) TO cr-pad(1:ml) END-IF
    MOVE FUNCTION CHAR(129) TO cr-pad(ml + 1:1)
    COMPUTE w-v = ml * 8
    PERFORM VARYING k FROM 0 BY 1 UNTIL k > 3
        COMPUTE j = FUNCTION MOD(w-v, 256)
        MOVE FUNCTION CHAR(j + 1) TO cr-pad(tot - 7 + k:1)
        DIVIDE w-v BY 256 GIVING w-v
    END-PERFORM
    MOVE 1732584193 TO w-a
    MOVE 4023233417 TO w-b
    MOVE 2562383102 TO w-c
    MOVE 271733878 TO w-d
    PERFORM VARYING blk FROM 0 BY 1 UNTIL blk >= nb
        COMPUTE base = blk * 64
        PERFORM VARYING j FROM 1 BY 1 UNTIL j > 16
            MOVE 0 TO cr-m(j)
            PERFORM VARYING k FROM 4 BY -1 UNTIL k < 1
                COMPUTE cr-m(j) = cr-m(j) * 256 + FUNCTION ORD(cr-pad(base + 4 * (j - 1) + k:1)) - 1
            END-PERFORM
        END-PERFORM
        MOVE w-a TO w-aa
        MOVE w-b TO w-bb
        MOVE w-c TO w-cc
        MOVE w-d TO w-dd
        PERFORM VARYING i FROM 0 BY 1 UNTIL i > 63
            COMPUTE rj = i / 16
            PERFORM md5-f
            EVALUATE rj
                WHEN 0 COMPUTE gi = i
                WHEN 1 COMPUTE gi = FUNCTION MOD(5 * i + 1, 16)
                WHEN 2 COMPUTE gi = FUNCTION MOD(3 * i + 5, 16)
                WHEN OTHER COMPUTE gi = FUNCTION MOD(7 * i, 16)
            END-EVALUATE
            COMPUTE w-f = FUNCTION MOD(w-f + w-a + cr-kt(i + 1) + cr-m(gi + 1), 4294967296)
            COMPUTE sh = cr-sht(rj * 4 + FUNCTION MOD(i, 4) + 1)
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
        COMPUTE w-d = FUNCTION MOD(w-d + w-dd, 4294967296)
    END-PERFORM
    MOVE w-a TO w-v
    PERFORM pack4
    MOVE cr-tb TO cr-dig(1:4)
    MOVE w-b TO w-v
    PERFORM pack4
    MOVE cr-tb TO cr-dig(5:4)
    MOVE w-c TO w-v
    PERFORM pack4
    MOVE cr-tb TO cr-dig(9:4)
    MOVE w-d TO w-v
    PERFORM pack4
    MOVE cr-tb TO cr-dig(13:4).

*> little-endian: w-v -> cr-tb
pack4.
    PERFORM VARYING pk-k FROM 1 BY 1 UNTIL pk-k > 4
        COMPUTE pk-j = FUNCTION MOD(w-v, 256)
        MOVE FUNCTION CHAR(pk-j + 1) TO cr-tb(pk-k:1)
        DIVIDE w-v BY 256 GIVING w-v
    END-PERFORM.

*> cr-tb (little-endian) -> w-z
unpack4.
    MOVE 0 TO w-z
    PERFORM VARYING pk-k FROM 4 BY -1 UNTIL pk-k < 1
        COMPUTE w-z = w-z * 256 + FUNCTION ORD(cr-bb(pk-k:1)) - 1
    END-PERFORM.

*> w-z = w-x (op w-op) w-y, op 1 and, 2 or, 3 xor
bit-op.
    MOVE w-x TO w-v
    PERFORM pack4
    MOVE cr-tb TO cr-ba
    MOVE w-y TO w-v
    PERFORM pack4
    MOVE cr-tb TO cr-bb
    EVALUATE w-op
        WHEN 1 CALL "CBL_AND" USING cr-ba cr-bb BY VALUE 4
        WHEN 2 CALL "CBL_OR" USING cr-ba cr-bb BY VALUE 4
        WHEN 3 CALL "CBL_XOR" USING cr-ba cr-bb BY VALUE 4
    END-EVALUATE
    PERFORM unpack4.

*> w-f = round function of (w-b, w-c, w-d) for round rj
md5-f.
    EVALUATE rj
        WHEN 0
            MOVE w-c TO w-x
            MOVE w-d TO w-y
            MOVE 3 TO w-op
            PERFORM bit-op
            MOVE w-b TO w-x
            MOVE w-z TO w-y
            MOVE 1 TO w-op
            PERFORM bit-op
            MOVE w-z TO w-x
            MOVE w-d TO w-y
            MOVE 3 TO w-op
            PERFORM bit-op
            MOVE w-z TO w-f
        WHEN 1
            MOVE w-b TO w-x
            MOVE w-c TO w-y
            MOVE 3 TO w-op
            PERFORM bit-op
            MOVE w-d TO w-x
            MOVE w-z TO w-y
            MOVE 1 TO w-op
            PERFORM bit-op
            MOVE w-z TO w-x
            MOVE w-c TO w-y
            MOVE 3 TO w-op
            PERFORM bit-op
            MOVE w-z TO w-f
        WHEN 2
            MOVE w-b TO w-x
            MOVE w-c TO w-y
            MOVE 3 TO w-op
            PERFORM bit-op
            MOVE w-z TO w-x
            MOVE w-d TO w-y
            MOVE 3 TO w-op
            PERFORM bit-op
            MOVE w-z TO w-f
        WHEN OTHER
            MOVE w-d TO w-x
            MOVE 4294967295 TO w-y
            MOVE 3 TO w-op
            PERFORM bit-op
            MOVE w-b TO w-x
            MOVE w-z TO w-y
            MOVE 2 TO w-op
            PERFORM bit-op
            MOVE w-z TO w-x
            MOVE w-c TO w-y
            MOVE 3 TO w-op
            PERFORM bit-op
            MOVE w-z TO w-f
    END-EVALUATE.

init-tabs.
    MOVE 3614090360 TO cr-kt(1)
    MOVE 3905402710 TO cr-kt(2)
    MOVE 606105819 TO cr-kt(3)
    MOVE 3250441966 TO cr-kt(4)
    MOVE 4118548399 TO cr-kt(5)
    MOVE 1200080426 TO cr-kt(6)
    MOVE 2821735955 TO cr-kt(7)
    MOVE 4249261313 TO cr-kt(8)
    MOVE 1770035416 TO cr-kt(9)
    MOVE 2336552879 TO cr-kt(10)
    MOVE 4294925233 TO cr-kt(11)
    MOVE 2304563134 TO cr-kt(12)
    MOVE 1804603682 TO cr-kt(13)
    MOVE 4254626195 TO cr-kt(14)
    MOVE 2792965006 TO cr-kt(15)
    MOVE 1236535329 TO cr-kt(16)
    MOVE 4129170786 TO cr-kt(17)
    MOVE 3225465664 TO cr-kt(18)
    MOVE 643717713 TO cr-kt(19)
    MOVE 3921069994 TO cr-kt(20)
    MOVE 3593408605 TO cr-kt(21)
    MOVE 38016083 TO cr-kt(22)
    MOVE 3634488961 TO cr-kt(23)
    MOVE 3889429448 TO cr-kt(24)
    MOVE 568446438 TO cr-kt(25)
    MOVE 3275163606 TO cr-kt(26)
    MOVE 4107603335 TO cr-kt(27)
    MOVE 1163531501 TO cr-kt(28)
    MOVE 2850285829 TO cr-kt(29)
    MOVE 4243563512 TO cr-kt(30)
    MOVE 1735328473 TO cr-kt(31)
    MOVE 2368359562 TO cr-kt(32)
    MOVE 4294588738 TO cr-kt(33)
    MOVE 2272392833 TO cr-kt(34)
    MOVE 1839030562 TO cr-kt(35)
    MOVE 4259657740 TO cr-kt(36)
    MOVE 2763975236 TO cr-kt(37)
    MOVE 1272893353 TO cr-kt(38)
    MOVE 4139469664 TO cr-kt(39)
    MOVE 3200236656 TO cr-kt(40)
    MOVE 681279174 TO cr-kt(41)
    MOVE 3936430074 TO cr-kt(42)
    MOVE 3572445317 TO cr-kt(43)
    MOVE 76029189 TO cr-kt(44)
    MOVE 3654602809 TO cr-kt(45)
    MOVE 3873151461 TO cr-kt(46)
    MOVE 530742520 TO cr-kt(47)
    MOVE 3299628645 TO cr-kt(48)
    MOVE 4096336452 TO cr-kt(49)
    MOVE 1126891415 TO cr-kt(50)
    MOVE 2878612391 TO cr-kt(51)
    MOVE 4237533241 TO cr-kt(52)
    MOVE 1700485571 TO cr-kt(53)
    MOVE 2399980690 TO cr-kt(54)
    MOVE 4293915773 TO cr-kt(55)
    MOVE 2240044497 TO cr-kt(56)
    MOVE 1873313359 TO cr-kt(57)
    MOVE 4264355552 TO cr-kt(58)
    MOVE 2734768916 TO cr-kt(59)
    MOVE 1309151649 TO cr-kt(60)
    MOVE 4149444226 TO cr-kt(61)
    MOVE 3174756917 TO cr-kt(62)
    MOVE 718787259 TO cr-kt(63)
    MOVE 3951481745 TO cr-kt(64)
    MOVE 7 TO cr-sht(1)
    MOVE 12 TO cr-sht(2)
    MOVE 17 TO cr-sht(3)
    MOVE 22 TO cr-sht(4)
    MOVE 5 TO cr-sht(5)
    MOVE 9 TO cr-sht(6)
    MOVE 14 TO cr-sht(7)
    MOVE 20 TO cr-sht(8)
    MOVE 4 TO cr-sht(9)
    MOVE 11 TO cr-sht(10)
    MOVE 16 TO cr-sht(11)
    MOVE 23 TO cr-sht(12)
    MOVE 6 TO cr-sht(13)
    MOVE 10 TO cr-sht(14)
    MOVE 15 TO cr-sht(15)
    MOVE 21 TO cr-sht(16).


*> ---- $5$ (SHA-256 crypt) ----
sq-crypt-main.
    MOVE s-i TO sq-kl
    IF sq-kl > 1024 MOVE 1024 TO sq-kl END-IF
    IF sq-kl > 0 MOVE g-heap(s-h:sq-kl) TO cr-key(1:sq-kl) END-IF
    PERFORM sq-parse
    IF sq-bad = 1
        MOVE "*0" TO cr-out(1:2)
        MOVE 2 TO ol
    ELSE
        PERFORM sq-derive
        PERFORM sq-encode
    END-IF.

*> rounds=N$ and the salt (at most 16 bytes, up to the next $)
sq-parse.
    MOVE 4 TO sq-p0
    MOVE 0 TO sq-rspec
    MOVE 0 TO sq-bad
    MOVE 5000 TO sq-rounds
    IF sl-i >= 11 AND g-heap(sl-h + 3:7) = "rounds="
        MOVE 1 TO sq-rspec
        MOVE 0 TO sq-rounds
        MOVE 11 TO sq-p0
        MOVE 1 TO sq-dg
        PERFORM UNTIL sq-dg = 0
            IF sq-p0 > sl-i
                MOVE 0 TO sq-dg
            ELSE
                IF g-heap(sl-h + sq-p0 - 1:1) >= "0"
                   AND g-heap(sl-h + sq-p0 - 1:1) <= "9"
                   AND sq-rounds < 100000000
                    COMPUTE sq-rounds = sq-rounds * 10
                        + FUNCTION ORD(g-heap(sl-h + sq-p0 - 1:1)) - 49
                    ADD 1 TO sq-p0
                ELSE
                    MOVE 0 TO sq-dg
                END-IF
            END-IF
        END-PERFORM
        IF sq-p0 > sl-i
            MOVE 1 TO sq-bad
        ELSE
            IF g-heap(sl-h + sq-p0 - 1:1) = "$"
                ADD 1 TO sq-p0
            ELSE
                MOVE 1 TO sq-bad
            END-IF
        END-IF
        IF sq-rounds > 999999999 MOVE 1 TO sq-bad END-IF
        IF sq-rounds < 1000 MOVE 1000 TO sq-rounds END-IF
    END-IF
    MOVE 0 TO sq-sl
    MOVE 1 TO sq-dg
    PERFORM UNTIL sq-dg = 0
        IF sq-p0 > sl-i
            MOVE 0 TO sq-dg
        ELSE
            IF g-heap(sl-h + sq-p0 - 1:1) = "$" OR sq-sl >= 16
                MOVE 0 TO sq-dg
            ELSE
                ADD 1 TO sq-sl
                MOVE g-heap(sl-h + sq-p0 - 1:1) TO sq-s(sq-sl:1)
                ADD 1 TO sq-p0
            END-IF
        END-IF
    END-PERFORM.

*> B, A, DP/P-seq, DS/S-seq, then the rounds; result in sq-c
sq-derive.
    PERFORM sx-pw-init
    PERFORM sx-init
    PERFORM sq-feed-key
    PERFORM sq-feed-salt
    PERFORM sq-feed-key
    PERFORM sx-final
    PERFORM sx-digest
    MOVE sx-dig TO sq-b
    *> A
    PERFORM sx-init
    PERFORM sq-feed-key
    PERFORM sq-feed-salt
    MOVE sq-kl TO sq-cnt
    PERFORM UNTIL sq-cnt <= 32
        MOVE sq-b TO sx-src
        MOVE 32 TO sx-len
        PERFORM sx-fs
        SUBTRACT 32 FROM sq-cnt
    END-PERFORM
    IF sq-cnt > 0
        MOVE sq-b TO sx-src
        MOVE sq-cnt TO sx-len
        PERFORM sx-fs
    END-IF
    MOVE sq-kl TO sq-cnt
    PERFORM UNTIL sq-cnt = 0
        IF FUNCTION MOD(sq-cnt, 2) = 1
            MOVE sq-b TO sx-src
            MOVE 32 TO sx-len
            PERFORM sx-fs
        ELSE
            PERFORM sq-feed-key
        END-IF
        DIVIDE sq-cnt BY 2 GIVING sq-cnt
    END-PERFORM
    PERFORM sx-final
    PERFORM sx-digest
    MOVE sx-dig TO sq-a
    *> P-seq from DP = sha(P x kl)
    PERFORM sx-init
    PERFORM VARYING sq-x FROM 1 BY 1 UNTIL sq-x > sq-kl
        PERFORM sq-feed-key
    END-PERFORM
    PERFORM sx-final
    PERFORM sx-digest
    MOVE sx-dig TO sq-dp
    PERFORM VARYING sq-x FROM 1 BY 1 UNTIL sq-x > sq-kl
        MOVE sq-dp(FUNCTION MOD(sq-x - 1, 32) + 1:1) TO sq-pseq(sq-x:1)
    END-PERFORM
    *> S-seq from DS = sha(S x (16 + A[0]))
    PERFORM sx-init
    COMPUTE sq-cnt = 16 + FUNCTION ORD(sq-a(1:1)) - 1
    PERFORM VARYING sq-x FROM 1 BY 1 UNTIL sq-x > sq-cnt
        PERFORM sq-feed-salt
    END-PERFORM
    PERFORM sx-final
    PERFORM sx-digest
    MOVE sx-dig TO sq-ds
    PERFORM VARYING sq-x FROM 1 BY 1 UNTIL sq-x > sq-sl
        MOVE sq-ds(FUNCTION MOD(sq-x - 1, 32) + 1:1) TO sq-sseq(sq-x:1)
    END-PERFORM
    *> rounds
    MOVE sq-a TO sq-c
    PERFORM VARYING sq-rr FROM 0 BY 1 UNTIL sq-rr >= sq-rounds
        PERFORM sx-init
        IF FUNCTION MOD(sq-rr, 2) = 1
            PERFORM sq-feed-pseq
        ELSE
            PERFORM sq-feed-c
        END-IF
        IF FUNCTION MOD(sq-rr, 3) NOT = 0
            PERFORM sq-feed-sseq
        END-IF
        IF FUNCTION MOD(sq-rr, 7) NOT = 0
            PERFORM sq-feed-pseq
        END-IF
        IF FUNCTION MOD(sq-rr, 2) = 1
            PERFORM sq-feed-c
        ELSE
            PERFORM sq-feed-pseq
        END-IF
        PERFORM sx-final
        PERFORM sx-digest
        MOVE sx-dig TO sq-c
    END-PERFORM.

sq-feed-key.
    MOVE cr-key TO sx-src
    MOVE sq-kl TO sx-len
    PERFORM sx-fs.
sq-feed-salt.
    MOVE sq-s TO sx-src
    MOVE sq-sl TO sx-len
    PERFORM sx-fs.
sq-feed-sseq.
    MOVE sq-sseq TO sx-src
    MOVE sq-sl TO sx-len
    PERFORM sx-fs.
sq-feed-pseq.
    MOVE sq-pseq TO sx-src
    MOVE sq-kl TO sx-len
    PERFORM sx-fs.
sq-feed-c.
    MOVE sq-c TO sx-src
    MOVE 32 TO sx-len
    PERFORM sx-fs.

*> output: $5$ [rounds=N$] salt $ then 43 base64 characters
sq-encode.
    MOVE "$5$" TO cr-out(1:3)
    MOVE 3 TO ol
    IF sq-rspec = 1
        MOVE "rounds=" TO cr-out(ol + 1:7)
        ADD 7 TO ol
        MOVE sq-rounds TO sq-rn9
        MOVE sq-rn9 TO sq-rd
        MOVE 1 TO sq-rz
        PERFORM UNTIL sq-rz >= 9 OR sq-rd(sq-rz:1) NOT = "0"
            ADD 1 TO sq-rz
        END-PERFORM
        COMPUTE sq-nc = 10 - sq-rz
        MOVE sq-rd(sq-rz:sq-nc) TO cr-out(ol + 1:sq-nc)
        ADD sq-nc TO ol
        MOVE "$" TO cr-out(ol + 1:1)
        ADD 1 TO ol
    END-IF
    IF sq-sl > 0
        MOVE sq-s(1:sq-sl) TO cr-out(ol + 1:sq-sl)
        ADD sq-sl TO ol
    END-IF
    MOVE "$" TO cr-out(ol + 1:1)
    ADD 1 TO ol
    MOVE 1 TO sq-g1
    MOVE 11 TO sq-g2
    MOVE 21 TO sq-g3
    MOVE 4 TO sq-nc
    PERFORM sq-b64
    MOVE 22 TO sq-g1
    MOVE 2 TO sq-g2
    MOVE 12 TO sq-g3
    MOVE 4 TO sq-nc
    PERFORM sq-b64
    MOVE 13 TO sq-g1
    MOVE 23 TO sq-g2
    MOVE 3 TO sq-g3
    MOVE 4 TO sq-nc
    PERFORM sq-b64
    MOVE 4 TO sq-g1
    MOVE 14 TO sq-g2
    MOVE 24 TO sq-g3
    MOVE 4 TO sq-nc
    PERFORM sq-b64
    MOVE 25 TO sq-g1
    MOVE 5 TO sq-g2
    MOVE 15 TO sq-g3
    MOVE 4 TO sq-nc
    PERFORM sq-b64
    MOVE 16 TO sq-g1
    MOVE 26 TO sq-g2
    MOVE 6 TO sq-g3
    MOVE 4 TO sq-nc
    PERFORM sq-b64
    MOVE 7 TO sq-g1
    MOVE 17 TO sq-g2
    MOVE 27 TO sq-g3
    MOVE 4 TO sq-nc
    PERFORM sq-b64
    MOVE 28 TO sq-g1
    MOVE 8 TO sq-g2
    MOVE 18 TO sq-g3
    MOVE 4 TO sq-nc
    PERFORM sq-b64
    MOVE 19 TO sq-g1
    MOVE 29 TO sq-g2
    MOVE 9 TO sq-g3
    MOVE 4 TO sq-nc
    PERFORM sq-b64
    MOVE 10 TO sq-g1
    MOVE 20 TO sq-g2
    MOVE 30 TO sq-g3
    MOVE 4 TO sq-nc
    PERFORM sq-b64
    MOVE 0 TO sq-g1
    MOVE 32 TO sq-g2
    MOVE 31 TO sq-g3
    MOVE 3 TO sq-nc
    PERFORM sq-b64.

*> one group: bytes g1 g2 g3 of sq-c (0 = zero byte), sq-nc characters
sq-b64.
    IF sq-g1 = 0
        MOVE 0 TO sq-ea
    ELSE
        COMPUTE sq-ea = FUNCTION ORD(sq-c(sq-g1:1)) - 1
    END-IF
    IF sq-g2 = 0
        MOVE 0 TO sq-eb
    ELSE
        COMPUTE sq-eb = FUNCTION ORD(sq-c(sq-g2:1)) - 1
    END-IF
    COMPUTE sq-ec = FUNCTION ORD(sq-c(sq-g3:1)) - 1
    COMPUTE sq-w = sq-ea * 65536 + sq-eb * 256 + sq-ec
    PERFORM VARYING sq-x FROM 0 BY 1 UNTIL sq-x >= sq-nc
        COMPUTE sq-cy = FUNCTION MOD(sq-w, 64)
        MOVE cr-b64(sq-cy + 1:1) TO cr-out(ol + sq-x + 1:1)
        DIVIDE sq-w BY 64 GIVING sq-w
    END-PERFORM
    ADD sq-nc TO ol.

*> ---- SHA-256 core: streaming, sx-put feeds one byte ----
sx-pw-init.
    MOVE 1 TO sx-pw(1)
    PERFORM VARYING sx-ff FROM 2 BY 1 UNTIL sx-ff > 33
        COMPUTE sx-pw(sx-ff) = sx-pw(sx-ff - 1) * 2
    END-PERFORM.

sx-init.
    MOVE 1779033703 TO sx-h(1)
    MOVE 3144134277 TO sx-h(2)
    MOVE 1013904242 TO sx-h(3)
    MOVE 2773480762 TO sx-h(4)
    MOVE 1359893119 TO sx-h(5)
    MOVE 2600822924 TO sx-h(6)
    MOVE 528734635 TO sx-h(7)
    MOVE 1541459225 TO sx-h(8)
    MOVE 0 TO sx-bl
    MOVE 0 TO sx-tot.

*> feed the sx-len bytes of sx-src
sx-fs.
    PERFORM VARYING sx-ff FROM 1 BY 1 UNTIL sx-ff > sx-len
        MOVE sx-src(sx-ff:1) TO sx-c
        PERFORM sx-put
    END-PERFORM.

sx-put.
    ADD 1 TO sx-bl
    MOVE sx-c TO sx-blk(sx-bl:1)
    ADD 1 TO sx-tot
    IF sx-bl = 64
        PERFORM sx-compress
        MOVE 0 TO sx-bl
    END-IF.

sx-final.
    COMPUTE sx-bits = sx-tot * 8
    MOVE FUNCTION CHAR(129) TO sx-c
    PERFORM sx-put
    PERFORM UNTIL sx-bl = 56
        MOVE FUNCTION CHAR(1) TO sx-c
        PERFORM sx-put
    END-PERFORM
    PERFORM 4 TIMES
        MOVE FUNCTION CHAR(1) TO sx-c
        PERFORM sx-put
    END-PERFORM
    PERFORM VARYING sx-ff FROM 1 BY 1 UNTIL sx-ff > 4
        COMPUTE sx-n = (4 - sx-ff) * 8
        DIVIDE sx-bits BY sx-pw(sx-n + 1) GIVING sx-q
        COMPUTE sx-r = FUNCTION MOD(sx-q, 256)
        MOVE FUNCTION CHAR(sx-r + 1) TO sx-c
        PERFORM sx-put
    END-PERFORM.

sx-digest.
    PERFORM VARYING sx-t FROM 1 BY 1 UNTIL sx-t > 8
        MOVE sx-h(sx-t) TO sx-x
        PERFORM VARYING sx-i FROM 4 BY -1 UNTIL sx-i < 1
            COMPUTE sx-r = FUNCTION MOD(sx-x, 256)
            DIVIDE sx-x BY 256 GIVING sx-x
            MOVE FUNCTION CHAR(sx-r + 1) TO sx-dig((sx-t - 1) * 4 + sx-i:1)
        END-PERFORM
    END-PERFORM.

sx-compress.
    PERFORM VARYING sx-t FROM 1 BY 1 UNTIL sx-t > 16
        MOVE 0 TO sx-w(sx-t)
        PERFORM VARYING sx-i FROM 1 BY 1 UNTIL sx-i > 4
            COMPUTE sx-w(sx-t) = sx-w(sx-t) * 256
                + FUNCTION ORD(sx-blk(4 * (sx-t - 1) + sx-i:1)) - 1
        END-PERFORM
    END-PERFORM
    PERFORM VARYING sx-t FROM 17 BY 1 UNTIL sx-t > 64
        PERFORM sx-sched
    END-PERFORM
    PERFORM VARYING sx-i FROM 1 BY 1 UNTIL sx-i > 8
        MOVE sx-h(sx-i) TO sx-v(sx-i)
    END-PERFORM
    PERFORM VARYING sx-t FROM 1 BY 1 UNTIL sx-t > 64
        PERFORM sx-round
    END-PERFORM
    PERFORM VARYING sx-i FROM 1 BY 1 UNTIL sx-i > 8
        COMPUTE sx-h(sx-i) = FUNCTION MOD(sx-h(sx-i) + sx-v(sx-i), 4294967296)
    END-PERFORM.

sx-sched.
    MOVE sx-w(sx-t - 15) TO sx-x
    MOVE 7 TO sx-n
    PERFORM sx-rot-set
    MOVE 18 TO sx-n
    PERFORM sx-rot-xor
    MOVE 3 TO sx-n
    PERFORM sx-shr-xor
    MOVE sx-acc TO sx-s0
    MOVE sx-w(sx-t - 2) TO sx-x
    MOVE 17 TO sx-n
    PERFORM sx-rot-set
    MOVE 19 TO sx-n
    PERFORM sx-rot-xor
    MOVE 10 TO sx-n
    PERFORM sx-shr-xor
    COMPUTE sx-w(sx-t) = FUNCTION MOD(sx-acc + sx-s0
        + sx-w(sx-t - 7) + sx-w(sx-t - 16), 4294967296).

sx-round.
    MOVE sx-v(5) TO sx-x
    MOVE 6 TO sx-n
    PERFORM sx-rot-set
    MOVE 11 TO sx-n
    PERFORM sx-rot-xor
    MOVE 25 TO sx-n
    PERFORM sx-rot-xor
    MOVE sx-acc TO sx-s1
    *> ch = g xor (e and (f xor g))
    MOVE sx-v(6) TO sx-bp
    MOVE sx-v(7) TO sx-bq
    MOVE 3 TO sx-op
    PERFORM sx-bop
    MOVE sx-v(5) TO sx-bp
    MOVE 1 TO sx-op
    PERFORM sx-bop
    MOVE sx-v(7) TO sx-bp
    MOVE 3 TO sx-op
    PERFORM sx-bop
    COMPUTE sx-t1 = FUNCTION MOD(sx-v(8) + sx-s1 + sx-bq
        + sx-k(sx-t) + sx-w(sx-t), 4294967296)
    MOVE sx-v(1) TO sx-x
    MOVE 2 TO sx-n
    PERFORM sx-rot-set
    MOVE 13 TO sx-n
    PERFORM sx-rot-xor
    MOVE 22 TO sx-n
    PERFORM sx-rot-xor
    MOVE sx-acc TO sx-s0
    PERFORM sx-maj
    COMPUTE sx-t2 = FUNCTION MOD(sx-s0 + sx-mj, 4294967296)
    MOVE sx-v(7) TO sx-v(8)
    MOVE sx-v(6) TO sx-v(7)
    MOVE sx-v(5) TO sx-v(6)
    COMPUTE sx-v(5) = FUNCTION MOD(sx-v(4) + sx-t1, 4294967296)
    MOVE sx-v(3) TO sx-v(4)
    MOVE sx-v(2) TO sx-v(3)
    MOVE sx-v(1) TO sx-v(2)
    COMPUTE sx-v(1) = FUNCTION MOD(sx-t1 + sx-t2, 4294967296).

*> sx-mj = majority(a, b, c) = (a and b) or (c and (a xor b))
sx-maj.
    MOVE sx-v(1) TO sx-bp
    MOVE sx-v(2) TO sx-bq
    MOVE 3 TO sx-op
    PERFORM sx-bop
    MOVE sx-v(3) TO sx-bp
    MOVE 1 TO sx-op
    PERFORM sx-bop
    MOVE sx-bq TO sx-m2
    MOVE sx-v(1) TO sx-bp
    MOVE sx-v(2) TO sx-bq
    MOVE 1 TO sx-op
    PERFORM sx-bop
    MOVE sx-m2 TO sx-bp
    MOVE 2 TO sx-op
    PERFORM sx-bop
    MOVE sx-bq TO sx-mj.

*> sx-acc = rotr(sx-x, sx-n)
sx-rot-set.
    PERFORM sx-rotr
    MOVE sx-z TO sx-acc.
sx-rot-xor.
    PERFORM sx-rotr
    PERFORM sx-xacc.
sx-shr-xor.
    DIVIDE sx-x BY sx-pw(sx-n + 1) GIVING sx-z
    PERFORM sx-xacc.
sx-xacc.
    MOVE sx-z TO sx-bq
    MOVE sx-acc TO sx-bp
    MOVE 3 TO sx-op
    PERFORM sx-bop
    MOVE sx-bq TO sx-acc.

*> sx-z = rotr(sx-x, sx-n) as 32-bit
sx-rotr.
    DIVIDE sx-x BY sx-pw(sx-n + 1) GIVING sx-q REMAINDER sx-r
    COMPUTE sx-z = sx-q + sx-r * sx-pw(33 - sx-n).

*> sx-bq = sx-bp (op) sx-bq; op 1 and, 2 or, 3 xor; values below 2**32
sx-bop.
    EVALUATE sx-op
        WHEN 1 CALL "CBL_AND" USING sx-bpx sx-bqx BY VALUE 4
        WHEN 2 CALL "CBL_OR" USING sx-bpx sx-bqx BY VALUE 4
        WHEN 3 CALL "CBL_XOR" USING sx-bpx sx-bqx BY VALUE 4
    END-EVALUATE.

*> ---- $6$ (SHA-512 crypt); parse by sq-parse, result in cr-out ----
s6-crypt-main.
    MOVE s-h TO s6-kh
    MOVE s-i TO s6-kl
    PERFORM sy-pw-init
    PERFORM VARYING sy-t FROM 1 BY 1 UNTIL sy-t > 80
        MOVE sy-kv(sy-t) TO sy-k(sy-t)
    END-PERFORM
    PERFORM sq-parse
    IF sq-bad = 1
        MOVE "*0" TO cr-out(1:2)
        MOVE 2 TO ol
    ELSE
        PERFORM s6-derive
        PERFORM s6-encode
    END-IF.

*> B, A, DP, DS, then the rounds; the final digest is in s6-c
s6-derive.
    PERFORM sy-init
    PERFORM s6-fk
    PERFORM s6-fs
    PERFORM s6-fk
    PERFORM sy-final
    PERFORM sy-digest
    MOVE sy-dig TO s6-b
    PERFORM sy-init
    PERFORM s6-fk
    PERFORM s6-fs
    MOVE s6-kl TO s6-cnt
    PERFORM UNTIL s6-cnt <= 64
        MOVE s6-b TO s6-src
        MOVE 64 TO s6-len
        PERFORM s6-fx
        SUBTRACT 64 FROM s6-cnt
    END-PERFORM
    IF s6-cnt > 0
        MOVE s6-b TO s6-src
        MOVE s6-cnt TO s6-len
        PERFORM s6-fx
    END-IF
    MOVE s6-kl TO s6-cnt
    PERFORM UNTIL s6-cnt = 0
        IF FUNCTION MOD(s6-cnt, 2) = 1
            MOVE s6-b TO s6-src
            MOVE 64 TO s6-len
            PERFORM s6-fx
        ELSE
            PERFORM s6-fk
        END-IF
        DIVIDE s6-cnt BY 2 GIVING s6-cnt
    END-PERFORM
    PERFORM sy-final
    PERFORM sy-digest
    MOVE sy-dig TO s6-a
    PERFORM sy-init
    PERFORM VARYING s6-cnt FROM 1 BY 1 UNTIL s6-cnt > s6-kl
        PERFORM s6-fk
    END-PERFORM
    PERFORM sy-final
    PERFORM sy-digest
    MOVE sy-dig TO s6-dp
    PERFORM sy-init
    COMPUTE s6-cnt = 16 + FUNCTION ORD(s6-a(1:1)) - 1
    PERFORM VARYING s6-rr FROM 1 BY 1 UNTIL s6-rr > s6-cnt
        PERFORM s6-fs
    END-PERFORM
    PERFORM sy-final
    PERFORM sy-digest
    MOVE sy-dig TO s6-ds
    MOVE s6-a TO s6-c
    PERFORM VARYING s6-rr FROM 0 BY 1 UNTIL s6-rr >= sq-rounds
        PERFORM sy-init
        IF FUNCTION MOD(s6-rr, 2) = 1
            PERFORM s6-fp
        ELSE
            MOVE s6-c TO s6-src
            MOVE 64 TO s6-len
            PERFORM s6-fx
        END-IF
        IF FUNCTION MOD(s6-rr, 3) NOT = 0
            PERFORM s6-fq
        END-IF
        IF FUNCTION MOD(s6-rr, 7) NOT = 0
            PERFORM s6-fp
        END-IF
        IF FUNCTION MOD(s6-rr, 2) = 1
            MOVE s6-c TO s6-src
            MOVE 64 TO s6-len
            PERFORM s6-fx
        ELSE
            PERFORM s6-fp
        END-IF
        PERFORM sy-final
        PERFORM sy-digest
        MOVE sy-dig TO s6-c
    END-PERFORM.

*> feeds: key, salt, the first s6-len bytes of s6-src, P (DP cycled to key length), S (DS cycled to salt length)
s6-fk.
    PERFORM VARYING s6-j FROM 1 BY 1 UNTIL s6-j > s6-kl
        MOVE g-heap(s6-kh + s6-j - 1:1) TO sy-c
        PERFORM sy-put
    END-PERFORM.
s6-fs.
    PERFORM VARYING s6-j FROM 1 BY 1 UNTIL s6-j > sq-sl
        MOVE sq-s(s6-j:1) TO sy-c
        PERFORM sy-put
    END-PERFORM.
s6-fx.
    PERFORM VARYING s6-j FROM 1 BY 1 UNTIL s6-j > s6-len
        MOVE s6-src(s6-j:1) TO sy-c
        PERFORM sy-put
    END-PERFORM.
s6-fp.
    PERFORM VARYING s6-j FROM 1 BY 1 UNTIL s6-j > s6-kl
        COMPUTE s6-m = FUNCTION MOD(s6-j - 1, 64) + 1
        MOVE s6-dp(s6-m:1) TO sy-c
        PERFORM sy-put
    END-PERFORM.
s6-fq.
    PERFORM VARYING s6-j FROM 1 BY 1 UNTIL s6-j > sq-sl
        COMPUTE s6-m = FUNCTION MOD(s6-j - 1, 64) + 1
        MOVE s6-ds(s6-m:1) TO sy-c
        PERFORM sy-put
    END-PERFORM.

*> output: $6$ [rounds=N$] salt $ then 86 base64 characters
s6-encode.
    MOVE "$6$" TO cr-out(1:3)
    MOVE 3 TO ol
    IF sq-rspec = 1
        MOVE "rounds=" TO cr-out(ol + 1:7)
        ADD 7 TO ol
        MOVE sq-rounds TO s6-rn
        MOVE 1 TO s6-rz
        PERFORM UNTIL s6-rz >= 9 OR s6-rd(s6-rz:1) NOT = "0"
            ADD 1 TO s6-rz
        END-PERFORM
        COMPUTE s6-nc = 10 - s6-rz
        MOVE s6-rd(s6-rz:s6-nc) TO cr-out(ol + 1:s6-nc)
        ADD s6-nc TO ol
        MOVE "$" TO cr-out(ol + 1:1)
        ADD 1 TO ol
    END-IF
    IF sq-sl > 0
        MOVE sq-s(1:sq-sl) TO cr-out(ol + 1:sq-sl)
        ADD sq-sl TO ol
    END-IF
    MOVE "$" TO cr-out(ol + 1:1)
    ADD 1 TO ol
    *> 21 groups of three bytes: byte index 22g, 22g+21, 22g+42 (mod 63), 0-based
    PERFORM VARYING s6-g FROM 0 BY 1 UNTIL s6-g > 20
        COMPUTE s6-p1 = FUNCTION MOD(22 * s6-g, 63)
        COMPUTE s6-p2 = FUNCTION MOD(s6-p1 + 21, 63)
        COMPUTE s6-p3 = FUNCTION MOD(s6-p1 + 42, 63)
        COMPUTE s6-w = (FUNCTION ORD(s6-c(s6-p1 + 1:1)) - 1) * 65536
            + (FUNCTION ORD(s6-c(s6-p2 + 1:1)) - 1) * 256
            + FUNCTION ORD(s6-c(s6-p3 + 1:1)) - 1
        PERFORM VARYING s6-x FROM 0 BY 1 UNTIL s6-x >= 4
            COMPUTE s6-cy = FUNCTION MOD(s6-w, 64)
            MOVE cr-b64(s6-cy + 1:1) TO cr-out(ol + 1:1)
            ADD 1 TO ol
            DIVIDE s6-w BY 64 GIVING s6-w
        END-PERFORM
    END-PERFORM
    COMPUTE s6-w = FUNCTION ORD(s6-c(64:1)) - 1
    PERFORM VARYING s6-x FROM 0 BY 1 UNTIL s6-x >= 2
        COMPUTE s6-cy = FUNCTION MOD(s6-w, 64)
        MOVE cr-b64(s6-cy + 1:1) TO cr-out(ol + 1:1)
        ADD 1 TO ol
        DIVIDE s6-w BY 64 GIVING s6-w
    END-PERFORM.

*> ---- SHA-512 core: streaming, sy-put feeds one byte ----
sy-pw-init.
    MOVE 1 TO sy-pw(1)
    PERFORM VARYING sy-ff FROM 2 BY 1 UNTIL sy-ff > 64
        COMPUTE sy-pw(sy-ff) = sy-pw(sy-ff - 1) * 2
    END-PERFORM.

sy-init.
    PERFORM VARYING sy-i FROM 1 BY 1 UNTIL sy-i > 8
        MOVE sy-hv(sy-i) TO sy-h(sy-i)
    END-PERFORM
    MOVE 0 TO sy-bl
    MOVE 0 TO sy-tot.

sy-put.
    ADD 1 TO sy-bl
    MOVE sy-c TO sy-blk(sy-bl:1)
    ADD 1 TO sy-tot
    IF sy-bl = 128
        PERFORM sy-compress
        MOVE 0 TO sy-bl
    END-IF.

sy-final.
    COMPUTE sy-bits = sy-tot * 8
    MOVE FUNCTION CHAR(129) TO sy-c
    PERFORM sy-put
    PERFORM UNTIL sy-bl = 112
        MOVE FUNCTION CHAR(1) TO sy-c
        PERFORM sy-put
    END-PERFORM
    PERFORM 8 TIMES
        MOVE FUNCTION CHAR(1) TO sy-c
        PERFORM sy-put
    END-PERFORM
    PERFORM VARYING sy-ff FROM 1 BY 1 UNTIL sy-ff > 8
        COMPUTE sy-n = (8 - sy-ff) * 8
        DIVIDE sy-bits BY sy-pw(sy-n + 1) GIVING sy-q
        COMPUTE sy-r = FUNCTION MOD(sy-q, 256)
        MOVE FUNCTION CHAR(sy-r + 1) TO sy-c
        PERFORM sy-put
    END-PERFORM.

sy-digest.
    PERFORM VARYING sy-t FROM 1 BY 1 UNTIL sy-t > 8
        MOVE sy-h(sy-t) TO sy-x
        PERFORM VARYING sy-i FROM 8 BY -1 UNTIL sy-i < 1
            COMPUTE sy-r = FUNCTION MOD(sy-x, 256)
            DIVIDE sy-x BY 256 GIVING sy-x
            MOVE FUNCTION CHAR(sy-r + 1) TO sy-dig((sy-t - 1) * 8 + sy-i:1)
        END-PERFORM
    END-PERFORM.

sy-compress.
    PERFORM VARYING sy-t FROM 1 BY 1 UNTIL sy-t > 16
        MOVE 0 TO sy-w(sy-t)
        PERFORM VARYING sy-i FROM 1 BY 1 UNTIL sy-i > 8
            COMPUTE sy-w(sy-t) = sy-w(sy-t) * 256
                + FUNCTION ORD(sy-blk(8 * (sy-t - 1) + sy-i:1)) - 1
        END-PERFORM
    END-PERFORM
    PERFORM VARYING sy-t FROM 17 BY 1 UNTIL sy-t > 80
        PERFORM sy-sched
    END-PERFORM
    PERFORM VARYING sy-i FROM 1 BY 1 UNTIL sy-i > 8
        MOVE sy-h(sy-i) TO sy-v(sy-i)
    END-PERFORM
    PERFORM VARYING sy-t FROM 1 BY 1 UNTIL sy-t > 80
        PERFORM sy-round
    END-PERFORM
    PERFORM VARYING sy-i FROM 1 BY 1 UNTIL sy-i > 8
        COMPUTE sy-h(sy-i) = FUNCTION MOD(sy-h(sy-i) + sy-v(sy-i),
            18446744073709551616)
    END-PERFORM.

*> W(t) = sigma1(W(t-2)) + W(t-7) + sigma0(W(t-15)) + W(t-16)
sy-sched.
    MOVE sy-w(sy-t - 2) TO sy-x
    MOVE 19 TO sy-a1
    MOVE 61 TO sy-a2
    MOVE 6 TO sy-a3
    MOVE 1 TO sy-shf
    PERFORM sy-sig3
    MOVE sy-acc TO sy-s1
    MOVE sy-w(sy-t - 15) TO sy-x
    MOVE 1 TO sy-a1
    MOVE 8 TO sy-a2
    MOVE 7 TO sy-a3
    MOVE 1 TO sy-shf
    PERFORM sy-sig3
    MOVE sy-acc TO sy-s0
    COMPUTE sy-w(sy-t) = FUNCTION MOD(sy-s1 + sy-w(sy-t - 7)
        + sy-s0 + sy-w(sy-t - 16), 18446744073709551616).

sy-round.
    MOVE sy-v(5) TO sy-x
    MOVE 14 TO sy-a1
    MOVE 18 TO sy-a2
    MOVE 41 TO sy-a3
    MOVE 0 TO sy-shf
    PERFORM sy-sig3
    MOVE sy-acc TO sy-s1
    *> ch = g xor (e and (f xor g))
    MOVE sy-v(6) TO sy-bp
    MOVE sy-v(7) TO sy-bq
    MOVE 3 TO sy-op
    PERFORM sy-bop
    MOVE sy-v(5) TO sy-bp
    MOVE 1 TO sy-op
    PERFORM sy-bop
    MOVE sy-v(7) TO sy-bp
    MOVE 3 TO sy-op
    PERFORM sy-bop
    MOVE sy-bq TO sy-ch
    COMPUTE sy-t1 = FUNCTION MOD(sy-v(8) + sy-s1 + sy-ch
        + sy-k(sy-t) + sy-w(sy-t), 18446744073709551616)
    MOVE sy-v(1) TO sy-x
    MOVE 28 TO sy-a1
    MOVE 34 TO sy-a2
    MOVE 39 TO sy-a3
    MOVE 0 TO sy-shf
    PERFORM sy-sig3
    MOVE sy-acc TO sy-s0
    PERFORM sy-maj
    COMPUTE sy-t2 = FUNCTION MOD(sy-s0 + sy-mj, 18446744073709551616)
    MOVE sy-v(7) TO sy-v(8)
    MOVE sy-v(6) TO sy-v(7)
    MOVE sy-v(5) TO sy-v(6)
    COMPUTE sy-v(5) = FUNCTION MOD(sy-v(4) + sy-t1, 18446744073709551616)
    MOVE sy-v(3) TO sy-v(4)
    MOVE sy-v(2) TO sy-v(3)
    MOVE sy-v(1) TO sy-v(2)
    COMPUTE sy-v(1) = FUNCTION MOD(sy-t1 + sy-t2, 18446744073709551616).

*> sy-mj = majority(a, b, c) = (a and b) or (c and (a xor b))
sy-maj.
    MOVE sy-v(1) TO sy-bp
    MOVE sy-v(2) TO sy-bq
    MOVE 3 TO sy-op
    PERFORM sy-bop
    MOVE sy-v(3) TO sy-bp
    MOVE 1 TO sy-op
    PERFORM sy-bop
    MOVE sy-bq TO sy-m2
    MOVE sy-v(1) TO sy-bp
    MOVE sy-v(2) TO sy-bq
    MOVE 1 TO sy-op
    PERFORM sy-bop
    MOVE sy-m2 TO sy-bp
    MOVE 2 TO sy-op
    PERFORM sy-bop
    MOVE sy-bq TO sy-mj.

*> sy-acc = rotr(x,a1) xor rotr(x,a2) xor (rotr or shr)(x,a3); x = sy-x
sy-sig3.
    MOVE sy-a1 TO sy-n
    PERFORM sy-rotr
    MOVE sy-z TO sy-acc
    MOVE sy-a2 TO sy-n
    PERFORM sy-rotr
    PERFORM sy-xacc
    IF sy-shf = 1
        DIVIDE sy-x BY sy-pw(sy-a3 + 1) GIVING sy-z
    ELSE
        MOVE sy-a3 TO sy-n
        PERFORM sy-rotr
    END-IF
    PERFORM sy-xacc.
sy-xacc.
    MOVE sy-z TO sy-bq
    MOVE sy-acc TO sy-bp
    MOVE 3 TO sy-op
    PERFORM sy-bop
    MOVE sy-bq TO sy-acc.

*> sy-z = rotr(sy-x, sy-n) for a 64-bit word: q + r * 2**(64-n)
sy-rotr.
    DIVIDE sy-x BY sy-pw(sy-n + 1) GIVING sy-q REMAINDER sy-r
    COMPUTE sy-z = sy-q + sy-r * sy-pw(65 - sy-n).

*> sy-bq = sy-bp (op) sy-bq on 64 bits; op 1 and, 2 or, 3 xor
sy-bop.
    EVALUATE sy-op
        WHEN 1 CALL "CBL_AND" USING sy-bpx sy-bqx BY VALUE 8
        WHEN 2 CALL "CBL_OR" USING sy-bpx sy-bqx BY VALUE 8
        WHEN 3 CALL "CBL_XOR" USING sy-bpx sy-bqx BY VALUE 8
    END-EVALUATE.

*> ---- bcrypt (Blowfish, eksblowfish key setup) ----
*> bf-ta xor bf-tb (32-bit values, 8-byte xor) -> bf-tb
bfp-xor.
    CALL "CBL_XOR" USING bf-ta bf-tb BY VALUE 8.

*> Blowfish encipher of (bf-xl, bf-xr) in place
bfp-enc.
    PERFORM VARYING bf-r FROM 0 BY 1 UNTIL bf-r > 15
        MOVE bf-xl TO bf-ta
        MOVE bf-st-w(bf-r + 1) TO bf-tb
        PERFORM bfp-xor
        MOVE bf-tb TO bf-xl
        PERFORM bfp-f
        MOVE bf-xr TO bf-ta
        MOVE bf-fv TO bf-tb
        PERFORM bfp-xor
        MOVE bf-tb TO bf-xr
        MOVE bf-xl TO bf-t
        MOVE bf-xr TO bf-xl
        MOVE bf-t TO bf-xr
    END-PERFORM
    MOVE bf-xl TO bf-t
    MOVE bf-xr TO bf-xl
    MOVE bf-t TO bf-xr
    MOVE bf-xr TO bf-ta
    MOVE bf-st-w(17) TO bf-tb
    PERFORM bfp-xor
    MOVE bf-tb TO bf-xr
    MOVE bf-xl TO bf-ta
    MOVE bf-st-w(18) TO bf-tb
    PERFORM bfp-xor
    MOVE bf-tb TO bf-xl.

*> bf-fv = F(bf-xl) = ((S0[a] + S1[b]) xor S2[c]) + S3[d] mod 2**32
bfp-f.
    *> bytes of the 32-bit value (little-endian 8-byte cell: 1 = low byte)
    MOVE bf-xl-b(4) TO bf-a
    MOVE bf-xl-b(3) TO bf-b
    MOVE bf-xl-b(2) TO bf-c
    MOVE bf-xl-b(1) TO bf-d
    MOVE bf-st-w(bf-a + 19) TO bf-t
    ADD bf-st-w(bf-b + 275) TO bf-t
    IF bf-t >= 4294967296
        SUBTRACT 4294967296 FROM bf-t
    END-IF
    MOVE bf-t TO bf-ta
    MOVE bf-st-w(bf-c + 531) TO bf-tb
    PERFORM bfp-xor
    MOVE bf-tb TO bf-t
    ADD bf-st-w(bf-d + 787) TO bf-t
    IF bf-t >= 4294967296
        SUBTRACT 4294967296 FROM bf-t
    END-IF
    MOVE bf-t TO bf-fv.

*> bf-w = next 4 bytes of bf-buf (cyclic over bf-bl bytes, position bf-bp)
bfp-nw.
    MOVE 0 TO bf-w
    PERFORM 4 TIMES
        IF bf-bp >= bf-bl
            MOVE 0 TO bf-bp
        END-IF
        COMPUTE bf-w = bf-w * 256 + FUNCTION ORD(bf-buf(bf-bp + 1:1)) - 1
        ADD 1 TO bf-bp
    END-PERFORM.

*> xl ^= next salt word, xr ^= next salt word (bf-buf must hold the salt)
bfp-sx.
    PERFORM bfp-nw
    MOVE bf-xl TO bf-ta
    MOVE bf-w TO bf-tb
    PERFORM bfp-xor
    MOVE bf-tb TO bf-xl
    PERFORM bfp-nw
    MOVE bf-xr TO bf-ta
    MOVE bf-w TO bf-tb
    PERFORM bfp-xor
    MOVE bf-tb TO bf-xr.

*> Blowfish expand: P ^= stream(bf-buf); with bf-sflag 1 the pair loop also
*> xors in the salt stream; then P and S-boxes are refilled by encipher
bfp-expand.
    MOVE 0 TO bf-bp
    PERFORM VARYING bf-i FROM 1 BY 1 UNTIL bf-i > 18
        PERFORM bfp-nw
        MOVE bf-st-w(bf-i) TO bf-ta
        MOVE bf-w TO bf-tb
        PERFORM bfp-xor
        MOVE bf-tb TO bf-st-w(bf-i)
    END-PERFORM
    IF bf-sflag = 1
        MOVE bf-salt TO bf-buf
        MOVE 16 TO bf-bl
    END-IF
    MOVE 0 TO bf-bp
    MOVE 0 TO bf-xl
    MOVE 0 TO bf-xr
    PERFORM VARYING bf-i FROM 1 BY 2 UNTIL bf-i > 18
        IF bf-sflag = 1
            PERFORM bfp-sx
        END-IF
        PERFORM bfp-enc
        MOVE bf-xl TO bf-st-w(bf-i)
        MOVE bf-xr TO bf-st-w(bf-i + 1)
    END-PERFORM
    PERFORM VARYING bf-i FROM 19 BY 2 UNTIL bf-i > 1042
        IF bf-sflag = 1
            PERFORM bfp-sx
        END-IF
        PERFORM bfp-enc
        MOVE bf-xl TO bf-st-w(bf-i)
        MOVE bf-xr TO bf-st-w(bf-i + 1)
    END-PERFORM.

*> bf-kbuf/bf-kl key, bf-salt 16 bytes, bf-cost -> bf-hb (23 hash bytes)
bfp-hash.
    PERFORM VARYING bf-i FROM 1 BY 1 UNTIL bf-i > 1042
        MOVE bf-init-w(bf-i) TO bf-st-w(bf-i)
    END-PERFORM
    MOVE bf-kbuf TO bf-buf
    MOVE bf-kl TO bf-bl
    MOVE 1 TO bf-sflag
    PERFORM bfp-expand
    MOVE 0 TO bf-sflag
    MOVE 1 TO bf-rounds
    PERFORM VARYING bf-k FROM 1 BY 1 UNTIL bf-k > bf-cost
        COMPUTE bf-rounds = bf-rounds * 2
    END-PERFORM
    PERFORM VARYING bf-k FROM 1 BY 1 UNTIL bf-k > bf-rounds
        MOVE bf-kbuf TO bf-buf
        MOVE bf-kl TO bf-bl
        PERFORM bfp-expand
        MOVE bf-salt TO bf-buf
        MOVE 16 TO bf-bl
        PERFORM bfp-expand
    END-PERFORM
    PERFORM VARYING bf-j FROM 1 BY 1 UNTIL bf-j > 6
        MOVE 0 TO bf-w
        PERFORM VARYING bf-q FROM 1 BY 1 UNTIL bf-q > 4
            COMPUTE bf-w = bf-w * 256 + FUNCTION ORD(bf-ct((bf-j - 1) * 4 + bf-q:1)) - 1
        END-PERFORM
        MOVE bf-w TO bf-cd(bf-j)
    END-PERFORM
    PERFORM 64 TIMES
        PERFORM VARYING bf-j FROM 1 BY 2 UNTIL bf-j > 6
            MOVE bf-cd(bf-j) TO bf-xl
            MOVE bf-cd(bf-j + 1) TO bf-xr
            PERFORM bfp-enc
            MOVE bf-xl TO bf-cd(bf-j)
            MOVE bf-xr TO bf-cd(bf-j + 1)
        END-PERFORM
    END-PERFORM
    PERFORM VARYING bf-j FROM 1 BY 1 UNTIL bf-j > 6
        MOVE bf-cd(bf-j) TO bf-w
        PERFORM VARYING bf-q FROM 4 BY -1 UNTIL bf-q < 1
            DIVIDE bf-w BY 256 GIVING bf-w2 REMAINDER bf-rm
            MOVE bf-w2 TO bf-w
            MOVE FUNCTION CHAR(bf-rm + 1) TO bf-hb((bf-j - 1) * 4 + bf-q:1)
        END-PERFORM
    END-PERFORM.

*> bf-eb(1..bf-en) bytes -> bf-eo(1..bf-eol) bcrypt base64
bfp-b64e.
    MOVE 0 TO bf-eol
    MOVE 1 TO bf-p1
    PERFORM UNTIL bf-p1 > bf-en
        COMPUTE bf-c1 = FUNCTION ORD(bf-eb(bf-p1:1)) - 1
        ADD 1 TO bf-p1
        DIVIDE bf-c1 BY 4 GIVING bf-v
        PERFORM bfp-o64
        COMPUTE bf-v = (bf-c1 - bf-v * 4) * 16
        IF bf-p1 > bf-en
            PERFORM bfp-o64
            EXIT PERFORM
        END-IF
        COMPUTE bf-c2 = FUNCTION ORD(bf-eb(bf-p1:1)) - 1
        ADD 1 TO bf-p1
        DIVIDE bf-c2 BY 16 GIVING bf-qq
        ADD bf-qq TO bf-v
        PERFORM bfp-o64
        COMPUTE bf-v = (bf-c2 - bf-qq * 16) * 4
        IF bf-p1 > bf-en
            PERFORM bfp-o64
            EXIT PERFORM
        END-IF
        COMPUTE bf-c3 = FUNCTION ORD(bf-eb(bf-p1:1)) - 1
        ADD 1 TO bf-p1
        DIVIDE bf-c3 BY 64 GIVING bf-qq
        ADD bf-qq TO bf-v
        PERFORM bfp-o64
        COMPUTE bf-v = bf-c3 - bf-qq * 64
        PERFORM bfp-o64
    END-PERFORM.

bfp-o64.
    ADD 1 TO bf-eol
    MOVE bf-b64(bf-v + 1:1) TO bf-eo(bf-eol:1).

*> bf-sb (22 bcrypt base64 chars) -> bf-salt (16 bytes)
bfp-b64d.
    MOVE 1 TO bf-p1
    MOVE 0 TO bf-dk
    PERFORM UNTIL bf-dk >= 16
        PERFORM bfp-nc
        MOVE bf-cv TO bf-c1
        PERFORM bfp-nc
        MOVE bf-cv TO bf-c2
        DIVIDE bf-c2 BY 16 GIVING bf-qq REMAINDER bf-rm
        COMPUTE bf-v = bf-c1 * 4 + bf-qq
        PERFORM bfp-putb
        IF bf-dk >= 16
            EXIT PERFORM
        END-IF
        PERFORM bfp-nc
        MOVE bf-cv TO bf-c3
        DIVIDE bf-c3 BY 4 GIVING bf-qq
        COMPUTE bf-v = bf-rm * 16 + bf-qq
        PERFORM bfp-putb
        IF bf-dk >= 16
            EXIT PERFORM
        END-IF
        PERFORM bfp-nc
        DIVIDE bf-c3 BY 4 GIVING bf-qq REMAINDER bf-rm
        COMPUTE bf-v = bf-rm * 64 + bf-cv
        PERFORM bfp-putb
    END-PERFORM.

*> next bcrypt base64 char of bf-sb -> bf-cv (value 0..63)
bfp-nc.
    MOVE bf-sb(bf-p1:1) TO bf-ch
    PERFORM bfp-cval
    ADD 1 TO bf-p1.

bfp-cval.
    MOVE 1 TO bf-sx-i
    PERFORM UNTIL bf-sx-i > 64
        IF bf-b64(bf-sx-i:1) = bf-ch
            EXIT PERFORM
        END-IF
        ADD 1 TO bf-sx-i
    END-PERFORM
    COMPUTE bf-cv = bf-sx-i - 1.

bfp-putb.
    ADD 1 TO bf-dk
    IF bf-dk <= 16
        MOVE FUNCTION CHAR(bf-v + 1) TO bf-salt(bf-dk:1)
    END-IF.

*> crypt($password, $2y$NN$salt): sets cr-out and ol; "*0" when invalid
bfp-main.
    MOVE "*0" TO cr-out(1:2)
    MOVE 2 TO ol
    IF sl-i >= 29
        IF g-heap(sl-h + 6:1) = "$"
            IF g-heap(sl-h + 4:2) IS NUMERIC
                COMPUTE bf-cost = (FUNCTION ORD(g-heap(sl-h + 4:1)) - 49) * 10
                    + FUNCTION ORD(g-heap(sl-h + 5:1)) - 49
                IF bf-cost >= 4 AND bf-cost <= 31
                    PERFORM bfp-go
                END-IF
            END-IF
        END-IF
    END-IF.

bfp-go.
    MOVE g-heap(sl-h + 7:22) TO bf-sb
    PERFORM bfp-b64d
    MOVE LOW-VALUES TO bf-kbuf
    MOVE s-i TO bf-kl
    IF bf-kl > 72
        MOVE 72 TO bf-kl
    END-IF
    IF bf-kl > 0
        MOVE g-heap(s-h:bf-kl) TO bf-kbuf(1:bf-kl)
    END-IF
    IF bf-kl < 72
        ADD 1 TO bf-kl
    END-IF
    PERFORM bfp-hash
    MOVE bf-salt TO bf-eb
    MOVE 16 TO bf-en
    PERFORM bfp-b64e
    MOVE g-heap(sl-h:4) TO cr-out(1:4)
    MOVE g-heap(sl-h + 4:2) TO cr-out(5:2)
    MOVE "$" TO cr-out(7:1)
    MOVE bf-eo(1:22) TO cr-out(8:22)
    MOVE bf-hb TO bf-eb
    MOVE 23 TO bf-en
    PERFORM bfp-b64e
    MOVE bf-eo(1:31) TO cr-out(30:31)
    MOVE 60 TO ol.

END PROGRAM bi_crypt.
