>>SOURCE FORMAT IS FREE
*> Constants, strings, output and error reporting.

*> ---- constant pool ----------------------------------------------------
*> const_str data len idx: copy len bytes into the heap, return constant index
IDENTIFICATION DIVISION.
PROGRAM-ID. const_str.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 o BINARY-LONG.
01 l BINARY-LONG.
LINKAGE SECTION.
01 data-in PIC X(16777216).
01 len-in  BINARY-LONG.
01 idx     BINARY-LONG.
PROCEDURE DIVISION USING data-in len-in idx.
    IF g-nconst >= 99999
        CALL "rt_fatal_msg" USING "too many constants\"
        MOVE 1 TO idx
        GOBACK
    END-IF
    MOVE len-in TO l
    MOVE g-htop TO o
    IF l > 0
        MOVE data-in(1:l) TO g-heap(o:l)
        ADD l TO g-htop
    END-IF
    ADD 1 TO g-nconst
    MOVE T-STRING TO kn-t(g-nconst)
    MOVE o TO kn-h(g-nconst)
    MOVE l TO kn-i(g-nconst)
    MOVE g-nconst TO idx
    GOBACK.
END PROGRAM const_str.

IDENTIFICATION DIVISION.
PROGRAM-ID. const_num.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 ty   BINARY-LONG.
01 bits BINARY-DOUBLE SIGNED.
01 idx  BINARY-LONG.
PROCEDURE DIVISION USING ty bits idx.
    ADD 1 TO g-nconst
    MOVE ty TO kn-t(g-nconst)
    MOVE 0 TO kn-h(g-nconst)
    MOVE bits TO kn-i(g-nconst)
    MOVE g-nconst TO idx
    GOBACK.
END PROGRAM const_num.

*> num_literal text len type-out const-out: integer or float literal
IDENTIFICATION DIVISION.
PROGRAM-ID. num_literal.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i     BINARY-LONG.
01 base  BINARY-LONG.
01 c     PIC X.
01 cn    REDEFINES c BINARY-CHAR UNSIGNED.
01 d     BINARY-LONG.
01 v     PIC 9(38).
01 over  BINARY-LONG.
01 isf   BINARY-LONG.
01 bits  BINARY-DOUBLE SIGNED.
01 ubits REDEFINES bits BINARY-DOUBLE UNSIGNED.
01 ten   BINARY-DOUBLE UNSIGNED.
01 dig   BINARY-DOUBLE UNSIGNED.
01 di    BINARY-DOUBLE SIGNED.
01 start-i BINARY-LONG.
01 l     BINARY-LONG.
LINKAGE SECTION.
01 txt    PIC X(65536).
01 tlen   BINARY-LONG.
01 ty     BINARY-LONG.
01 cidx   BINARY-LONG.
PROCEDURE DIVISION USING txt tlen ty cidx.
    MOVE tlen TO l
    MOVE 10 TO base
    MOVE 1 TO start-i
    MOVE 0 TO isf
    IF l > 1 AND txt(1:1) = "0"
        EVALUATE txt(2:1)
            WHEN "x" WHEN "X" MOVE 16 TO base MOVE 3 TO start-i
            WHEN "b" WHEN "B" MOVE 2 TO base MOVE 3 TO start-i
            WHEN "o" WHEN "O" MOVE 8 TO base MOVE 3 TO start-i
            WHEN "." CONTINUE
            WHEN "e" WHEN "E" CONTINUE
            WHEN OTHER MOVE 8 TO base MOVE 2 TO start-i
        END-EVALUATE
    END-IF
    IF base = 10
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > l
            IF txt(i:1) = "." OR txt(i:1) = "e" OR txt(i:1) = "E" MOVE 1 TO isf END-IF
        END-PERFORM
    END-IF
    IF isf = 1
        CALL "fp_parse" USING txt tlen ubits
        MOVE T-FLOAT TO ty
        CALL "const_num" USING ty bits cidx
        GOBACK
    END-IF
    MOVE 0 TO v over
    PERFORM VARYING i FROM start-i BY 1 UNTIL i > l
        MOVE txt(i:1) TO c
        IF c >= "0" AND c <= "9"
            COMPUTE d = cn - 48
        ELSE IF c >= "a" AND c <= "f"
            COMPUTE d = cn - 87
        ELSE IF c >= "A" AND c <= "F"
            COMPUTE d = cn - 55
        ELSE
            MOVE 0 TO d
        END-IF END-IF END-IF
        IF over = 0
            COMPUTE v = v * base + d
            IF v > 9223372036854775807 MOVE 1 TO over END-IF
        END-IF
    END-PERFORM
    IF over = 1
        CALL "fp_parse" USING txt tlen ubits
        MOVE T-FLOAT TO ty
        CALL "const_num" USING ty bits cidx
        GOBACK
    END-IF
    MOVE v TO bits
    MOVE T-INT TO ty
    CALL "const_num" USING ty bits cidx
    GOBACK.
