>>SOURCE FORMAT IS FREE
*> PHP arrays: ordered hash maps. Header in g-arr, entries in a contiguous
*> block of g-ent (size a-cap, insertion order, deleted = e-kt 0), hash
*> chains through g-bkt / e-next. "Packed" arrays (keys 0..n-1 in order)
*> skip hashing. Copy on write: any second holder sets the shared flag
*> (arr_share), and writers call arr_sep first.
*>
*> Keys are value cells that arr_norm_key has normalised to T-INT or T-STRING.

*> arr_alloc out-handle
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_alloc.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 h BINARY-LONG.
PROCEDURE DIVISION USING h.
    IF g-narr >= 499999 OR g-nent + 8 >= 2999000
        CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
        MOVE 1 TO h
        GOBACK
    END-IF
    ADD 1 TO g-narr
    MOVE g-narr TO h
    MOVE 0 TO a-n(h) a-used(h) a-pos(h)
    MOVE -9223372036854775808 TO a-next(h)
    MOVE 2 TO a-flags(h)
    MOVE 8 TO a-cap(h)
    MOVE g-nent TO a-base(h)
    ADD 8 TO g-nent
    GOBACK.
END PROGRAM arr_alloc.

*> arr_new_cell cell: cell := empty array
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_new_cell.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 h BINARY-LONG.
LINKAGE SECTION.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING cell.
    CALL "arr_alloc" USING h
    MOVE T-ARRAY TO c-t
    MOVE h TO c-h
    MOVE 0 TO c-i
    GOBACK.
END PROGRAM arr_new_cell.

*> arr_norm_key in out status: 0 ok, 1 illegal type
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_norm_key.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 h BINARY-LONG.
01 l BINARY-LONG.
01 i BINARY-LONG.
01 st BINARY-LONG.
01 c PIC X.
01 v PIC S9(38).
01 isnum BINARY-LONG.
01 rmsg  PIC X(160).
01 red   PIC Z(8)9.
01 bits BINARY-DOUBLE UNSIGNED.
01 bits-s REDEFINES bits BINARY-DOUBLE SIGNED.
01 iv BINARY-DOUBLE SIGNED.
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
        WHEN T-INT
            MOVE a TO o
        WHEN T-STRING
            MOVE a-h TO h
            MOVE a-i TO l
            MOVE 0 TO isnum
            IF l > 0 AND l <= 20
                PERFORM CHECK-INT
            END-IF
            IF isnum = 1
                MOVE T-INT TO o-t
                MOVE 0 TO o-h
                MOVE v TO o-i
            ELSE
                MOVE a TO o
            END-IF
        WHEN T-NULL WHEN T-UNDEF
            MOVE T-STRING TO o-t
            MOVE 1 TO o-h
            MOVE 0 TO o-i
        WHEN T-TRUE
            MOVE T-INT TO o-t MOVE 0 TO o-h MOVE 1 TO o-i
        WHEN T-FALSE
            MOVE T-INT TO o-t MOVE 0 TO o-h o-i
        WHEN T-FLOAT
            MOVE a-i TO bits-s
            CALL "fp_to_int" USING bits iv
            MOVE T-INT TO o-t MOVE 0 TO o-h MOVE iv TO o-i
        WHEN T-RES
            *> a resource as a key: PHP warns and uses its id as the int key
            MOVE a-h TO red
            MOVE SPACES TO rmsg
            STRING "Resource ID#" DELIMITED BY SIZE FUNCTION TRIM(red) DELIMITED BY SIZE
                " used as offset, casting to integer (" DELIMITED BY SIZE
                FUNCTION TRIM(red) DELIMITED BY SIZE ")\" DELIMITED BY SIZE INTO rmsg
            CALL "rt_warn" USING rmsg
            MOVE T-INT TO o-t MOVE 0 TO o-h MOVE a-h TO o-i
        WHEN OTHER
            MOVE 1 TO status-out
    END-EVALUATE
    GOBACK.

