>>SOURCE FORMAT IS FREE
*> class_alias(class, alias, autoload = true): a second name for a linked class.
*> The alias is a record of kind CK-ALIAS whose uc-parent is the class index;
*> cls_find resolves it, so both names are the same class.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_class_alias.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok      BINARY-LONG.
01 flag    BINARY-LONG.
01 cls     BINARY-LONG.
01 dup     BINARY-LONG.
01 nidx    BINARY-LONG.
01 l       BINARY-LONG.
01 nm      PIC X(48).
01 msg     PIC X(160).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n v
    CALL "bi_str" USING BI-CALL two-n w
    MOVE 0 TO flag
    CALL "cls_findk" USING v-h v-i cls
    IF cls = 0
        MOVE SPACES TO msg
        IF v-i > 0 AND v-i <= 100
            STRING "Class """ g-heap(v-h:v-i) """ not found\" DELIMITED BY SIZE INTO msg
            CALL "rt_warn" USING msg
        END-IF
        CALL "bi_ret_bool" USING BI-CALL flag
        GOBACK
    END-IF
    CALL "cls_findk" USING w-h w-i dup
    IF dup NOT = 0 OR w-i < 1 OR w-i > 48
        MOVE SPACES TO msg
        IF w-i > 0 AND w-i <= 100
            STRING "Cannot declare class " g-heap(w-h:w-i)
                ", because the name is already in use\" DELIMITED BY SIZE INTO msg
            CALL "rt_warn" USING msg
        END-IF
        CALL "bi_ret_bool" USING BI-CALL flag
        GOBACK
    END-IF
    MOVE SPACES TO nm
    MOVE g-heap(w-h:w-i) TO nm(1:w-i)
    CALL "cls_new" USING nm w-i CK-ALIAS 0 nidx
    IF nidx = 0
        CALL "bi_ret_bool" USING BI-CALL flag
        GOBACK
    END-IF
    MOVE cls TO uc-parent(nidx)
    MOVE 1 TO uc-decl(nidx)
    MOVE 1 TO flag
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_class_alias.
