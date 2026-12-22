>>SOURCE FORMAT IS FREE
*> Operators on value cells.

*> op_binary op a b out. Operands are dereferenced values. out may be a or b.
IDENTIFICATION DIVISION.
PROGRAM-ID. op_binary.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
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
01 r.
   05 r-t BINARY-LONG.
   05 r-h BINARY-LONG.
   05 r-i BINARY-DOUBLE SIGNED.
01 ru REDEFINES r.
   05 filler PIC X(8).
   05 r-u BINARY-DOUBLE UNSIGNED.
01 nx.
   05 nx-t BINARY-LONG.
   05 nx-h BINARY-LONG.
   05 nx-i BINARY-DOUBLE SIGNED.
01 ny.
   05 ny-t BINARY-LONG.
   05 ny-h BINARY-LONG.
   05 ny-i BINARY-DOUBLE SIGNED.
01 sx    BINARY-LONG.
01 sy    BINARY-LONG.
01 op    BINARY-LONG.
01 flag  BINARY-LONG.
01 cres  BINARY-LONG.
01 big   PIC S9(38).
01 iq    BINARY-DOUBLE SIGNED.
01 ir    BINARY-DOUBLE SIGNED.
01 ia    BINARY-DOUBLE SIGNED.
01 ib    BINARY-DOUBLE SIGNED.
01 iu    REDEFINES ib BINARY-DOUBLE UNSIGNED.
01 fa    BINARY-DOUBLE UNSIGNED.
01 fb    BINARY-DOUBLE UNSIGNED.
01 i     BINARY-LONG.
01 l     BINARY-LONG.
01 n     BINARY-LONG.
01 sh    BINARY-LONG.
01 h1    BINARY-LONG.
01 h2    BINARY-LONG.
01 slot  BINARY-LONG.
01 found BINARY-LONG.
01 st    BINARY-LONG.
01 kv.
   05 kv-t BINARY-LONG.
   05 kv-h BINARY-LONG.
   05 kv-i BINARY-DOUBLE SIGNED.
01 ev.
   05 ev-t BINARY-LONG.
   05 ev-h BINARY-LONG.
   05 ev-i BINARY-DOUBLE SIGNED.
01 msg   PIC X(128).
01 tn1   PIC X(48).
01 tn2   PIC X(48).
01 tnl   BINARY-LONG.
01 opsym PIC X(4).
01 d1    COMP-2.
01 d1u   REDEFINES d1 BINARY-DOUBLE UNSIGNED.
01 d2    COMP-2.
01 d2u   REDEFINES d2 BINARY-DOUBLE UNSIGNED.
01 d3    COMP-2.
01 d3u   REDEFINES d3 BINARY-DOUBLE UNSIGNED.
01 b1    PIC X.
01 b1n   REDEFINES b1 BINARY-CHAR UNSIGNED.
01 b2    PIC X.
01 b2n   REDEFINES b2 BINARY-CHAR UNSIGNED.
01 bres  BINARY-LONG.
LINKAGE SECTION.
01 p-op BINARY-LONG.
01 p-a.
   05 filler PIC X(16).
01 p-b.
   05 filler PIC X(16).
01 p-out.
   05 filler PIC X(16).
