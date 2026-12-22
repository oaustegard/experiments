>>SOURCE FORMAT IS FREE
*> Value conversions and comparisons. A value is a 16 byte cell:
*> type (BINARY-LONG), handle (BINARY-LONG), int/float bits/string length.
*> Inputs are expected dereferenced (never T-REF) unless stated.

*> val_deref in out: copy a value, following a reference
IDENTIFICATION DIVISION.
PROGRAM-ID. val_deref.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 b BINARY-LONG.
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 o.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING a o.
    IF a-t = T-REF
        MOVE a-h TO b
        MOVE g-box(b) TO o
    ELSE
        MOVE a TO o
    END-IF
    GOBACK.
END PROGRAM val_deref.

*> val_bool in flag (0/1)
IDENTIFICATION DIVISION.
PROGRAM-ID. val_bool.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 n BINARY-LONG.
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 ai REDEFINES a.
   05 filler PIC X(8).
   05 a-u BINARY-DOUBLE UNSIGNED.
01 flag BINARY-LONG.
PROCEDURE DIVISION USING a flag.
    EVALUATE a-t
        WHEN T-TRUE MOVE 1 TO flag
        WHEN T-INT
            IF a-i = 0 MOVE 0 TO flag ELSE MOVE 1 TO flag END-IF
        WHEN T-FLOAT
            IF a-u = 0 OR a-u = 9223372036854775808 MOVE 0 TO flag ELSE MOVE 1 TO flag END-IF
        WHEN T-STRING
            MOVE 1 TO flag
            IF a-i = 0 MOVE 0 TO flag END-IF
            IF a-i = 1 AND g-heap(a-h:1) = "0" MOVE 0 TO flag END-IF
        WHEN T-ARRAY
            MOVE a-h TO n
            IF a-n(n) = 0 MOVE 0 TO flag ELSE MOVE 1 TO flag END-IF
        WHEN T-OBJECT WHEN T-CLOSURE WHEN T-UOBJ WHEN T-RES MOVE 1 TO flag
        WHEN OTHER MOVE 0 TO flag
    END-EVALUATE
    GOBACK.
END PROGRAM val_bool.

*> val_str in out: string conversion (out may be the same cell as in)
IDENTIFICATION DIVISION.
PROGRAM-ID. val_str IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 ed    PIC -(20)9.
01 buf   PIC X(800).
01 cn    PIC X(48).
01 cnl   BINARY-LONG.
01 msg   PIC X(160).
01 l     BINARY-LONG.
01 st    BINARY-LONG.
01 prec  BINARY-LONG.
01 bits  BINARY-DOUBLE UNSIGNED.
01 bits-s REDEFINES bits BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 o.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING a o.
    EVALUATE a-t
        WHEN T-STRING
            MOVE a TO o
        WHEN T-INT
            MOVE a-i TO ed
            PERFORM FROM-ED
        WHEN T-FLOAT
            MOVE a-i TO bits-s
            *> precision 0 echoes one significant digit (PHP's zend_gcvt
            *> is given 1); -1 is the shortest round trip
            IF g-prec = 0 MOVE 1 TO prec ELSE MOVE g-prec TO prec END-IF
            CALL "fp_format" USING bits prec buf l
            CALL "str_make" USING buf l o
        WHEN T-TRUE
            MOVE 1 TO l
            MOVE "1" TO buf
            CALL "str_make" USING buf l o
        WHEN T-ARRAY
            CALL "rt_warn" USING "Array to string conversion\"
            MOVE 5 TO l
            MOVE "Array" TO buf
            CALL "str_make" USING buf l o
        WHEN T-RES
            *> "Resource id #N": the number is written after the prefix
            MOVE a-h TO ed
            MOVE 1 TO st
            PERFORM UNTIL ed(st:1) NOT = " "
                ADD 1 TO st
            END-PERFORM
            COMPUTE l = 22 - st
            MOVE SPACES TO msg
            STRING "Resource id #" DELIMITED BY SIZE
                ed(st:l) DELIMITED BY SIZE INTO msg
            COMPUTE l = 13 + l
            CALL "str_make" USING msg l o
        WHEN T-OBJECT
            CALL "exc_string" USING a-h o
        WHEN T-UOBJ
            CALL "obj_tostring" USING a o
        WHEN T-CLOSURE
            CALL "rt_throw" USING "Error\" "Object of class Closure could not be converted to string\"
            MOVE 0 TO l
            CALL "str_make" USING buf l o
        WHEN OTHER
            MOVE T-STRING TO o-t
            MOVE 1 TO o-h
            MOVE 0 TO o-i
    END-EVALUATE
    GOBACK.

