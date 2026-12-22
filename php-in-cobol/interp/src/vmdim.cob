>>SOURCE FORMAT IS FREE
*> Element access: reads, lvalue paths, references, increment/decrement,
*> variable variables, constants.

*> vm_box cell: turn a variable cell into a reference (no-op if it is one)
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_box.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 b BINARY-LONG.
LINKAGE SECTION.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING cell.
    IF c-t = T-REF GOBACK END-IF
    IF g-nbox >= 999999
        CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
        GOBACK
    END-IF
    ADD 1 TO g-nbox
    MOVE g-nbox TO b
    IF c-t = T-UNDEF
        MOVE T-NULL TO bx-t(b)
        MOVE 0 TO bx-h(b) bx-i(b)
    ELSE
        MOVE cell TO g-box(b)
    END-IF
    MOVE T-REF TO c-t
    MOVE b TO c-h
    MOVE 0 TO c-i
    GOBACK.
END PROGRAM vm_box.

*> vm_fetch container key quiet out: read $container[key]. out may be the
*> container cell.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_fetch IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 h     BINARY-LONG.
01 slot  BINARY-LONG.
01 st    BINARY-LONG.
01 kv.
   05 kv-t BINARY-LONG.
   05 kv-h BINARY-LONG.
   05 kv-i BINARY-DOUBLE SIGNED.
01 r.
   05 r-t BINARY-LONG.
   05 r-h BINARY-LONG.
   05 r-i BINARY-DOUBLE SIGNED.
01 ofs   BINARY-DOUBLE SIGNED.
01 b     BINARY-LONG.
01 l     BINARY-LONG.
01 one-l BINARY-LONG VALUE 1.
01 msg   PIC X(256).
01 ed    PIC -(20)9.
01 tn    PIC X(16).
01 cnm   PIC X(48).
01 cnml  BINARY-LONG.
01 ns.
   05 ns-t BINARY-LONG.
   05 ns-h BINARY-LONG.
   05 ns-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
01 keyc.
   05 q-t BINARY-LONG.
   05 q-h BINARY-LONG.
   05 q-i BINARY-DOUBLE SIGNED.
01 p-quiet BINARY-LONG.
01 p-out.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING cell keyc p-quiet p-out.
    MOVE T-NULL TO r-t
    MOVE 0 TO r-h r-i
    EVALUATE c-t
        WHEN T-ARRAY
            MOVE c-h TO h
            CALL "arr_norm_key" USING keyc kv st
            IF st NOT = 0
                CALL "rt_throw" USING "TypeError\" "Illegal offset type\"
            ELSE
                CALL "arr_find" USING h kv slot
                IF slot = 0
                    IF p-quiet = 0 PERFORM WARN-KEY END-IF
                ELSE
                    IF e-t(slot) = T-REF
                        MOVE e-h(slot) TO b
                        MOVE g-box(b) TO r
                    ELSE
                        MOVE e-val(slot) TO r
                    END-IF
                END-IF
            END-IF
        WHEN T-STRING
            PERFORM STRING-OFFSET
        WHEN T-CLOSURE
            CALL "rt_throw" USING "Error\" "Cannot use object of type Closure as array\"
        WHEN T-UOBJ
            MOVE c-h TO h
            CALL "aa_fetch" USING h keyc p-quiet r
        WHEN OTHER
            IF p-quiet = 0
                CALL "val_typename" USING cell tn
                MOVE SPACES TO msg
                STRING "Trying to access array offset on " DELIMITED BY SIZE
                    tn DELIMITED BY "\" "\" DELIMITED BY SIZE INTO msg
                CALL "rt_warn" USING msg
            END-IF
    END-EVALUATE
    MOVE r TO p-out
    GOBACK.

WARN-KEY.
    MOVE SPACES TO msg
    IF kv-t = T-INT
        MOVE kv-i TO ed
        STRING "Undefined array key " FUNCTION TRIM(ed) "\" DELIMITED BY SIZE INTO msg
    ELSE
        MOVE kv-i TO l
        IF l > 200 MOVE 200 TO l END-IF
        IF l > 0
            STRING 'Undefined array key "' g-heap(kv-h:l) '"\' DELIMITED BY SIZE INTO msg
        ELSE
            MOVE 'Undefined array key ""\' TO msg
        END-IF
    END-IF
    CALL "rt_warn" USING msg.

STRING-OFFSET.
    MOVE 0 TO st
    IF q-t = T-STRING
        CALL "val_numstr" USING keyc ns st
        IF st = 1 AND ns-t = T-INT AND p-quiet = 0
            *> leading-numeric key ("0idx"): warning, then use the integer
            *> (isset/?? accept only a fully numeric key)
            IF p-quiet = 0
                CALL "rt_warn" USING "Illegal string offset\"
            END-IF
        ELSE
            IF st NOT = 0 OR ns-t NOT = T-INT
                IF p-quiet = 0
                    CALL "rt_throw" USING "TypeError\" "Cannot access offset of type string on string\"
                END-IF
                EXIT PARAGRAPH
            END-IF
        END-IF
        MOVE ns-i TO ofs
    ELSE
        IF p-quiet NOT = 0 AND (q-t = T-ARRAY OR q-t = T-RES)
            *> isset on a string with an array or resource key: never set
            EXIT PARAGRAPH
        END-IF
        IF q-t = T-UOBJ OR q-t = T-OBJECT
            *> an object key is a TypeError (no conversion to int)
            IF p-quiet = 0
                CALL "obj_class_name" USING q-h cnm cnml
                MOVE SPACES TO msg
                STRING "Cannot access offset of type " DELIMITED BY SIZE
                    cnm(1:cnml) DELIMITED BY SIZE
                    " on string\" DELIMITED BY SIZE INTO msg
                CALL "rt_throw" USING "TypeError\" msg
            END-IF
            EXIT PARAGRAPH
        END-IF
        CALL "val_int" USING keyc ofs
    END-IF
    MOVE ofs TO ed
    IF ofs < 0 ADD c-i TO ofs END-IF
    IF ofs < 0 OR ofs >= c-i
        IF p-quiet = 0
            MOVE SPACES TO msg
            STRING "Uninitialized string offset " FUNCTION TRIM(ed) "\"
                DELIMITED BY SIZE INTO msg
            CALL "rt_warn" USING msg
            MOVE T-STRING TO r-t
            MOVE 1 TO r-h
        END-IF
    ELSE
        MOVE T-STRING TO r-t
        COMPUTE r-h = c-h + ofs
        MOVE 1 TO r-i
    END-IF.
