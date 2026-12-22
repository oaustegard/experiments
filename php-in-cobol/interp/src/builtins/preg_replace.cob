>>SOURCE FORMAT IS FREE
*> preg_replace, preg_replace_callback, preg_replace_callback_array and
*> preg_split. Callbacks run PHP code, so these are recursive with their state
*> in LOCAL-STORAGE; a match is copied out of RX-RUN before the callback.

IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_copy.
*> pcre_copy offset length: append those heap bytes at the top of the heap
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 p-h BINARY-LONG.
01 p-l BINARY-LONG.
PROCEDURE DIVISION USING p-h p-l.
    IF p-l <= 0 GOBACK END-IF
    IF g-htop + p-l > 201000000
        CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
        GOBACK
    END-IF
    MOVE g-heap(p-h:p-l) TO g-heap(g-htop:p-l)
    ADD p-l TO g-htop
    GOBACK.
END PROGRAM pcre_copy.

*> pcre_expand replacement-cell: append the replacement for the match in
*> RX-RUN to the heap: \n $n ${n} name groups, "\\" and "\$" are literal
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_expand.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "preg.cpy".
01 bx PIC X.
01 bn REDEFINES bx BINARY-CHAR UNSIGNED.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 e     BINARY-LONG.
01 last-c PIC X.
01 num   BINARY-LONG.
01 nd    BINARY-LONG.
01 brace BINARY-LONG.
01 good  BINARY-LONG.
01 s     BINARY-LONG.
01 l     BINARY-LONG.
01 one-l BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-r==.
PROCEDURE DIVISION USING p-r.
    MOVE p-r-h TO i
    COMPUTE e = p-r-h + p-r-i
    MOVE SPACE TO last-c
    PERFORM UNTIL i >= e
        MOVE g-heap(i:1) TO bx
        IF bx = "\" OR bx = "$"
            IF last-c = "\"
                *> the backslash just written stands aside for this one
                MOVE bx TO g-heap(g-htop - 1:1)
                ADD 1 TO i
                MOVE SPACE TO last-c
                EXIT PERFORM CYCLE
            END-IF
            PERFORM BACKREF
            IF good = 1
                IF num < rr-count
                    MOVE rr-ov(2 * num + 1) TO s
                    IF s >= 0
                        COMPUTE l = rr-ov(2 * num + 2) - s
                        ADD rr-sh TO s
                        CALL "pcre_copy" USING s l
                    END-IF
                END-IF
                MOVE j TO i
                EXIT PERFORM CYCLE
            END-IF
            MOVE g-heap(i:1) TO bx
        END-IF
        CALL "pcre_copy" USING i one-l
        MOVE bx TO last-c
        ADD 1 TO i
    END-PERFORM
    GOBACK.

*> a group reference at i: good, num, and j just past it
BACKREF.
    MOVE 0 TO good num nd brace
    COMPUTE j = i + 1
    IF j >= e EXIT PARAGRAPH END-IF
    IF bx = "$" AND g-heap(j:1) = "{"
        MOVE 1 TO brace
        ADD 1 TO j
    END-IF
    PERFORM UNTIL j >= e OR nd >= 2
        MOVE g-heap(j:1) TO bx
        IF bn < 48 OR bn > 57 EXIT PERFORM END-IF
        COMPUTE num = num * 10 + bn - 48
        ADD 1 TO nd
        ADD 1 TO j
    END-PERFORM
    IF nd = 0 EXIT PARAGRAPH END-IF
    IF brace = 1
        IF j >= e EXIT PARAGRAPH END-IF
        IF g-heap(j:1) NOT = "}" EXIT PARAGRAPH END-IF
        ADD 1 TO j
    END-IF
    MOVE 1 TO good.
END PROGRAM pcre_expand.