FROM-ED.
    MOVE 1 TO st
    PERFORM UNTIL ed(st:1) NOT = " "
        ADD 1 TO st
    END-PERFORM
    COMPUTE l = 22 - st
    CALL "str_make" USING ed(st:l) l o.
END PROGRAM val_str.

*> val_numstr str-cell out status: PHP numeric strings.
*> status 0 numeric, 1 leading numeric with trailing garbage, 2 not numeric.
*> out is T-INT or T-FLOAT (int 0 when status 2).
IDENTIFICATION DIVISION.
PROGRAM-ID. val_numstr.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 p    BINARY-LONG.
01 e    BINARY-LONG.
01 h    BINARY-LONG.
01 l    BINARY-LONG.
01 st   BINARY-LONG.
01 nd   BINARY-LONG.
01 isf  BINARY-LONG.
01 cres    PIC X.
01 v    PIC 9(38).
01 over BINARY-LONG.
01 neg  BINARY-LONG.
01 sv   PIC S9(38).
01 bits  BINARY-DOUBLE UNSIGNED.
01 bits-s REDEFINES bits BINARY-DOUBLE SIGNED.
01 nl   BINARY-LONG.
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 o.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
01 status-out BINARY-LONG.
PROCEDURE DIVISION USING a o status-out.
    MOVE a-h TO h
    MOVE a-i TO l
    MOVE 2 TO status-out
    MOVE T-INT TO o-t
    MOVE 0 TO o-h o-i
    MOVE 1 TO p
    PERFORM UNTIL p > l
        MOVE g-heap(h + p - 1:1) TO cres
        IF cres NOT = " " AND cres NOT = x"09" AND cres NOT = x"0A" AND cres NOT = x"0D"
                AND cres NOT = x"0B" AND cres NOT = x"0C"
            EXIT PERFORM
        END-IF
        ADD 1 TO p
    END-PERFORM
    MOVE p TO st
    IF p <= l AND (g-heap(h + p - 1:1) = "-" OR g-heap(h + p - 1:1) = "+")
        ADD 1 TO p
    END-IF
    MOVE 0 TO nd isf v over
    PERFORM UNTIL p > l
        MOVE g-heap(h + p - 1:1) TO cres
        IF cres < "0" OR cres > "9" EXIT PERFORM END-IF
        ADD 1 TO nd
        IF over = 0
            COMPUTE v = v * 10 + FUNCTION NUMVAL(cres)
            IF v > 9223372036854775807 MOVE 1 TO over END-IF
        END-IF
        ADD 1 TO p
    END-PERFORM
    IF p <= l AND g-heap(h + p - 1:1) = "."
        ADD 1 TO p
        PERFORM UNTIL p > l
            MOVE g-heap(h + p - 1:1) TO cres
            IF cres < "0" OR cres > "9" EXIT PERFORM END-IF
            ADD 1 TO nd
            MOVE 1 TO isf
            ADD 1 TO p
        END-PERFORM
        IF nd > 0 MOVE 1 TO isf END-IF
    END-IF
    IF nd = 0
        GOBACK
    END-IF
    IF p <= l AND (g-heap(h + p - 1:1) = "e" OR g-heap(h + p - 1:1) = "E")
        MOVE p TO e
        ADD 1 TO e
        IF e <= l AND (g-heap(h + e - 1:1) = "-" OR g-heap(h + e - 1:1) = "+")
            ADD 1 TO e
        END-IF
        IF e <= l AND g-heap(h + e - 1:1) >= "0" AND g-heap(h + e - 1:1) <= "9"
            MOVE 1 TO isf
            MOVE e TO p
            PERFORM UNTIL p > l
                MOVE g-heap(h + p - 1:1) TO cres
                IF cres < "0" OR cres > "9" EXIT PERFORM END-IF
                ADD 1 TO p
            END-PERFORM
        END-IF
    END-IF
    MOVE p TO e
    PERFORM UNTIL p > l
        MOVE g-heap(h + p - 1:1) TO cres
        IF cres NOT = " " AND cres NOT = x"09" AND cres NOT = x"0A" AND cres NOT = x"0D"
                AND cres NOT = x"0B" AND cres NOT = x"0C"
            EXIT PERFORM
        END-IF
        ADD 1 TO p
    END-PERFORM
    IF p > l
        MOVE 0 TO status-out
    ELSE
        MOVE 1 TO status-out
    END-IF
    COMPUTE nl = e - st
    IF isf = 0 AND over = 0
        MOVE 0 TO neg
        IF g-heap(h + st - 1:1) = "-" MOVE 1 TO neg END-IF
        MOVE v TO sv
        IF neg = 1 COMPUTE sv = 0 - sv END-IF
        MOVE sv TO o-i
    ELSE
        CALL "fp_parse" USING g-heap(h + st - 1:1) nl bits
        MOVE T-FLOAT TO o-t
        MOVE bits-s TO o-i
    END-IF
    GOBACK.
