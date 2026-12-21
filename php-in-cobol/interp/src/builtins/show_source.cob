>>SOURCE FORMAT IS FREE
*> show_source(file, return): highlight a PHP file as HTML the way PHP's
*> highlight_file does. Tokens are grouped by colour class; a run of one
*> class shares one span, and whitespace takes the colour of the token
*> before it. Output is echoed, or returned as a string when return is true.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_show_source.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT ssrc-file ASSIGN TO zpath
        ORGANIZATION IS SEQUENTIAL
        FILE STATUS IS zstat.
DATA DIVISION.
FILE SECTION.
FD ssrc-file.
01 ssrc-rec PIC X.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 zok    BINARY-LONG.
01 zret   BINARY-LONG.
01 zpath  PIC X(1024).
01 zstat  PIC XX.
01 zlen   BINARY-LONG.
01 zsrc   PIC X(1048576).
01 zout   PIC X(4194304).
01 zptr   BINARY-LONG.
01 zpos   BINARY-LONG.
01 zst    BINARY-LONG.
01 zend   BINARY-LONG.
01 zk     BINARY-LONG.
01 zj     BINARY-LONG.
01 zcol   BINARY-LONG.
01 zcur   BINARY-LONG.
01 zmode  BINARY-LONG.
01 zfound BINARY-LONG.
01 zcx    PIC X.
01 znx    PIC X.
01 zch    PIC X.
01 zisid  BINARY-LONG.
01 zwl    BINARY-LONG.
01 zn2    BINARY-LONG.
01 zcnt   BINARY-LONG.
01 znd    PIC X(40).
01 zkw.
   05 FILLER PIC X(90) VALUE " abstract and array as break callable case catch class clone const ".
   05 FILLER PIC X(90) VALUE " continue declare default do echo else elseif empty enddeclare endfor endforeach ".
   05 FILLER PIC X(90) VALUE " endif endswitch endwhile eval exit die extends final finally fn for foreach ".
   05 FILLER PIC X(90) VALUE " function global goto if implements include include_once instanceof insteadof ".
   05 FILLER PIC X(90) VALUE " interface isset list match namespace new or print private protected public ".
   05 FILLER PIC X(90) VALUE " readonly require require_once return static switch throw trait try unset use ".
   05 FILLER PIC X(90) VALUE " var while xor yield ".
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n zok
    IF zok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_arg" USING BI-CALL two-n v
    CALL "val_bool" USING v zret
    MOVE SPACES TO zpath
    IF s-i > 0 MOVE g-heap(s-h:s-i) TO zpath END-IF
    MOVE 0 TO zlen
    OPEN INPUT ssrc-file
    IF zstat NOT = "00" GOBACK END-IF
    PERFORM UNTIL zstat NOT = "00"
        READ ssrc-file
        IF zstat = "00" AND zlen < 1048576
            ADD 1 TO zlen
            MOVE ssrc-rec TO zsrc(zlen:1)
        END-IF
    END-PERFORM
    CLOSE ssrc-file

    MOVE 1 TO zptr
    MOVE 1 TO zcur
    MOVE 0 TO zmode
    STRING '<pre><code style="color: #000000">' DELIMITED BY SIZE
        INTO zout WITH POINTER zptr
    MOVE 1 TO zpos
    PERFORM UNTIL zpos > zlen
        IF zmode = 0
            PERFORM SCAN-HTML
        ELSE
            PERFORM SCAN-PHP
        END-IF
    END-PERFORM
    IF zcur >= 2 PERFORM CLOSE-SPAN END-IF
    STRING '</code></pre>' DELIMITED BY SIZE INTO zout WITH POINTER zptr
    COMPUTE zlen = zptr - 1
    IF zret = 1
        CALL "str_make" USING zout zlen BI-RESULT
    ELSE
        CALL "out_bytes" USING zout zlen
        CALL "bi_ret_bool" USING BI-CALL one-n
    END-IF
    GOBACK.