END PROGRAM num_literal.

*> ---- strings -----------------------------------------------------------
*> str_make data len cell: new string value
IDENTIFICATION DIVISION.
PROGRAM-ID. str_make.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 l BINARY-LONG.
LINKAGE SECTION.
01 data-in PIC X(33554432).
01 len-in  BINARY-LONG.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING data-in len-in cell.
    MOVE len-in TO l
    IF g-htop + l > 201000000
        CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
        MOVE 0 TO l
    END-IF
    MOVE T-STRING TO c-t
    MOVE g-htop TO c-h
    MOVE l TO c-i
    IF l > 0
        MOVE data-in(1:l) TO g-heap(g-htop:l)
        ADD l TO g-htop
    END-IF
    GOBACK.
END PROGRAM str_make.

*> str_concat a b out: a . b for two string cells (out may be a or b)
IDENTIFICATION DIVISION.
PROGRAM-ID. str_concat.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 al BINARY-LONG.
01 bl BINARY-LONG.
01 ah BINARY-LONG.
01 bh BINARY-LONG.
01 oh BINARY-LONG.
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 b.
   05 b-t BINARY-LONG.
   05 b-h BINARY-LONG.
   05 b-i BINARY-DOUBLE SIGNED.
01 o.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING a b o.
    MOVE a-h TO ah
    MOVE a-i TO al
    MOVE b-h TO bh
    MOVE b-i TO bl
    IF g-htop + al + bl > 201000000
        CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
        MOVE 0 TO al bl
    END-IF
    *> append in place when a is the newest string in the heap
    IF al > 0 AND ah + al = g-htop
        MOVE ah TO oh
    ELSE
        MOVE g-htop TO oh
        IF al > 0
            MOVE g-heap(ah:al) TO g-heap(g-htop:al)
            ADD al TO g-htop
        END-IF
    END-IF
    IF bl > 0
        MOVE g-heap(bh:bl) TO g-heap(g-htop:bl)
        ADD bl TO g-htop
    END-IF
    MOVE T-STRING TO o-t
    MOVE oh TO o-h
    COMPUTE o-i = al + bl
    GOBACK.
END PROGRAM str_concat.

*> str_cz cell buf max: copy a string cell into a space padded buffer
IDENTIFICATION DIVISION.
PROGRAM-ID. str_copy.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 l BINARY-LONG.
LINKAGE SECTION.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
01 buf PIC X(65536).
01 bufmax BINARY-LONG.
PROCEDURE DIVISION USING cell buf bufmax.
    MOVE SPACES TO buf(1:bufmax)
    MOVE c-i TO l
    IF l > bufmax MOVE bufmax TO l END-IF
    IF l > 0 MOVE g-heap(c-h:l) TO buf(1:l) END-IF
    GOBACK.
END PROGRAM str_copy.