END PROGRAM val_numstr.

*> val_num in out status: operand for arithmetic.
*> status 0 ok, 1 leading numeric, 2 non numeric string, 3 unsupported type
IDENTIFICATION DIVISION.
PROGRAM-ID. val_num.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 o.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
01 status-out BINARY-LONG.
PROCEDURE DIVISION USING a o status-out.
    MOVE 0 TO status-out
    EVALUATE a-t
        WHEN T-INT WHEN T-FLOAT MOVE a TO o
        WHEN T-TRUE MOVE T-INT TO o-t MOVE 0 TO o-h MOVE 1 TO o-i
        WHEN T-FALSE WHEN T-NULL WHEN T-UNDEF
            MOVE T-INT TO o-t MOVE 0 TO o-h o-i
        WHEN T-STRING CALL "val_numstr" USING a o status-out
        WHEN OTHER
            MOVE T-INT TO o-t MOVE 0 TO o-h o-i
            MOVE 3 TO status-out
    END-EVALUATE
    GOBACK.
END PROGRAM val_num.

*> val_int in out-int: (int) conversion
IDENTIFICATION DIVISION.
PROGRAM-ID. val_int.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 t.
   05 t-t BINARY-LONG.
   05 t-h BINARY-LONG.
   05 t-i BINARY-DOUBLE SIGNED.
01 tu REDEFINES t.
   05 filler PIC X(8).
   05 t-u BINARY-DOUBLE UNSIGNED.
01 st BINARY-LONG.
01 n  BINARY-LONG.
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 out BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING a out.
    EVALUATE a-t
        WHEN T-INT MOVE a-i TO out
        WHEN T-FLOAT
            MOVE a TO t
            CALL "fp_to_int" USING t-u out
        WHEN T-TRUE MOVE 1 TO out
        WHEN T-STRING
            CALL "val_numstr" USING a t st
            IF t-t = T-FLOAT
                CALL "fp_to_int" USING t-u out
            ELSE
                MOVE t-i TO out
            END-IF
        WHEN T-ARRAY
            MOVE a-h TO n
            IF a-n(n) = 0 MOVE 0 TO out ELSE MOVE 1 TO out END-IF
        WHEN T-OBJECT WHEN T-CLOSURE MOVE 1 TO out
        WHEN T-RES MOVE a-h TO out
        WHEN T-UOBJ
            *> PHP warns here: not done yet
            CALL "unsupported" USING "object to int conversion\"
            MOVE 1 TO out
        WHEN OTHER MOVE 0 TO out
    END-EVALUATE
    GOBACK.
END PROGRAM val_int.

*> val_float in out-bits
IDENTIFICATION DIVISION.
PROGRAM-ID. val_float.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 t.
   05 t-t BINARY-LONG.
   05 t-h BINARY-LONG.
   05 t-i BINARY-DOUBLE SIGNED.
01 tu REDEFINES t.
   05 filler PIC X(8).
   05 t-u BINARY-DOUBLE UNSIGNED.
01 st BINARY-LONG.
01 v  BINARY-DOUBLE SIGNED.
01 sp BINARY-LONG.
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 au REDEFINES a.
   05 filler PIC X(8).
   05 a-u BINARY-DOUBLE UNSIGNED.