*> decimal integer strings ("5", "-12", not "05" or "1.0") become int keys
CHECK-INT.
    MOVE 0 TO v
    MOVE 1 TO i
    IF g-heap(h:1) = "-"
        IF l = 1 EXIT PARAGRAPH END-IF
        IF g-heap(h + 1:1) = "0" EXIT PARAGRAPH END-IF
        MOVE 2 TO i
    ELSE
        IF g-heap(h:1) = "0" AND l > 1 EXIT PARAGRAPH END-IF
    END-IF
    PERFORM UNTIL i > l
        MOVE g-heap(h + i - 1:1) TO c
        IF c < "0" OR c > "9" EXIT PARAGRAPH END-IF
        COMPUTE v = v * 10 + FUNCTION NUMVAL(c)
        ADD 1 TO i
    END-PERFORM
    IF g-heap(h:1) = "-" COMPUTE v = 0 - v END-IF
    IF v <= 9223372036854775807 AND v >= -9223372036854775808
        MOVE 1 TO isnum
    END-IF.
END PROGRAM arr_norm_key.

*> arr_hash key cap out-bucket-offset (0 based)
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_hash.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 v     PIC S9(38).
01 l     BINARY-LONG.
01 h     BINARY-LONG.
01 i     BINARY-LONG.
01 st    BINARY-LONG.
01 acc   BINARY-DOUBLE UNSIGNED.
01 chr1    PIC X.
01 chr1n   REDEFINES chr1 BINARY-CHAR UNSIGNED.
LINKAGE SECTION.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
01 cap BINARY-LONG.
01 out BINARY-LONG.
PROCEDURE DIVISION USING k cap out.
    IF k-t = T-INT
        MOVE k-i TO v
        IF v < 0 COMPUTE v = 0 - v END-IF
        DIVIDE v BY cap GIVING v REMAINDER out
        GOBACK
    END-IF
    MOVE k-h TO h
    MOVE k-i TO l
    MOVE l TO acc
    MOVE 1 TO st
    IF l > 16 COMPUTE st = l / 16 END-IF
    PERFORM VARYING i FROM 0 BY st UNTIL i >= l
        MOVE g-heap(h + i:1) TO chr1
        COMPUTE acc = FUNCTION MOD(acc * 131 + chr1n, 1000000007)
    END-PERFORM
    IF l > 0
        MOVE g-heap(h + l - 1:1) TO chr1
        COMPUTE acc = FUNCTION MOD(acc * 131 + chr1n, 1000000007)
    END-IF
    DIVIDE acc BY cap GIVING acc REMAINDER out
    GOBACK.
END PROGRAM arr_hash.

*> arr_find handle key slot (0 when absent)
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_find.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 b     BINARY-LONG.
01 s     BINARY-LONG.
01 l     BINARY-LONG.
01 kh    BINARY-LONG.
LINKAGE SECTION.
01 h BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
01 slot BINARY-LONG.
PROCEDURE DIVISION USING h k slot.
    MOVE 0 TO slot
    IF a-flags(h) >= 2
        IF k-t = T-INT AND k-i >= 0 AND k-i < a-used(h)
            COMPUTE slot = a-base(h) + k-i
        END-IF
        GOBACK
    END-IF
    CALL "arr_hash" USING k a-cap(h) b
    ADD a-base(h) TO b
    MOVE g-bkt(b) TO s
    PERFORM UNTIL s = 0
        IF k-t = T-INT
            IF e-kt(s) = 1 AND e-ki(s) = k-i
                MOVE s TO slot
                GOBACK
            END-IF
        ELSE
            IF e-kt(s) = 2 AND e-ki(s) = k-i
                MOVE k-i TO l
                MOVE k-h TO kh
                IF l = 0
                    MOVE s TO slot
                    GOBACK
                END-IF
                IF g-heap(e-kh(s):l) = g-heap(kh:l)
                    MOVE s TO slot
                    GOBACK
                END-IF
            END-IF
        END-IF
        MOVE e-next(s) TO s
    END-PERFORM
    GOBACK.
END PROGRAM arr_find.

