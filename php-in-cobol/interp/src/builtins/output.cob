>>SOURCE FORMAT IS FREE
*> var_dump, print_r, var_export and output buffering.

*> dump_value cell indent style: style 1 var_dump, 2 print_r, 3 var_export
IDENTIFICATION DIVISION.
PROGRAM-ID. dump_value IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 open-f BINARY-LONG.
01 l4     BINARY-LONG VALUE 4.
01 l5     BINARY-LONG VALUE 5.
01 bslash PIC X VALUE "\".
COPY "defs.cpy".
COPY "state.cpy".
01 spaces-buf PIC X(512) VALUE SPACES.
01 num-buf    PIC X(800).
01 num-len    BINARY-LONG.
01 ed         PIC -(20)9.
01 short-p    BINARY-LONG VALUE -1.
01 long-p     BINARY-LONG VALUE 14.
01 bits       BINARY-DOUBLE UNSIGNED.
01 bits-s     REDEFINES bits BINARY-DOUBLE SIGNED.
01 nl-ch      PIC X VALUE x"0A".
01 one-l      BINARY-LONG VALUE 1.
01 three-l    BINARY-LONG VALUE 3.
01 twelve-l   BINARY-LONG VALUE 12.
01 nul-txt    PIC X(12) VALUE X"27202E20225C3022202E2027".
*> arrays being dumped, outermost first: a nested array already on this path is *RECURSION*
01 dv-tab.
   05 dv-path BINARY-LONG OCCURS 256.
01 dv-depth   BINARY-LONG VALUE 0.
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
01 amp   BINARY-LONG.
01 hold-n BINARY-LONG.
01 vis    BINARY-LONG.
01 kj     BINARY-LONG.
01 pk     BINARY-LONG.
01 ocls   BINARY-LONG.
01 ost    BINARY-LONG.
01 opp    BINARY-LONG.
01 ocount BINARY-LONG.
01 opath  BINARY-LONG.
01 ovis   BINARY-LONG.
01 ocoff  BINARY-LONG.
01 oclen  BINARY-LONG.
01 dbg-name PIC X(48) VALUE "__debuginfo".
01 dbg-mm   BINARY-LONG.
01 dbg-argc BINARY-LONG.
01 dbg-five BINARY-LONG VALUE 5.
01 dbg-args PIC X(256).
01 dbg-res.
   05 dbg-res-t BINARY-LONG.
   05 dbg-res-h BINARY-LONG.
   05 dbg-res-i BINARY-DOUBLE SIGNED.
01 onm.
   05 onm-t BINARY-LONG.
   05 onm-h BINARY-LONG.
   05 onm-i BINARY-DOUBLE SIGNED.
01 onm-l  BINARY-LONG.
01 onp    BINARY-LONG.
01 dpush  BINARY-LONG.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==cell==.
01 p-indent BINARY-LONG.
01 p-style  BINARY-LONG.
PROCEDURE DIVISION USING cell p-indent p-style.
    MOVE p-indent TO ind
    MOVE p-style TO sty
    MOVE 0 TO amp
    IF cell-t = T-REF
        *> an array element shows & while its reference has other holders
        IF ind > 0 AND sty = 1
            MOVE cell-h TO b
            CALL "rc_holders" USING b hold-n
            IF hold-n > 1 MOVE 1 TO amp END-IF
        END-IF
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
        WHEN 4 PERFORM VAR-DUMP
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

*> is the array in v already being dumped by an enclosing level? sets onp
ON-PATH.
    MOVE 0 TO onp
    PERFORM VARYING pk FROM 1 BY 1 UNTIL pk > dv-depth OR onp = 1
        IF dv-path(pk) = v-h MOVE 1 TO onp END-IF
    END-PERFORM.