01 out BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING a out.
    EVALUATE a-t
        WHEN T-FLOAT MOVE a-u TO out
        WHEN T-UOBJ
            CALL "unsupported" USING "object to float conversion\"
            MOVE 0 TO out
        WHEN T-STRING
            CALL "val_numstr" USING a t st
            IF t-t = T-FLOAT
                MOVE t-u TO out
            ELSE
                CALL "fp_from_int" USING t-i out
                IF t-i = 0 PERFORM STR-SIGN-ZERO END-IF
            END-IF
        WHEN OTHER
            CALL "val_int" USING a v
            CALL "fp_from_int" USING v out
    END-EVALUATE
    GOBACK.

*> "-0" (after optional blanks) is the double -0.0
STR-SIGN-ZERO.
    IF a-i > 0
        MOVE 1 TO sp
        PERFORM UNTIL sp > a-i OR g-heap(a-h + sp - 1:1) NOT = " "
            ADD 1 TO sp
        END-PERFORM
        IF sp <= a-i
            IF g-heap(a-h + sp - 1:1) = "-"
                MOVE 9223372036854775808 TO out
            END-IF
        END-IF
    END-IF.
END PROGRAM val_float.

*> val_ident a b flag: strict === (arguments dereferenced)
IDENTIFICATION DIVISION.
PROGRAM-ID. val_ident IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 x.
   05 x-t BINARY-LONG.
   05 x-h BINARY-LONG.
   05 x-i BINARY-DOUBLE SIGNED.
01 y.
   05 y-t BINARY-LONG.
   05 y-h BINARY-LONG.
   05 y-i BINARY-DOUBLE SIGNED.
01 an BINARY-LONG.
01 bn BINARY-LONG.
01 i  BINARY-LONG.
01 j  BINARY-LONG.
01 l  BINARY-LONG.
01 cres  BINARY-LONG.
01 aslot BINARY-LONG.
01 bslot BINARY-LONG.
01 abase BINARY-LONG.
01 bbase BINARY-LONG.
01 bits-a BINARY-DOUBLE UNSIGNED.
01 bits-b BINARY-DOUBLE UNSIGNED.
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 au REDEFINES a.
   05 filler PIC X(8).
   05 a-u BINARY-DOUBLE UNSIGNED.
01 b.
   05 b-t BINARY-LONG.
   05 b-h BINARY-LONG.
   05 b-i BINARY-DOUBLE SIGNED.
01 bu REDEFINES b.
   05 filler PIC X(8).
   05 b-u BINARY-DOUBLE UNSIGNED.
01 flag BINARY-LONG.
PROCEDURE DIVISION USING a b flag.
    MOVE 0 TO flag
    IF a-t NOT = b-t GOBACK END-IF
    EVALUATE a-t
        WHEN T-INT
            IF a-i = b-i MOVE 1 TO flag END-IF
        WHEN T-FLOAT
            MOVE a-u TO bits-a
            MOVE b-u TO bits-b
            CALL "fp_cmp" USING bits-a bits-b cres
            IF cres = 0 MOVE 1 TO flag END-IF
        WHEN T-STRING
            IF a-i = b-i
                IF a-i = 0 OR a-h = b-h
                    MOVE 1 TO flag
                ELSE
                    MOVE a-i TO l
                    IF g-heap(a-h:l) = g-heap(b-h:l) MOVE 1 TO flag END-IF
                END-IF
            END-IF
        WHEN T-ARRAY
            MOVE a-h TO an
            MOVE b-h TO bn
            IF an = bn
                MOVE 1 TO flag
                GOBACK
            END-IF
            IF a-n(an) NOT = a-n(bn) GOBACK END-IF
            MOVE a-base(an) TO abase
            MOVE a-base(bn) TO bbase
            MOVE 0 TO j
            PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(an)
                COMPUTE aslot = abase + i
                IF e-kt(aslot) NOT = 0
                    PERFORM UNTIL e-kt(bbase + j) NOT = 0
                        ADD 1 TO j
                    END-PERFORM
                    COMPUTE bslot = bbase + j
                    ADD 1 TO j
                    IF e-kt(aslot) NOT = e-kt(bslot) OR e-ki(aslot) NOT = e-ki(bslot)
                        GOBACK
                    END-IF
                    IF e-kt(aslot) = 2 AND e-ki(aslot) > 0
                        MOVE e-ki(aslot) TO l
                        IF g-heap(e-kh(aslot):l) NOT = g-heap(e-kh(bslot):l) GOBACK END-IF
                    END-IF
                    CALL "val_deref" USING e-val(aslot) x
                    CALL "val_deref" USING e-val(bslot) y
                    CALL "val_ident" USING x y cres
                    IF cres = 0 GOBACK END-IF
                END-IF
            END-PERFORM
            MOVE 1 TO flag
        WHEN T-CLOSURE WHEN T-OBJECT WHEN T-UOBJ WHEN T-RES
            IF a-h = b-h MOVE 1 TO flag END-IF
        WHEN OTHER
            MOVE 1 TO flag
    END-EVALUATE
    GOBACK.