END PROGRAM vm_fetch.

*> vm_path loc-index nkeys mode cell-pointer status
*> The location (T-LOC) is at stack index loc-index, the keys above it.
*> mode 1 assign, 2 compound assign, 3 unset, 4 take reference.
*> status 0: pointer is the addressed cell; 1: pointer is a string cell and
*> the last key is an offset into it; 2: nothing to do / error raised.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_path IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 tmp.
   05 tmp-t BINARY-LONG.
   05 tmp-h BINARY-LONG.
   05 tmp-i BINARY-DOUBLE SIGNED.
LOCAL-STORAGE SECTION.
01 n     BINARY-LONG.
01 k     BINARY-LONG.
01 ki    BINARY-LONG.
01 h     BINARY-LONG.
01 b     BINARY-LONG.
01 st    BINARY-LONG.
01 slot  BINARY-LONG.
01 kv.
   05 kv-t BINARY-LONG.
   05 kv-h BINARY-LONG.
   05 kv-i BINARY-DOUBLE SIGNED.
01 nul.
   05 nul-t BINARY-LONG.
   05 nul-h BINARY-LONG.
   05 nul-i BINARY-DOUBLE SIGNED.
01 cp    USAGE POINTER.
01 msg   PIC X(256).
01 ed    PIC -(20)9.
01 l     BINARY-LONG.
LINKAGE SECTION.
01 p-loc    BINARY-LONG.
01 p-nkeys  BINARY-LONG.
01 p-mode   BINARY-LONG.
01 p-cell   USAGE POINTER.
01 p-status BINARY-LONG.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-loc p-nkeys p-mode p-cell p-status.
    MOVE p-loc TO n
    MOVE 0 TO p-status
    MOVE sk-i(n) TO ki
    EVALUATE sk-h(n)
        WHEN 1 SET cp TO ADDRESS OF g-stk(ki)
        WHEN 2 SET cp TO ADDRESS OF g-box(ki)
        WHEN OTHER SET cp TO ADDRESS OF e-val(ki)
    END-EVALUATE
    SET ADDRESS OF cell TO cp
    PERFORM DEREF
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > p-nkeys
        COMPUTE ki = n + k
        EVALUATE c-t
            WHEN T-ARRAY
                CONTINUE
            WHEN T-UOBJ
                MOVE c-h TO h
                CALL "aa_check" USING h st
                IF st = 0
                    MOVE 2 TO p-status
                    GOBACK
                END-IF
                IF k = p-nkeys AND p-mode < 4
                    SET p-cell TO ADDRESS OF cell
                    MOVE 3 TO p-status
                    GOBACK
                END-IF
            WHEN T-NULL WHEN T-UNDEF WHEN T-FALSE
                IF p-mode = 3
                    MOVE 2 TO p-status
                    GOBACK
                END-IF
                IF c-t = T-FALSE
                    CALL "rt_deprecated" USING "Automatic conversion of false to array is deprecated\"
                END-IF
                CALL "arr_new_cell" USING cell
            WHEN T-STRING
                IF c-i = 0 AND p-mode NOT = 3 AND p-mode NOT = 4
                    CALL "arr_new_cell" USING cell
                ELSE
                    IF k = p-nkeys AND p-mode = 1 AND sk-t(ki) NOT = T-APPEND
                        SET p-cell TO ADDRESS OF cell
                        MOVE 1 TO p-status
                        GOBACK
                    END-IF
                    EVALUATE TRUE
                        WHEN sk-t(ki) = T-APPEND
                            CALL "rt_throw" USING "Error\" "[] operator not supported for strings\"
                        WHEN p-mode = 2
                            CALL "rt_throw" USING "Error\" "Cannot use assign-op operators with string offsets\"
                        WHEN p-mode = 3
                            CALL "rt_throw" USING "Error\" "Cannot unset string offsets\"
                        WHEN p-mode = 4
                            CALL "rt_throw" USING "Error\" "Cannot create references to/from string offsets\"
                        WHEN OTHER
                            CALL "rt_throw" USING "Error\" "Cannot use string offset as an array\"
                    END-EVALUATE
                    MOVE 2 TO p-status
                    GOBACK
                END-IF
            WHEN OTHER
                IF p-mode = 3
                    CALL "rt_throw" USING "Error\" "Cannot unset offset in a non-array variable\"
                ELSE
                    IF c-t = T-CLOSURE
                        CALL "rt_throw" USING "Error\" "Cannot use object of type Closure as array\"
                    ELSE
                        CALL "rt_throw" USING "Error\" "Cannot use a scalar value as an array\"
                    END-IF
                END-IF
                MOVE 2 TO p-status
                GOBACK
        END-EVALUATE
        IF c-t = T-UOBJ
            MOVE c-h TO h
            IF sk-t(ki) = T-APPEND
                MOVE T-NULL TO nul-t
                MOVE 0 TO nul-h nul-i
                CALL "aa_indirect" USING h nul tmp
            ELSE
                CALL "aa_indirect" USING h g-stk(ki) tmp
            END-IF
            IF g-halt NOT = 0
                MOVE 2 TO p-status
                GOBACK
            END-IF
            SET cp TO ADDRESS OF tmp
            SET ADDRESS OF cell TO cp
            IF k < p-nkeys
                PERFORM DEREF
            END-IF
            EXIT PERFORM CYCLE
        END-IF
        CALL "arr_sep" USING cell
        MOVE c-h TO h
        IF sk-t(ki) = T-APPEND
            MOVE T-NULL TO nul-t
            MOVE 0 TO nul-h nul-i
            CALL "arr_append" USING h nul st
            IF st NOT = 0
                MOVE 2 TO p-status
                GOBACK
            END-IF
            COMPUTE slot = a-base(h) + a-used(h) - 1
        ELSE
            CALL "arr_norm_key" USING g-stk(ki) kv st
            IF st NOT = 0
                CALL "rt_throw" USING "TypeError\" "Illegal offset type\"
                MOVE 2 TO p-status
                GOBACK
            END-IF
            CALL "arr_find" USING h kv slot
            IF slot = 0
                IF p-mode = 3
                    MOVE 2 TO p-status
                    GOBACK
                END-IF
                IF p-mode = 2 AND k = p-nkeys
                    PERFORM WARN-KEY
                END-IF
                CALL "arr_insert" USING h kv slot
                MOVE T-NULL TO e-t(slot)
                MOVE 0 TO e-h(slot) e-i(slot)
            END-IF
            IF p-mode = 3 AND k = p-nkeys
                CALL "arr_del" USING h kv
                MOVE 2 TO p-status
                GOBACK
            END-IF
        END-IF
        SET cp TO ADDRESS OF e-val(slot)
        SET ADDRESS OF cell TO cp
        *> the final cell is returned as it is: it may itself be a reference
        IF k < p-nkeys
            PERFORM DEREF
        END-IF
    END-PERFORM
    SET p-cell TO ADDRESS OF cell
    GOBACK.