VAR-DUMP.
    MOVE ind TO ind2
    PERFORM PAD
    IF v-t = T-ARRAY
        PERFORM ON-PATH
        IF onp = 1
            CALL "out_text" USING "*RECURSION*\"
            CALL "out_bytes" USING nl-ch one-l
            EXIT PARAGRAPH
        END-IF
    END-IF
    IF amp = 1 CALL "out_text" USING "&\" END-IF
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
            *> debug_zval_dump (style 4) marks strings; literals are taken as interned
            IF sty = 4 CALL "out_text" USING " interned\" END-IF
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
            IF sty = 4
                CALL "out_text" USING ") refcount(2){\"
            ELSE
                CALL "out_text" USING ") {\"
            END-IF
            CALL "out_bytes" USING nl-ch one-l
            MOVE 0 TO dpush
            IF dv-depth < 256
                ADD 1 TO dv-depth
                MOVE h TO dv-path(dv-depth)
                MOVE 1 TO dpush
            END-IF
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
            IF dpush = 1
                SUBTRACT 1 FROM dv-depth
            END-IF
            MOVE ind TO ind2
            PERFORM PAD
            CALL "out_text" USING "}\"
        WHEN T-UOBJ
            PERFORM DUMP-OBJECT
        WHEN T-RES
            MOVE v-h TO ed
            MOVE FUNCTION TRIM(ed) TO num-buf
            MOVE 0 TO num-len
            INSPECT num-buf TALLYING num-len FOR CHARACTERS BEFORE INITIAL SPACE
            CALL "out_text" USING "resource(\"
            CALL "out_bytes" USING num-buf num-len
            CALL "stream_open" USING v-h open-f
            IF open-f = 1
                CALL "out_text" USING ") of type (stream)\"
            ELSE
                CALL "out_text" USING ") of type (Unknown)\"
            END-IF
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
        WHEN T-UOBJ
            PERFORM PRINT-OBJECT
        WHEN T-CLOSURE
            CALL "out_text" USING "Closure Object\"
        WHEN OTHER
            CALL "val_str" USING v v
            CALL "out_str" USING v
    END-EVALUATE.

VAR-EXPORT.
    EVALUATE v-t
        WHEN T-INT
            IF v-i = -9223372036854775808
                *> PHP writes the minimum int this way: a bare literal would parse as a float
                CALL "out_text" USING "-9223372036854775807-1\"
            ELSE
                PERFORM INT-TEXT
                CALL "out_bytes" USING num-buf num-len
            END-IF
        WHEN T-FLOAT
            PERFORM FLOAT-TEXT-SHORT
            PERFORM ADD-POINT
            CALL "out_bytes" USING num-buf num-len
        WHEN T-STRING
            CALL "out_text" USING "'\"
            PERFORM VARYING i FROM 0 BY 1 UNTIL i >= v-i
                IF g-heap(v-h + i:1) = x"00"
                    *> PHP writes each NUL byte as ' . "\0" . '
                    CALL "out_text" USING "' . ""\"
                    CALL "out_bytes" USING "\" one-l
                    CALL "out_text" USING "0"" . '\"
                ELSE
                    IF g-heap(v-h + i:1) = "'" OR g-heap(v-h + i:1) = "\"
                        CALL "out_bytes" USING "\" one-l
                    END-IF
                    CALL "out_bytes" USING g-heap(v-h + i:1) one-l
                END-IF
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
                    IF kv-t = T-STRING
                        *> a string key: a NUL byte is written as ' . "\0" . '
                        CALL "out_text" USING "'\"
                        PERFORM VARYING kj FROM 0 BY 1 UNTIL kj >= kv-i
                            IF g-heap(kv-h + kj:1) = "'" OR g-heap(kv-h + kj:1) = "\"
                                CALL "out_bytes" USING "\" one-l
                            END-IF
                            IF g-heap(kv-h + kj:1) = x"00"
                                CALL "out_bytes" USING nul-txt twelve-l
                            ELSE
                                CALL "out_bytes" USING g-heap(kv-h + kj:1) one-l
                            END-IF
                        END-PERFORM
                        CALL "out_text" USING "'\"
                    ELSE
                        CALL "dump_value" USING kv ind2 sty
                    END-IF
                    CALL "out_text" USING " => \"
                    CALL "val_deref" USING e-val(slot) kv
                    IF kv-t = T-ARRAY OR kv-t = T-UOBJ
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
        WHEN T-UOBJ
            PERFORM EXPORT-OBJECT
        WHEN T-CLOSURE
            CALL "out_text" USING "Closure::__set_state(array(\"
            CALL "out_bytes" USING nl-ch one-l
            CALL "out_text" USING "   ))\"
        WHEN OTHER CALL "out_text" USING "NULL\"
    END-EVALUATE.