*> arr_rebuild handle newcap: move to a new block, compacting deleted slots
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_rebuild.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i     BINARY-LONG.
01 s     BINARY-LONG.
01 d     BINARY-LONG.
01 nb    BINARY-LONG.
01 packed BINARY-LONG.
01 b     BINARY-LONG.
01 opos   BINARY-LONG.
01 npos   BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 h      BINARY-LONG.
01 newcap BINARY-LONG.
01 topack BINARY-LONG.
PROCEDURE DIVISION USING h newcap topack.
    *> a block at the top of the pool grows in place: compaction only moves
    *> entries down, so the old block is reused instead of leaking
    IF a-base(h) + a-cap(h) = g-nent AND a-base(h) + newcap < 2999000
        MOVE a-base(h) TO nb
        COMPUTE g-nent = nb + newcap
    ELSE
        IF g-nent + newcap >= 2999000
            CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
            GOBACK
        END-IF
        MOVE g-nent TO nb
        ADD newcap TO g-nent
    END-IF
    MOVE nb TO d
    *> the internal pointer follows its element to the compacted position
    MOVE a-pos(h) TO opos
    COMPUTE npos = 0 - 1
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        IF i = opos
            COMPUTE npos = d - nb
        END-IF
        COMPUTE s = a-base(h) + i
        IF e-kt(s) NOT = 0
            MOVE g-ent(s) TO g-ent(d)
            ADD 1 TO d
        END-IF
    END-PERFORM
    COMPUTE a-used(h) = d - nb
    IF npos < 0
        COMPUTE npos = d - nb
    END-IF
    MOVE npos TO a-pos(h)
    MOVE nb TO a-base(h)
    MOVE newcap TO a-cap(h)
    MOVE topack TO a-flags(h)
    IF topack = 0
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= newcap
            MOVE 0 TO g-bkt(nb + i)
        END-PERFORM
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
            COMPUTE s = nb + i
            IF e-kt(s) = 1
                MOVE T-INT TO k-t
                MOVE 0 TO k-h
            ELSE
                MOVE T-STRING TO k-t
                MOVE e-kh(s) TO k-h
            END-IF
            MOVE e-ki(s) TO k-i
            CALL "arr_hash" USING k newcap b
            ADD nb TO b
            MOVE g-bkt(b) TO e-next(s)
            MOVE s TO g-bkt(b)
        END-PERFORM
    END-IF
    GOBACK.
END PROGRAM arr_rebuild.

*> arr_insert handle key slot: add a key known to be absent; value left UNDEF
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_insert.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 nc   BINARY-LONG.
01 zero-f BINARY-LONG.
01 packed BINARY-LONG.
01 b    BINARY-LONG.
01 s    BINARY-LONG.
LINKAGE SECTION.
01 h BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
01 slot BINARY-LONG.
PROCEDURE DIVISION USING h k slot.
    *> leave packed mode when the key is not the next position
    IF a-flags(h) >= 2
        IF NOT (k-t = T-INT AND k-i = a-used(h))
            MOVE a-cap(h) TO nc
            IF a-used(h) >= nc MULTIPLY 2 BY nc END-IF
            MOVE 0 TO zero-f
            CALL "arr_rebuild" USING h nc zero-f
        END-IF
    END-IF
    IF a-used(h) >= a-cap(h)
        MOVE a-cap(h) TO nc
        IF a-n(h) * 2 >= nc MULTIPLY 2 BY nc END-IF
        IF a-flags(h) >= 2 MOVE 2 TO packed ELSE MOVE 0 TO packed END-IF
        CALL "arr_rebuild" USING h nc packed
    END-IF
    COMPUTE slot = a-base(h) + a-used(h)
    ADD 1 TO a-used(h)
    ADD 1 TO a-n(h)
    MOVE 0 TO e-next(slot)
    MOVE T-UNDEF TO e-t(slot)
    MOVE 0 TO e-h(slot) e-i(slot)
    IF k-t = T-INT
        MOVE 1 TO e-kt(slot)
        MOVE 0 TO e-kh(slot)
        IF k-i >= a-next(h)
            IF k-i < 9223372036854775807
                COMPUTE a-next(h) = k-i + 1
            ELSE
                MOVE 9223372036854775807 TO a-next(h)
            END-IF
        END-IF
    ELSE
        MOVE 2 TO e-kt(slot)
        MOVE k-h TO e-kh(slot)
    END-IF
    MOVE k-i TO e-ki(slot)
    IF a-flags(h) < 2
        CALL "arr_hash" USING k a-cap(h) b
        ADD a-base(h) TO b
        MOVE g-bkt(b) TO e-next(slot)
        MOVE slot TO g-bkt(b)
    END-IF
    GOBACK.
END PROGRAM arr_insert.

*> arr_set handle key value
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_set.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 s BINARY-LONG.
01 b BINARY-LONG.
LINKAGE SECTION.
01 h BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING h k v.
    CALL "arr_find" USING h k s
    IF s = 0
        CALL "arr_insert" USING h k s
    END-IF
    IF e-t(s) = T-REF
        MOVE e-h(s) TO b
        MOVE v TO g-box(b)
    ELSE
        MOVE v TO e-val(s)
    END-IF
    GOBACK.
END PROGRAM arr_set.

