>>SOURCE FORMAT IS FREE
*> array_merge_recursive(array ...): like array_merge, but when a string key
*> occurs in several arrays, its values are merged recursively into an array.
*> amr_into dst src: merge the entries of array src into array dst (recursive).
IDENTIFICATION DIVISION.
PROGRAM-ID. amr_into IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
*> handles of the arrays being merged, outermost first: a source array that
*> is already among them is a cycle (a reference back to an ancestor)
01 amr-depth BINARY-LONG VALUE 0.
01 amr-stack BINARY-LONG OCCURS 256 TIMES.
01 amr-j     BINARY-LONG.
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==k==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ex==.
COPY "cell.cpy" REPLACING ==:X:== BY ==na==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ck==.
01 ci    BINARY-LONG.
01 cs    BINARY-LONG.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 s     BINARY-LONG.
01 st    BINARY-LONG.
01 nh    BINARY-LONG.
01 cy    BINARY-LONG.
LINKAGE SECTION.
01 dst BINARY-LONG.
01 src BINARY-LONG.
PROCEDURE DIVISION USING dst src.
    PERFORM VARYING amr-j FROM 1 BY 1 UNTIL amr-j > amr-depth
        IF amr-stack(amr-j) = src
            CALL "rt_throw" USING "Error\" "Recursion detected\"
            GOBACK
        END-IF
    END-PERFORM
    IF amr-depth >= 256
        CALL "rt_throw" USING "Error\" "Recursion detected\"
        GOBACK
    END-IF
    ADD 1 TO amr-depth
    MOVE src TO amr-stack(amr-depth)
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(src) OR g-halt NOT = 0
        COMPUTE slot = a-base(src) + i
        IF e-kt(slot) NOT = 0
            CALL "val_deref" USING e-val(slot) v
            CALL "arr_share" USING v
            IF e-kt(slot) = 1
                CALL "arr_append" USING dst v st
            ELSE
                CALL "arr_key" USING slot k
                CALL "arr_find" USING dst k s
                IF s = 0
                    CALL "arr_set" USING dst k v
                ELSE
                    CALL "val_deref" USING e-val(s) ex
                    IF ex-t = T-UOBJ OR ex-t = T-OBJECT
                        CALL "amr_props" USING ex
                    END-IF
                    IF v-t = T-UOBJ OR v-t = T-OBJECT
                        CALL "amr_props" USING v
                    END-IF
                    *> merging an array into an array that reaches itself would never end
                    IF ex-t = T-ARRAY AND v-t = T-ARRAY
                        CALL "amr_cyc" USING ex-h cy
                        IF cy NOT = 0
                            CALL "rt_throw" USING "Error\" "Recursion detected\"
                            SUBTRACT 1 FROM amr-depth
                            GOBACK
                        END-IF
                    END-IF
                    *> build a fresh array holding the old value, then merge the new one in
                    CALL "arr_alloc" USING nh
                    IF ex-t = T-ARRAY
                        *> the old array is copied with its keys kept (not renumbered)
                        PERFORM VARYING ci FROM 0 BY 1 UNTIL ci >= a-used(ex-h)
                            COMPUTE cs = a-base(ex-h) + ci
                            IF e-kt(cs) NOT = 0
                                CALL "val_deref" USING e-val(cs) cv
                                CALL "arr_share" USING cv
                                CALL "arr_key" USING cs ck
                                CALL "arr_set" USING nh ck cv
                            END-IF
                        END-PERFORM
                        *> keep the old array's next free integer key (an unset
                        *> at the end leaves it past the last key)
                        IF a-next(ex-h) > a-next(nh)
                            MOVE a-next(ex-h) TO a-next(nh)
                        END-IF
                    ELSE IF ex-t = T-UOBJ OR ex-t = T-OBJECT
                        *> an object becomes an array of its properties
                        *> (none are enumerated here), so the old value is dropped.
                        *> null is kept as the first element: [null, new]
                        CONTINUE
                    ELSE
                        CALL "arr_share" USING ex
                        CALL "arr_append" USING nh ex st
                    END-IF
                    END-IF
                    IF v-t = T-ARRAY
                        CALL "amr_into" USING nh v-h
                    ELSE
                        CALL "arr_append" USING nh v st
                    END-IF
                    MOVE T-ARRAY TO na-t
                    MOVE nh TO na-h
                    MOVE 0 TO na-i
                    CALL "arr_set" USING dst k na
                END-IF
            END-IF
        END-IF
    END-PERFORM
    SUBTRACT 1 FROM amr-depth
    GOBACK.