DEREF.
    IF c-t = T-REF
        MOVE c-h TO b
        SET cp TO ADDRESS OF g-box(b)
        SET ADDRESS OF cell TO cp
    END-IF.

WARN-KEY.
    MOVE SPACES TO msg
    IF kv-t = T-INT
        MOVE kv-i TO ed
        STRING "Undefined array key " FUNCTION TRIM(ed) "\" DELIMITED BY SIZE INTO msg
    ELSE
        MOVE kv-i TO l
        IF l > 200 MOVE 200 TO l END-IF
        IF l > 0
            STRING 'Undefined array key "' g-heap(kv-h:l) '"\' DELIMITED BY SIZE INTO msg
        ELSE
            MOVE 'Undefined array key ""\' TO msg
        END-IF
    END-IF
    CALL "rt_warn" USING msg.
END PROGRAM vm_path.

*> vm_assign_dim nkeys: stack is LOC key1..keyN value
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_assign_dim IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 loc    BINARY-LONG.
01 b      BINARY-LONG.
01 st     BINARY-LONG.
01 one-n  BINARY-LONG VALUE 1.
01 cp     USAGE POINTER.
01 ki     BINARY-LONG.
01 ofs    BINARY-DOUBLE SIGNED.
01 oldl   BINARY-LONG.
01 newl   BINARY-LONG.
01 oldh   BINARY-LONG.
01 newh   BINARY-LONG.
01 i      BINARY-LONG.
01 sv.
   05 sv-t BINARY-LONG.
   05 sv-h BINARY-LONG.
   05 sv-i BINARY-DOUBLE SIGNED.
01 ns.
   05 ns-t BINARY-LONG.
   05 ns-h BINARY-LONG.
   05 ns-i BINARY-DOUBLE SIGNED.
01 msg    PIC X(128).
01 ed     PIC -(20)9.
01 one-ch PIC X.
01 cnm    PIC X(48).
01 cnml   BINARY-LONG.
LINKAGE SECTION.
01 p-nkeys BINARY-LONG.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-nkeys.
    COMPUTE loc = g-sp - p-nkeys - 1
    CALL "arr_share" USING g-stk(g-sp)
    CALL "vm_path" USING loc p-nkeys one-n cp st
    EVALUATE st
        WHEN 0
            SET ADDRESS OF cell TO cp
            IF c-t = T-REF
                MOVE c-h TO b
                MOVE g-stk(g-sp) TO g-box(b)
            ELSE
                MOVE g-stk(g-sp) TO cell
            END-IF
            MOVE g-stk(g-sp) TO g-stk(loc)
        WHEN 1
            SET ADDRESS OF cell TO cp
            PERFORM STRING-SET
        WHEN 3
            SET ADDRESS OF cell TO cp
            MOVE c-h TO b
            COMPUTE ki = g-sp - 1
            CALL "aa_assign" USING b g-stk(ki) g-stk(g-sp)
            MOVE g-stk(g-sp) TO g-stk(loc)
        WHEN OTHER
            MOVE T-NULL TO sk-t(loc)
            MOVE 0 TO sk-h(loc) sk-i(loc)
    END-EVALUATE
    MOVE loc TO g-sp
    GOBACK.