*> pcre_replace function(32) pattern replacement subject limit count ok:
*> one pattern over one string; subject becomes the result, ok 0 on an error
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_replace IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "preg.cpy".
LOCAL-STORAGE SECTION.
01 slot  BINARY-LONG.
01 ofs   BINARY-LONG.
01 ne    BINARY-LONG.
01 done-n BINARY-LONG.
01 last-e BINARY-LONG.
01 o     BINARY-LONG.
01 h     BINARY-LONG.
01 l     BINARY-LONG.
LINKAGE SECTION.
01 p-fname PIC X(32).
01 p-pat PIC X(16).
COPY "cell.cpy" REPLACING ==:X:== BY ==p-r==.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-s==.
01 p-limit BINARY-DOUBLE SIGNED.
01 p-count BINARY-LONG.
01 p-ok    BINARY-LONG.
PROCEDURE DIVISION USING p-fname p-pat p-r p-s p-limit p-count p-ok.
    MOVE 0 TO p-ok
    CALL "pcre_get" USING p-pat p-fname slot
    IF slot = 0 GOBACK END-IF
    MOVE 0 TO ofs ne done-n last-e
    CALL "pcre_begin" USING slot p-s ofs p-ok
    IF p-ok = 0 GOBACK END-IF
    PERFORM UNTIL ofs > p-s-i OR (p-limit >= 0 AND done-n >= p-limit)
        CALL "pcre_search" USING slot p-s ofs ne
        IF rr-found NOT = 1 EXIT PERFORM END-IF
        IF done-n = 0 MOVE g-htop TO o END-IF
        ADD 1 TO done-n
        IF rr-ov(1) > last-e
            COMPUTE h = p-s-h + last-e
            COMPUTE l = rr-ov(1) - last-e
            CALL "pcre_copy" USING h l
        END-IF
        CALL "pcre_expand" USING p-r
        MOVE rr-ov(2) TO last-e ofs
        MOVE 0 TO ne
        IF rr-ov(1) = rr-ov(2) MOVE 1 TO ne END-IF
    END-PERFORM
    IF rr-found < 0
        MOVE 0 TO p-ok
        GOBACK
    END-IF
    ADD done-n TO p-count
    IF done-n > 0
        COMPUTE h = p-s-h + last-e
        COMPUTE l = p-s-i - last-e
        CALL "pcre_copy" USING h l
        MOVE o TO p-s-h
        COMPUTE p-s-i = g-htop - o
    END-IF
    GOBACK.
END PROGRAM pcre_replace.

*> pcre_call function(32) pattern callable subject limit flags count ok: as
*> pcre_replace, the replacement being what the callable returns for the match
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_call IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "preg.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 args.
   05 arg OCCURS 16 TIMES.
      10 arg-t BINARY-LONG.
      10 arg-h BINARY-LONG.
      10 arg-i BINARY-DOUBLE SIGNED.
01 one-n BINARY-LONG VALUE 1.
01 slot  BINARY-LONG.
01 ofs   BINARY-LONG.
01 ne    BINARY-LONG.
01 done-n BINARY-LONG.
01 last-e BINARY-LONG.
01 m-start BINARY-LONG.
01 m-end BINARY-LONG.
01 h     BINARY-LONG.
01 l     BINARY-LONG.
01 i     BINARY-LONG.
01 o     BINARY-LONG.
*> the result is collected as pieces: the last ones in seg, earlier runs of
*> them already joined in chunk
01 nseg  BINARY-LONG.
01 seg OCCURS 500 TIMES.
   05 sg-h BINARY-LONG.
   05 sg-l BINARY-LONG.
01 nchunk BINARY-LONG.
01 chunk OCCURS 2000 TIMES.
   05 ck-h BINARY-LONG.
   05 ck-l BINARY-LONG.
