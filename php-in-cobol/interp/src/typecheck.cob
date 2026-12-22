>>SOURCE FORMAT IS FREE
*> type_check cell type-off type-len class ok: does the value satisfy the
*> declared type (of a property of class "class")? A scalar is converted in
*> place as PHP's non-strict mode converts it.
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_type_check IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 p     BINARY-LONG.
01 q     BINARY-LONG.
01 e     BINARY-LONG.
01 l     BINARY-LONG.
01 has-null  BINARY-LONG VALUE 0.
01 has-int   BINARY-LONG VALUE 0.
01 has-float BINARY-LONG VALUE 0.
01 has-str   BINARY-LONG VALUE 0.
01 has-bool  BINARY-LONG VALUE 0.
01 has-true  BINARY-LONG VALUE 0.
01 has-false BINARY-LONG VALUE 0.
01 w     PIC X(64).
01 tc    BINARY-LONG.
01 flag  BINARY-LONG.
01 st    BINARY-LONG.
01 n64   BINARY-DOUBLE SIGNED.
01 back  BINARY-DOUBLE UNSIGNED.
01 o.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
01 ou REDEFINES o.
   05 filler PIC X(8).
   05 o-u BINARY-DOUBLE UNSIGNED.
LINKAGE SECTION.
01 p-cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
01 p-off BINARY-LONG.
01 p-len BINARY-LONG.
01 p-cls BINARY-LONG.
01 p-ok  BINARY-LONG.
PROCEDURE DIVISION USING p-cell p-off p-len p-cls p-ok.
MAIN.
    MOVE 0 TO p-ok has-null has-int has-float has-str has-bool has-true has-false
    MOVE p-off TO p
    COMPUTE e = p-off + p-len
    IF p < e AND g-heap(p:1) = "?"
        MOVE 1 TO has-null
        ADD 1 TO p
    END-IF
    PERFORM UNTIL p >= e OR p-ok = 1
        MOVE p TO q
        PERFORM UNTIL q >= e
            IF g-heap(q:1) = "|" EXIT PERFORM END-IF
            ADD 1 TO q
        END-PERFORM
        COMPUTE l = q - p
        IF l > 0 AND g-heap(p:1) = "\"
            ADD 1 TO p
            SUBTRACT 1 FROM l
        END-IF
        IF l > 0 AND l <= 64
            PERFORM ONE-TYPE
        END-IF
        COMPUTE p = q + 1
    END-PERFORM
    IF p-ok = 1 GOBACK END-IF
    PERFORM COERCE
    GOBACK.

ONE-TYPE.
    MOVE SPACES TO w
    MOVE FUNCTION LOWER-CASE(g-heap(p:l)) TO w(1:l)
    EVALUATE w
        WHEN "mixed" MOVE 1 TO p-ok
        WHEN "null"
            MOVE 1 TO has-null
            IF c-t = T-NULL MOVE 1 TO p-ok END-IF
        WHEN "int"
            MOVE 1 TO has-int
            IF c-t = T-INT MOVE 1 TO p-ok END-IF
        WHEN "float"
            MOVE 1 TO has-float
            IF c-t = T-FLOAT MOVE 1 TO p-ok END-IF
        WHEN "string"
            MOVE 1 TO has-str
            IF c-t = T-STRING MOVE 1 TO p-ok END-IF
        WHEN "bool"
            MOVE 1 TO has-bool
            IF c-t = T-TRUE OR c-t = T-FALSE MOVE 1 TO p-ok END-IF
        WHEN "true"
            IF c-t = T-TRUE MOVE 1 TO p-ok END-IF
        WHEN "false"
            IF c-t = T-FALSE MOVE 1 TO p-ok END-IF
        WHEN "array"
            IF c-t = T-ARRAY MOVE 1 TO p-ok END-IF
        WHEN "iterable"
            IF c-t = T-ARRAY MOVE 1 TO p-ok END-IF
            IF c-t = T-UOBJ
                MOVE CLS-TRAVERSABLE TO tc
                CALL "cls_isa" USING uo-cls(c-h) tc p-ok
            END-IF
        WHEN "object"
            IF c-t = T-UOBJ OR c-t = T-CLOSURE MOVE 1 TO p-ok END-IF
        WHEN "callable"
            IF c-t = T-CLOSURE OR c-t = T-STRING OR c-t = T-ARRAY OR c-t = T-UOBJ
                MOVE 1 TO p-ok
            END-IF
        WHEN OTHER
            IF c-t = T-UOBJ OR c-t = T-CLOSURE
                EVALUATE w
                    WHEN "self" WHEN "static" MOVE p-cls TO tc
                    WHEN "parent"
                        MOVE 0 TO tc
                        IF p-cls NOT = 0 MOVE uc-parent(p-cls) TO tc END-IF
                    WHEN OTHER
                        CALL "cls_findk" USING p l tc
                END-EVALUATE
                IF tc NOT = 0
                    IF c-t = T-CLOSURE
                        IF tc = CLS-CLOSURE MOVE 1 TO p-ok END-IF
                    ELSE
                        CALL "cls_isa" USING uo-cls(c-h) tc p-ok
                    END-IF
                END-IF
            END-IF
    END-EVALUATE.