PROCEDURE DIVISION USING p-op p-a p-b p-out.
    MOVE p-op TO op
    MOVE p-a TO x
    MOVE p-b TO y
    EVALUATE op
        WHEN B-ADD WHEN B-SUB WHEN B-MUL WHEN B-DIV WHEN B-POW
            PERFORM ARITH
        WHEN B-MOD WHEN B-SHL WHEN B-SHR
            PERFORM INTOPS
        WHEN B-CONCAT
            CALL "val_str" USING x nx
            CALL "val_str" USING y ny
            CALL "str_concat" USING nx ny r
        WHEN B-BAND WHEN B-BOR WHEN B-BXOR
            PERFORM BITOPS
        WHEN B-EQ WHEN B-NE
            CALL "val_eq" USING x y flag
            IF op = B-NE COMPUTE flag = 1 - flag END-IF
            PERFORM SET-BOOL
        WHEN B-IDENT WHEN B-NIDENT
            CALL "val_ident" USING x y flag
            IF op = B-NIDENT COMPUTE flag = 1 - flag END-IF
            PERFORM SET-BOOL
        WHEN B-LT
            CALL "val_cmp" USING x y cres
            MOVE 0 TO flag
            IF cres < 0 MOVE 1 TO flag END-IF
            PERFORM SET-BOOL
        WHEN B-LE
            CALL "val_cmp" USING x y cres
            MOVE 0 TO flag
            IF cres <= 0 MOVE 1 TO flag END-IF
            PERFORM SET-BOOL
        WHEN B-GT
            CALL "val_cmp" USING y x cres
            MOVE 0 TO flag
            IF cres < 0 MOVE 1 TO flag END-IF
            PERFORM SET-BOOL
        WHEN B-GE
            CALL "val_cmp" USING y x cres
            MOVE 0 TO flag
            IF cres <= 0 MOVE 1 TO flag END-IF
            PERFORM SET-BOOL
        WHEN B-CMP
            CALL "val_cmp" USING x y cres
            MOVE T-INT TO r-t
            MOVE 0 TO r-h
            MOVE cres TO r-i
        WHEN OTHER
            CALL "unsupported" USING "binary operator\"
            MOVE T-NULL TO r-t
    END-EVALUATE
    MOVE r TO p-out
    GOBACK.

SET-BOOL.
    IF flag = 1 MOVE T-TRUE TO r-t ELSE MOVE T-FALSE TO r-t END-IF
    MOVE 0 TO r-h r-i.

SET-OPSYM.
    EVALUATE op
        WHEN B-ADD MOVE "+\" TO opsym
        WHEN B-SUB MOVE "-\" TO opsym
        WHEN B-MUL MOVE "*\" TO opsym
        WHEN B-DIV MOVE "/\" TO opsym
        WHEN B-POW MOVE "**\" TO opsym
        WHEN B-MOD MOVE "%\" TO opsym
        WHEN B-SHL MOVE "<<\" TO opsym
        WHEN OTHER MOVE ">>\" TO opsym
    END-EVALUATE.

*> convert both operands to numbers, raising PHP's errors
TWO-NUMBERS.
    CALL "val_num" USING x nx sx
    CALL "val_num" USING y ny sy
    IF sx >= 2 OR sy >= 2
        PERFORM OPERAND-NAMES
        PERFORM SET-OPSYM
        MOVE SPACES TO msg
        STRING "Unsupported operand types: " DELIMITED BY SIZE
               tn1 DELIMITED BY SPACE
               " " DELIMITED BY SIZE
               opsym DELIMITED BY "\"
               " " DELIMITED BY SIZE
               tn2 DELIMITED BY SPACE
               "\" DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "TypeError\" msg
    ELSE
        IF sx = 1 CALL "rt_warn" USING "A non-numeric value encountered\" END-IF
        IF sy = 1 CALL "rt_warn" USING "A non-numeric value encountered\" END-IF
    END-IF.

*> type names of the two operands for an error message: a class name for an object
OPERAND-NAMES.
    MOVE SPACES TO tn1 tn2
    IF x-t = T-UOBJ
        CALL "obj_class_name" USING x-h tn1 tnl
    ELSE
        CALL "val_typename" USING x tn1
    END-IF
    IF y-t = T-UOBJ
        CALL "obj_class_name" USING y-h tn2 tnl
    ELSE
        CALL "val_typename" USING y tn2
    END-IF
    INSPECT tn1 REPLACING ALL "\" BY SPACE
    INSPECT tn2 REPLACING ALL "\" BY SPACE.

