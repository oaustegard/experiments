>>SOURCE FORMAT IS FREE
*> Constants, function inspection and error settings.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_define.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==nm==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok    BINARY-LONG.
01 slot  BINARY-LONG.
01 l     BINARY-LONG.
01 msg   PIC X(128).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n nm
    CALL "bi_arg" USING BI-CALL two-n v
    CALL "arr_find" USING g-constarr nm slot
    IF slot NOT = 0
        MOVE nm-i TO l
        IF l > 80 MOVE 80 TO l END-IF
        MOVE SPACES TO msg
        STRING "Constant " g-heap(nm-h:l) " already defined\" DELIMITED BY SIZE INTO msg
        CALL "rt_warn" USING msg
        CALL "bi_ret_bool" USING BI-CALL zero-n
    ELSE
        CALL "arr_share" USING v
        CALL "arr_set" USING g-constarr nm v
        CALL "bi_ret_bool" USING BI-CALL one-n
    END-IF
    GOBACK.
END PROGRAM bi_define.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_defined.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==nm==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 slot  BINARY-LONG.
01 l     BINARY-LONG.
01 flag  BINARY-LONG.
01 nmx   PIC X(64).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n nm
    MOVE 0 TO flag
    CALL "arr_find" USING g-constarr nm slot
    MOVE 0 TO l
    IF nm-i > 3
        INSPECT g-heap(nm-h:nm-i) TALLYING l FOR CHARACTERS BEFORE INITIAL "::"
        IF l >= nm-i MOVE 0 TO l END-IF
    END-IF
    IF l > 0
        CALL "vm_classconst_exists" USING nm l flag
    ELSE IF slot NOT = 0
        MOVE 1 TO flag
    ELSE
        MOVE nm-i TO l
        IF l > 64 MOVE 64 TO l END-IF
        MOVE SPACES TO nmx
        IF l > 0 MOVE g-heap(nm-h:l) TO nmx END-IF
        CALL "const_builtin" USING nmx v flag
    END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_defined.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_constant.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==nm==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n nm
    CALL "vm_const" USING nm BI-RESULT
    GOBACK.
END PROGRAM bi_constant.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_function_exists.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==nm==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 l     BINARY-LONG.
01 i     BINARY-LONG.
01 flag  BINARY-LONG.
01 nmx   PIC X(64).
01 w-prog PIC X(72).
01 pp    USAGE PROGRAM-POINTER.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n nm
    MOVE nm-i TO l
    IF l > 64 MOVE 64 TO l END-IF
    MOVE SPACES TO nmx
    IF l > 0 MOVE FUNCTION LOWER-CASE(g-heap(nm-h:l)) TO nmx END-IF
    IF nmx(1:1) = "\" MOVE nmx(2:63) TO nmx END-IF
    MOVE 0 TO flag
    PERFORM VARYING i FROM 2 BY 1 UNTIL i > g-nfunc
        IF fn-name(i) = nmx MOVE 1 TO flag END-IF
    END-PERFORM
    IF flag = 0 AND l > 0
        MOVE SPACES TO w-prog
        STRING "bi_" DELIMITED BY SIZE nmx DELIMITED BY SPACE INTO w-prog
        SET pp TO ENTRY w-prog
        IF pp NOT = NULL MOVE 1 TO flag END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_function_exists.

*> func_args_array handle: the arguments of the current function
IDENTIFICATION DIVISION.
PROGRAM-ID. func_args_array.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 fx    BINARY-LONG.
01 np    BINARY-LONG.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 n     BINARY-LONG.
01 h     BINARY-LONG.
01 st    BINARY-LONG.
01 slot  BINARY-LONG.
LINKAGE SECTION.
01 p-h BINARY-LONG.
PROCEDURE DIVISION USING p-h.
    CALL "arr_alloc" USING h
    MOVE h TO p-h
    IF g-fp <= 1 GOBACK END-IF
    MOVE fr-func(g-fp) TO fx
    MOVE fn-nparams(fx) TO np
    MOVE fr-argc(g-fp) TO n
    IF fn-variad(fx) = 1 SUBTRACT 1 FROM np END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > n OR i > np
        COMPUTE j = fr-base(g-fp) + i - 1
        CALL "val_deref" USING g-stk(j) v
        CALL "arr_share" USING v
        CALL "arr_append" USING h v st
    END-PERFORM
    IF n > np
        IF fn-variad(fx) = 1
            COMPUTE j = fr-base(g-fp) + np
            IF sk-t(j) = T-ARRAY
                MOVE sk-h(j) TO j
                PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(j)
                    COMPUTE slot = a-base(j) + i
                    CALL "val_deref" USING e-val(slot) v
                    CALL "arr_append" USING h v st
                END-PERFORM
            END-IF
        ELSE
            MOVE fr-extra(g-fp) TO j
            IF j NOT = 0
                PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(j)
                    COMPUTE slot = a-base(j) + i
                    CALL "val_deref" USING e-val(slot) v
                    CALL "arr_append" USING h v st
                END-PERFORM
            END-IF
        END-IF
    END-IF
    GOBACK.