*> the next property of the object's array h from i on: its name (onm) with
*> visibility ovis (1 public, 2 protected, 3 private of class ocoff/oclen),
*> ost 0 a value, 1 uninitialized typed (opp), -1 to skip
NEXT-PROP.
    COMPUTE slot = a-base(h) + i
    MOVE -1 TO ost
    IF e-kt(slot) = 0 EXIT PARAGRAPH END-IF
    CALL "arr_key" USING slot kv
    CALL "prop_unmangle" USING kv onm ovis ocoff oclen
    MOVE 0 TO ost
    IF e-t(slot) = T-UNDEF
        MOVE -1 TO ost
        IF onm-t = T-STRING
            MOVE onm-i TO onm-l
            CALL "tab_get" USING uc-props(ocls) onm-h onm-l opp
            IF opp NOT = 0
                IF pp-tl(opp) NOT = 0 MOVE 1 TO ost END-IF
            END-IF
        END-IF
    END-IF.

NUMBER-TEXT.
    MOVE FUNCTION TRIM(ed) TO num-buf
    MOVE 0 TO num-len
    INSPECT num-buf TALLYING num-len FOR CHARACTERS BEFORE INITIAL SPACE.

COUNT-PROPS.
    MOVE 0 TO ocount
    IF h = 0 EXIT PARAGRAPH END-IF
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0 AND e-t(slot) NOT = T-UNDEF
            ADD 1 TO ocount
        END-IF
    END-PERFORM.

OBJECT-SETUP.
    MOVE uo-cls(v-h) TO ocls
    MOVE uo-props(v-h) TO h
    COMPUTE opath = 0 - v-h
    MOVE 0 TO onp
    PERFORM VARYING pk FROM 1 BY 1 UNTIL pk > dv-depth OR onp = 1
        IF dv-path(pk) = opath MOVE 1 TO onp END-IF
    END-PERFORM.

PATH-PUSH.
    MOVE 0 TO dpush
    IF dv-depth < 256
        ADD 1 TO dv-depth
        MOVE opath TO dv-path(dv-depth)
        MOVE 1 TO dpush
    END-IF.

PATH-POP.
    IF dpush = 1 SUBTRACT 1 FROM dv-depth END-IF.

*> var_dump shows the array returned by __debugInfo() in place of the
*> properties, when the class has that method and it returns an array
DEBUG-INFO.
    CALL "cls_meth48" USING ocls dbg-name dbg-mm
    IF dbg-mm NOT = 0
        MOVE 0 TO dbg-argc
        CALL "vm_callm" USING v-h dbg-mm dbg-argc dbg-args dbg-five dbg-res
        IF g-halt = 0 AND dbg-res-t = T-ARRAY
            MOVE dbg-res-h TO h
        END-IF
    END-IF.

