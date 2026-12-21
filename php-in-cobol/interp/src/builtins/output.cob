>>SOURCE FORMAT IS FREE
*> var_dump, print_r, var_export and output buffering.

*> dump_value cell indent style: style 1 var_dump, 2 print_r, 3 var_export
IDENTIFICATION DIVISION.
PROGRAM-ID. dump_value IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 spaces-buf PIC X(512) VALUE SPACES.
01 num-buf    PIC X(64).
01 num-len    BINARY-LONG.
01 ed         PIC -(18)9.
01 short-p    BINARY-LONG VALUE -1.
01 long-p     BINARY-LONG VALUE 14.
01 bits       BINARY-DOUBLE UNSIGNED.
01 bits-s     REDEFINES bits BINARY-DOUBLE SIGNED.
01 nl-ch      PIC X VALUE x"0A".
01 one-l      BINARY-LONG VALUE 1.
01 three-l    BINARY-LONG VALUE 3.
LOCAL-STORAGE SECTION.
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
01 kv.
   05 kv-t BINARY-LONG.
   05 kv-h BINARY-LONG.
   05 kv-i BINARY-DOUBLE SIGNED.
01 h     BINARY-LONG.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 ind   BINARY-LONG.
01 ind2  BINARY-LONG.
01 b     BINARY-LONG.
01 sty   BINARY-LONG.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==cell==.
01 p-indent BINARY-LONG.
01 p-style  BINARY-LONG.
PROCEDURE DIVISION USING cell p-indent p-style.
    MOVE p-indent TO ind
    MOVE p-style TO sty
    IF cell-t = T-REF
        MOVE cell-h TO b
        MOVE g-box(b) TO v
    ELSE
        MOVE cell TO v
    END-IF
    IF ind > 200
        CALL "out_text" USING "*RECURSION*\"
        GOBACK
    END-IF
    EVALUATE sty
        WHEN 1 PERFORM VAR-DUMP
        WHEN 2 PERFORM PRINT-R
        WHEN OTHER PERFORM VAR-EXPORT
    END-EVALUATE
    GOBACK.

PAD.
    IF ind2 > 0 CALL "out_bytes" USING spaces-buf ind2 END-IF.

INT-TEXT.
    MOVE v-i TO ed
    MOVE FUNCTION TRIM(ed) TO num-buf
    MOVE 0 TO num-len
    INSPECT num-buf TALLYING num-len FOR CHARACTERS BEFORE INITIAL SPACE.

FLOAT-TEXT-SHORT.
    MOVE v-i TO bits-s
    CALL "fp_format" USING bits short-p num-buf num-len.

*> var_export and json style floats keep a decimal point
ADD-POINT.
    MOVE 0 TO i
    INSPECT num-buf(1:num-len) TALLYING i FOR ALL "." ALL "E" ALL "N"
    IF i = 0
        MOVE ".0" TO num-buf(num-len + 1:2)
        ADD 2 TO num-len
    END-IF.

VAR-DUMP.
    MOVE ind TO ind2
    PERFORM PAD
    EVALUATE v-t
        WHEN T-INT
            PERFORM INT-TEXT
            CALL "out_text" USING "int(\"
            CALL "out_bytes" USING num-buf num-len
            CALL "out_text" USING ")\"
        WHEN T-FLOAT
            PERFORM FLOAT-TEXT-SHORT
            CALL "out_text" USING "float(\"
            CALL "out_bytes" USING num-buf num-len
            CALL "out_text" USING ")\"
        WHEN T-STRING
            MOVE v-i TO ed
            MOVE FUNCTION TRIM(ed) TO num-buf
            MOVE 0 TO num-len
            INSPECT num-buf TALLYING num-len FOR CHARACTERS BEFORE INITIAL SPACE
            CALL "out_text" USING "string(\"
            CALL "out_bytes" USING num-buf num-len
            CALL "out_bytes" USING ') "' three-l
            CALL "out_str" USING v
            CALL "out_bytes" USING '"' one-l
        WHEN T-TRUE CALL "out_text" USING "bool(true)\"
        WHEN T-FALSE CALL "out_text" USING "bool(false)\"
        WHEN T-ARRAY
            MOVE v-h TO h
            MOVE a-n(h) TO ed
            MOVE FUNCTION TRIM(ed) TO num-buf
            MOVE 0 TO num-len
            INSPECT num-buf TALLYING num-len FOR CHARACTERS BEFORE INITIAL SPACE
            CALL "out_text" USING "array(\"
            CALL "out_bytes" USING num-buf num-len
            CALL "out_text" USING ") {\"
            CALL "out_bytes" USING nl-ch one-l
            COMPUTE ind2 = ind + 2
            PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
                COMPUTE slot = a-base(h) + i
                IF e-kt(slot) NOT = 0
                    COMPUTE ind2 = ind + 2
                    PERFORM PAD
                    CALL "arr_key" USING slot kv
                    IF kv-t = T-INT
                        MOVE kv-i TO ed
                        MOVE FUNCTION TRIM(ed) TO num-buf
                        MOVE 0 TO num-len
                        INSPECT num-buf TALLYING num-len FOR CHARACTERS BEFORE INITIAL SPACE
                        CALL "out_text" USING "[\"
                        CALL "out_bytes" USING num-buf num-len
                        CALL "out_text" USING "]=>\"
                    ELSE
                        CALL "out_text" USING '["\'
                        CALL "out_str" USING kv
                        CALL "out_text" USING '"]=>\'
                    END-IF
                    CALL "out_bytes" USING nl-ch one-l
                    COMPUTE ind2 = ind + 2
                    CALL "dump_value" USING e-val(slot) ind2 sty
                END-IF
            END-PERFORM
            MOVE ind TO ind2
            PERFORM PAD
            CALL "out_text" USING "}\"
        WHEN T-CLOSURE
            MOVE v-h TO ed
            MOVE FUNCTION TRIM(ed) TO num-buf
            MOVE 0 TO num-len
            INSPECT num-buf TALLYING num-len FOR CHARACTERS BEFORE INITIAL SPACE
            CALL "out_text" USING "object(Closure)#\"
            CALL "out_bytes" USING num-buf num-len
            CALL "out_text" USING " (0) {\"
            CALL "out_bytes" USING nl-ch one-l
            MOVE ind TO ind2
            PERFORM PAD
            CALL "out_text" USING "}\"
        WHEN OTHER CALL "out_text" USING "NULL\"
    END-EVALUATE
    CALL "out_bytes" USING nl-ch one-l.