*> ---- output -------------------------------------------------------------
*> out_bytes data len
IDENTIFICATION DIVISION.
PROGRAM-ID. out_bytes.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "web.cpy".
01 l BINARY-LONG.
LINKAGE SECTION.
01 data-in PIC X(33554432).
01 len-in  BINARY-LONG.
PROCEDURE DIVISION USING data-in len-in.
    MOVE len-in TO l
    IF l <= 0 GOBACK END-IF
    IF g-oblvl = 0
        IF wb-sent = 0 CALL "web_sent" END-IF
        DISPLAY data-in(1:l) WITH NO ADVANCING
    ELSE
        IF g-obtop + l > 33000000
            CALL "rt_fatal_msg" USING "output buffer exhausted\"
            GOBACK
        END-IF
        MOVE data-in(1:l) TO g-ob(g-obtop + 1:l)
        ADD l TO g-obtop
    END-IF
    GOBACK.
END PROGRAM out_bytes.

*> out_str cell: write a string cell
IDENTIFICATION DIVISION.
PROGRAM-ID. out_str.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 l BINARY-LONG.
LINKAGE SECTION.
01 cell.
   05 c-t BINARY-LONG.
   05 c-h BINARY-LONG.
   05 c-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING cell.
    MOVE c-i TO l
    IF l > 0
        CALL "out_bytes" USING g-heap(c-h:1) l
    END-IF
    GOBACK.
END PROGRAM out_str.

*> out_text "literal\": write a literal, ending at the first backslash
IDENTIFICATION DIVISION.
PROGRAM-ID. out_text.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 l BINARY-LONG.
LINKAGE SECTION.
01 data-in PIC X(1024).
PROCEDURE DIVISION USING data-in.
    MOVE 0 TO l
    PERFORM UNTIL l >= 1023 OR data-in(l + 1:1) = "\"
        ADD 1 TO l
    END-PERFORM
    IF l > 0
        CALL "out_bytes" USING data-in l
    END-IF
    GOBACK.
END PROGRAM out_text.

IDENTIFICATION DIVISION.
PROGRAM-ID. out_flush_all.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
PROCEDURE DIVISION.
    IF g-oblvl > 0
        MOVE 0 TO g-oblvl
        IF g-obtop > 0
            DISPLAY g-ob(1:g-obtop) WITH NO ADVANCING
        END-IF
        MOVE 0 TO g-obtop
    END-IF
    GOBACK.
END PROGRAM out_flush_all.

*> ---- errors ---------------------------------------------------------------
*> rt_message kind msg line: "\n<kind>: <msg> in <file> on line <line>\n"
*> kind and msg are backslash terminated
IDENTIFICATION DIVISION.
PROGRAM-ID. rt_message.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 buf PIC X(8192).
01 p   BINARY-LONG.
01 ln-ed PIC Z(9)9.
01 kl  BINARY-LONG.
01 ml  BINARY-LONG.
LINKAGE SECTION.
01 kind PIC X(64).
01 msg  PIC X(4096).
01 lineno BINARY-LONG.
PROCEDURE DIVISION USING kind msg lineno.
    MOVE 0 TO kl ml
    PERFORM UNTIL kl >= 63 OR kind(kl + 1:1) = "\"
        ADD 1 TO kl
    END-PERFORM
    PERFORM UNTIL ml >= 4000 OR msg(ml + 1:1) = "\"
        ADD 1 TO ml
    END-PERFORM
    MOVE lineno TO ln-ed
    MOVE 1 TO p
    STRING x"0A" kind(1:kl) ": " msg(1:ml) " in " g-filepath(1:g-filelen)
           " on line " FUNCTION TRIM(ln-ed) x"0A"
        DELIMITED BY SIZE INTO buf WITH POINTER p
    SUBTRACT 1 FROM p
    CALL "web_error_out" USING buf p
    GOBACK.
END PROGRAM rt_message.