DUMP-OBJECT.
    PERFORM OBJECT-SETUP
    IF uc-kind(ocls) = CK-ENUM
        CALL "out_text" USING "enum(\"
        CALL "out_bytes" USING uc-name(ocls) uc-nlen(ocls)
        CALL "out_text" USING "::\"
        CALL "exc_get" USING v-h "name" l4 onm
        CALL "out_str" USING onm
        CALL "out_text" USING ")\"
        EXIT PARAGRAPH
    END-IF
    IF onp = 1
        CALL "out_text" USING "*RECURSION*\"
        EXIT PARAGRAPH
    END-IF
    PERFORM DEBUG-INFO
    CALL "out_text" USING "object(\"
    CALL "out_bytes" USING uc-name(ocls) uc-nlen(ocls)
    CALL "out_text" USING ")#\"
    MOVE v-h TO ed
    PERFORM NUMBER-TEXT
    CALL "out_bytes" USING num-buf num-len
    CALL "out_text" USING " (\"
    PERFORM COUNT-PROPS
    MOVE ocount TO ed
    PERFORM NUMBER-TEXT
    CALL "out_bytes" USING num-buf num-len
    CALL "out_text" USING ") {\"
    CALL "out_bytes" USING nl-ch one-l
    PERFORM PATH-PUSH
    IF h NOT = 0
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
            PERFORM NEXT-PROP
            IF ost >= 0
                COMPUTE ind2 = ind + 2
                PERFORM PAD
                IF onm-t = T-INT
                    MOVE onm-i TO ed
                    PERFORM NUMBER-TEXT
                    CALL "out_text" USING "[\"
                    CALL "out_bytes" USING num-buf num-len
                    CALL "out_text" USING "]=>\"
                ELSE
                    CALL "out_text" USING '["\'
                    CALL "out_str" USING onm
                    EVALUATE ovis
                        WHEN 2 CALL "out_text" USING '":protected]=>\'
                        WHEN 3
                            CALL "out_text" USING '":"\'
                            CALL "out_bytes" USING g-heap(ocoff:oclen) oclen
                            CALL "out_text" USING '":private]=>\'
                        WHEN OTHER CALL "out_text" USING '"]=>\'
                    END-EVALUATE
                END-IF
                CALL "out_bytes" USING nl-ch one-l
                COMPUTE ind2 = ind + 2
                IF ost = 1
                    PERFORM PAD
                    CALL "out_text" USING "uninitialized(\"
                    CALL "out_bytes" USING g-heap(pp-th(opp):pp-tl(opp)) pp-tl(opp)
                    CALL "out_text" USING ")\"
                    CALL "out_bytes" USING nl-ch one-l
                ELSE
                    CALL "dump_value" USING e-val(slot) ind2 sty
                END-IF
            END-IF
        END-PERFORM
    END-IF
    PERFORM PATH-POP
    MOVE ind TO ind2
    PERFORM PAD
    CALL "out_text" USING "}\".

PRINT-OBJECT.
    PERFORM OBJECT-SETUP
    CALL "out_bytes" USING uc-name(ocls) uc-nlen(ocls)
    IF uc-kind(ocls) = CK-ENUM
        CALL "out_text" USING " Enum\"
        IF uc-pfirst(ocls) NOT = 0 AND pp-next(uc-pfirst(ocls)) NOT = 0
            CALL "exc_get" USING v-h "value" l5 onm
            IF onm-t = T-INT
                CALL "out_text" USING ":int\"
            ELSE
                CALL "out_text" USING ":string\"
            END-IF
        END-IF
    ELSE
        CALL "out_text" USING " Object\"
    END-IF
    CALL "out_bytes" USING nl-ch one-l
    IF onp = 1
        CALL "out_text" USING " *RECURSION*\"
        EXIT PARAGRAPH
    END-IF
    MOVE ind TO ind2
    PERFORM PAD
    CALL "out_text" USING "(\"
    CALL "out_bytes" USING nl-ch one-l
    PERFORM PATH-PUSH
    IF h NOT = 0
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
            PERFORM NEXT-PROP
            IF ost >= 0
                COMPUTE ind2 = ind + 4
                PERFORM PAD
                CALL "out_text" USING "[\"
                IF onm-t = T-INT
                    MOVE onm-i TO ed
                    PERFORM NUMBER-TEXT
                    CALL "out_bytes" USING num-buf num-len
                ELSE
                    CALL "out_str" USING onm
                END-IF
                EVALUATE ovis
                    WHEN 2 CALL "out_text" USING ":protected\"
                    WHEN 3
                        CALL "out_text" USING ":\"
                        CALL "out_bytes" USING g-heap(ocoff:oclen) oclen
                        CALL "out_text" USING ":private\"
                END-EVALUATE
                CALL "out_text" USING "] => \"
                COMPUTE ind2 = ind + 8
                IF ost = 0
                    CALL "dump_value" USING e-val(slot) ind2 sty
                END-IF
                CALL "out_bytes" USING nl-ch one-l
            END-IF
        END-PERFORM
    END-IF
    PERFORM PATH-POP
    MOVE ind TO ind2
    PERFORM PAD
    CALL "out_text" USING ")\"
    CALL "out_bytes" USING nl-ch one-l.

