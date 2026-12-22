>>SOURCE FORMAT IS FREE
*> get_declared_traits(): names of the traits declared so far, in order
*> of declaration. A trait alias (class_alias of a trait) is listed under
*> its lower case key, as PHP's class table does.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_get_declared_traits.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 st     BINARY-LONG.
01 nm     PIC X(48).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "cls_init"
    CALL "arr_alloc" USING h
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > g-nucls
        IF uc-kind(i) = CK-TRAIT AND uc-decl(i) = 1 AND uc-nlen(i) > 0
            MOVE SPACES TO nm
            MOVE uc-name(i)(1:uc-nlen(i)) TO nm(1:uc-nlen(i))
            CALL "str_make" USING nm uc-nlen(i) v
            CALL "arr_append" USING h v st
        ELSE
            IF uc-kind(i) = CK-ALIAS AND uc-decl(i) = 1 AND uc-nlen(i) > 0
                    AND uc-parent(i) > 0
                    AND uc-kind(uc-parent(i)) = CK-TRAIT
                MOVE SPACES TO nm
                MOVE uc-lname(i)(1:uc-nlen(i)) TO nm(1:uc-nlen(i))
                CALL "str_make" USING nm uc-nlen(i) v
                CALL "arr_append" USING h v st
            END-IF
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    GOBACK.
END PROGRAM bi_get_declared_traits.