END PROGRAM amr_into.

*> amr_props cell: an object cell becomes an array of its properties (numeric
*> names become int keys, as in (array) casts)
IDENTIFICATION DIVISION.
PROGRAM-ID. amr_props.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kn==.
COPY "cell.cpy" REPLACING ==:X:== BY ==vc==.
01 nh    BINARY-LONG.
01 src   BINARY-LONG.
01 sl    BINARY-LONG.
01 sx    BINARY-LONG.
01 okn   BINARY-LONG.
LINKAGE SECTION.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING cell.
    CALL "arr_alloc" USING nh
    MOVE 0 TO src
    IF c-t = T-UOBJ
        MOVE uo-props(c-h) TO src
    END-IF
    IF src NOT = 0
        PERFORM VARYING sl FROM 0 BY 1 UNTIL sl >= a-used(src)
            COMPUTE sx = a-base(src) + sl
            IF e-kt(sx) NOT = 0
                CALL "arr_key" USING sx kc
                CALL "arr_norm_key" USING kc kn okn
                MOVE e-val(sx) TO vc
                CALL "arr_share" USING vc
                CALL "arr_set" USING nh kn vc
            END-IF
        END-PERFORM
    END-IF
    MOVE T-ARRAY TO c-t
    MOVE nh TO c-h
    MOVE 0 TO c-i
    GOBACK.
END PROGRAM amr_props.

*> amr_cyc h flag: flag 1 when array h reaches itself through its values
*> (objects count through their properties)
IDENTIFICATION DIVISION.
PROGRAM-ID. amr_cyc IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 cy-depth BINARY-LONG VALUE 0.
01 cy-path  BINARY-LONG OCCURS 256 TIMES.
01 cy-j     BINARY-LONG.
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 sub   BINARY-LONG.
01 f     BINARY-LONG.
LINKAGE SECTION.
01 h    BINARY-LONG.
01 flag BINARY-LONG.
PROCEDURE DIVISION USING h flag.
    MOVE 0 TO flag
    PERFORM VARYING cy-j FROM 1 BY 1 UNTIL cy-j > cy-depth
        IF cy-path(cy-j) = h
            MOVE 1 TO flag
            GOBACK
        END-IF
    END-PERFORM
    IF cy-depth >= 256
        MOVE 1 TO flag
        GOBACK
    END-IF
    ADD 1 TO cy-depth
    MOVE h TO cy-path(cy-depth)
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR flag NOT = 0
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "val_deref" USING e-val(slot) v
            MOVE 0 TO sub
            IF v-t = T-ARRAY
                MOVE v-h TO sub
            END-IF
            IF v-t = T-UOBJ
                MOVE uo-props(v-h) TO sub
            END-IF
            IF sub NOT = 0
                CALL "amr_cyc" USING sub f
                IF f NOT = 0
                    MOVE 1 TO flag
                END-IF
            END-IF
        END-IF
    END-PERFORM
    SUBTRACT 1 FROM cy-depth
    GOBACK.
END PROGRAM amr_cyc.

>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_merge_recursive.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 ok    BINARY-LONG.
01 n     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "arr_alloc" USING h2
    PERFORM VARYING n FROM 1 BY 1 UNTIL n > BI-ARGC
        CALL "bi_array_arg" USING BI-CALL n h ok
        IF ok = 0 GOBACK END-IF
        CALL "amr_into" USING h2 h
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_merge_recursive.
