>>SOURCE FORMAT IS FREE
*> array_rand(array, num = 1): picks num random keys of the array. With num 1
*> returns one key; otherwise an array of num keys in the array's order.
*> Sequential sampling over the live slots: each slot is taken with probability
*> (still needed) / (slots remain), so num = count returns every key.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_rand.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 i     BINARY-LONG.
01 s     BINARY-LONG.
01 st    BINARY-LONG.
01 n     BINARY-DOUBLE SIGNED.
01 num   BINARY-DOUBLE SIGNED.
01 need  BINARY-DOUBLE SIGNED.
01 remain  BINARY-DOUBLE SIGNED.
01 seeded BINARY-LONG VALUE 0.
01 rnd   PIC 9V9(9).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    MOVE 1 TO num
    IF BI-ARGC >= 2
        CALL "bi_int" USING BI-CALL two-n num
    END-IF
    MOVE a-n(h) TO n
    IF n = 0
        CALL "rt_throw" USING "ValueError\" "array_rand(): Argument #1 ($array) cannot be empty\"
        GOBACK
    END-IF
    IF num < 1 OR num > n
        CALL "rt_throw" USING "ValueError\" "array_rand(): Argument #2 ($num) must be between 1 and the number of elements in argument #1 ($array)\"
        GOBACK
    END-IF
    IF seeded = 0
        MOVE 1 TO seeded
        COMPUTE rnd = FUNCTION RANDOM(FUNCTION SECONDS-PAST-MIDNIGHT)
    END-IF
    MOVE num TO need
    MOVE n TO remain
    IF num > 1
        CALL "arr_alloc" USING h2
    END-IF
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR need = 0
        COMPUTE s = a-base(h) + i
        IF e-kt(s) NOT = 0
            COMPUTE rnd = FUNCTION RANDOM
            IF rnd * remain < need
                CALL "arr_key" USING s kv
                IF num = 1
                    MOVE kv-t TO R-T
                    MOVE kv-h TO R-H
                    MOVE kv-i TO R-I
                ELSE
                    CALL "arr_append" USING h2 kv st
                END-IF
                SUBTRACT 1 FROM need
            END-IF
            SUBTRACT 1 FROM remain
        END-IF
    END-PERFORM
    IF num > 1
        MOVE T-ARRAY TO R-T
        MOVE h2 TO R-H
    END-IF
    GOBACK.
END PROGRAM bi_array_rand.