ARITH.
    IF op = B-ADD AND x-t = T-ARRAY AND y-t = T-ARRAY
        PERFORM ARRAY-UNION
        EXIT PARAGRAPH
    END-IF
    PERFORM TWO-NUMBERS
    MOVE 0 TO r-h
    IF nx-t = T-INT AND ny-t = T-INT
        PERFORM INT-ARITH
    ELSE
        IF nx-t = T-INT CALL "fp_from_int" USING nx-i fa
        ELSE MOVE nx-i TO ia MOVE ia TO ib MOVE iu TO fa END-IF
        IF ny-t = T-INT CALL "fp_from_int" USING ny-i fb
        ELSE MOVE ny-i TO ib MOVE iu TO fb END-IF
        PERFORM FLOAT-ARITH
    END-IF.

INT-ARITH.
    MOVE T-INT TO r-t
    EVALUATE op
        WHEN B-ADD
            COMPUTE big = nx-i
            ADD ny-i TO big
            PERFORM FIT-INT
        WHEN B-SUB
            COMPUTE big = nx-i
            SUBTRACT ny-i FROM big
            PERFORM FIT-INT
        WHEN B-MUL
            COMPUTE big = nx-i * ny-i
                ON SIZE ERROR
                    CALL "fp_from_int" USING nx-i fa
                    CALL "fp_from_int" USING ny-i fb
                    PERFORM FLOAT-ARITH
                NOT ON SIZE ERROR
                    PERFORM FIT-INT
            END-COMPUTE
        WHEN B-DIV
            IF ny-i = 0
                CALL "rt_throw" USING "DivisionByZeroError\" "Division by zero\"
                EXIT PARAGRAPH
            END-IF
            IF ny-i = -1
                COMPUTE big = 0
                SUBTRACT nx-i FROM big
                PERFORM FIT-INT
                EXIT PARAGRAPH
            END-IF
            DIVIDE nx-i BY ny-i GIVING iq REMAINDER ir
            IF ir = 0
                MOVE iq TO r-i
            ELSE
                CALL "fp_from_int" USING nx-i fa
                CALL "fp_from_int" USING ny-i fb
                PERFORM FLOAT-ARITH
            END-IF
        WHEN B-POW
            IF ny-i < 0
                CALL "fp_from_int" USING nx-i fa
                CALL "fp_from_int" USING ny-i fb
                PERFORM FLOAT-ARITH
            ELSE
                PERFORM INT-POW
            END-IF
    END-EVALUATE.

*> big holds the exact result
FIT-INT.
    IF big > 9223372036854775807 OR big < -9223372036854775808
        MOVE T-FLOAT TO r-t
        PERFORM BIG-TO-FLOAT
    ELSE
        MOVE T-INT TO r-t
        MOVE big TO r-i
    END-IF.

BIG-TO-FLOAT.
    MOVE big TO d1
    IF op = B-ADD OR op = B-SUB
        CALL "fp_from_int" USING nx-i fa
        CALL "fp_from_int" USING ny-i fb
        IF op = B-ADD
            CALL "fp_add" USING fa fb r-u
        ELSE
            CALL "fp_sub" USING fa fb r-u
        END-IF
    ELSE
        IF op = B-DIV
            MOVE 4890909195324358656 TO r-u
        ELSE
            CALL "fp_from_int" USING nx-i fa
            CALL "fp_from_int" USING ny-i fb
            CALL "fp_mul" USING fa fb r-u
        END-IF
    END-IF.

INT-POW.
    MOVE 1 TO big
    MOVE ny-i TO ib
    MOVE nx-i TO ia
    MOVE 0 TO found
    IF ia = 0
        IF ib > 0 MOVE 0 TO big END-IF
    ELSE
        IF ia = 1 OR ia = -1
            IF ia = -1 AND FUNCTION MOD(ib, 2) = 1 MOVE -1 TO big END-IF
        ELSE
            PERFORM UNTIL ib = 0 OR found = 1
                COMPUTE big = big * ia
                    ON SIZE ERROR MOVE 1 TO found
                END-COMPUTE
                IF big > 9223372036854775807 OR big < -9223372036854775808
                    MOVE 1 TO found
                END-IF
                SUBTRACT 1 FROM ib
            END-PERFORM
        END-IF
    END-IF
    IF found = 1
        CALL "fp_from_int" USING nx-i fa
        CALL "fp_from_int" USING ny-i fb
        PERFORM FLOAT-ARITH
    ELSE
        MOVE T-INT TO r-t
        MOVE big TO r-i
    END-IF.