LINKAGE SECTION.
01 p-fname PIC X(32).
01 p-pat PIC X(16).
01 p-f   PIC X(16).
COPY "cell.cpy" REPLACING ==:X:== BY ==p-s==.
01 p-limit BINARY-DOUBLE SIGNED.
01 p-flags BINARY-LONG.
01 p-count BINARY-LONG.
01 p-ok    BINARY-LONG.
PROCEDURE DIVISION USING p-fname p-pat p-f p-s p-limit p-flags p-count p-ok.
    MOVE 0 TO p-ok
    CALL "pcre_get" USING p-pat p-fname slot
    IF slot = 0 GOBACK END-IF
    MOVE p-s TO s
    MOVE 0 TO ofs ne done-n last-e nseg nchunk
    CALL "pcre_begin" USING slot s ofs p-ok
    IF p-ok = 0 GOBACK END-IF
    PERFORM UNTIL ofs > s-i OR (p-limit >= 0 AND done-n >= p-limit)
        *> the callback may have used enough patterns to push this one out
        CALL "pcre_get" USING p-pat p-fname slot
        CALL "pcre_search" USING slot s ofs ne
        IF rr-found NOT = 1 EXIT PERFORM END-IF
        ADD 1 TO done-n
        MOVE rr-ov(1) TO m-start
        MOVE rr-ov(2) TO m-end
        IF m-start > last-e
            COMPUTE h = s-h + last-e
            COMPUTE l = m-start - last-e
            PERFORM ADD-SEG
        END-IF
        CALL "pcre_groups" USING slot p-flags h
        MOVE T-ARRAY TO arg-t(1)
        MOVE h TO arg-h(1)
        MOVE 0 TO arg-i(1)
        CALL "vm_call" USING p-f one-n args res
        IF g-halt NOT = 0
            MOVE 0 TO p-ok
            GOBACK
        END-IF
        IF res-t NOT = T-STRING
            CALL "val_str" USING res res
            IF g-halt NOT = 0
                MOVE 0 TO p-ok
                GOBACK
            END-IF
        END-IF
        MOVE res-h TO h
        MOVE res-i TO l
        PERFORM ADD-SEG
        MOVE m-end TO last-e ofs
        MOVE 0 TO ne
        IF m-start = m-end MOVE 1 TO ne END-IF
        MOVE 0 TO rr-found
    END-PERFORM
    IF rr-found < 0
        MOVE 0 TO p-ok
        GOBACK
    END-IF
    MOVE 1 TO p-ok
    ADD done-n TO p-count
    IF done-n > 0
        COMPUTE h = s-h + last-e
        COMPUTE l = s-i - last-e
        PERFORM ADD-SEG
        PERFORM JOIN-SEGS
        MOVE g-htop TO o
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > nchunk
            CALL "pcre_copy" USING ck-h(i) ck-l(i)
        END-PERFORM
        MOVE o TO p-s-h
        COMPUTE p-s-i = g-htop - o
    END-IF
    GOBACK.

ADD-SEG.
    IF l > 0
        IF nseg >= 500
            PERFORM JOIN-SEGS
        END-IF
        ADD 1 TO nseg
        MOVE h TO sg-h(nseg)
        MOVE l TO sg-l(nseg)
    END-IF.

JOIN-SEGS.
    IF nseg > 0
        IF nchunk >= 2000
            CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
            MOVE 0 TO p-ok
            GOBACK
        END-IF
        ADD 1 TO nchunk
        MOVE g-htop TO ck-h(nchunk)
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > nseg
            CALL "pcre_copy" USING sg-h(i) sg-l(i)
        END-PERFORM
        COMPUTE ck-l(nchunk) = g-htop - ck-h(nchunk)
        MOVE 0 TO nseg
    END-IF.
END PROGRAM pcre_call.

*> ---- the three replacing functions -----------------------------------------
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_preg_replace IS RECURSIVE.
DATA DIVISION.
LOCAL-STORAGE SECTION.
01 kind BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    CALL "pcre_replacing" USING BI-CALL kind
    GOBACK.
END PROGRAM bi_preg_replace.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_preg_replace_callback IS RECURSIVE.
DATA DIVISION.
LOCAL-STORAGE SECTION.
01 kind BINARY-LONG VALUE 2.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    CALL "pcre_replacing" USING BI-CALL kind
    GOBACK.
END PROGRAM bi_preg_replace_callback.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_preg_replace_callback_array IS RECURSIVE.
DATA DIVISION.
LOCAL-STORAGE SECTION.
01 kind BINARY-LONG VALUE 3.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    CALL "pcre_replacing" USING BI-CALL kind
    GOBACK.
END PROGRAM bi_preg_replace_callback_array.

