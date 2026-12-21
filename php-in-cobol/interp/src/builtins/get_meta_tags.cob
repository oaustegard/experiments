>>SOURCE FORMAT IS FREE
*> get_meta_tags(filename [, use_include_path]): the <meta> tags of the file
*> that have both a name and a content attribute, as name => content. The key
*> is the name in lower case with dots and dashes as underscores. Scanning stops
*> at </head>. A tag broken by a '<' or by the end of the file is dropped, and
*> scanning resumes at that '<'. A missing file gives false (with a warning).
*> use_include_path true is unsupported.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_get_meta_tags.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==fnm==.
COPY "cell.cpy" REPLACING ==:X:== BY ==flg==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nk==.
COPY "cell.cpy" REPLACING ==:X:== BY ==vc==.
01 one-n     BINARY-LONG VALUE 1.
01 two-n     BINARY-LONG VALUE 2.
01 ok        BINARY-LONG.
01 hoff      BINARY-LONG.
01 hlen      BINARY-LONG.
01 wmsg      PIC X(1200).
01 incl-f    BINARY-LONG.
01 w-p       BINARY-LONG.
01 w-end     BINARY-LONG.
01 w-q       BINARY-LONG.
01 w-cc      PIC X.
01 w-i       BINARY-LONG.
01 w-ks      BINARY-LONG.
01 w-kl      BINARY-LONG.
01 w-vs      BINARY-LONG.
01 w-vl      BINARY-LONG.
01 w-rh      BINARY-LONG.
01 w-stop    BINARY-LONG.
01 w-done    BINARY-LONG.
01 w-hn      BINARY-LONG.
01 w-hc      BINARY-LONG.
01 w-nms     BINARY-LONG.
01 w-nml     BINARY-LONG.
01 w-cns     BINARY-LONG.
01 w-cnl     BINARY-LONG.
01 w-st      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO incl-f
    IF BI-ARGC >= 2
        CALL "bi_arg" USING BI-CALL two-n flg
        CALL "val_bool" USING flg incl-f
        IF incl-f = 1
            CALL "unsupported" USING "get_meta_tags with use_include_path\"
            GOBACK
        END-IF
    END-IF
    CALL "bi_str" USING BI-CALL one-n fnm
    MOVE T-FALSE TO R-T
    MOVE 0 TO R-H R-I
    CALL "file_slurp" USING fnm hoff hlen ok
    IF ok = 0
        MOVE SPACES TO wmsg
        STRING "get_meta_tags(" g-heap(fnm-h:fnm-i)
               "): Failed to open stream: No such file or directory\"
            DELIMITED BY SIZE INTO wmsg
        CALL "rt_warn" USING wmsg
        GOBACK
    END-IF
    CALL "arr_alloc" USING w-rh
    MOVE hoff TO w-p
    COMPUTE w-end = hoff + hlen - 1
    MOVE 0 TO w-stop
    PERFORM UNTIL w-p > w-end OR w-stop = 1
        IF g-heap(w-p:1) = "<"
            PERFORM META-TAG-AT
        ELSE
            ADD 1 TO w-p
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE w-rh TO R-H
    MOVE 0 TO R-I
    GOBACK.

*> w-p is at a '<': </head> ends the scan; <meta followed by a blank starts a tag
META-TAG-AT.
    COMPUTE w-q = w-p + 1
    IF w-q + 4 <= w-end
        IF g-heap(w-q:1) = "/" AND FUNCTION UPPER-CASE(g-heap(w-q + 1:4)) = "HEAD"
            IF w-q + 5 > w-end
                MOVE 1 TO w-stop
                EXIT PARAGRAPH
            END-IF
            MOVE g-heap(w-q + 5:1) TO w-cc
            IF w-cc = ">" OR w-cc = " " OR w-cc = x"09" OR w-cc = x"0A" OR w-cc = x"0D"
                MOVE 1 TO w-stop
                EXIT PARAGRAPH
            END-IF
        END-IF
        IF FUNCTION UPPER-CASE(g-heap(w-q:4)) = "META"
           AND (g-heap(w-q + 4:1) = " " OR g-heap(w-q + 4:1) = x"09"
                OR g-heap(w-q + 4:1) = x"0A" OR g-heap(w-q + 4:1) = x"0D")
            COMPUTE w-p = w-q + 4
            PERFORM ATTRIBUTES
            EXIT PARAGRAPH
        END-IF
    END-IF
    ADD 1 TO w-p.