FLOAT-ARITH.
    MOVE T-FLOAT TO r-t
    EVALUATE op
        WHEN B-ADD CALL "fp_add" USING fa fb r-u
        WHEN B-SUB CALL "fp_sub" USING fa fb r-u
        WHEN B-MUL CALL "fp_mul" USING fa fb r-u
        WHEN B-DIV
            IF fb = 0 OR fb = 9223372036854775808
                CALL "rt_throw" USING "DivisionByZeroError\" "Division by zero\"
            ELSE
                CALL "fp_div" USING fa fb r-u
            END-IF
        WHEN B-POW CALL "fp_pow" USING fa fb r-u
    END-EVALUATE.

INTOPS.
    PERFORM TWO-NUMBERS
    CALL "op_intloss" USING nx
    CALL "op_intloss" USING ny
    CALL "val_int" USING nx ia
    CALL "val_int" USING ny ib
    MOVE T-INT TO r-t
    MOVE 0 TO r-h r-i
    EVALUATE op
        WHEN B-MOD
            IF ib = 0
                CALL "rt_throw" USING "DivisionByZeroError\" "Modulo by zero\"
            ELSE
                IF ib NOT = -1
                    DIVIDE ia BY ib GIVING iq REMAINDER r-i
                END-IF
            END-IF
        WHEN B-SHL WHEN B-SHR
            IF ib < 0
                CALL "rt_throw" USING "ArithmeticError\" "Bit shift by negative number\"
                EXIT PARAGRAPH
            END-IF
            IF op = B-SHL
                IF ib < 64
                    MOVE ia TO r-i
                    MOVE ib TO n
                    PERFORM n TIMES
                        ADD r-u TO r-u
                    END-PERFORM
                END-IF
            ELSE
                MOVE ia TO r-i
                IF ib > 63 MOVE 63 TO ib END-IF
                MOVE ib TO n
                PERFORM n TIMES
                    DIVIDE r-i BY 2 GIVING iq REMAINDER ir
                    IF ir < 0 SUBTRACT 1 FROM iq END-IF
                    MOVE iq TO r-i
                END-PERFORM
            END-IF
    END-EVALUATE.

BITOPS.
    IF x-t = T-STRING AND y-t = T-STRING
        PERFORM STRING-BITS
        EXIT PARAGRAPH
    END-IF
    PERFORM TWO-NUMBERS
    CALL "op_intloss" USING nx
    CALL "op_intloss" USING ny
    CALL "val_int" USING nx ia
    CALL "val_int" USING ny ib
    MOVE T-INT TO r-t
    MOVE 0 TO r-h
    MOVE ia TO r-i
    EVALUATE op
        WHEN B-BAND CALL "CBL_AND" USING ib r-i BY VALUE 8
        WHEN B-BOR CALL "CBL_OR" USING ib r-i BY VALUE 8
        WHEN B-BXOR CALL "CBL_XOR" USING ib r-i BY VALUE 8
    END-EVALUATE.

STRING-BITS.
    MOVE x-i TO l
    IF op = B-BOR
        IF y-i > l MOVE y-i TO l END-IF
    ELSE
        IF y-i < l MOVE y-i TO l END-IF
    END-IF
    MOVE T-STRING TO r-t
    MOVE g-htop TO r-h
    MOVE l TO r-i
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= l
        MOVE x"00" TO b1 b2
        IF i < x-i MOVE g-heap(x-h + i:1) TO b1 END-IF
        IF i < y-i MOVE g-heap(y-h + i:1) TO b2 END-IF
        EVALUATE op
            WHEN B-BAND CALL "CBL_AND" USING b1 b2 BY VALUE 1
            WHEN B-BOR CALL "CBL_OR" USING b1 b2 BY VALUE 1
            WHEN B-BXOR CALL "CBL_XOR" USING b1 b2 BY VALUE 1
        END-EVALUATE
        MOVE b2 TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM.