STRING-SET.
    MOVE T-NULL TO sv-t
    MOVE 0 TO sv-h sv-i
    MOVE sv TO g-stk(loc)
    COMPUTE ki = g-sp - 1
    IF sk-t(ki) = T-STRING
        CALL "val_numstr" USING g-stk(ki) ns st
        IF st NOT = 0 OR ns-t NOT = T-INT
            CALL "rt_warn" USING "Illegal string offset\"
            EXIT PARAGRAPH
        END-IF
        MOVE ns-i TO ofs
    ELSE
        IF sk-t(ki) = T-UOBJ OR sk-t(ki) = T-OBJECT
            *> an object offset is a TypeError (no conversion to int)
            CALL "obj_class_name" USING sk-h(ki) cnm cnml
            MOVE SPACES TO msg
            STRING "Cannot access offset of type " DELIMITED BY SIZE
                cnm(1:cnml) DELIMITED BY SIZE
                " on string\" DELIMITED BY SIZE INTO msg
            CALL "rt_throw" USING "TypeError\" msg
            EXIT PARAGRAPH
        END-IF
        CALL "val_int" USING g-stk(ki) ofs
    END-IF
    MOVE c-i TO oldl
    MOVE c-h TO oldh
    MOVE ofs TO ed
    IF ofs < 0 ADD oldl TO ofs END-IF
    IF ofs < 0
        MOVE SPACES TO msg
        STRING "Illegal string offset " FUNCTION TRIM(ed) "\" DELIMITED BY SIZE INTO msg
        CALL "rt_warn" USING msg
        EXIT PARAGRAPH
    END-IF
    IF ofs > 1000000
        CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
        EXIT PARAGRAPH
    END-IF
    CALL "val_str" USING g-stk(g-sp) sv
    IF sv-i = 0
        CALL "rt_throw" USING "Error\" "Cannot assign an empty string to a string offset\"
        EXIT PARAGRAPH
    END-IF
    IF sv-i > 1
        CALL "rt_warn" USING "Only the first byte will be assigned to the string offset\"
    END-IF
    MOVE g-heap(sv-h:1) TO one-ch
    MOVE oldl TO newl
    IF ofs >= oldl COMPUTE newl = ofs + 1 END-IF
    MOVE g-htop TO newh
    ADD newl TO g-htop
    IF oldl > 0
        MOVE g-heap(oldh:oldl) TO g-heap(newh:oldl)
    END-IF
    PERFORM VARYING i FROM oldl BY 1 UNTIL i >= newl
        MOVE " " TO g-heap(newh + i:1)
    END-PERFORM
    MOVE one-ch TO g-heap(newh + ofs:1)
    MOVE newh TO c-h
    MOVE newl TO c-i
    MOVE one-ch TO g-heap(g-htop:1)
    MOVE T-STRING TO sk-t(loc)
    MOVE g-htop TO sk-h(loc)
    MOVE 1 TO sk-i(loc)
    ADD 1 TO g-htop.
END PROGRAM vm_assign_dim.

*> vm_op_dim nkeys op: $a[k] op= value
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_op_dim IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 ki     BINARY-LONG.
01 zero-n BINARY-LONG VALUE 0.
01 cur    PIC X(16).
01 loc    BINARY-LONG.
01 b      BINARY-LONG.
01 st     BINARY-LONG.
01 two-n  BINARY-LONG VALUE 2.
01 cp     USAGE POINTER.
LINKAGE SECTION.
01 p-nkeys BINARY-LONG.
01 p-op    BINARY-LONG.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-nkeys p-op.
    COMPUTE loc = g-sp - p-nkeys - 1
    CALL "vm_path" USING loc p-nkeys two-n cp st
    IF st = 0
        SET ADDRESS OF cell TO cp
        IF c-t = T-REF
            MOVE c-h TO b
            CALL "op_binary" USING p-op g-box(b) g-stk(g-sp) g-box(b)
            MOVE g-box(b) TO g-stk(loc)
        ELSE
            CALL "op_binary" USING p-op cell g-stk(g-sp) cell
            MOVE cell TO g-stk(loc)
        END-IF
    ELSE IF st = 3
        SET ADDRESS OF cell TO cp
        MOVE c-h TO b
        COMPUTE ki = g-sp - 1
        CALL "aa_fetch" USING b g-stk(ki) zero-n cur
        IF g-halt = 0
            CALL "op_binary" USING p-op cur g-stk(g-sp) cur
        END-IF
        IF g-halt = 0
            CALL "aa_assign" USING b g-stk(ki) cur
        END-IF
        MOVE cur TO g-stk(loc)
    ELSE
        MOVE T-NULL TO sk-t(loc)
        MOVE 0 TO sk-h(loc) sk-i(loc)
    END-IF
    END-IF
    MOVE loc TO g-sp
    GOBACK.
END PROGRAM vm_op_dim.

*> vm_incdec cell mode out: 0 ++x, 1 --x, 2 x++, 3 x--
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_incdec.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 old.
   05 old-t BINARY-LONG.
   05 old-h BINARY-LONG.
   05 old-i BINARY-DOUBLE SIGNED.
01 one.
   05 one-t BINARY-LONG.
   05 one-h BINARY-LONG.
   05 one-i BINARY-DOUBLE SIGNED.
01 ns.
   05 ns-t BINARY-LONG.
   05 ns-h BINARY-LONG.
   05 ns-i BINARY-DOUBLE SIGNED.
01 st    BINARY-LONG.
01 opc   BINARY-LONG.
01 tn    PIC X(16).
01 msg   PIC X(128).
LINKAGE SECTION.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
01 p-mode BINARY-LONG.
01 p-out.
   05 filler PIC X(16).
PROCEDURE DIVISION USING cell p-mode p-out.
    MOVE cell TO old
    MOVE T-INT TO one-t
    MOVE 0 TO one-h
    MOVE 1 TO one-i
    IF p-mode = 0 OR p-mode = 2
        MOVE B-ADD TO opc
    ELSE
        MOVE B-SUB TO opc
    END-IF
    EVALUATE c-t
        WHEN T-INT WHEN T-FLOAT
            CALL "op_binary" USING opc cell one cell
        WHEN T-NULL
            IF opc = B-ADD
                MOVE one TO cell
            ELSE
                CALL "rt_warn" USING "Decrement on type null has no effect, this will change in the next major version of PHP\"
            END-IF
        WHEN T-STRING
            CALL "val_numstr" USING cell ns st
            IF st = 0
                CALL "op_binary" USING opc ns one cell
            ELSE
                IF opc = B-ADD
                    CALL "vm_str_inc" USING cell
                ELSE
                    IF c-i > 0
                        CALL "rt_deprecated" USING "Decrement on non-numeric string has no effect and is deprecated\"
                    END-IF
                END-IF
            END-IF
        WHEN T-ARRAY WHEN T-CLOSURE
            CALL "val_typename" USING cell tn
            MOVE SPACES TO msg
            IF opc = B-ADD
                STRING "Cannot increment " DELIMITED BY SIZE tn DELIMITED BY "\"
                    "\" DELIMITED BY SIZE INTO msg
            ELSE
                STRING "Cannot decrement " DELIMITED BY SIZE tn DELIMITED BY "\"
                    "\" DELIMITED BY SIZE INTO msg
            END-IF
            CALL "rt_throw" USING "TypeError\" msg
        WHEN OTHER
            CONTINUE
    END-EVALUATE
    IF p-mode >= 2
        MOVE old TO p-out
    ELSE
        MOVE cell TO p-out
    END-IF
    GOBACK.
