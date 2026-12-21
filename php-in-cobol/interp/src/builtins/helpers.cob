>>SOURCE FORMAT IS FREE
*> Helpers for builtin functions. See copy/bicall.cpy for the convention.

*> bi_arg BI-CALL n cell: argument n, dereferenced (null when absent)
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_arg.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i BINARY-LONG.
01 b BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-n BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-out==.
PROCEDURE DIVISION USING BI-CALL p-n p-out.
    IF p-n > BI-ARGC
        MOVE T-NULL TO p-out-t
        MOVE 0 TO p-out-h p-out-i
        GOBACK
    END-IF
    COMPUTE i = BI-BASE + p-n - 1
    IF sk-t(i) = T-REF
        MOVE sk-h(i) TO b
        MOVE g-box(b) TO p-out
    ELSE
        MOVE g-stk(i) TO p-out
    END-IF
    GOBACK.
END PROGRAM bi_arg.

*> bi_str BI-CALL n cell: argument n converted to a string
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-n BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-out==.
PROCEDURE DIVISION USING BI-CALL p-n p-out.
    CALL "bi_arg" USING BI-CALL p-n p-out
    IF p-out-t NOT = T-STRING
        CALL "val_str" USING p-out p-out
    END-IF
    GOBACK.
END PROGRAM bi_str.

*> bi_int BI-CALL n int64
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_int.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-n BINARY-LONG.
01 p-out BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING BI-CALL p-n p-out.
    CALL "bi_arg" USING BI-CALL p-n v
    CALL "val_int" USING v p-out
    GOBACK.
END PROGRAM bi_int.

*> bi_argc BI-CALL name min max ok: PHP's ArgumentCountError; max -1 = any
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_argc.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 msg  PIC X(160).
01 ed1  PIC Z(3)9.
01 ed2  PIC Z(3)9.
01 want BINARY-LONG.
01 qual PIC X(10).
01 noun PIC X(10).
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-min BINARY-LONG.
01 p-max BINARY-LONG.
01 p-ok  BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-min p-max p-ok.
    MOVE 1 TO p-ok
    IF BI-ARGC >= p-min AND (p-max < 0 OR BI-ARGC <= p-max)
        GOBACK
    END-IF
    MOVE 0 TO p-ok
    IF p-min = p-max
        MOVE "exactly" TO qual
        MOVE p-min TO want
    ELSE
        IF BI-ARGC < p-min
            MOVE "at least" TO qual
            MOVE p-min TO want
        ELSE
            MOVE "at most" TO qual
            MOVE p-max TO want
        END-IF
    END-IF
    IF want = 1 MOVE "argument" TO noun ELSE MOVE "arguments" TO noun END-IF
    MOVE want TO ed1
    MOVE BI-ARGC TO ed2
    MOVE SPACES TO msg
    STRING BI-NAME DELIMITED BY SPACE
        "() expects " DELIMITED BY SIZE
        FUNCTION TRIM(qual) " " FUNCTION TRIM(ed1) " " FUNCTION TRIM(noun) ", "
        FUNCTION TRIM(ed2) " given\" DELIMITED BY SIZE INTO msg
    CALL "rt_throw" USING "ArgumentCountError\" msg
    GOBACK.
END PROGRAM bi_argc.

*> result setters
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ret_bool.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-flag BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-flag.
    IF p-flag = 0 MOVE T-FALSE TO R-T ELSE MOVE T-TRUE TO R-T END-IF
    MOVE 0 TO R-H R-I
    GOBACK.
END PROGRAM bi_ret_bool.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ret_int.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-val BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING BI-CALL p-val.
    MOVE T-INT TO R-T
    MOVE 0 TO R-H
    MOVE p-val TO R-I
    GOBACK.
END PROGRAM bi_ret_int.

*> bi_ret_len: an integer result from a BINARY-LONG
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ret_len.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-val BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-val.
    MOVE T-INT TO R-T
    MOVE 0 TO R-H
    MOVE p-val TO R-I
    GOBACK.
END PROGRAM bi_ret_len.
