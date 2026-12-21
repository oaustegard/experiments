>>SOURCE FORMAT IS FREE
*> val_int_cast a out, val_float_cast a bits: the conversions of a value to a
*> number that PHP makes with a warning (sprintf's %d, %f, ...): an object
*> warns "could not be converted to int" (or float) and is 1 (or 1.0). Any other
*> value goes to val_int / val_float. The operators keep val_int / val_float,
*> where an object is an error (unsupported until it is).
IDENTIFICATION DIVISION.
PROGRAM-ID. val_int_cast.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 cn    PIC X(48).
01 cnl   BINARY-LONG.
01 wmsg  PIC X(160).
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 out BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING a out.
    IF a-t = T-UOBJ
        CALL "obj_class_name" USING a-h cn cnl
        MOVE SPACES TO wmsg
        STRING "Object of class " DELIMITED BY SIZE
            cn(1:cnl) DELIMITED BY SIZE
            " could not be converted to int\" DELIMITED BY SIZE INTO wmsg
        CALL "rt_warn" USING wmsg
        MOVE 1 TO out
    ELSE
        CALL "val_int" USING a out
    END-IF
    GOBACK.
END PROGRAM val_int_cast.

IDENTIFICATION DIVISION.
PROGRAM-ID. val_float_cast.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 cn    PIC X(48).
01 cnl   BINARY-LONG.
01 wmsg  PIC X(160).
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 out BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING a out.
    IF a-t = T-UOBJ
        CALL "obj_class_name" USING a-h cn cnl
        MOVE SPACES TO wmsg
        STRING "Object of class " DELIMITED BY SIZE
            cn(1:cnl) DELIMITED BY SIZE
            " could not be converted to float\" DELIMITED BY SIZE INTO wmsg
        CALL "rt_warn" USING wmsg
        MOVE 4607182418800017408 TO out
    ELSE
        CALL "val_float" USING a out
    END-IF
    GOBACK.
END PROGRAM val_float_cast.