*> $a + $b: entries of a, then entries of b whose key is not in a
ARRAY-UNION.
    MOVE x-h TO h1
    MOVE y-h TO h2
    CALL "arr_clone" USING h1 n
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h2)
        COMPUTE slot = a-base(h2) + i
        IF e-kt(slot) NOT = 0
            CALL "arr_key" USING slot kv
            CALL "arr_find" USING n kv found
            IF found = 0
                MOVE e-val(slot) TO ev
                CALL "arr_share" USING ev
                CALL "arr_set" USING n kv ev
            END-IF
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO r-t
    MOVE n TO r-h
    MOVE 0 TO r-i.
END PROGRAM op_binary.

*> fp_pow x y r. Integer exponents multiply exactly in binary64 steps; other
*> exponents go through COMP-2.
IDENTIFICATION DIVISION.
PROGRAM-ID. fp_pow.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 e     BINARY-DOUBLE SIGNED.
01 m     BINARY-DOUBLE SIGNED.
01 back  BINARY-DOUBLE UNSIGNED.
01 basev BINARY-DOUBLE UNSIGNED.
01 one   BINARY-DOUBLE UNSIGNED VALUE 4607182418800017408.
01 acc   BINARY-DOUBLE UNSIGNED.
01 r2    BINARY-LONG.
01 cres  BINARY-LONG.
01 d1    COMP-2.
01 d1u   REDEFINES d1 BINARY-DOUBLE UNSIGNED.
01 d2    COMP-2.
01 d2u   REDEFINES d2 BINARY-DOUBLE UNSIGNED.
01 d3    COMP-2.
01 d3u   REDEFINES d3 BINARY-DOUBLE UNSIGNED.
LINKAGE SECTION.
01 px BINARY-DOUBLE UNSIGNED.
01 py BINARY-DOUBLE UNSIGNED.
01 pr BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING px py pr.
    CALL "fp_to_int" USING py e
    CALL "fp_from_int" USING e back
    CALL "fp_cmp" USING py back cres
    IF cres = 0 AND e < 1000000000000 AND e > -1000000000000
        MOVE e TO m
        IF m < 0 COMPUTE m = 0 - m END-IF
        MOVE px TO basev
        PERFORM POW-MUL
        IF e < 0
            IF acc = 9218868437227405312
                *> x**n overflowed (2**-1074): the reciprocal's power is exact
                CALL "fp_div" USING one px basev
                PERFORM POW-MUL
            ELSE
                CALL "fp_div" USING one acc acc
            END-IF
        END-IF
        MOVE acc TO pr
    ELSE
        MOVE px TO d1u
        MOVE py TO d2u
        IF d1 < 0
            MOVE 9221120237041090560 TO pr
        ELSE
            COMPUTE d3 = d1 ** d2
            MOVE d3u TO pr
        END-IF
    END-IF
    GOBACK.

*> acc = basev ** |e| by repeated squaring
POW-MUL.
    MOVE e TO m
    IF m < 0 COMPUTE m = 0 - m END-IF
    MOVE one TO acc
    PERFORM UNTIL m = 0
        DIVIDE m BY 2 GIVING m REMAINDER r2
        IF r2 = 1 CALL "fp_mul" USING acc basev acc END-IF
        IF m > 0 CALL "fp_mul" USING basev basev basev END-IF
    END-PERFORM.
END PROGRAM fp_pow.

*> op_unary op cell (in place)
IDENTIFICATION DIVISION.
PROGRAM-ID. op_unary.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 n.
   05 n-ty BINARY-LONG.
   05 n-hd BINARY-LONG.
   05 n-iv BINARY-DOUBLE SIGNED.
01 nu REDEFINES n.
   05 filler PIC X(8).
   05 n-uv BINARY-DOUBLE UNSIGNED.