*> rt_warn msg: E_WARNING at the current line
IDENTIFICATION DIVISION.
PROGRAM-ID. rt_warn IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==hres==.
01 hargs.
   05 ha OCCURS 4 TIMES.
      10 ha-t BINARY-LONG.
      10 ha-h BINARY-LONG.
      10 ha-i BINARY-DOUBLE SIGNED.
01 ml BINARY-LONG.
01 nargs BINARY-LONG.
LINKAGE SECTION.
01 msg PIC X(4096).
PROCEDURE DIVISION USING msg.
    *> nothing is reported once the run has halted (an uncaught exception)
    IF g-halt NOT = 0 GOBACK END-IF
    IF g-errh-on = 1 AND g-errh-busy = 0
        *> call the user error handler (E_WARNING, message, file, line)
        MOVE 0 TO ml
        PERFORM UNTIL ml >= 4000 OR msg(ml + 1:1) = "\"
            ADD 1 TO ml
        END-PERFORM
        MOVE T-INT TO ha-t(1)
        MOVE 0 TO ha-h(1)
        MOVE 2 TO ha-i(1)
        MOVE T-STRING TO ha-t(2)
        CALL "str_make" USING msg ml ha(2)
        MOVE T-STRING TO ha-t(3)
        CALL "str_make" USING g-filepath g-filelen ha(3)
        MOVE T-INT TO ha-t(4)
        MOVE 0 TO ha-h(4)
        MOVE g-line TO ha-i(4)
        MOVE 4 TO nargs
        MOVE 1 TO g-errh-busy
        CALL "vm_call" USING g-errh nargs hargs hres
        MOVE 0 TO g-errh-busy
        IF g-halt NOT = 0 GOBACK END-IF
        IF hres-t NOT = T-FALSE GOBACK END-IF
    END-IF
    IF g-silence = 0
        CALL "rt_message" USING "Warning\" msg g-line
    END-IF
    GOBACK.
END PROGRAM rt_warn.

IDENTIFICATION DIVISION.
PROGRAM-ID. rt_deprecated IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==hres==.
01 hargs.
   05 ha OCCURS 4 TIMES.
      10 ha-t BINARY-LONG.
      10 ha-h BINARY-LONG.
      10 ha-i BINARY-DOUBLE SIGNED.
01 ml BINARY-LONG.
01 nargs BINARY-LONG.
LINKAGE SECTION.
01 msg PIC X(4096).
PROCEDURE DIVISION USING msg.
    IF g-halt NOT = 0 GOBACK END-IF
    *> a user error handler gets E_DEPRECATED (8) first; a non-false result stops the message
    IF g-errh-on = 1 AND g-errh-busy = 0
        MOVE 0 TO ml
        PERFORM UNTIL ml >= 4000 OR msg(ml + 1:1) = "\"
            ADD 1 TO ml
        END-PERFORM
        MOVE T-INT TO ha-t(1)
        MOVE 0 TO ha-h(1)
        MOVE 8 TO ha-i(1)
        MOVE T-STRING TO ha-t(2)
        CALL "str_make" USING msg ml ha(2)
        MOVE T-STRING TO ha-t(3)
        CALL "str_make" USING g-filepath g-filelen ha(3)
        MOVE T-INT TO ha-t(4)
        MOVE 0 TO ha-h(4)
        MOVE g-line TO ha-i(4)
        MOVE 4 TO nargs
        MOVE 1 TO g-errh-busy
        CALL "vm_call" USING g-errh nargs hargs hres
        MOVE 0 TO g-errh-busy
        IF g-halt NOT = 0 GOBACK END-IF
        IF hres-t NOT = T-FALSE GOBACK END-IF
    END-IF
    IF g-silence = 0 AND g-deprsil = 0
        CALL "rt_message" USING "Deprecated\" msg g-line
    END-IF
    GOBACK.
END PROGRAM rt_deprecated.