*> pcre_replacing BI-CALL kind: 1 preg_replace, 2 _callback, 3 _callback_array
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_replacing IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "preg.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==pats==.
COPY "cell.cpy" REPLACING ==:X:== BY ==reps==.
COPY "cell.cpy" REPLACING ==:X:== BY ==subj==.
COPY "cell.cpy" REPLACING ==:X:== BY ==pat==.
COPY "cell.cpy" REPLACING ==:X:== BY ==rep==.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==k==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cnt==.
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
01 fname PIC X(32).
01 p-pattern PIC X(16) VALUE "pattern".
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 minn    BINARY-LONG.
01 maxn    BINARY-LONG.
01 ok      BINARY-LONG.
01 subj-n  BINARY-LONG.
01 lim-n   BINARY-LONG.
01 count-n BINARY-LONG.
01 flags-n BINARY-LONG.
01 flags   BINARY-LONG.
01 limit-v BINARY-DOUBLE SIGNED.
01 iv      BINARY-DOUBLE SIGNED.
01 total   BINARY-LONG.
01 h       BINARY-LONG.
01 i       BINARY-LONG.
01 e       BINARY-LONG.
01 sh2     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-kind BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-kind.
    EVALUATE p-kind
        WHEN 1
            MOVE "preg_replace" TO fname
            MOVE 3 TO minn
            MOVE 5 TO maxn
            MOVE 3 TO subj-n
            MOVE 4 TO lim-n
            MOVE 5 TO count-n
            MOVE 0 TO flags-n
        WHEN 2
            MOVE "preg_replace_callback" TO fname
            MOVE 3 TO minn
            MOVE 6 TO maxn
            MOVE 3 TO subj-n
            MOVE 4 TO lim-n
            MOVE 5 TO count-n
            MOVE 6 TO flags-n
        WHEN 3
            MOVE "preg_replace_callback_array" TO fname
            MOVE 2 TO minn
            MOVE 5 TO maxn
            MOVE 2 TO subj-n
            MOVE 3 TO lim-n
            MOVE 4 TO count-n
            MOVE 5 TO flags-n
    END-EVALUATE
    IF BI-MODE = 1
        IF p-kind = 3 MOVE 8 TO BI-REFMASK ELSE MOVE 16 TO BI-REFMASK END-IF
        GOBACK
    END-IF
    CALL "bi_argc" USING BI-CALL minn maxn ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO rx-error total flags
    CALL "bi_arg" USING BI-CALL one-n pats
    CALL "bi_arg" USING BI-CALL subj-n subj
    IF p-kind NOT = 3
        CALL "bi_arg" USING BI-CALL two-n reps
    END-IF
    MOVE -1 TO limit-v
    IF BI-ARGC >= lim-n
        CALL "bi_int" USING BI-CALL lim-n limit-v
    END-IF
    IF flags-n > 0 AND BI-ARGC >= flags-n
        CALL "bi_int" USING BI-CALL flags-n iv
        MOVE iv TO flags
    END-IF
    EVALUATE p-kind
        WHEN 1
            IF reps-t = T-ARRAY AND pats-t NOT = T-ARRAY
                CALL "rt_throw" USING "TypeError\" "preg_replace(): Argument #1 ($pattern) must be of type array when argument #2 ($replacement) is an array, string given\"
                GOBACK
            END-IF
        WHEN 2
            MOVE reps TO f
            PERFORM CHECK-CALLABLE
            IF ok = 0 GOBACK END-IF
        WHEN 3
            IF pats-t NOT = T-ARRAY
                CALL "rt_throw" USING "TypeError\" "preg_replace_callback_array(): Argument #1 ($pattern) must be of type array\"
                GOBACK
            END-IF
    END-EVALUATE
    IF subj-t NOT = T-ARRAY
        MOVE subj TO s
        IF s-t NOT = T-STRING CALL "val_str" USING s s END-IF
        PERFORM ONE-SUBJECT
        IF g-halt NOT = 0 GOBACK END-IF
        IF ok = 1 MOVE s TO BI-RESULT END-IF
    ELSE
        CALL "arr_alloc" USING h
        MOVE subj-h TO sh2
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(sh2) OR g-halt NOT = 0
            COMPUTE e = a-base(sh2) + i
            IF e-kt(e) NOT = 0
                CALL "arr_key" USING e k
                CALL "val_deref" USING e-val(e) s
                IF s-t NOT = T-STRING CALL "val_str" USING s s END-IF
                PERFORM ONE-SUBJECT
                IF ok = 1
                    CALL "arr_set" USING h k s
                END-IF
            END-IF
        END-PERFORM
        IF g-halt NOT = 0 GOBACK END-IF
        MOVE T-ARRAY TO R-T
        MOVE h TO R-H
        MOVE 0 TO R-I
    END-IF
    MOVE T-INT TO cnt-t
    MOVE 0 TO cnt-h
    MOVE total TO cnt-i
    CALL "pcre_setref" USING BI-CALL count-n cnt
    GOBACK.

*> a function name must exist (cb_check_callable does not know "A::b", which
*> vm_call resolves itself)
CHECK-CALLABLE.
    MOVE 1 TO ok
    MOVE 0 TO i
    IF f-t = T-STRING AND f-i > 1
        INSPECT g-heap(f-h:f-i) TALLYING i FOR ALL "::"
    END-IF
    IF i = 0
        CALL "cb_check_callable" USING f fname two-n ok BY CONTENT 0
    END-IF.

