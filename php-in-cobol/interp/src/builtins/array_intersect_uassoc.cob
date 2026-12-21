>>SOURCE FORMAT IS FREE
*> array_intersect_uassoc(array, array, ..., callback): entries of the first array
*> whose string value is present in every other array under a key the callback
*> reports equal (callback returns 0 for the two keys). Values by (string).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_intersect_uassoc IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ov==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ok2==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cres==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sa==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sb==.
01 args.
   05 arg OCCURS 2 TIMES.
      10 filler PIC X(16).
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 oh    BINARY-LONG.
01 ok    BINARY-LONG.
01 n     BINARY-LONG.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 k     BINARY-LONG.
01 slot  BINARY-LONG.
01 oslot BINARY-LONG.
01 found BINARY-LONG.
01 allin BINARY-LONG.
01 eqflag BINARY-LONG.
01 cmp   BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    IF BI-ARGC < 3 GOBACK END-IF
    COMPUTE n = BI-ARGC - 1
    CALL "bi_arg" USING BI-CALL BI-ARGC f
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR g-halt NOT = 0
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "arr_key" USING slot kc
            CALL "val_deref" USING e-val(slot) v
            CALL "val_str" USING v sa
            MOVE 1 TO allin
            PERFORM VARYING j FROM 2 BY 1 UNTIL j > n OR allin = 0 OR g-halt NOT = 0
                CALL "bi_array_arg" USING BI-CALL j oh ok
                MOVE 0 TO found
                IF ok NOT = 0
                    PERFORM VARYING k FROM 0 BY 1
                        UNTIL k >= a-used(oh) OR found = 1 OR g-halt NOT = 0
                        COMPUTE oslot = a-base(oh) + k
                        IF e-kt(oslot) NOT = 0
                            CALL "arr_key" USING oslot ok2
                            MOVE kc TO arg(1)
                            MOVE ok2 TO arg(2)
                            CALL "vm_call" USING f two-n args cres
                            CALL "val_int" USING cres cmp
                            IF cmp = 0
                                CALL "val_deref" USING e-val(oslot) ov
                                CALL "val_str" USING ov sb
                                MOVE 0 TO eqflag
                                IF sa-i = sb-i
                                    IF sa-i = 0
                                        MOVE 1 TO eqflag
                                    ELSE
                                        IF g-heap(sa-h:sa-i) = g-heap(sb-h:sb-i)
                                            MOVE 1 TO eqflag
                                        END-IF
                                    END-IF
                                END-IF
                                IF eqflag = 1
                                    MOVE 1 TO found
                                END-IF
                            END-IF
                        END-IF
                    END-PERFORM
                END-IF
                IF found = 0
                    MOVE 0 TO allin
                END-IF
            END-PERFORM
            IF allin = 1
                MOVE e-val(slot) TO v
                CALL "arr_share" USING v
                CALL "arr_set" USING h2 kc v
            END-IF
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_intersect_uassoc.