END PROGRAM val_ident.

*> val_cmp a b res: <=> with PHP 8 rules (-1, 0, 1; unordered gives 1)
IDENTIFICATION DIVISION.
PROGRAM-ID. val_cmp IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 x.
   05 x-t BINARY-LONG.
   05 x-h BINARY-LONG.
   05 x-i BINARY-DOUBLE SIGNED.
01 xu REDEFINES x.
   05 filler PIC X(8).
   05 x-u BINARY-DOUBLE UNSIGNED.
01 y.
   05 y-t BINARY-LONG.
   05 y-h BINARY-LONG.
   05 y-i BINARY-DOUBLE SIGNED.
01 yu REDEFINES y.
   05 filler PIC X(8).
   05 y-u BINARY-DOUBLE UNSIGNED.
01 xs BINARY-LONG.
01 ys BINARY-LONG.
01 fa BINARY-LONG.
01 fb BINARY-LONG.
01 an BINARY-LONG.
01 bn BINARY-LONG.
01 i  BINARY-LONG.
01 slot BINARY-LONG.
01 oslot BINARY-LONG.
01 l  BINARY-LONG.
01 cres  BINARY-LONG.
01 fcls  BINARY-LONG.
01 kv.
   05 kv-t BINARY-LONG.
   05 kv-h BINARY-LONG.
   05 kv-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 b.
   05 b-t BINARY-LONG.
   05 b-h BINARY-LONG.
   05 b-i BINARY-DOUBLE SIGNED.
