>>SOURCE FORMAT IS FREE
*> hash(algo, data [, binary]): md5 sha1 sha224 sha256 crc32b
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_hash.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 2.
01 max-n BINARY-LONG VALUE 3.
01 ok    BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n BINARY-LONG VALUE 4.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==d==.
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
01 inner-call.
   05 ic-mode    BINARY-LONG.
   05 ic-argc    BINARY-LONG.
   05 ic-base    BINARY-LONG.
   05 ic-refmask BINARY-LONG.
   05 ic-result.
      10 ic-t BINARY-LONG.
      10 ic-h BINARY-LONG.
      10 ic-i BINARY-DOUBLE SIGNED.
   05 ic-name    PIC X(64).
   05 ic-prefer  BINARY-LONG.
01 algo  PIC X(16).
01 bin-f BINARY-LONG.
01 is224 BINARY-LONG.
01 raw-d PIC X(32).
01 dl    BINARY-LONG.
01 i     BINARY-LONG.
01 o     BINARY-LONG.
01 bx    PIC X.
01 b     REDEFINES bx BINARY-CHAR UNSIGNED.
01 h1    BINARY-LONG.
01 h2    BINARY-LONG.
01 v     BINARY-DOUBLE SIGNED.
01 q     BINARY-DOUBLE SIGNED.
01 hexd  PIC X(16) VALUE "0123456789abcdef".

LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE SPACES TO algo
    IF s-i > 0 AND s-i <= 16
        MOVE FUNCTION LOWER-CASE(g-heap(s-h:s-i)) TO algo(1:s-i)
    END-IF
    MOVE 0 TO bin-f
    IF BI-ARGC = 3
        CALL "bi_arg" USING BI-CALL three-n a
        CALL "val_bool" USING a bin-f
    END-IF
    *> the same arguments, without the algorithm
    MOVE BI-CALL TO inner-call
    ADD 1 TO ic-base
    SUBTRACT 1 FROM ic-argc
    EVALUATE algo
        WHEN "md5"
            CALL "bi_md5" USING inner-call
            MOVE ic-result TO BI-RESULT
        WHEN "sha1"
            CALL "bi_sha1" USING inner-call
            MOVE ic-result TO BI-RESULT
        WHEN "crc32b"
            MOVE 1 TO ic-argc
            CALL "bi_crc32" USING inner-call
            MOVE ic-i TO v
            MOVE 4 TO dl
            PERFORM VARYING i FROM 4 BY -1 UNTIL i < 1
                DIVIDE v BY 256 GIVING q REMAINDER h1
                MOVE h1 TO b
                MOVE bx TO raw-d(i:1)
                MOVE q TO v
            END-PERFORM
            PERFORM PUT-DIGEST
        WHEN "sha256"
        WHEN "sha224"
            MOVE 0 TO is224
            MOVE 32 TO dl
            IF algo = "sha224"
                MOVE 1 TO is224
                MOVE 28 TO dl
            END-IF
            CALL "bi_str" USING BI-CALL two-n d
            CALL "sha256" USING d is224 raw-d
            PERFORM PUT-DIGEST
        WHEN "md2" WHEN "md4" WHEN "sha384" WHEN "sha512/224" WHEN "sha512/256"
        WHEN "sha512" WHEN "sha3-224" WHEN "sha3-256" WHEN "sha3-384" WHEN "sha3-512"
        WHEN "crc32" WHEN "crc32c" WHEN "adler32" WHEN "fnv132" WHEN "fnv1a32"
        WHEN "fnv164" WHEN "fnv1a64" WHEN "joaat" WHEN "whirlpool" WHEN "xxh32"
        WHEN "xxh64" WHEN "xxh3" WHEN "xxh128" WHEN "ripemd160" WHEN "ripemd256"
            CALL "unsupported" USING "hash with this algorithm\"
        WHEN OTHER
            CALL "rt_throw" USING "ValueError\" "hash(): Argument #1 ($algo) must be a valid hashing algorithm\"
    END-EVALUATE
    GOBACK.

PUT-DIGEST.
    MOVE g-htop TO o
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > dl
        MOVE raw-d(i:1) TO bx
        IF bin-f = 1
            MOVE bx TO g-heap(g-htop:1)
            ADD 1 TO g-htop
        ELSE
            DIVIDE b BY 16 GIVING h1 REMAINDER h2
            MOVE hexd(h1 + 1:1) TO g-heap(g-htop:1)
            MOVE hexd(h2 + 1:1) TO g-heap(g-htop + 1:1)
            ADD 2 TO g-htop
        END-IF
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o.
END PROGRAM bi_hash.