END PROGRAM vm_incdec.

*> vm_str_inc cell: "a" -> "b", "Az" -> "Ba", "zz" -> "aaa"
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_str_inc.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 buf   PIC X(1024).
01 l     BINARY-LONG.
01 i     BINARY-LONG.
01 carry BINARY-LONG.
01 b     PIC X.
01 bn    REDEFINES b BINARY-CHAR UNSIGNED.
01 lead  PIC X.
LINKAGE SECTION.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING cell.
    MOVE c-i TO l
    IF l > 1000 GOBACK END-IF
    IF l = 0
        MOVE "1" TO buf
        MOVE 1 TO l
        CALL "str_make" USING buf l cell
        GOBACK
    END-IF
    MOVE g-heap(c-h:l) TO buf(1:l)
    MOVE 1 TO carry
    MOVE l TO i
    PERFORM UNTIL i < 1 OR carry = 0
        MOVE buf(i:1) TO b
        MOVE 0 TO carry
        EVALUATE TRUE
            WHEN b = "z" MOVE "a" TO b MOVE 1 TO carry MOVE "a" TO lead
            WHEN b = "Z" MOVE "A" TO b MOVE 1 TO carry MOVE "A" TO lead
            WHEN b = "9" MOVE "0" TO b MOVE 1 TO carry MOVE "1" TO lead
            WHEN (b >= "a" AND b < "z") OR (b >= "A" AND b < "Z") OR (b >= "0" AND b < "9")
                ADD 1 TO bn
        END-EVALUATE
        MOVE b TO buf(i:1)
        SUBTRACT 1 FROM i
    END-PERFORM
    IF carry = 1
        MOVE buf(1:l) TO buf(2:l)
        MOVE lead TO buf(1:1)
        ADD 1 TO l
    END-IF
    CALL "str_make" USING buf l cell
    GOBACK.
END PROGRAM vm_str_inc.

*> vm_incdec_dim nkeys mode
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_incdec_dim IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 ki     BINARY-LONG.
01 cur    PIC X(16).
01 res    PIC X(16).
01 loc    BINARY-LONG.
01 b      BINARY-LONG.
01 st     BINARY-LONG.
01 two-n  BINARY-LONG VALUE 2.
01 cp     USAGE POINTER.
LINKAGE SECTION.
01 p-nkeys BINARY-LONG.
01 p-mode  BINARY-LONG.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-nkeys p-mode.
    COMPUTE loc = g-sp - p-nkeys
    CALL "vm_path" USING loc p-nkeys two-n cp st
    IF st = 0
        SET ADDRESS OF cell TO cp
        IF c-t = T-REF
            MOVE c-h TO b
            CALL "vm_incdec" USING g-box(b) p-mode g-stk(loc)
        ELSE
            CALL "vm_incdec" USING cell p-mode g-stk(loc)
        END-IF
    ELSE IF st = 3
        SET ADDRESS OF cell TO cp
        MOVE c-h TO b
        COMPUTE ki = g-sp
        *> PHP increments what offsetGet returned; nothing is stored back
        CALL "aa_indirect" USING b g-stk(ki) cur
        IF g-halt = 0
            CALL "vm_incdec" USING cur p-mode res
        END-IF
        MOVE res TO g-stk(loc)
    ELSE
        MOVE T-NULL TO sk-t(loc)
        MOVE 0 TO sk-h(loc) sk-i(loc)
    END-IF
    END-IF
    MOVE loc TO g-sp
    GOBACK.
END PROGRAM vm_incdec_dim.

IDENTIFICATION DIVISION.
PROGRAM-ID. vm_unset_dim IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 loc     BINARY-LONG.
01 st      BINARY-LONG.
01 ki      BINARY-LONG.
01 three-n BINARY-LONG VALUE 3.
01 cp      USAGE POINTER.
LINKAGE SECTION.
01 p-nkeys BINARY-LONG.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-nkeys.
    COMPUTE loc = g-sp - p-nkeys
    IF p-nkeys = 0
        *> no keys: the location is a variable (unset($$x)), a stack slot (sk-h 1)
        *> or a dynamic entry (3). It becomes undefined in its own cell, so a
        *> reference variable only drops its link to the box (vm_path would follow it)
        MOVE sk-i(loc) TO ki
        IF sk-h(loc) = 1
            SET cp TO ADDRESS OF g-stk(ki)
        ELSE
            SET cp TO ADDRESS OF e-val(ki)
        END-IF
        SET ADDRESS OF cell TO cp
        MOVE T-UNDEF TO c-t
        MOVE 0 TO c-h c-i
    ELSE
        CALL "vm_path" USING loc p-nkeys three-n cp st
        IF st = 3
            SET ADDRESS OF cell TO cp
            MOVE c-h TO ki
            CALL "aa_unset" USING ki g-stk(g-sp)
        END-IF
    END-IF
    COMPUTE g-sp = loc - 1
    GOBACK.
END PROGRAM vm_unset_dim.

