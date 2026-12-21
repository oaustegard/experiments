>>SOURCE FORMAT IS FREE
*> array_combine(keys, values): an array whose keys are the values of keys
*> and whose values are the values of values. Both arrays must have the same
*> number of elements, else ValueError.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_combine.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==vv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nk==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 hk    BINARY-LONG.
01 hv    BINARY-LONG.
01 h2    BINARY-LONG.
01 ck    BINARY-LONG.
01 cv    BINARY-LONG.
01 ki    BINARY-LONG.
01 vj    BINARY-LONG.
01 ks    BINARY-LONG.
01 vs    BINARY-LONG.
01 st    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n hk ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL two-n hv ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO ck
    PERFORM VARYING ki FROM 0 BY 1 UNTIL ki >= a-used(hk)
        COMPUTE ks = a-base(hk) + ki
        IF e-kt(ks) NOT = 0 ADD 1 TO ck END-IF
    END-PERFORM
    MOVE 0 TO cv
    PERFORM VARYING vj FROM 0 BY 1 UNTIL vj >= a-used(hv)
        COMPUTE vs = a-base(hv) + vj
        IF e-kt(vs) NOT = 0 ADD 1 TO cv END-IF
    END-PERFORM
    IF ck NOT = cv
        CALL "rt_throw" USING "ValueError\" "array_combine(): Argument #1 ($keys) and argument #2 ($values) must have the same number of elements\"
        GOBACK
    END-IF
    CALL "arr_alloc" USING h2
    MOVE 0 TO vj
    PERFORM VARYING ki FROM 0 BY 1 UNTIL ki >= a-used(hk)
        COMPUTE ks = a-base(hk) + ki
        IF e-kt(ks) NOT = 0
            PERFORM UNTIL vj >= a-used(hv)
                COMPUTE vs = a-base(hv) + vj
                IF e-kt(vs) NOT = 0 EXIT PERFORM END-IF
                ADD 1 TO vj
            END-PERFORM
            CALL "val_deref" USING e-val(ks) kc
            IF kc-t NOT = T-INT AND kc-t NOT = T-STRING
                CALL "val_str" USING kc kc
            END-IF
            CALL "arr_norm_key" USING kc nk st
            IF st NOT = 0
                CALL "unsupported" USING "array_combine with a key that is not int or string\"
            END-IF
            CALL "val_deref" USING e-val(vs) vv
            CALL "arr_share" USING vv
            CALL "arr_set" USING h2 nk vv
            ADD 1 TO vj
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_combine.