01 st   BINARY-LONG.
01 i    BINARY-LONG.
01 l    BINARY-LONG.
01 o    BINARY-LONG.
01 flag BINARY-LONG.
01 b1   PIC X.
01 b1n  REDEFINES b1 BINARY-CHAR UNSIGNED.
01 utn  PIC X(48).
01 utnl BINARY-LONG.
01 umsg PIC X(128).
LINKAGE SECTION.
01 p-op BINARY-LONG.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
01 cu REDEFINES cell.
   05 filler PIC X(8).
   05 c-u BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING p-op cell.
    EVALUATE p-op
        WHEN U-NOT
            CALL "val_bool" USING cell flag
            IF flag = 1 MOVE T-FALSE TO c-t ELSE MOVE T-TRUE TO c-t END-IF
            MOVE 0 TO c-h c-i
        WHEN U-NEG WHEN U-PLUS
            CALL "val_num" USING cell n st
            IF st >= 2
                *> PHP compiles -x as x * -1 and +x as x * 1
                MOVE SPACES TO utn
                IF c-t = T-UOBJ
                    CALL "obj_class_name" USING c-h utn utnl
                ELSE
                    CALL "val_typename" USING cell utn
                END-IF
                INSPECT utn REPLACING ALL "\" BY SPACE
                MOVE SPACES TO umsg
                STRING "Unsupported operand types: " DELIMITED BY SIZE
                       utn DELIMITED BY SPACE
                       " * int\" DELIMITED BY SIZE INTO umsg
                CALL "rt_throw" USING "TypeError\" umsg
            END-IF
            IF st = 1 CALL "rt_warn" USING "A non-numeric value encountered\" END-IF
            MOVE n TO cell
            IF p-op = U-NEG
                IF c-t = T-INT
                    IF c-i = -9223372036854775808
                        MOVE T-FLOAT TO c-t
                        MOVE 4890909195324358656 TO c-u
                    ELSE
                        COMPUTE c-i = 0 - c-i
                    END-IF
                ELSE
                    IF c-u >= 9223372036854775808
                        SUBTRACT 9223372036854775808 FROM c-u
                    ELSE
                        ADD 9223372036854775808 TO c-u
                    END-IF
                END-IF
            END-IF
        WHEN U-BNOT
            EVALUATE c-t
                WHEN T-STRING
                    MOVE c-i TO l
                    MOVE g-htop TO o
                    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= l
                        MOVE g-heap(c-h + i:1) TO b1
                        COMPUTE b1n = 255 - b1n
                        MOVE b1 TO g-heap(g-htop:1)
                        ADD 1 TO g-htop
                    END-PERFORM
                    MOVE o TO c-h
                WHEN T-INT
                    COMPUTE c-i = -1 - c-i
                WHEN T-FLOAT
                    CALL "val_int" USING cell n-iv
                    MOVE T-INT TO c-t
                    COMPUTE c-i = -1 - n-iv
                WHEN OTHER
                    CALL "rt_throw" USING "TypeError\" "Cannot perform bitwise not on this type\"
            END-EVALUATE
    END-EVALUATE
    GOBACK.
END PROGRAM op_unary.