*> int widens to float; otherwise PHP tries int, float, string, bool
COERCE.
    IF c-t = T-NULL
        MOVE has-null TO p-ok
        EXIT PARAGRAPH
    END-IF
    IF c-t = T-UOBJ
        IF has-str = 1 AND uc-tostr(uo-cls(c-h)) NOT = 0
            CALL "val_str" USING p-cell p-cell
            MOVE 1 TO p-ok
        END-IF
        EXIT PARAGRAPH
    END-IF
    IF c-t NOT = T-INT AND c-t NOT = T-FLOAT AND c-t NOT = T-STRING
            AND c-t NOT = T-TRUE AND c-t NOT = T-FALSE
        EXIT PARAGRAPH
    END-IF
    IF c-t = T-INT AND has-float = 1
        CALL "fp_from_int" USING c-i o-u
        MOVE T-FLOAT TO c-t
        MOVE o-i TO c-i
        MOVE 1 TO p-ok
        EXIT PARAGRAPH
    END-IF
    IF c-t = T-STRING AND (has-int = 1 OR has-float = 1)
        CALL "val_numstr" USING p-cell o st
        IF st = 0
            IF o-t = T-INT AND has-int = 1
                MOVE o TO p-cell
                MOVE 1 TO p-ok
                EXIT PARAGRAPH
            END-IF
            IF has-float = 1
                IF o-t = T-INT
                    MOVE o-i TO n64
                    CALL "fp_from_int" USING n64 o-u
                    MOVE T-FLOAT TO o-t
                END-IF
                MOVE o TO p-cell
                MOVE 1 TO p-ok
                EXIT PARAGRAPH
            END-IF
            PERFORM FLOAT-TO-INT
            IF p-ok = 1 EXIT PARAGRAPH END-IF
        END-IF
    END-IF
    IF c-t = T-FLOAT AND has-int = 1
        MOVE p-cell TO o
        PERFORM FLOAT-TO-INT
        IF p-ok = 1 EXIT PARAGRAPH END-IF
    END-IF
    IF (c-t = T-TRUE OR c-t = T-FALSE) AND has-int = 1
        IF c-t = T-TRUE MOVE 1 TO c-i ELSE MOVE 0 TO c-i END-IF
        MOVE T-INT TO c-t
        MOVE 1 TO p-ok
        EXIT PARAGRAPH
    END-IF
    IF (c-t = T-TRUE OR c-t = T-FALSE) AND has-float = 1
        IF c-t = T-TRUE MOVE 1 TO n64 ELSE MOVE 0 TO n64 END-IF
        CALL "fp_from_int" USING n64 o-u
        MOVE o-i TO c-i
        MOVE T-FLOAT TO c-t
        MOVE 1 TO p-ok
        EXIT PARAGRAPH
    END-IF
    IF has-str = 1
        CALL "val_str" USING p-cell p-cell
        MOVE 1 TO p-ok
        EXIT PARAGRAPH
    END-IF
    IF has-bool = 1
        CALL "val_bool" USING p-cell flag
        IF flag = 1 MOVE T-TRUE TO c-t ELSE MOVE T-FALSE TO c-t END-IF
        MOVE 0 TO c-h c-i
        MOVE 1 TO p-ok
    END-IF.

*> the float in o is accepted as int only when it has no fraction
FLOAT-TO-INT.
    IF o-t NOT = T-FLOAT EXIT PARAGRAPH END-IF
    CALL "fp_to_int" USING o-u n64
    CALL "fp_from_int" USING n64 back
    IF back = o-u AND has-int = 1
        MOVE T-INT TO c-t
        MOVE 0 TO c-h
        MOVE n64 TO c-i
        MOVE 1 TO p-ok
    END-IF.
END PROGRAM prop_type_check.
