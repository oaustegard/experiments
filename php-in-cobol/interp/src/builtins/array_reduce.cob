>>SOURCE FORMAT IS FREE
*> array_reduce(array, callback, initial = null): carry = callback(carry, value)
*> for each value in order; returns the final carry.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_reduce IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
COPY "cell.cpy" REPLACING ==:X:== BY ==acc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
01 args.
   05 arg OCCURS 16 TIMES.
      10 filler PIC X(16).
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 h       BINARY-LONG.
01 ok      BINARY-LONG.
01 i       BINARY-LONG.
01 slot    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL two-n f
    IF BI-ARGC >= 3
        CALL "bi_arg" USING BI-CALL three-n acc
    ELSE
        MOVE T-NULL TO acc-t
        MOVE 0 TO acc-h
        MOVE 0 TO acc-i
    END-IF
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR g-halt NOT = 0
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "val_deref" USING acc arg(1)
            CALL "val_deref" USING e-val(slot) arg(2)
            CALL "vm_call" USING f two-n args res
            MOVE res TO acc
        END-IF
    END-PERFORM
    IF g-halt NOT = 0 GOBACK END-IF
    MOVE acc-t TO R-T
    MOVE acc-h TO R-H
    MOVE acc-i TO R-I
    GOBACK.
END PROGRAM bi_array_reduce.