01 res BINARY-LONG.
PROCEDURE DIVISION USING a b res.
    MOVE 0 TO res
    IF a-t = T-UOBJ OR b-t = T-UOBJ
        CALL "obj_cmp" USING a b res
        GOBACK
    END-IF
    IF a-t = T-INT AND b-t = T-INT
        IF a-i < b-i MOVE -1 TO res END-IF
        IF a-i > b-i MOVE 1 TO res END-IF
        GOBACK
    END-IF
    IF a-t = T-STRING AND b-t = T-STRING
        CALL "val_numstr" USING a x xs
        CALL "val_numstr" USING b y ys
        IF xs = 0 AND ys = 0
            PERFORM CMP-NUMS
        ELSE
            MOVE a TO x
            MOVE b TO y
            PERFORM CMP-STRS
        END-IF
        GOBACK
    END-IF
    IF (a-t = T-NULL AND b-t = T-STRING) OR (a-t = T-STRING AND b-t = T-NULL)
        MOVE a TO x
        MOVE b TO y
        IF x-t = T-NULL MOVE 0 TO x-i END-IF
        IF y-t = T-NULL MOVE 0 TO y-i END-IF
        PERFORM CMP-STRS
        GOBACK
    END-IF
    IF a-t = T-NULL OR a-t = T-TRUE OR a-t = T-FALSE OR a-t = T-UNDEF
            OR b-t = T-NULL OR b-t = T-TRUE OR b-t = T-FALSE OR b-t = T-UNDEF
        CALL "val_bool" USING a fa
        CALL "val_bool" USING b fb
        IF fa < fb MOVE -1 TO res END-IF
        IF fa > fb MOVE 1 TO res END-IF
        GOBACK
    END-IF
    IF a-t = T-ARRAY AND b-t = T-ARRAY
        PERFORM CMP-ARRS
        GOBACK
    END-IF
    IF a-t = T-ARRAY MOVE 1 TO res GOBACK END-IF
    IF b-t = T-ARRAY MOVE -1 TO res GOBACK END-IF
    IF a-t = T-RES OR b-t = T-RES
        *> two resources: by id; a resource and a number: the id is the number
        IF a-t = T-RES AND b-t = T-RES
            IF a-h < b-h MOVE -1 TO res END-IF
            IF a-h > b-h MOVE 1 TO res END-IF
            GOBACK
        END-IF
        IF (a-t = T-RES AND (b-t = T-INT OR b-t = T-FLOAT))
                OR (b-t = T-RES AND (a-t = T-INT OR a-t = T-FLOAT))
            MOVE a TO x
            MOVE b TO y
            IF x-t = T-RES
                MOVE T-INT TO x-t
                MOVE a-h TO x-i
            END-IF
            IF y-t = T-RES
                MOVE T-INT TO y-t
                MOVE b-h TO y-i
            END-IF
            PERFORM CMP-NUMS
            GOBACK
        END-IF
        CALL "unsupported" USING "comparing a resource with a string or an object\"
        GOBACK
    END-IF
    IF a-t = T-STRING
        CALL "val_numstr" USING a x xs
        IF xs NOT = 0
            *> number vs non-numeric string: compare as strings
            IF b-t = T-FLOAT
                CALL "fp_class" USING b-t b-i fcls
                IF fcls = 1 MOVE 1 TO res GOBACK END-IF
            END-IF
            MOVE a TO x
            CALL "val_str" USING b y
            PERFORM CMP-STRS
            GOBACK
        END-IF
        MOVE b TO y
        PERFORM CMP-NUMS
        GOBACK
    END-IF
    IF b-t = T-STRING
        CALL "val_numstr" USING b y ys
        IF ys NOT = 0
            IF a-t = T-FLOAT
                CALL "fp_class" USING a-t a-i fcls
                IF fcls = 1 MOVE 1 TO res GOBACK END-IF
            END-IF
            CALL "val_str" USING a x
            MOVE b TO y
            PERFORM CMP-STRS
            GOBACK
        END-IF
        MOVE a TO x
        PERFORM CMP-NUMS
        GOBACK
    END-IF
    IF a-t = T-CLOSURE OR a-t = T-OBJECT OR b-t = T-CLOSURE OR b-t = T-OBJECT
        IF a-t NOT = b-t OR a-h NOT = b-h MOVE 1 TO res END-IF
        GOBACK
    END-IF
    MOVE a TO x
    MOVE b TO y
    PERFORM CMP-NUMS
    GOBACK.

*> x and y are T-INT or T-FLOAT
CMP-NUMS.
    IF x-t = T-INT AND y-t = T-INT
        IF x-i < y-i MOVE -1 TO res END-IF
        IF x-i > y-i MOVE 1 TO res END-IF
        EXIT PARAGRAPH
    END-IF
    IF x-t = T-INT
        CALL "fp_from_int" USING x-i x-u
    END-IF
    IF y-t = T-INT
        CALL "fp_from_int" USING y-i y-u
    END-IF
    CALL "fp_cmp" USING x-u y-u cres
    IF cres = 2 MOVE 1 TO res ELSE MOVE cres TO res END-IF.

*> byte comparison of strings x and y
CMP-STRS.
    MOVE x-i TO l
    IF y-i < l MOVE y-i TO l END-IF
    IF l > 0
        IF g-heap(x-h:l) < g-heap(y-h:l) MOVE -1 TO res EXIT PARAGRAPH END-IF
        IF g-heap(x-h:l) > g-heap(y-h:l) MOVE 1 TO res EXIT PARAGRAPH END-IF
    END-IF
    IF x-i < y-i MOVE -1 TO res END-IF
    IF x-i > y-i MOVE 1 TO res END-IF.

CMP-ARRS.
    MOVE a-h TO an
    MOVE b-h TO bn
    IF a-n(an) < a-n(bn) MOVE -1 TO res EXIT PARAGRAPH END-IF
    IF a-n(an) > a-n(bn) MOVE 1 TO res EXIT PARAGRAPH END-IF
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(an)
        COMPUTE slot = a-base(an) + i
        IF e-kt(slot) NOT = 0
            IF e-kt(slot) = 1
                MOVE T-INT TO kv-t
                MOVE 0 TO kv-h
            ELSE
                MOVE T-STRING TO kv-t
                MOVE e-kh(slot) TO kv-h
            END-IF
            MOVE e-ki(slot) TO kv-i
            CALL "arr_find" USING bn kv oslot
            IF oslot = 0
                MOVE 1 TO res
                EXIT PERFORM
            END-IF
            CALL "val_deref" USING e-val(slot) x
            CALL "val_deref" USING e-val(oslot) y
            CALL "val_cmp" USING x y cres
            IF cres NOT = 0
                MOVE cres TO res
                EXIT PERFORM
            END-IF
        END-IF
    END-PERFORM.