*> plain text up to "<?php", then the open tag
SCAN-HTML.
    MOVE zpos TO zst
    MOVE 0 TO zfound
    PERFORM UNTIL zpos > zlen OR zfound = 1
        IF zpos + 4 <= zlen AND zsrc(zpos:5) = "<?php"
            MOVE 1 TO zfound
        ELSE
            ADD 1 TO zpos
        END-IF
    END-PERFORM
    IF zpos > zst
        MOVE zpos TO zend
        MOVE 1 TO zcol
        PERFORM EMIT-TOK
    END-IF
    IF zfound = 1
        MOVE zpos TO zst
        COMPUTE zend = zpos + 5
        MOVE 2 TO zcol
        PERFORM EMIT-TOK
        MOVE zend TO zpos
        MOVE 1 TO zmode
    END-IF.

*> one PHP token starting at zpos
SCAN-PHP.
    MOVE zpos TO zst
    MOVE zsrc(zpos:1) TO zcx
    MOVE SPACE TO znx
    IF zpos < zlen MOVE zsrc(zpos + 1:1) TO znx END-IF
    EVALUATE TRUE
        WHEN zcx = "?" AND znx = ">"
            COMPUTE zend = zpos + 2
            IF zend <= zlen AND zsrc(zend:1) = X"0A" ADD 1 TO zend END-IF
            MOVE 2 TO zcol
            PERFORM EMIT-TOK
            MOVE 0 TO zmode
        WHEN zcx = "/" AND znx = "*"
            COMPUTE zk = zpos + 2
            PERFORM UNTIL zk + 1 > zlen OR zsrc(zk:2) = "*/"
                ADD 1 TO zk
            END-PERFORM
            COMPUTE zend = zk + 2
            MOVE 5 TO zcol
            PERFORM EMIT-TOK
        WHEN (zcx = "/" AND znx = "/") OR zcx = "#"
            MOVE zpos TO zk
            PERFORM UNTIL zk > zlen OR zsrc(zk:1) = X"0A"
                    OR (zsrc(zk:1) = "?" AND zk < zlen AND zsrc(zk + 1:1) = ">")
                ADD 1 TO zk
            END-PERFORM
            MOVE zk TO zend
            IF zk <= zlen AND zsrc(zk:1) = X"0A" ADD 1 TO zend END-IF
            MOVE 5 TO zcol
            PERFORM EMIT-TOK
        WHEN zcx = "'" OR zcx = '"'
            COMPUTE zk = zpos + 1
            PERFORM UNTIL zk > zlen OR zsrc(zk:1) = zcx
                IF zsrc(zk:1) = X"5C" ADD 1 TO zk END-IF
                ADD 1 TO zk
            END-PERFORM
            COMPUTE zend = zk + 1
            MOVE 4 TO zcol
            PERFORM EMIT-TOK
        WHEN zcx = "$"
            COMPUTE zk = zpos + 1
            PERFORM SCAN-WORD
            MOVE zk TO zend
            MOVE 2 TO zcol
            PERFORM EMIT-TOK
        WHEN (zcx >= "a" AND zcx <= "z") OR (zcx >= "A" AND zcx <= "Z")
             OR zcx = "_" OR zcx >= X"80"
            MOVE zpos TO zk
            PERFORM SCAN-WORD
            COMPUTE zwl = zk - zst
            MOVE 2 TO zcol
            IF zwl <= 30
                PERFORM KW-CHECK
                IF zcnt > 0 MOVE 3 TO zcol END-IF
            END-IF
            MOVE zk TO zend
            PERFORM EMIT-TOK
        WHEN zcx >= "0" AND zcx <= "9"
            MOVE zpos TO zk
            PERFORM UNTIL zk > zlen
                MOVE zsrc(zk:1) TO zch
                PERFORM CHECK-ID
                IF zisid = 0 AND zch NOT = "." EXIT PERFORM END-IF
                ADD 1 TO zk
            END-PERFORM
            MOVE zk TO zend
            MOVE 2 TO zcol
            PERFORM EMIT-TOK
        WHEN zcx = " " OR zcx = X"09" OR zcx = X"0A" OR zcx = X"0D"
            MOVE zpos TO zk
            PERFORM UNTIL zk > zlen
                IF zsrc(zk:1) NOT = " " AND zsrc(zk:1) NOT = X"09"
                   AND zsrc(zk:1) NOT = X"0A" AND zsrc(zk:1) NOT = X"0D"
                    EXIT PERFORM
                END-IF
                ADD 1 TO zk
            END-PERFORM
            MOVE zk TO zend
            IF zcur >= 2 MOVE zcur TO zcol ELSE MOVE 3 TO zcol END-IF
            PERFORM EMIT-TOK
        WHEN OTHER
            COMPUTE zend = zpos + 1
            MOVE 3 TO zcol
            PERFORM EMIT-TOK
    END-EVALUATE
    MOVE zend TO zpos.