EXPORT-OBJECT.
    PERFORM OBJECT-SETUP
    IF uc-kind(ocls) = CK-ENUM
        CALL "out_text" USING "\" & "\"
        CALL "out_bytes" USING uc-name(ocls) uc-nlen(ocls)
        CALL "out_text" USING "::\"
        CALL "exc_get" USING v-h "name" l4 onm
        CALL "out_str" USING onm
        EXIT PARAGRAPH
    END-IF
    IF onp = 1
        CALL "out_text" USING "NULL\"
        CALL "rt_warn" USING "var_export does not handle circular references\"
        EXIT PARAGRAPH
    END-IF
    IF ocls = CLS-STD
        CALL "out_text" USING "(object) array(\"
    ELSE
        CALL "out_bytes" USING bslash one-l
        CALL "out_bytes" USING uc-name(ocls) uc-nlen(ocls)
        CALL "out_text" USING "::__set_state(array(\"
    END-IF
    CALL "out_bytes" USING nl-ch one-l
    PERFORM PATH-PUSH
    IF h NOT = 0
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
            PERFORM NEXT-PROP
            IF ost = 0
                COMPUTE ind2 = ind + 3
                PERFORM PAD
                CALL "val_str" USING onm onm
                CALL "dump_value" USING onm ind2 sty
                CALL "out_text" USING " => \"
                CALL "val_deref" USING e-val(slot) kv
                IF kv-t = T-ARRAY OR kv-t = T-UOBJ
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
    END-IF
    PERFORM PATH-POP
    MOVE ind TO ind2
    PERFORM PAD
    IF ocls = CLS-STD
        CALL "out_text" USING ")\"
    ELSE
        CALL "out_text" USING "))\"
    END-IF.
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
    CALL "rc_begin" USING BI-BASE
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
01 g-obcbs EXTERNAL.
   05 g-obcb OCCURS 64 TIMES.
      10 ob-cb-t  BINARY-LONG.
      10 ob-cb-h  BINARY-LONG.
      10 ob-cb-i  BINARY-DOUBLE SIGNED.
      10 ob-cb-st BINARY-LONG.
PROCEDURE DIVISION.
    IF g-oblvl >= 63
        CALL "rt_fatal_msg" USING "too many output buffers\"
        GOBACK
    END-IF
    ADD 1 TO g-oblvl
    MOVE g-obtop TO g-obs(g-oblvl)
    MOVE T-NULL TO ob-cb-t(g-oblvl)
    MOVE 0 TO ob-cb-st(g-oblvl)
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
01 ob-zero      BINARY-LONG VALUE 0.
01 ob-one       BINARY-LONG VALUE 1.
01 ob-m-end-clean BINARY-LONG VALUE 10.
01 ob-m-end-flush BINARY-LONG VALUE 8.
LINKAGE SECTION.
01 p-flush BINARY-LONG.
PROCEDURE DIVISION USING p-flush.
    IF p-flush = 0
        CALL "ob_finish" USING ob-m-end-clean ob-zero ob-one
    ELSE
        CALL "ob_finish" USING ob-m-end-flush ob-one ob-one
    END-IF
    GOBACK.
END PROGRAM ob_end.

*> ob_finish: run the innermost buffer through its handler (if any), then
*> emit (p-emit = 1) or discard the output, and optionally pop the buffer
*> (p-pop = 1). p-mode holds PHP_OUTPUT_HANDLER_* bits (CLEAN 2, FLUSH 4, FINAL 8).
IDENTIFICATION DIVISION.
PROGRAM-ID. ob_finish.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 g-obcbs EXTERNAL.
   05 g-obcb OCCURS 64 TIMES.
      10 ob-cb-t  BINARY-LONG.
      10 ob-cb-h  BINARY-LONG.
      10 ob-cb-i  BINARY-DOUBLE SIGNED.
      10 ob-cb-st BINARY-LONG.