END PROGRAM val_cmp.

*> val_eq a b flag: loose ==
IDENTIFICATION DIVISION.
PROGRAM-ID. val_eq IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 cres BINARY-LONG.
01 st BINARY-LONG.
01 x.
   05 x-t BINARY-LONG.
   05 x-h BINARY-LONG.
   05 x-i BINARY-DOUBLE SIGNED.
01 y.
   05 y-t BINARY-LONG.
   05 y-h BINARY-LONG.
   05 y-i BINARY-DOUBLE SIGNED.
01 an BINARY-LONG.
01 bn BINARY-LONG.
01 i  BINARY-LONG.
01 slot BINARY-LONG.
01 oslot BINARY-LONG.
01 l BINARY-LONG.
01 kv.
   05 kv-t BINARY-LONG.
   05 kv-h BINARY-LONG.
   05 kv-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 b.
   05 b-t BINARY-LONG.
   05 b-h BINARY-LONG.
   05 b-i BINARY-DOUBLE SIGNED.
01 flag BINARY-LONG.
PROCEDURE DIVISION USING a b flag.
    MOVE 0 TO flag
    IF a-t = T-STRING AND b-t = T-STRING
        IF a-i = b-i
            MOVE a-i TO l
            IF l = 0
                MOVE 1 TO flag
                GOBACK
            END-IF
            IF g-heap(a-h:l) = g-heap(b-h:l)
                MOVE 1 TO flag
                GOBACK
            END-IF
        END-IF
        CALL "val_cmp" USING a b cres
        IF cres = 0
            *> only numeric strings can be equal with different bytes
            CALL "val_numstr" USING a x st
            IF st = 0 MOVE 1 TO flag END-IF
        END-IF
        GOBACK
    END-IF
    IF a-t = T-ARRAY AND b-t = T-ARRAY
        MOVE a-h TO an
        MOVE b-h TO bn
        IF a-n(an) NOT = a-n(bn) GOBACK END-IF
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(an)
            COMPUTE slot = a-base(an) + i
            IF e-kt(slot) NOT = 0
                IF e-kt(slot) = 1
                    MOVE T-INT TO kv-t
                    MOVE 0 TO kv-h
                ELSE
                    MOVE T-STRING TO kv-t
                    MOVE e-kh(slot) TO kv-h
                END-IF
                MOVE e-ki(slot) TO kv-i
                CALL "arr_find" USING bn kv oslot
                IF oslot = 0 GOBACK END-IF
                CALL "val_deref" USING e-val(slot) x
                CALL "val_deref" USING e-val(oslot) y
                CALL "val_eq" USING x y cres
                IF cres = 0 GOBACK END-IF
            END-IF
        END-PERFORM
        MOVE 1 TO flag
        GOBACK
    END-IF
    CALL "val_cmp" USING a b cres
    IF cres = 0 MOVE 1 TO flag END-IF
    GOBACK.
END PROGRAM val_eq.

*> val_typename in name: PHP type name used in messages (backslash terminated)
IDENTIFICATION DIVISION.
PROGRAM-ID. val_typename.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 name-out PIC X(16).
PROCEDURE DIVISION USING a name-out.
    EVALUATE a-t
        WHEN T-NULL WHEN T-UNDEF MOVE "null\" TO name-out
        WHEN T-TRUE MOVE "true\" TO name-out
        WHEN T-FALSE MOVE "false\" TO name-out
        WHEN T-INT MOVE "int\" TO name-out
        WHEN T-FLOAT MOVE "float\" TO name-out
        WHEN T-STRING MOVE "string\" TO name-out
        WHEN T-ARRAY MOVE "array\" TO name-out
        WHEN T-CLOSURE MOVE "Closure\" TO name-out
        WHEN T-RES MOVE "resource\" TO name-out
        WHEN OTHER MOVE "object\" TO name-out
    END-EVALUATE
    GOBACK.
END PROGRAM val_typename.