*> every pattern over the subject s, one after the other
ONE-SUBJECT.
    MOVE 1 TO ok
    IF pats-t NOT = T-ARRAY
        MOVE pats TO pat
        IF pat-t NOT = T-STRING CALL "val_str" USING pat pat END-IF
        IF p-kind = 1
            MOVE reps TO rep
            IF rep-t NOT = T-STRING CALL "val_str" USING rep rep END-IF
        END-IF
        PERFORM ONE-PATTERN
        EXIT PARAGRAPH
    END-IF
    PERFORM PATTERN-LIST.

PATTERN-LIST.
    CALL "pcre_patterns" USING BI-CALL p-kind fname pats reps s limit-v flags total ok.

ONE-PATTERN.
    IF p-kind = 1
        CALL "pcre_replace" USING fname pat rep s limit-v total ok
    ELSE
        CALL "pcre_call" USING fname pat reps s limit-v flags total ok
    END-IF.
END PROGRAM pcre_replacing.

*> pcre_patterns: an array of patterns over one subject
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_patterns IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==pat==.
COPY "cell.cpy" REPLACING ==:X:== BY ==rep==.
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
01 i   BINARY-LONG.
01 j   BINARY-LONG.
01 e   BINARY-LONG.
01 h   BINARY-LONG.
01 h2  BINARY-LONG.
01 n-sep BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-kind BINARY-LONG.
01 p-fname PIC X(32).
COPY "cell.cpy" REPLACING ==:X:== BY ==p-pats==.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-reps==.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-s==.
01 p-limit BINARY-DOUBLE SIGNED.
01 p-flags BINARY-LONG.
01 p-total BINARY-LONG.
01 p-ok    BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-kind p-fname p-pats p-reps p-s p-limit
        p-flags p-total p-ok.
    MOVE 1 TO p-ok
    MOVE p-pats-h TO h
    MOVE 0 TO j
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR p-ok = 0 OR g-halt NOT = 0
        COMPUTE e = a-base(h) + i
        IF e-kt(e) NOT = 0
            EVALUATE p-kind
                *> the key is the pattern, the value the callable
                WHEN 3
                    CALL "arr_key" USING e pat
                    IF pat-t NOT = T-STRING CALL "val_str" USING pat pat END-IF
                    CALL "val_deref" USING e-val(e) f
                    MOVE 0 TO n-sep
                    IF f-t = T-STRING AND f-i > 1
                        INSPECT g-heap(f-h:f-i) TALLYING n-sep FOR ALL "::"
                    END-IF
                    IF n-sep = 0
                        CALL "cb_check_callable" USING f p-fname BY CONTENT 1 p-ok BY CONTENT 0
                    END-IF
                    IF p-ok = 1
                        CALL "pcre_call" USING p-fname pat f p-s p-limit p-flags p-total p-ok
                    END-IF
                WHEN OTHER
                    CALL "val_deref" USING e-val(e) pat
                    IF pat-t NOT = T-STRING CALL "val_str" USING pat pat END-IF
                    IF p-kind = 2
                        CALL "pcre_call" USING p-fname pat p-reps p-s p-limit p-flags p-total p-ok
                    ELSE
                        PERFORM NEXT-REPLACEMENT
                        CALL "pcre_replace" USING p-fname pat rep p-s p-limit p-total p-ok
                    END-IF
            END-EVALUATE
        END-IF
    END-PERFORM
    GOBACK.

*> the replacement paired with this pattern by position ("" when none is left)
NEXT-REPLACEMENT.
    IF p-reps-t NOT = T-ARRAY
        MOVE p-reps TO rep
    ELSE
        MOVE p-reps-h TO h2
        PERFORM UNTIL j >= a-used(h2)
            IF e-kt(a-base(h2) + j) NOT = 0 EXIT PERFORM END-IF
            ADD 1 TO j
        END-PERFORM
        IF j < a-used(h2)
            CALL "val_deref" USING e-val(a-base(h2) + j) rep
            ADD 1 TO j
        ELSE
            MOVE T-STRING TO rep-t
            MOVE 1 TO rep-h
            MOVE 0 TO rep-i
        END-IF
    END-IF
    IF rep-t NOT = T-STRING CALL "val_str" USING rep rep END-IF.
END PROGRAM pcre_patterns.