PRINT-R.
    EVALUATE v-t
        WHEN T-ARRAY
            MOVE v-h TO h
            CALL "out_text" USING "Array\"
            CALL "out_bytes" USING nl-ch one-l
            MOVE ind TO ind2
            PERFORM PAD
            CALL "out_text" USING "(\"
            CALL "out_bytes" USING nl-ch one-l
            PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
                COMPUTE slot = a-base(h) + i
                IF e-kt(slot) NOT = 0
                    COMPUTE ind2 = ind + 4
                    PERFORM PAD
                    CALL "arr_key" USING slot kv
                    CALL "out_text" USING "[\"
                    CALL "val_str" USING kv kv
                    CALL "out_str" USING kv
                    CALL "out_text" USING "] => \"
                    COMPUTE ind2 = ind + 8
                    CALL "dump_value" USING e-val(slot) ind2 sty
                    CALL "out_bytes" USING nl-ch one-l
                END-IF
            END-PERFORM
            MOVE ind TO ind2
            PERFORM PAD
            CALL "out_text" USING ")\"
            CALL "out_bytes" USING nl-ch one-l
        WHEN T-CLOSURE
            CALL "out_text" USING "Closure Object\"
        WHEN OTHER
            CALL "val_str" USING v v
            CALL "out_str" USING v
    END-EVALUATE.

VAR-EXPORT.
    EVALUATE v-t
        WHEN T-INT
            PERFORM INT-TEXT
            CALL "out_bytes" USING num-buf num-len
        WHEN T-FLOAT
            PERFORM FLOAT-TEXT-SHORT
            PERFORM ADD-POINT
            CALL "out_bytes" USING num-buf num-len
        WHEN T-STRING
            CALL "out_text" USING "'\"
            PERFORM VARYING i FROM 0 BY 1 UNTIL i >= v-i
                IF g-heap(v-h + i:1) = "'" OR g-heap(v-h + i:1) = "\"
                    CALL "out_bytes" USING "\" one-l
                END-IF
                CALL "out_bytes" USING g-heap(v-h + i:1) one-l
            END-PERFORM
            CALL "out_text" USING "'\"
        WHEN T-TRUE CALL "out_text" USING "true\"
        WHEN T-FALSE CALL "out_text" USING "false\"
        WHEN T-ARRAY
            MOVE v-h TO h
            CALL "out_text" USING "array (\"
            CALL "out_bytes" USING nl-ch one-l
            PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
                COMPUTE slot = a-base(h) + i
                IF e-kt(slot) NOT = 0
                    COMPUTE ind2 = ind + 2
                    PERFORM PAD
                    CALL "arr_key" USING slot kv
                    CALL "dump_value" USING kv ind2 sty
                    CALL "out_text" USING " => \"
                    CALL "val_deref" USING e-val(slot) kv
                    IF kv-t = T-ARRAY
                        CALL "out_bytes" USING nl-ch one-l
                        COMPUTE ind2 = ind + 2
                        PERFORM PAD
                    END-IF
                    COMPUTE ind2 = ind + 2
                    CALL "dump_value" USING e-val(slot) ind2 sty
                    CALL "out_text" USING ",\"
                    CALL "out_bytes" USING nl-ch one-l
                END-IF
            END-PERFORM
            MOVE ind TO ind2
            PERFORM PAD
            CALL "out_text" USING ")\"
        WHEN T-CLOSURE
            CALL "out_text" USING "Closure::__set_state(array(\"
            CALL "out_bytes" USING nl-ch one-l
            CALL "out_text" USING "   ))\"
        WHEN OTHER CALL "out_text" USING "NULL\"
    END-EVALUATE.