*> advance zk over identifier characters
SCAN-WORD.
    PERFORM UNTIL zk > zlen
        MOVE zsrc(zk:1) TO zch
        PERFORM CHECK-ID
        IF zisid = 0 EXIT PERFORM END-IF
        ADD 1 TO zk
    END-PERFORM.

*> zisid = 1 when zch can appear in an identifier
CHECK-ID.
    MOVE 0 TO zisid
    IF (zch >= "a" AND zch <= "z") OR (zch >= "A" AND zch <= "Z")
       OR (zch >= "0" AND zch <= "9") OR zch = "_" OR zch >= X"80"
        MOVE 1 TO zisid
    END-IF.

*> zcnt > 0 when the word at zsrc(zst:zwl) is a keyword (any case)
KW-CHECK.
    MOVE SPACES TO znd
    STRING " " FUNCTION LOWER-CASE(zsrc(zst:zwl)) " " DELIMITED BY SIZE
        INTO znd
    COMPUTE zn2 = zwl + 2
    MOVE 0 TO zcnt
    INSPECT zkw TALLYING zcnt FOR ALL znd(1:zn2).

*> write zsrc(zst:zend-zst) escaped, switching span when the colour changes
EMIT-TOK.
    IF zend > zlen + 1 COMPUTE zend = zlen + 1 END-IF
    IF zcol NOT = zcur
        IF zcur >= 2 PERFORM CLOSE-SPAN END-IF
        MOVE zcol TO zcur
        IF zcur >= 2 PERFORM OPEN-SPAN END-IF
    END-IF
    PERFORM VARYING zj FROM zst BY 1 UNTIL zj >= zend
        EVALUATE zsrc(zj:1)
            WHEN "<"
                STRING "&lt;" DELIMITED BY SIZE INTO zout WITH POINTER zptr
            WHEN ">"
                STRING "&gt;" DELIMITED BY SIZE INTO zout WITH POINTER zptr
            WHEN "&"
                STRING "&amp;" DELIMITED BY SIZE INTO zout WITH POINTER zptr
            WHEN OTHER
                STRING zsrc(zj:1) DELIMITED BY SIZE INTO zout WITH POINTER zptr
        END-EVALUATE
    END-PERFORM.

OPEN-SPAN.
    EVALUATE zcur
        WHEN 2
            STRING '<span style="color: #0000BB">' DELIMITED BY SIZE
                INTO zout WITH POINTER zptr
        WHEN 3
            STRING '<span style="color: #007700">' DELIMITED BY SIZE
                INTO zout WITH POINTER zptr
        WHEN 4
            STRING '<span style="color: #DD0000">' DELIMITED BY SIZE
                INTO zout WITH POINTER zptr
        WHEN 5
            STRING '<span style="color: #FF8000">' DELIMITED BY SIZE
                INTO zout WITH POINTER zptr
    END-EVALUATE.

CLOSE-SPAN.
    STRING "</span>" DELIMITED BY SIZE INTO zout WITH POINTER zptr.

END PROGRAM bi_show_source.