*> vm_ref_dim nkeys: LOC keys -> T-REF to the element
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_ref_dim IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 loc    BINARY-LONG.
01 st     BINARY-LONG.
01 ki     BINARY-LONG.
01 four-n BINARY-LONG VALUE 4.
01 cp     USAGE POINTER.
LINKAGE SECTION.
01 p-nkeys BINARY-LONG.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-nkeys.
    COMPUTE loc = g-sp - p-nkeys
    IF p-nkeys = 0 AND sk-t(loc) = T-LOC
        *> $GLOBALS['name'] as a whole (no further keys): box the variable's
        *> own cell, not the value it dereferences to, so references stay shared
        MOVE sk-i(loc) TO ki
        EVALUATE sk-h(loc)
            WHEN 1 SET cp TO ADDRESS OF g-stk(ki)
            WHEN 2 SET cp TO ADDRESS OF g-box(ki)
            WHEN OTHER SET cp TO ADDRESS OF e-val(ki)
        END-EVALUATE
        SET ADDRESS OF cell TO cp
        CALL "vm_box" USING cell
        MOVE cell TO g-stk(loc)
        MOVE loc TO g-sp
        GOBACK
    END-IF
    CALL "vm_path" USING loc p-nkeys four-n cp st
    IF st = 0
        SET ADDRESS OF cell TO cp
        CALL "vm_box" USING cell
        MOVE cell TO g-stk(loc)
    ELSE
        MOVE T-NULL TO sk-t(loc)
        MOVE 0 TO sk-h(loc) sk-i(loc)
        CALL "vm_box" USING g-stk(loc)
    END-IF
    MOVE loc TO g-sp
    GOBACK.
END PROGRAM vm_ref_dim.

*> vm_assign_ref_dim nkeys: LOC keys REF -> $a[keys] =& ref
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_assign_ref_dim IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 loc    BINARY-LONG.
01 st     BINARY-LONG.
01 b      BINARY-LONG.
01 one-n  BINARY-LONG VALUE 1.
01 cp     USAGE POINTER.
LINKAGE SECTION.
01 p-nkeys BINARY-LONG.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-nkeys.
    COMPUTE loc = g-sp - p-nkeys - 1
    CALL "vm_box" USING g-stk(g-sp)
    CALL "vm_path" USING loc p-nkeys one-n cp st
    IF st = 0
        SET ADDRESS OF cell TO cp
        MOVE g-stk(g-sp) TO cell
    END-IF
    MOVE sk-h(g-sp) TO b
    MOVE g-box(b) TO g-stk(loc)
    MOVE loc TO g-sp
    GOBACK.
END PROGRAM vm_assign_ref_dim.

*> vm_fereset_ref nkeys: LOC keys -> T-ITER over the variable's own array
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_fereset_ref IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 loc    BINARY-LONG.
01 st     BINARY-LONG.
01 b      BINARY-LONG.
01 four-n BINARY-LONG VALUE 4.
01 cp     USAGE POINTER.
01 tn     PIC X(16).
01 msg    PIC X(128).
01 trav-k BINARY-LONG.
01 trav-f BINARY-LONG.
LINKAGE SECTION.
01 p-nkeys BINARY-LONG.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-nkeys.
    IF p-nkeys < 0
        *> a call result on top of the stack (p-nkeys -1): a by-reference
        *> return names the box to iterate (g-retbox), else the value is a temp
        MOVE g-sp TO loc
        MOVE 0 TO st
        IF g-retbox > 0
            MOVE g-retbox TO b
            MOVE 0 TO g-retbox
            SET cp TO ADDRESS OF g-box(b)
        ELSE
            SET cp TO ADDRESS OF g-stk(g-sp)
        END-IF
    ELSE
        COMPUTE loc = g-sp - p-nkeys
        CALL "vm_path" USING loc p-nkeys four-n cp st
    END-IF
    MOVE loc TO g-sp
    IF st NOT = 0
        MOVE T-NULL TO sk-t(loc)
        GOBACK
    END-IF
    SET ADDRESS OF cell TO cp
    IF c-t = T-REF
        MOVE c-h TO b
        SET cp TO ADDRESS OF g-box(b)
        SET ADDRESS OF cell TO cp
    END-IF
    IF c-t = T-UOBJ
        *> an Iterator (not a generator) cannot be walked by reference
        MOVE CLS-TRAVERSABLE TO trav-k
        CALL "cls_isa" USING uo-cls(c-h) trav-k trav-f
        IF trav-f = 1 AND uo-cls(c-h) NOT = CLS-GENERATOR
            CALL "rt_throw" USING "Error\" "An iterator cannot be used with foreach by reference\"
            MOVE T-NULL TO sk-t(loc)
            GOBACK
        END-IF
        *> the properties are walked in place (T-OITER)
        MOVE T-OITER TO sk-t(loc)
        MOVE c-h TO sk-h(loc)
        MOVE 0 TO sk-i(loc)
        GOBACK
    END-IF
    IF c-t = T-ARRAY
        CALL "arr_sep" USING cell
        MOVE T-ITER TO sk-t(loc)
        MOVE c-h TO sk-h(loc)
        MOVE 0 TO sk-i(loc)
    ELSE
        CALL "val_typename" USING cell tn
        MOVE SPACES TO msg
        STRING "foreach() argument must be of type array|object, " DELIMITED BY SIZE
            tn DELIMITED BY "\" " given\" DELIMITED BY SIZE INTO msg
        CALL "rt_warn" USING msg
        MOVE T-NULL TO sk-t(loc)
    END-IF
    GOBACK.
END PROGRAM vm_fereset_ref.

*> vm_spread unused: [...$arr] inside an array literal
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_spread.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 h    BINARY-LONG.
01 src  BINARY-LONG.
01 i    BINARY-LONG.
01 j    BINARY-LONG.
01 slot BINARY-LONG.
01 st   BINARY-LONG.
01 kv.
   05 kv-t BINARY-LONG.
   05 kv-h BINARY-LONG.
   05 kv-i BINARY-DOUBLE SIGNED.
01 ev.
   05 ev-t BINARY-LONG.
   05 ev-h BINARY-LONG.
   05 ev-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-unused BINARY-LONG.