END PROGRAM dump_value.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_var_dump.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 i     BINARY-LONG.
01 zero-n BINARY-LONG VALUE 0.
01 style BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > BI-ARGC
        CALL "bi_arg" USING BI-CALL i v
        CALL "dump_value" USING v zero-n style
    END-PERFORM
    GOBACK.
END PROGRAM bi_var_dump.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_print_r.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 zero-n BINARY-LONG VALUE 0.
01 ret   BINARY-LONG.
01 ok    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL two-n v
    CALL "val_bool" USING v ret
    CALL "bi_arg" USING BI-CALL one-n v
    IF ret = 1
        CALL "ob_push"
        CALL "dump_value" USING v zero-n two-n
        CALL "ob_pop_string" USING BI-RESULT
    ELSE
        CALL "dump_value" USING v zero-n two-n
        CALL "bi_ret_bool" USING BI-CALL one-n
    END-IF
    GOBACK.
END PROGRAM bi_print_r.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_var_export.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ret   BINARY-LONG.
01 ok    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL two-n v
    CALL "val_bool" USING v ret
    CALL "bi_arg" USING BI-CALL one-n v
    IF ret = 1
        CALL "ob_push"
        CALL "dump_value" USING v zero-n three-n
        CALL "ob_pop_string" USING BI-RESULT
    ELSE
        CALL "dump_value" USING v zero-n three-n
    END-IF
    GOBACK.
END PROGRAM bi_var_export.

*> ---- output buffering -----------------------------------------------------
IDENTIFICATION DIVISION.
PROGRAM-ID. ob_push.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
PROCEDURE DIVISION.
    IF g-oblvl >= 63
        CALL "rt_fatal_msg" USING "too many output buffers\"
        GOBACK
    END-IF
    ADD 1 TO g-oblvl
    MOVE g-obtop TO g-obs(g-oblvl)
    GOBACK.
END PROGRAM ob_push.

*> ob_contents out: string copy of the innermost buffer
IDENTIFICATION DIVISION.
PROGRAM-ID. ob_contents.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 l BINARY-LONG.
01 o BINARY-LONG.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-out==.
PROCEDURE DIVISION USING p-out.
    IF g-oblvl = 0
        MOVE T-FALSE TO p-out-t
        MOVE 0 TO p-out-h p-out-i
        GOBACK
    END-IF
    COMPUTE l = g-obtop - g-obs(g-oblvl)
    COMPUTE o = g-obs(g-oblvl) + 1
    CALL "str_make" USING g-ob(o:1) l p-out
    GOBACK.
END PROGRAM ob_contents.

*> ob_pop_string out: contents of the innermost buffer, then discard it
IDENTIFICATION DIVISION.
PROGRAM-ID. ob_pop_string.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-out==.
PROCEDURE DIVISION USING p-out.
    CALL "ob_contents" USING p-out
    IF g-oblvl > 0
        MOVE g-obs(g-oblvl) TO g-obtop
        SUBTRACT 1 FROM g-oblvl
    END-IF
    GOBACK.
END PROGRAM ob_pop_string.

*> ob_end flush: close the innermost buffer, keeping its output when flush = 1
IDENTIFICATION DIVISION.
PROGRAM-ID. ob_end.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 l BINARY-LONG.
01 o BINARY-LONG.
LINKAGE SECTION.
01 p-flush BINARY-LONG.
PROCEDURE DIVISION USING p-flush.
    IF g-oblvl = 0 GOBACK END-IF
    IF p-flush = 0
        MOVE g-obs(g-oblvl) TO g-obtop
    ELSE
        IF g-oblvl = 1
            COMPUTE l = g-obtop - g-obs(1)
            COMPUTE o = g-obs(1) + 1
            IF l > 0
                DISPLAY g-ob(o:l) WITH NO ADVANCING
            END-IF
            MOVE g-obs(1) TO g-obtop
        END-IF
    END-IF
    SUBTRACT 1 FROM g-oblvl
    GOBACK.
END PROGRAM ob_end.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ob_start.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 one-n BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    IF BI-ARGC > 0
        DISPLAY "UNSUPPORTED: ob_start with a callback" UPON SYSERR
    END-IF
    CALL "ob_push"
    CALL "bi_ret_bool" USING BI-CALL one-n
    GOBACK.
END PROGRAM bi_ob_start.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ob_get_contents.
DATA DIVISION.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "ob_contents" USING BI-RESULT
    GOBACK.
END PROGRAM bi_ob_get_contents.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ob_get_clean.
DATA DIVISION.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "ob_pop_string" USING BI-RESULT
    GOBACK.
END PROGRAM bi_ob_get_clean.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ob_end_clean.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 zero-n BINARY-LONG VALUE 0.
01 one-n BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "ob_end" USING zero-n
    CALL "bi_ret_bool" USING BI-CALL one-n
    GOBACK.
END PROGRAM bi_ob_end_clean.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ob_end_flush.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 one-n BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "ob_end" USING one-n
    CALL "bi_ret_bool" USING BI-CALL one-n
    GOBACK.
END PROGRAM bi_ob_end_flush.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ob_get_level.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_ret_len" USING BI-CALL g-oblvl
    GOBACK.
END PROGRAM bi_ob_get_level.
