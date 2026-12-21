>>SOURCE FORMAT IS FREE
*> op_intloss cell: a float operand of an integer-only operator (% << >> & | ^)
*> with a fractional part emits "Implicit conversion from float X to int loses precision"
IDENTIFICATION DIVISION.
PROGRAM-ID. op_intloss.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 back.
   05 back-t BINARY-LONG.
   05 back-h BINARY-LONG.
   05 back-i BINARY-DOUBLE SIGNED.
01 ti    BINARY-DOUBLE SIGNED.
01 cmpr  BINARY-LONG.
01 sc.
   05 sc-t BINARY-LONG.
   05 sc-h BINARY-LONG.
   05 sc-i BINARY-DOUBLE SIGNED.
01 msg   PIC X(4096).
01 p     BINARY-LONG.
LINKAGE SECTION.
01 cell.
   05 cell-t BINARY-LONG.
   05 cell-h BINARY-LONG.
   05 cell-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING cell.
    IF cell-t NOT = T-FLOAT GOBACK END-IF
    CALL "fp_to_int" USING cell-i ti
    CALL "fp_from_int" USING ti back-i
    MOVE T-FLOAT TO back-t
    CALL "fp_cmp" USING back-i cell-i cmpr
    IF cmpr = 0 GOBACK END-IF
    CALL "val_str" USING cell sc
    MOVE SPACES TO msg
    MOVE 1 TO p
    STRING "Implicit conversion from float " DELIMITED BY SIZE
           g-heap(sc-h:sc-i) DELIMITED BY SIZE
           " to int loses precision\" DELIMITED BY SIZE
        INTO msg WITH POINTER p
    CALL "rt_deprecated" USING msg
    GOBACK.
END PROGRAM op_intloss.