*> ---- preg_split -------------------------------------------------------------
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_preg_split IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "preg.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==pat==.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==o==.
01 fname   PIC X(32) VALUE "preg_split".
01 p-pattern PIC X(16) VALUE "pattern".
01 p-subject PIC X(16) VALUE "subject".
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n  BINARY-LONG VALUE 4.
01 ok      BINARY-LONG.
01 limit-v BINARY-DOUBLE SIGNED.
01 iv      BINARY-DOUBLE SIGNED.
01 no-empty BINARY-LONG.
01 delim-cap BINARY-LONG.
01 off-cap BINARY-LONG.
01 slot    BINARY-LONG.
01 ofs     BINARY-LONG.
01 ne      BINARY-LONG.
01 last-e  BINARY-LONG.
01 from-n  BINARY-LONG.
01 to-n    BINARY-LONG.
01 g       BINARY-LONG.
01 h       BINARY-LONG.
01 h2      BINARY-LONG.
01 st      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n four-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO rx-error
    CALL "pcre_str" USING BI-CALL one-n p-pattern fname pat ok
    IF ok = 0 GOBACK END-IF
    CALL "pcre_str" USING BI-CALL two-n p-subject fname s ok
    IF ok = 0 GOBACK END-IF
    MOVE -1 TO limit-v
    MOVE 0 TO iv
    IF BI-ARGC >= 3
        CALL "bi_int" USING BI-CALL three-n limit-v
        IF limit-v = 0 MOVE -1 TO limit-v END-IF
    END-IF
    IF BI-ARGC >= 4
        CALL "bi_int" USING BI-CALL four-n iv
    END-IF
    COMPUTE no-empty = FUNCTION MOD(iv, 2)
    COMPUTE delim-cap = FUNCTION MOD(FUNCTION INTEGER(iv / 2), 2)
    COMPUTE off-cap = FUNCTION MOD(FUNCTION INTEGER(iv / 4), 2)
    MOVE T-FALSE TO R-T
    CALL "pcre_get" USING pat fname slot
    IF slot = 0 GOBACK END-IF
    MOVE 0 TO ofs ne last-e rr-found
    CALL "pcre_begin" USING slot s ofs ok
    IF ok = 0 GOBACK END-IF
    CALL "arr_alloc" USING h
    PERFORM UNTIL ofs > s-i OR (limit-v >= 0 AND limit-v <= 1)
        CALL "pcre_search" USING slot s ofs ne
        IF rr-found NOT = 1 EXIT PERFORM END-IF
        IF rr-ov(2) < rr-ov(1) EXIT PERFORM END-IF
        IF no-empty = 0 OR rr-ov(1) NOT = last-e
            MOVE last-e TO from-n
            MOVE rr-ov(1) TO to-n
            PERFORM ADD-PIECE
            IF limit-v > 0 SUBTRACT 1 FROM limit-v END-IF
        END-IF
        MOVE rr-ov(2) TO last-e ofs
        MOVE 0 TO ne
        IF rr-ov(1) = rr-ov(2) MOVE 1 TO ne END-IF
        IF delim-cap = 1
            PERFORM VARYING g FROM 1 BY 1 UNTIL g >= rr-count
                MOVE rr-ov(2 * g + 1) TO from-n
                MOVE rr-ov(2 * g + 2) TO to-n
                IF no-empty = 0 OR to-n > from-n
                    PERFORM ADD-PIECE
                END-IF
            END-PERFORM
        END-IF
    END-PERFORM
    IF rr-found < 0 GOBACK END-IF
    IF no-empty = 0 OR last-e < s-i
        MOVE last-e TO from-n
        MOVE s-i TO to-n
        PERFORM ADD-PIECE
    END-IF
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    MOVE 0 TO R-I
    GOBACK.

*> subject bytes from-n .. to-n (from-n -1: a group that did not match)
ADD-PIECE.
    MOVE T-STRING TO v-t
    IF from-n < 0
        MOVE s-h TO v-h
        MOVE 0 TO v-i
    ELSE
        COMPUTE v-h = s-h + from-n
        COMPUTE v-i = to-n - from-n
    END-IF
    IF off-cap = 0
        CALL "arr_append" USING h v st
    ELSE
        CALL "arr_alloc" USING h2
        CALL "arr_append" USING h2 v st
        MOVE T-INT TO o-t
        MOVE 0 TO o-h
        MOVE from-n TO o-i
        CALL "arr_append" USING h2 o st
        MOVE T-ARRAY TO o-t
        MOVE h2 TO o-h
        MOVE 0 TO o-i
        CALL "arr_append" USING h o st
    END-IF.
END PROGRAM bi_preg_split.