*> rt_fatal_msg msg: non-catchable fatal error, stops execution
IDENTIFICATION DIVISION.
PROGRAM-ID. rt_fatal_msg.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 msg PIC X(4096).
PROCEDURE DIVISION USING msg.
    IF g-halt = 0
        CALL "rt_message" USING "Fatal error\" msg g-line
    END-IF
    MOVE 1 TO g-halt
    MOVE 255 TO g-exit
    GOBACK.
END PROGRAM rt_fatal_msg.

*> rt_throw "Class\" "message\": throw a built-in exception
IDENTIFICATION DIVISION.
PROGRAM-ID. rt_throw.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 nm   PIC X(48).
01 kl   BINARY-LONG.
01 ml   BINARY-LONG.
01 idx  BINARY-LONG.
01 h    BINARY-LONG.
01 zero-code BINARY-DOUBLE SIGNED VALUE 0.
01 mcell PIC X(16).
LINKAGE SECTION.
01 cls PIC X(64).
01 msg PIC X(4096).
PROCEDURE DIVISION USING cls msg.
    IF g-halt NOT = 0 GOBACK END-IF
    MOVE 0 TO kl ml
    PERFORM UNTIL kl >= 48 OR cls(kl + 1:1) = "\"
        ADD 1 TO kl
    END-PERFORM
    PERFORM UNTIL ml >= 4000 OR msg(ml + 1:1) = "\"
        ADD 1 TO ml
    END-PERFORM
    MOVE cls(1:kl) TO nm
    CALL "exc_lookup" USING nm idx
    IF idx = 0 MOVE 3 TO idx END-IF
    ADD CLS-EXC0 TO idx
    CALL "str_make" USING msg ml mcell
    CALL "exc_new" USING idx mcell zero-code h
    CALL "vm_throw" USING h
    GOBACK.
END PROGRAM rt_throw.

*> err_parse line
IDENTIFICATION DIVISION.
PROGRAM-ID. err_parse.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 lineno BINARY-LONG.
PROCEDURE DIVISION USING lineno.
    IF g-halt = 0 AND g-evalp = 0
        DISPLAY "UNSUPPORTED: parse error at line " lineno UPON SYSERR
    END-IF
    CALL "err_parse_msg" USING lineno "syntax error, unexpected token\"
    GOBACK.
END PROGRAM err_parse.

*> err_parse_msg lineno msg: a syntax error with its message (msg ends with a
*> backslash). A script stops with "Parse error"; code from eval throws a
*> catchable ParseError instead, with the line inside the eval'd code.
IDENTIFICATION DIVISION.
PROGRAM-ID. err_parse_msg.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 lineno BINARY-LONG.
01 msg    PIC X(128).
PROCEDURE DIVISION USING lineno msg.
    IF g-halt NOT = 0 GOBACK END-IF
    IF g-evalp NOT = 0
        MOVE lineno TO g-line
        CALL "rt_throw" USING "ParseError\" msg
        GOBACK
    END-IF
    CALL "rt_message" USING "Parse error\" msg lineno
    MOVE 1 TO g-halt
    MOVE 255 TO g-exit
    GOBACK.
END PROGRAM err_parse_msg.

*> unsupported "what\": a missing interpreter feature. Reports on stderr (the
*> test runner clusters failures by this) and stops.
IDENTIFICATION DIVISION.
PROGRAM-ID. unsupported.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 l BINARY-LONG.
LINKAGE SECTION.
01 what PIC X(256).
PROCEDURE DIVISION USING what.
    MOVE 0 TO l
    PERFORM UNTIL l >= 255 OR what(l + 1:1) = "\"
        ADD 1 TO l
    END-PERFORM
    IF g-halt = 0
        DISPLAY "UNSUPPORTED: " what(1:l) UPON SYSERR
        CALL "rt_message" USING "Fatal error\" what g-line
    END-IF
    MOVE 1 TO g-halt
    MOVE 255 TO g-exit
    GOBACK.
END PROGRAM unsupported.