PROCEDURE DIVISION USING p-unused.
    IF sk-t(g-sp) NOT = T-ARRAY
        CALL "rt_throw" USING "Error\" "Only arrays and Traversables can be unpacked\"
        SUBTRACT 1 FROM g-sp
        GOBACK
    END-IF
    MOVE sk-h(g-sp) TO src
    SUBTRACT 1 FROM g-sp
    MOVE sk-h(g-sp) TO h
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(src)
        COMPUTE slot = a-base(src) + i
        IF e-kt(slot) NOT = 0
            CALL "val_deref" USING e-val(slot) ev
            CALL "arr_share" USING ev
            IF e-kt(slot) = 1
                CALL "arr_append" USING h ev st
            ELSE
                CALL "arr_key" USING slot kv
                CALL "arr_set" USING h kv ev
            END-IF
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM vm_spread.

*> vm_varvar mode: the name is on top of the stack.
*> mode 0 read, 1 quiet read, 2 location in this frame, 4 location of a global
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_varvar.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 f     BINARY-LONG.
01 fx    BINARY-LONG.
01 i     BINARY-LONG.
01 v     BINARY-LONG.
01 l     BINARY-LONG.
01 ix    BINARY-LONG.
01 b     BINARY-LONG.
01 st    BINARY-LONG.
01 slot  BINARY-LONG.
01 found BINARY-LONG.
01 kind  BINARY-LONG.
01 nm.
   05 nm-t BINARY-LONG.
   05 nm-h BINARY-LONG.
   05 nm-i BINARY-DOUBLE SIGNED.
01 kv.
   05 kv-t BINARY-LONG.
   05 kv-h BINARY-LONG.
   05 kv-i BINARY-DOUBLE SIGNED.
01 msg   PIC X(256).
LINKAGE SECTION.
01 p-mode BINARY-LONG.
PROCEDURE DIVISION USING p-mode.
    CALL "val_str" USING g-stk(g-sp) nm
    MOVE g-fp TO f
    IF p-mode = 4 MOVE 1 TO f END-IF
    MOVE fr-func(f) TO fx
    MOVE nm-i TO l
    MOVE 0 TO found ix slot
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > fn-nlocals(fx)
        COMPUTE v = fn-vars(fx) + i - 1
        IF vn-len(v) = l AND l > 0
            IF g-heap(vn-off(v):l) = g-heap(nm-h:l)
                COMPUTE ix = fr-base(f) + i - 1
                MOVE 1 TO found
                EXIT PERFORM
            END-IF
        END-IF
    END-PERFORM
    IF found = 0
        IF fr-dyn(f) = 0 AND p-mode >= 2
            CALL "arr_alloc" USING fr-dyn(f)
        END-IF
        IF fr-dyn(f) NOT = 0
            CALL "arr_norm_key" USING nm kv st
            CALL "arr_find" USING fr-dyn(f) kv slot
            IF slot = 0 AND p-mode >= 2
                CALL "arr_insert" USING fr-dyn(f) kv slot
                MOVE T-NULL TO e-t(slot)
                MOVE 0 TO e-h(slot) e-i(slot)
            END-IF
            IF slot NOT = 0 MOVE 2 TO found END-IF
        END-IF
    END-IF
    IF p-mode >= 2
        MOVE T-LOC TO sk-t(g-sp)
        IF found = 1
            MOVE 1 TO sk-h(g-sp)
            MOVE ix TO sk-i(g-sp)
        ELSE
            MOVE 3 TO sk-h(g-sp)
            MOVE slot TO sk-i(g-sp)
        END-IF
        GOBACK
    END-IF
    IF found = 0 AND l = 4 AND fr-this(f) NOT = 0
        IF g-heap(nm-h:l) = "this"
            MOVE T-UOBJ TO sk-t(g-sp)
            MOVE fr-this(f) TO sk-h(g-sp)
            MOVE 0 TO sk-i(g-sp)
            GOBACK
        END-IF
    END-IF
    EVALUATE found
        WHEN 1
            MOVE g-stk(ix) TO g-stk(g-sp)
        WHEN 2
            MOVE e-val(slot) TO g-stk(g-sp)
        WHEN OTHER
            MOVE T-UNDEF TO sk-t(g-sp)
    END-EVALUATE
    IF sk-t(g-sp) = T-REF
        MOVE sk-h(g-sp) TO b
        MOVE g-box(b) TO g-stk(g-sp)
    END-IF
    IF sk-t(g-sp) = T-UNDEF
        IF p-mode = 0
            IF l > 200 MOVE 200 TO l END-IF
            MOVE SPACES TO msg
            IF l > 0
                STRING "Undefined variable $" g-heap(nm-h:l) "\" DELIMITED BY SIZE INTO msg
            ELSE
                MOVE "Undefined variable $\" TO msg
            END-IF
            CALL "rt_warn" USING msg
        END-IF
        MOVE T-NULL TO sk-t(g-sp)
        MOVE 0 TO sk-h(g-sp) sk-i(g-sp)
    END-IF
    GOBACK.
END PROGRAM vm_varvar.

*> vm_globals out: an array copy of the main script's variables
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_globals.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i     BINARY-LONG.
01 v     BINARY-LONG.
01 ix    BINARY-LONG.
01 l     BINARY-LONG.
01 h     BINARY-LONG.
01 st    BINARY-LONG.
01 b     BINARY-LONG.
01 nm.
   05 nm-t BINARY-LONG.
   05 nm-h BINARY-LONG.
   05 nm-i BINARY-DOUBLE SIGNED.
01 kv.
   05 kv-t BINARY-LONG.
   05 kv-h BINARY-LONG.
   05 kv-i BINARY-DOUBLE SIGNED.
01 ev.
   05 ev-t BINARY-LONG.
   05 ev-h BINARY-LONG.
   05 ev-i BINARY-DOUBLE SIGNED.