*> op_cast type cell (in place)
IDENTIFICATION DIVISION.
PROGRAM-ID. op_cast.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
01 iv    BINARY-DOUBLE SIGNED.
01 fv    BINARY-DOUBLE UNSIGNED.
01 fvs   REDEFINES fv BINARY-DOUBLE SIGNED.
01 flag  BINARY-LONG.
01 h     BINARY-LONG.
01 st    BINARY-LONG.
01 pr    BINARY-LONG.
01 src   BINARY-LONG.
01 sl    BINARY-LONG.
01 sx    BINARY-LONG.
01 pq    BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==vc==.
LINKAGE SECTION.
01 p-type BINARY-LONG.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-type cell.
    EVALUATE p-type
        WHEN T-INT
            CALL "val_int_cast" USING cell iv
            MOVE T-INT TO c-t
            MOVE 0 TO c-h
            MOVE iv TO c-i
        WHEN T-FLOAT
            CALL "val_float" USING cell fv
            MOVE T-FLOAT TO c-t
            MOVE 0 TO c-h
            MOVE fvs TO c-i
        WHEN T-TRUE
            CALL "val_bool" USING cell flag
            IF flag = 1 MOVE T-TRUE TO c-t ELSE MOVE T-FALSE TO c-t END-IF
            MOVE 0 TO c-h c-i
        WHEN T-STRING
            CALL "val_str" USING cell cell
        WHEN T-ARRAY
            IF c-t NOT = T-ARRAY
                MOVE cell TO v
                IF v-t = T-UOBJ OR v-t = T-OBJECT
                    *> an object becomes its properties, keys mangled as stored
                    CALL "arr_alloc" USING h
                    MOVE 0 TO src
                    IF v-t = T-UOBJ MOVE uo-props(v-h) TO src END-IF
                    IF src NOT = 0
                        PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src)
                            COMPUTE sx = a-base(src) + sl
                            IF e-kt(sx) NOT = 0 AND e-t(sx) NOT = T-UNDEF
                                CALL "arr_key" USING sx kc
                                CALL "arr_norm_key" USING kc kc st
                                CALL "val_deref" USING e-val(sx) vc
                                IF vc-t = T-ARRAY CALL "arr_share" USING vc END-IF
                                CALL "arr_set" USING h kc vc
                            END-IF
                        END-PERFORM
                    END-IF
                    MOVE T-ARRAY TO c-t
                    MOVE h TO c-h
                    MOVE 0 TO c-i
                    GOBACK
                END-IF
                CALL "arr_alloc" USING h
                IF v-t NOT = T-NULL
                    CALL "arr_append" USING h v st
                END-IF
                MOVE T-ARRAY TO c-t
                MOVE h TO c-h
                MOVE 0 TO c-i
            END-IF
        WHEN T-NULL
            MOVE T-NULL TO c-t
            MOVE 0 TO c-h c-i
        WHEN T-OBJECT
            *> (object) array: a stdClass whose properties are the elements.
            *> Keys "\0Class\0name" and "\0*\0name" become "name".
            IF c-t = T-UOBJ
                CONTINUE
            ELSE
                IF c-t NOT = T-ARRAY AND c-t NOT = T-NULL
                    CALL "unsupported" USING "object cast\"
                    GOBACK
                END-IF
                IF g-nuobj >= 300000
                    CALL "unsupported" USING "more than 300000 objects\"
                    GOBACK
                END-IF
                ADD 1 TO g-nuobj
                MOVE 2 TO uo-cls(g-nuobj)
                MOVE 0 TO uo-ts(g-nuobj)
                CALL "arr_alloc" USING pr
                IF c-t = T-ARRAY
                    MOVE c-h TO src
                    PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src)
                        COMPUTE sx = a-base(src) + sl
                        IF e-kt(sx) NOT = 0
                            IF e-kt(sx) = 1
                                MOVE T-INT TO kc-t
                                MOVE 0 TO kc-h
                                MOVE e-ki(sx) TO kc-i
                            ELSE
                                MOVE T-STRING TO kc-t
                                MOVE e-kh(sx) TO kc-h
                                MOVE e-ki(sx) TO kc-i
                                IF kc-i >= 2 AND g-heap(kc-h:1) = X"00"
                                    MOVE 2 TO pq
                                    PERFORM UNTIL pq > kc-i
                                            OR g-heap(kc-h + pq - 1:1) = X"00"
                                        ADD 1 TO pq
                                    END-PERFORM
                                    IF pq < kc-i
                                        COMPUTE kc-h = kc-h + pq
                                        COMPUTE kc-i = kc-i - pq
                                    END-IF
                                END-IF
                            END-IF
                            MOVE e-val(sx) TO vc
                            CALL "arr_share" USING vc
                            CALL "arr_set" USING pr kc vc
                        END-IF
                    END-PERFORM
                END-IF
                MOVE pr TO uo-props(g-nuobj)
                MOVE T-UOBJ TO c-t
                MOVE g-nuobj TO c-h
                MOVE 0 TO c-i
            END-IF
        WHEN OTHER
            CALL "unsupported" USING "object cast\"
    END-EVALUATE
    GOBACK.
END PROGRAM op_cast.