*> arr_append handle value status: 1 when the next key is taken
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_append.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 s BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 h BINARY-LONG.
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
01 status-out BINARY-LONG.
PROCEDURE DIVISION USING h v status-out.
    MOVE 0 TO status-out
    MOVE T-INT TO k-t
    MOVE 0 TO k-h
    *> next free key; the minimum int64 means no integer key yet (PHP 8.3: append gives 0)
    IF a-next(h) = -9223372036854775808
        MOVE 0 TO k-i
    ELSE
        MOVE a-next(h) TO k-i
    END-IF
    IF k-i = 9223372036854775807
        CALL "arr_find" USING h k s
        IF s NOT = 0
            MOVE 1 TO status-out
            CALL "rt_throw" USING "Error\"
                "Cannot add element to the array as the next element is already occupied\"
            GOBACK
        END-IF
    END-IF
    CALL "arr_insert" USING h k s
    MOVE v TO e-val(s)
    GOBACK.
END PROGRAM arr_append.

*> arr_del handle key
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_del.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 s    BINARY-LONG.
01 b    BINARY-LONG.
01 p    BINARY-LONG.
01 nc   BINARY-LONG.
01 zero-f BINARY-LONG.
LINKAGE SECTION.
01 h BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING h k.
    IF a-flags(h) >= 2
        CALL "arr_find" USING h k s
        IF s = 0 GOBACK END-IF
        *> deleting from a packed array: switch to hashed mode first
        MOVE a-cap(h) TO nc
        MOVE 0 TO zero-f
        CALL "arr_rebuild" USING h nc zero-f
    END-IF
    CALL "arr_find" USING h k s
    IF s = 0 GOBACK END-IF
    CALL "arr_hash" USING k a-cap(h) b
    ADD a-base(h) TO b
    IF g-bkt(b) = s
        MOVE e-next(s) TO g-bkt(b)
    ELSE
        MOVE g-bkt(b) TO p
        PERFORM UNTIL p = 0
            IF e-next(p) = s
                MOVE e-next(s) TO e-next(p)
                EXIT PERFORM
            END-IF
            MOVE e-next(p) TO p
        END-PERFORM
    END-IF
    MOVE 0 TO e-kt(s)
    MOVE T-UNDEF TO e-t(s)
    SUBTRACT 1 FROM a-n(h)
    GOBACK.
END PROGRAM arr_del.

*> arr_share cell: mark an array value as held twice
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_share.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 h BINARY-LONG.
LINKAGE SECTION.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING cell.
    IF c-t = T-ARRAY
        MOVE c-h TO h
        IF a-flags(h) = 0 OR a-flags(h) = 2
            ADD 1 TO a-flags(h)
        END-IF
    END-IF
    GOBACK.
END PROGRAM arr_share.

*> arr_clone handle out-handle: element refs stay shared references
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_clone.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i  BINARY-LONG.
01 s  BINARY-LONG.
01 d  BINARY-LONG.
01 nc BINARY-LONG.
01 p  BINARY-LONG.
01 h2 BINARY-LONG.
01 j  BINARY-LONG.
01 b  BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
01 bx      BINARY-LONG.
01 bse     BINARY-LONG.
01 cnt     BINARY-LONG.
01 scanned BINARY-LONG.
LINKAGE SECTION.
01 h   BINARY-LONG.
01 out BINARY-LONG.
PROCEDURE DIVISION USING h out.
    MOVE 0 TO scanned
    CALL "arr_alloc" USING h2
    MOVE a-cap(h) TO nc
    IF nc > 8
        COMPUTE g-nent = g-nent - 8 + nc
        IF g-nent >= 2999000
            CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
            MOVE h TO out
            GOBACK
        END-IF
    END-IF
    MOVE nc TO a-cap(h2)
    MOVE a-n(h) TO a-n(h2)
    MOVE a-used(h) TO a-used(h2)
    MOVE a-next(h) TO a-next(h2)
    MOVE a-pos(h) TO a-pos(h2)
    COMPUTE a-flags(h2) = 0
    IF a-flags(h) >= 2 MOVE 2 TO a-flags(h2) END-IF
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE s = a-base(h) + i
        COMPUTE d = a-base(h2) + i
        MOVE g-ent(s) TO g-ent(d)
        IF e-t(d) = T-REF
            PERFORM REF-VALUE
        END-IF
        IF e-t(d) = T-ARRAY
            CALL "arr_share" USING e-val(d)
        END-IF
    END-PERFORM
    IF a-flags(h2) = 0
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= nc
            MOVE 0 TO g-bkt(a-base(h2) + i)
        END-PERFORM
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h2)
            COMPUTE d = a-base(h2) + i
            IF e-kt(d) NOT = 0
                IF e-kt(d) = 1
                    MOVE T-INT TO k-t
                    MOVE 0 TO k-h
                ELSE
                    MOVE T-STRING TO k-t
                    MOVE e-kh(d) TO k-h
                END-IF
                MOVE e-ki(d) TO k-i
                CALL "arr_hash" USING k nc b
                ADD a-base(h2) TO b
                MOVE g-bkt(b) TO e-next(d)
                MOVE d TO g-bkt(b)
            END-IF
        END-PERFORM
    END-IF
    MOVE h2 TO out
    GOBACK.