01 dk.
   05 dk-t BINARY-LONG.
   05 dk-h BINARY-LONG.
   05 dk-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-out.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-out.
    CALL "arr_alloc" USING h
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > fn-nlocals(1)
        COMPUTE v = fn-vars(1) + i - 1
        COMPUTE ix = fr-base(1) + i - 1
        IF vn-len(v) > 0 AND sk-t(ix) NOT = T-UNDEF
            MOVE T-STRING TO nm-t
            MOVE vn-off(v) TO nm-h
            MOVE vn-len(v) TO nm-i
            CALL "arr_norm_key" USING nm kv st
            CALL "val_deref" USING g-stk(ix) ev
            CALL "arr_share" USING ev
            CALL "arr_set" USING h kv ev
        END-IF
    END-PERFORM
    *> variables created by name ($GLOBALS['x'] = ..., $$v) live in fr-dyn
    IF fr-dyn(1) NOT = 0
        PERFORM VARYING i FROM 0 UNTIL i >= a-used(fr-dyn(1))
            COMPUTE v = a-base(fr-dyn(1)) + i
            IF e-kt(v) NOT = 0
                CALL "arr_key" USING v dk
                CALL "val_deref" USING e-val(v) ev
                CALL "arr_share" USING ev
                CALL "arr_set" USING h dk ev
            END-IF
        END-PERFORM
    END-IF
    MOVE T-ARRAY TO o-t
    MOVE h TO o-h
    MOVE 0 TO o-i
    GOBACK.
END PROGRAM vm_globals.

*> vm_const name-cell out: user constants, then the built-in ones
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_const.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 slot  BINARY-LONG.
01 l     BINARY-LONG.
01 nm    PIC X(64).
01 found BINARY-LONG.
01 nsep  BINARY-LONG.
01 kcls  BINARY-LONG.
01 kofs  BINARY-LONG.
01 klen  BINARY-LONG.
01 msg   PIC X(128).
01 fq-hd BINARY-LONG.
01 fq-iv BINARY-LONG.
01 sx    BINARY-LONG.
01 fqn   PIC X(200).
01 ex-nm  PIC X(48).
01 ex-idx BINARY-LONG.
01 ex-h   BINARY-LONG.
01 ex-ptr BINARY-LONG.
01 ex-ml  BINARY-LONG.
01 ex-code BINARY-DOUBLE SIGNED VALUE 0.
01 ex-cell PIC X(16).
01 lk-name.
   05 lk-ty BINARY-LONG.
   05 lk-hd BINARY-LONG.
   05 lk-iv BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-name.
   05 k-ty BINARY-LONG.
   05 k-hd BINARY-LONG.
   05 k-iv BINARY-DOUBLE SIGNED.
01 p-out.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-name p-out.
    *> a fully qualified name (\FOO) names the same constant as FOO
    MOVE k-ty TO lk-ty
    MOVE k-hd TO lk-hd
    MOVE k-iv TO lk-iv
    IF lk-iv > 1 AND g-heap(lk-hd:1) = "\"
        ADD 1 TO lk-hd
        SUBTRACT 1 FROM lk-iv
    END-IF
    *> the name as written (for the message); the lookup uses its last
    *> segment, since namespaces are flattened
    MOVE lk-hd TO fq-hd
    MOVE lk-iv TO fq-iv
    MOVE 0 TO sx
    PERFORM VARYING sx FROM lk-iv BY -1
            UNTIL sx < 1 OR g-heap(lk-hd + sx - 1:1) = "\"
    END-PERFORM
    IF sx >= 1
        ADD sx TO lk-hd
        SUBTRACT sx FROM lk-iv
    END-IF
    CALL "arr_find" USING g-constarr lk-name slot
    IF slot NOT = 0
        MOVE e-val(slot) TO p-out
        GOBACK
    END-IF
    *> "Class::NAME"
    MOVE 0 TO nsep
    IF lk-iv > 3
        INSPECT g-heap(lk-hd:lk-iv) TALLYING nsep FOR CHARACTERS BEFORE INITIAL "::"
        IF nsep < lk-iv
            CALL "cls_findk" USING lk-hd nsep kcls
            IF kcls NOT = 0
                COMPUTE kofs = lk-hd + nsep + 2
                COMPUTE klen = lk-iv - nsep - 2
                CALL "cls_const" USING kcls kofs klen p-out
                GOBACK
            END-IF
        END-IF
    END-IF
    MOVE lk-iv TO l
    IF l > 64 MOVE 64 TO l END-IF
    MOVE SPACES TO nm
    IF l > 0 MOVE g-heap(lk-hd:l) TO nm END-IF
    IF nm(1:1) = "\"
        MOVE nm(2:63) TO nm
    END-IF
    MOVE 0 TO found
    CALL "const_builtin" USING nm p-out found
    IF found = 0
        MOVE T-NULL TO o-t
        MOVE 0 TO o-h o-i
        MOVE SPACES TO msg fqn
        MOVE fq-iv TO l
        IF l > 180 MOVE 180 TO l END-IF
        IF l > 0 MOVE g-heap(fq-hd:l) TO fqn(1:l) END-IF
        *> rt_throw cannot take a backslash in its text, and the name may
        *> have one, so the Error is built here
        MOVE 1 TO ex-ptr
        STRING 'Undefined constant "' DELIMITED BY SIZE
            fqn(1:l) DELIMITED BY SIZE '"' DELIMITED BY SIZE
            INTO msg WITH POINTER ex-ptr
        COMPUTE ex-ml = ex-ptr - 1
        MOVE "Error" TO ex-nm
        CALL "exc_lookup" USING ex-nm ex-idx
        IF ex-idx = 0 MOVE 3 TO ex-idx END-IF
        ADD CLS-EXC0 TO ex-idx
        CALL "str_make" USING msg ex-ml ex-cell
        CALL "exc_new" USING ex-idx ex-cell ex-code ex-h
        CALL "vm_throw" USING ex-h
        GOBACK
    END-IF
    GOBACK.
END PROGRAM vm_const.