*> the attributes of a meta tag, up to its '>'; ends with w-done set
ATTRIBUTES.
    MOVE 0 TO w-done w-hn w-hc w-nml w-cnl
    PERFORM UNTIL w-done = 1
        PERFORM SKIP-WS
        IF w-p > w-end
            MOVE 1 TO w-done
        ELSE
            MOVE g-heap(w-p:1) TO w-cc
            EVALUATE TRUE
                WHEN w-cc = ">"
                    ADD 1 TO w-p
                    PERFORM RECORD-META
                    MOVE 1 TO w-done
                WHEN w-cc = "<"
                    MOVE 1 TO w-done
                WHEN w-cc = "/"
                    ADD 1 TO w-p
                WHEN OTHER
                    PERFORM ONE-ATTRIBUTE
            END-EVALUATE
        END-IF
    END-PERFORM.

*> one name[=value]; name and content are remembered, the tag is dropped
*> (w-done 1, w-p left at the '<' or past the end) when a value is broken
ONE-ATTRIBUTE.
    MOVE w-p TO w-ks
    PERFORM UNTIL w-p > w-end
        MOVE g-heap(w-p:1) TO w-cc
        IF w-cc = "=" OR w-cc = ">" OR w-cc = "<" OR w-cc = "/"
           OR w-cc = " " OR w-cc = x"09" OR w-cc = x"0A" OR w-cc = x"0D"
            EXIT PERFORM
        END-IF
        ADD 1 TO w-p
    END-PERFORM
    COMPUTE w-kl = w-p - w-ks
    PERFORM SKIP-WS
    MOVE g-htop TO w-vs
    MOVE 0 TO w-vl
    IF w-p <= w-end
        IF g-heap(w-p:1) = "="
            ADD 1 TO w-p
            PERFORM SKIP-WS
            IF w-p > w-end
                MOVE 1 TO w-done
                EXIT PARAGRAPH
            END-IF
            MOVE g-heap(w-p:1) TO w-cc
            IF w-cc = '"' OR w-cc = "'"
                ADD 1 TO w-p
                MOVE w-p TO w-vs
                PERFORM UNTIL w-p > w-end
                    IF g-heap(w-p:1) = w-cc
                        EXIT PERFORM
                    END-IF
                    ADD 1 TO w-p
                END-PERFORM
                IF w-p > w-end
                    MOVE 1 TO w-done
                    EXIT PARAGRAPH
                END-IF
                COMPUTE w-vl = w-p - w-vs
                ADD 1 TO w-p
            ELSE
                MOVE w-p TO w-vs
                PERFORM UNTIL w-p > w-end
                    MOVE g-heap(w-p:1) TO w-cc
                    IF w-cc = ">" OR w-cc = "<" OR w-cc = " " OR w-cc = x"09"
                       OR w-cc = x"0A" OR w-cc = x"0D"
                        EXIT PERFORM
                    END-IF
                    ADD 1 TO w-p
                END-PERFORM
                IF w-p <= w-end
                    IF g-heap(w-p:1) = "<"
                        MOVE 1 TO w-done
                        EXIT PARAGRAPH
                    END-IF
                END-IF
                COMPUTE w-vl = w-p - w-vs
            END-IF
        END-IF
    END-IF
    IF w-kl = 4
        IF FUNCTION LOWER-CASE(g-heap(w-ks:4)) = "name"
            MOVE w-vs TO w-nms
            MOVE w-vl TO w-nml
            MOVE 1 TO w-hn
        END-IF
    END-IF
    IF w-kl = 7
        IF FUNCTION LOWER-CASE(g-heap(w-ks:7)) = "content"
            MOVE w-vs TO w-cns
            MOVE w-vl TO w-cnl
            MOVE 1 TO w-hc
        END-IF
    END-IF.

*> adds name => content for a finished tag that had both attributes
RECORD-META.
    IF w-hn = 1 AND w-hc = 1 AND w-nml > 0
        MOVE T-STRING TO kc-t
        MOVE g-htop TO kc-h
        MOVE 0 TO kc-i
        PERFORM VARYING w-i FROM 0 BY 1 UNTIL w-i >= w-nml
            MOVE FUNCTION LOWER-CASE(g-heap(w-nms + w-i:1)) TO w-cc
            IF w-cc = "." OR w-cc = "-"
                MOVE "_" TO w-cc
            END-IF
            MOVE w-cc TO g-heap(g-htop:1)
            ADD 1 TO g-htop
            ADD 1 TO kc-i
        END-PERFORM
        CALL "arr_norm_key" USING kc nk w-st
        MOVE T-STRING TO vc-t
        IF w-cnl > 0
            MOVE w-cns TO vc-h
            MOVE w-cnl TO vc-i
        ELSE
            MOVE g-htop TO vc-h
            MOVE 0 TO vc-i
        END-IF
        CALL "arr_set" USING w-rh nk vc
    END-IF.

*> spaces, tabs and line ends
SKIP-WS.
    PERFORM UNTIL w-p > w-end
        MOVE g-heap(w-p:1) TO w-cc
        IF w-cc = " " OR w-cc = x"09" OR w-cc = x"0A" OR w-cc = x"0D"
            ADD 1 TO w-p
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM.

END PROGRAM bi_get_meta_tags.