END PROGRAM func_args_array.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_func_get_args.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 h BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    IF g-fp <= 1
        CALL "rt_throw" USING "Error\" "func_get_args() cannot be called from the global scope\"
        GOBACK
    END-IF
    CALL "func_args_array" USING h
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    GOBACK.
END PROGRAM bi_func_get_args.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_func_num_args.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    IF g-fp <= 1
        CALL "rt_throw" USING "Error\" "func_num_args() must be called from a function context\"
        GOBACK
    END-IF
    CALL "bi_ret_len" USING BI-CALL fr-argc(g-fp)
    GOBACK.
END PROGRAM bi_func_num_args.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_func_get_arg.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 i     BINARY-DOUBLE SIGNED.
01 slot  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_int" USING BI-CALL one-n i
    IF g-fp <= 1
        CALL "rt_throw" USING "Error\" "func_get_arg() cannot be called from the global scope\"
        GOBACK
    END-IF
    CALL "func_args_array" USING h
    IF i < 0
        CALL "rt_throw" USING "ValueError\"
            "func_get_arg(): Argument #1 ($position) must be greater than or equal to 0\"
        GOBACK
    END-IF
    IF i >= a-n(h)
        CALL "rt_throw" USING "ValueError\"
            "func_get_arg(): Argument #1 ($position) must be less than the number of the arguments passed to the currently executed function\"
        GOBACK
    END-IF
    COMPUTE slot = a-base(h) + i
    MOVE e-val(slot) TO BI-RESULT
    GOBACK.
END PROGRAM bi_func_get_arg.

*> error_reporting: the level is stored; warnings (E_WARNING = 2 bit) are silenced when that bit is clear
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_error_reporting.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 level-v BINARY-DOUBLE SIGNED VALUE 30719.
01 one-n BINARY-LONG VALUE 1.
01 new-v BINARY-DOUBLE SIGNED.
01 was-s BINARY-LONG.
01 now-s BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_ret_int" USING BI-CALL level-v
    IF BI-ARGC >= 1
        CALL "bi_int" USING BI-CALL one-n new-v
        IF FUNCTION MOD(level-v, 4) < 2 MOVE 1 TO was-s ELSE MOVE 0 TO was-s END-IF
        IF FUNCTION MOD(new-v, 4) < 2 MOVE 1 TO now-s ELSE MOVE 0 TO now-s END-IF
        IF was-s = 0 AND now-s = 1 ADD 1000000 TO g-silence END-IF
        IF was-s = 1 AND now-s = 0 SUBTRACT 1000000 FROM g-silence END-IF
        IF FUNCTION MOD(new-v, 16384) < 8192 MOVE 1 TO g-deprsil
        ELSE MOVE 0 TO g-deprsil END-IF
        MOVE new-v TO level-v
    END-IF
    GOBACK.
END PROGRAM bi_error_reporting.

*> ini_set(name, value): only "precision" is kept (g-prec, used when a float
*> is converted to a string). It returns the old value as a string; a value
*> below -1 is refused (false), as PHP does. Other names still return false.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ini_set.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==nm==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cur==.
COPY "cell.cpy" REPLACING ==:X:== BY ==old==.
01 zero-n BINARY-LONG VALUE 0.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 ok     BINARY-LONG.
01 num    BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n nm
    CALL "bi_arg" USING BI-CALL two-n v
    MOVE 0 TO ok
    IF nm-i = 9
        IF g-heap(nm-h:9) = "precision"
            CALL "val_int" USING v num
            IF num >= -1
                MOVE 1 TO ok
                IF num > 2147483647 MOVE 2147483647 TO num END-IF
                MOVE T-INT TO cur-t
                MOVE 0 TO cur-h
                MOVE g-prec TO cur-i
                CALL "val_str" USING cur old
                MOVE num TO g-prec
            END-IF
        END-IF
    END-IF
    IF ok = 0
        CALL "bi_ret_bool" USING BI-CALL zero-n
    ELSE
        MOVE old-t TO R-T
        MOVE old-h TO R-H
        MOVE old-i TO R-I
    END-IF
    GOBACK.
END PROGRAM bi_ini_set.