01 lv     BINARY-LONG.
01 lo     BINARY-LONG.
01 l      BINARY-LONG.
01 md     BINARY-LONG.
01 two-n  BINARY-LONG VALUE 2.
01 has-cb BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==bufc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==resc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cbc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==mc==.
01 hargs.
   05 harg OCCURS 2 TIMES PIC X(16).
LINKAGE SECTION.
01 p-mode BINARY-LONG.
01 p-emit BINARY-LONG.
01 p-pop  BINARY-LONG.
PROCEDURE DIVISION USING p-mode p-emit p-pop.
    IF g-oblvl = 0 GOBACK END-IF
    MOVE g-oblvl TO lv
    MOVE g-obs(lv) TO lo
    COMPUTE l = g-obtop - lo
    MOVE 0 TO has-cb
    IF ob-cb-t(lv) NOT = T-NULL
        MOVE 1 TO has-cb
        MOVE p-mode TO md
        IF ob-cb-st(lv) = 0
            ADD 1 TO md
            MOVE 1 TO ob-cb-st(lv)
        END-IF
        IF l > 0
            CALL "str_make" USING g-ob(lo + 1:1) l bufc
        ELSE
            MOVE T-STRING TO bufc-t
            MOVE 0 TO bufc-h bufc-i
        END-IF
        MOVE bufc TO harg(1)
        MOVE T-INT TO mc-t
        MOVE 0 TO mc-h
        MOVE md TO mc-i
        MOVE mc TO harg(2)
        MOVE ob-cb-t(lv) TO cbc-t
        MOVE ob-cb-h(lv) TO cbc-h
        MOVE ob-cb-i(lv) TO cbc-i
        CALL "vm_call" USING cbc two-n hargs resc
        IF g-halt NOT = 0 GOBACK END-IF
        IF resc-t = T-FALSE
            MOVE bufc TO resc
        ELSE
            IF resc-t NOT = T-STRING
                CALL "val_str" USING resc resc
            END-IF
        END-IF
        MOVE lo TO g-obtop
        IF p-emit = 1
            IF lv = 1
                IF resc-i > 0
                    CALL "web_sent"
                    DISPLAY g-heap(resc-h:resc-i) WITH NO ADVANCING
                END-IF
            ELSE
                IF resc-i > 0
                    MOVE g-heap(resc-h:resc-i) TO g-ob(g-obtop + 1:resc-i)
                    ADD resc-i TO g-obtop
                END-IF
            END-IF
        END-IF
    ELSE
        IF p-emit = 0
            MOVE lo TO g-obtop
        ELSE
            IF lv = 1
                IF l > 0
                    CALL "web_sent"
                    DISPLAY g-ob(lo + 1:l) WITH NO ADVANCING
                END-IF
                MOVE lo TO g-obtop
            END-IF
        END-IF
    END-IF
    IF p-pop = 0 AND p-emit = 1 AND lv > 1
        MOVE g-obtop TO g-obs(lv)
    END-IF
    IF p-pop = 1
        SUBTRACT 1 FROM g-oblvl
        MOVE T-NULL TO ob-cb-t(lv)
    END-IF
    GOBACK.
END PROGRAM ob_finish.


IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ob_start.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 g-obcbs EXTERNAL.
   05 g-obcb OCCURS 64 TIMES.
      10 ob-cb-t  BINARY-LONG.
      10 ob-cb-h  BINARY-LONG.
      10 ob-cb-i  BINARY-DOUBLE SIGNED.
      10 ob-cb-st BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 zero-n BINARY-LONG VALUE 0.
COPY "cell.cpy" REPLACING ==:X:== BY ==cbv==.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "ob_push"
    IF BI-ARGC > 0
        CALL "bi_arg" USING BI-CALL one-n cbv
        IF cbv-t NOT = T-NULL
            MOVE cbv-t TO ob-cb-t(g-oblvl)
            MOVE cbv-h TO ob-cb-h(g-oblvl)
            MOVE cbv-i TO ob-cb-i(g-oblvl)
        END-IF
    END-IF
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