*> A reference whose box has no other holder is copied as its value, as
*> PHP does when it duplicates an array (a reference of refcount 1 is a value).
*> The holder counts are scanned once per clone, on the first reference.
*> As in PHP, a box that holds the array being cloned stays a reference.
REF-VALUE.
    IF scanned = 0
        COMPUTE bse = g-sp + 1
        CALL "rc_begin" USING bse
        MOVE 1 TO scanned
    END-IF
    MOVE e-h(d) TO bx
    CALL "rc_holders" USING bx cnt
    IF cnt <= 1
        IF NOT (bx-t(bx) = T-ARRAY AND bx-h(bx) = h)
            MOVE g-box(bx) TO e-val(d)
        END-IF
    END-IF.
END PROGRAM arr_clone.

*> arr_elem_val slot h v scanned: v gets element slot of array h, to store in
*> a new array. A reference whose box has no other holder is copied as its
*> value, as PHP does (a reference of refcount 1 is a value). A box that holds
*> the array h itself stays a reference, as in arr_clone. The holders are
*> scanned when scanned is 0, which this sets to 1: the caller sets it to 0
*> before a loop that runs no user code, or before each element if it does.
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_elem_val.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 bx  BINARY-LONG.
01 bse BINARY-LONG.
01 cnt BINARY-LONG.
LINKAGE SECTION.
01 slot    BINARY-LONG.
01 h       BINARY-LONG.
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
01 scanned BINARY-LONG.
PROCEDURE DIVISION USING slot h v scanned.
    MOVE e-val(slot) TO v
    IF e-t(slot) = T-REF
        IF scanned = 0
            COMPUTE bse = g-sp + 1
            CALL "rc_begin" USING bse
            MOVE 1 TO scanned
        END-IF
        MOVE e-h(slot) TO bx
        CALL "rc_holders" USING bx cnt
        IF cnt <= 1
            IF NOT (bx-t(bx) = T-ARRAY AND bx-h(bx) = h)
                MOVE g-box(bx) TO v
            END-IF
        END-IF
    END-IF
    GOBACK.
END PROGRAM arr_elem_val.

*> arr_sep cell: make the array in this cell private before writing
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_sep.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 h  BINARY-LONG.
01 h2 BINARY-LONG.
LINKAGE SECTION.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING cell.
    IF c-t = T-ARRAY
        MOVE c-h TO h
        IF a-flags(h) = 1 OR a-flags(h) = 3
            CALL "arr_clone" USING h h2
            MOVE h2 TO c-h
        END-IF
    END-IF
    GOBACK.
END PROGRAM arr_sep.

*> arr_next handle apos: first live 0-based position >= apos, or -1
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_next.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 s BINARY-LONG.
LINKAGE SECTION.
01 h   BINARY-LONG.
01 apos BINARY-LONG.
PROCEDURE DIVISION USING h apos.
    PERFORM UNTIL apos >= a-used(h)
        COMPUTE s = a-base(h) + apos
        IF e-kt(s) NOT = 0
            GOBACK
        END-IF
        ADD 1 TO apos
    END-PERFORM
    MOVE -1 TO apos
    GOBACK.
END PROGRAM arr_next.

*> arr_key slot out: the key of an entry as a value
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_key.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 slot BINARY-LONG.
01 o.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING slot o.
    IF e-kt(slot) = 1
        MOVE T-INT TO o-t
        MOVE 0 TO o-h
    ELSE
        MOVE T-STRING TO o-t
        MOVE e-kh(slot) TO o-h
    END-IF
    MOVE e-ki(slot) TO o-i
    GOBACK.
END PROGRAM arr_key.
