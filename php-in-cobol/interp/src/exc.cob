>>SOURCE FORMAT IS FREE
*> Exceptions. A Throwable is an ordinary object (class.cob, clsinit.cob): the
*> message, code, file, line, trace and previous are its declared properties.
*> exc_lookup maps a name to the number of exctab.cpy (class CLS-EXC0 + number).

*> exc_lookup name idx: index of a built-in exception class, 0 when unknown.
*> name is PIC X(48), any case, optional leading backslash.
IDENTIFICATION DIVISION.
PROGRAM-ID. exc_lookup.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 nm  PIC X(48).
01 i   BINARY-LONG.
LINKAGE SECTION.
01 p-name PIC X(48).
01 p-idx  BINARY-LONG.
PROCEDURE DIVISION USING p-name p-idx.
    MOVE FUNCTION LOWER-CASE(p-name) TO nm
    IF nm(1:1) = "\" MOVE nm(2:47) TO nm END-IF
    MOVE 0 TO p-idx
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > 30
        CALL "exc_class" USING i p-idx nm
        IF p-idx NOT = 0 EXIT PERFORM END-IF
    END-PERFORM
    GOBACK.
END PROGRAM exc_lookup.

*> exc_class i found name: found = i when class number i is called name
IDENTIFICATION DIVISION.
PROGRAM-ID. exc_class.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "exctab.cpy".
LINKAGE SECTION.
01 p-i     BINARY-LONG.
01 p-found BINARY-LONG.
01 p-name  PIC X(48).
PROCEDURE DIVISION USING p-i p-found p-name.
    MOVE 0 TO p-found
    IF p-i >= 1 AND p-i <= 30
        IF ex-low(p-i) NOT = SPACES AND ex-low(p-i) = p-name
            MOVE p-i TO p-found
        END-IF
    END-IF
    GOBACK.
END PROGRAM exc_class.

*> exc_get obj name len out: the value of property name of obj (null if absent)
IDENTIFICATION DIVISION.
PROGRAM-ID. exc_get.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 pp    BINARY-LONG.
01 cls   BINARY-LONG.
01 slot  BINARY-LONG.
01 bx    BINARY-LONG.
01 l     BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-obj  BINARY-LONG.
01 p-name PIC X(16).
01 p-len  BINARY-LONG.
01 p-out.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-obj p-name p-len p-out.
    MOVE T-NULL TO o-t
    MOVE 0 TO o-h o-i
    MOVE uo-cls(p-obj) TO cls
    MOVE p-len TO l
    MOVE p-name(1:l) TO g-heap(g-kscr:l)
    CALL "tab_get" USING uc-props(cls) g-kscr l pp
    IF pp = 0 OR uo-props(p-obj) = 0 GOBACK END-IF
    MOVE T-STRING TO k-t
    MOVE pp-kh(pp) TO k-h
    MOVE pp-kl(pp) TO k-i
    CALL "arr_find" USING uo-props(p-obj) k slot
    IF slot = 0 GOBACK END-IF
    IF e-t(slot) = T-REF
        MOVE e-h(slot) TO bx
        MOVE g-box(bx) TO p-out
    ELSE
        IF e-t(slot) NOT = T-UNDEF
            MOVE e-val(slot) TO p-out
        END-IF
    END-IF
    GOBACK.
END PROGRAM exc_get.

*> exc_put obj name len value: set a declared property
IDENTIFICATION DIVISION.
PROGRAM-ID. exc_put.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 pp    BINARY-LONG.
01 cls   BINARY-LONG.
01 l     BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-obj  BINARY-LONG.
01 p-name PIC X(16).
01 p-len  BINARY-LONG.
01 p-val  PIC X(16).
PROCEDURE DIVISION USING p-obj p-name p-len p-val.
    MOVE uo-cls(p-obj) TO cls
    MOVE p-len TO l
    MOVE p-name(1:l) TO g-heap(g-kscr:l)
    CALL "tab_get" USING uc-props(cls) g-kscr l pp
    IF pp = 0 OR uo-props(p-obj) = 0 GOBACK END-IF
    MOVE T-STRING TO k-t
    MOVE pp-kh(pp) TO k-h
    MOVE pp-kl(pp) TO k-i
    CALL "arr_set" USING uo-props(p-obj) k p-val
    GOBACK.
END PROGRAM exc_put.

*> exc_setup obj: a new Throwable records where it was made
IDENTIFICATION DIVISION.
PROGRAM-ID. exc_setup.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 l4 BINARY-LONG VALUE 4.
LINKAGE SECTION.
01 p-obj BINARY-LONG.
PROCEDURE DIVISION USING p-obj.
    CALL "str_make" USING g-filepath g-filelen v
    CALL "exc_put" USING p-obj "file" l4 v
    MOVE T-INT TO v-t
    MOVE 0 TO v-h
    MOVE g-line TO v-i
    CALL "exc_put" USING p-obj "line" l4 v
    GOBACK.
END PROGRAM exc_setup.

*> exc_new class message-cell code handle: a new Throwable of class number
*> class at the current line
IDENTIFICATION DIVISION.
PROGRAM-ID. exc_new.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 l7 BINARY-LONG VALUE 7.
01 l4 BINARY-LONG VALUE 4.
01 cno BINARY-LONG.
LINKAGE SECTION.
01 p-cls  BINARY-LONG.
01 p-msg  PIC X(16).
01 p-code BINARY-DOUBLE SIGNED.
01 p-h    BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-msg p-code p-h.
    IF g-nucls = 0
        CALL "cls_init"
    END-IF
    MOVE p-cls TO cno
    CALL "obj_new" USING cno p-h
    IF p-h = 0 GOBACK END-IF
    CALL "exc_put" USING p-h "message" l7 p-msg
    MOVE T-INT TO v-t
    MOVE 0 TO v-h
    MOVE p-code TO v-i
    CALL "exc_put" USING p-h "code" l4 v
    GOBACK.
END PROGRAM exc_new.

*> vm_throw obj: unwind to the innermost try, or report as uncaught.
*> g-halt = 2 means "unwinding"; vm_run does the unwinding between instructions.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_throw IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 nl    BINARY-LONG.
01 ml    BINARY-LONG.
01 ln-ed PIC Z(9)9.
01 lnl   BINARY-LONG.
01 ed    PIC X(10).
01 tr-zero BINARY-LONG VALUE 0.
01 cls   BINARY-LONG.
01 h     BINARY-LONG.
01 i     BINARY-LONG.
01 n     BINARY-LONG.
01 exchain BINARY-LONG OCCURS 16.
01 l7    BINARY-LONG VALUE 7.
01 l4    BINARY-LONG VALUE 4.
01 l8    BINARY-LONG VALUE 8.
01 k-pe  BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==msg==.
COPY "cell.cpy" REPLACING ==:X:== BY ==lin==.
COPY "cell.cpy" REPLACING ==:X:== BY ==fil==.
COPY "cell.cpy" REPLACING ==:X:== BY ==prv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==exh==.
01 ex-argc BINARY-LONG VALUE 1.
01 ex-args.
   05 ex-arg OCCURS 16 TIMES.
      10 ex-arg-t BINARY-LONG.
      10 ex-arg-h BINARY-LONG.
      10 ex-arg-i BINARY-DOUBLE SIGNED.
01 ex-res.
   05 ex-res-t BINARY-LONG.
   05 ex-res-h BINARY-LONG.
   05 ex-res-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-h BINARY-LONG.
PROCEDURE DIVISION USING p-h.
MAIN.
    IF g-halt NOT = 0 GOBACK END-IF
    IF g-nhnd > 0
        MOVE p-h TO g-excobj
        MOVE 2 TO g-halt
        GOBACK
    END-IF
    IF g-exh-set NOT = 0
        *> uncaught with a user handler: call it with the object, then stop
        MOVE g-exh-t TO exh-t
        MOVE g-exh-h TO exh-h
        MOVE g-exh-i TO exh-i
        MOVE T-UOBJ TO ex-arg-t(1)
        MOVE p-h TO ex-arg-h(1)
        MOVE 0 TO ex-arg-i(1)
        MOVE 1 TO ex-argc
        MOVE 0 TO g-exh-set
        CALL "vm_call" USING exh ex-argc ex-args ex-res
        IF g-halt = 0
            MOVE 1 TO g-halt
            MOVE 255 TO g-exit
        END-IF
        GOBACK
    END-IF
    CALL "web_err_begin"
    MOVE uo-cls(p-h) TO cls
    MOVE CLS-EXC0 TO k-pe
    ADD 25 TO k-pe
    IF cls = k-pe
        *> an uncaught ParseError is printed as a parse error
        MOVE p-h TO h
        PERFORM LOAD-ONE
        CALL "out_text" USING x"0A" & "Parse error: \"
        CALL "out_str" USING msg
        CALL "out_text" USING " in \"
        CALL "out_bytes" USING g-filepath g-filelen
        CALL "out_text" USING " on line \"
        CALL "out_bytes" USING ed lnl
        CALL "out_text" USING x"0A" & "\"
        CALL "web_err_end"
        MOVE 1 TO g-halt
        MOVE 255 TO g-exit
        GOBACK
    END-IF
    *> the exchain of previous exceptions, outermost first
    MOVE 0 TO n
    MOVE p-h TO h
    PERFORM UNTIL h = 0 OR n >= 16
        ADD 1 TO n
        MOVE h TO exchain(n)
        CALL "exc_get" USING h "previous" l8 prv
        MOVE 0 TO h
        IF prv-t = T-UOBJ MOVE prv-h TO h END-IF
    END-PERFORM
    CALL "out_text" USING x"0A" & "Fatal error: Uncaught \"
    PERFORM VARYING i FROM n BY -1 UNTIL i < 1
        MOVE exchain(i) TO h
        PERFORM LOAD-ONE
        MOVE uo-cls(h) TO cls
        IF i < n
            CALL "out_text" USING x"0A0A" & "Next \"
        END-IF
        CALL "out_bytes" USING uc-name(cls) uc-nlen(cls)
        IF msg-i > 0
            CALL "out_text" USING ": \"
            CALL "out_str" USING msg
        END-IF
        CALL "out_text" USING " in \"
        IF fil-t = T-STRING
            CALL "out_str" USING fil
        END-IF
        CALL "out_text" USING ":\"
        CALL "out_bytes" USING ed lnl
        CALL "out_text" USING x"0A" & "Stack trace:" & x"0A" & "\"
        CALL "exc_trace" USING tr-zero
    END-PERFORM
    CALL "out_text" USING "  thrown in \"
    IF fil-t = T-STRING
        CALL "out_str" USING fil
    END-IF
    CALL "out_text" USING " on line \"
    CALL "out_bytes" USING ed lnl
    CALL "out_text" USING x"0A" & "\"
    CALL "web_err_end"
    MOVE 1 TO g-halt
    MOVE 255 TO g-exit
    GOBACK.

LOAD-ONE.
    CALL "exc_get" USING h "message" l7 msg
    IF msg-t NOT = T-STRING
        MOVE T-STRING TO msg-t
        MOVE 0 TO msg-i
        MOVE 1 TO msg-h
    END-IF
    CALL "exc_get" USING h "file" l4 fil
    CALL "exc_get" USING h "line" l4 lin
    MOVE lin-i TO ln-ed
    MOVE FUNCTION TRIM(ln-ed) TO ed
    MOVE 0 TO lnl
    INSPECT ed TALLYING lnl FOR CHARACTERS BEFORE INITIAL SPACE.
END PROGRAM vm_throw.

*> exc_string obj cell: what "echo $e" prints
IDENTIFICATION DIVISION.
PROGRAM-ID. exc_string IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 ml    BINARY-LONG.
01 fl    BINARY-LONG.
01 p     BINARY-LONG.
01 h     BINARY-LONG.
01 i     BINARY-LONG.
01 n     BINARY-LONG.
01 cls   BINARY-LONG.
01 exchain BINARY-LONG OCCURS 16.
01 buf   PIC X(16384).
01 ln-ed PIC Z(9)9.
01 l7    BINARY-LONG VALUE 7.
01 l4    BINARY-LONG VALUE 4.
01 l8    BINARY-LONG VALUE 8.
COPY "cell.cpy" REPLACING ==:X:== BY ==msg==.
COPY "cell.cpy" REPLACING ==:X:== BY ==lin==.
COPY "cell.cpy" REPLACING ==:X:== BY ==fil==.
COPY "cell.cpy" REPLACING ==:X:== BY ==prv==.
LINKAGE SECTION.
01 p-h BINARY-LONG.
01 p-out PIC X(16).
PROCEDURE DIVISION USING p-h p-out.
    MOVE 0 TO n
    MOVE p-h TO h
    PERFORM UNTIL h = 0 OR n >= 16
        ADD 1 TO n
        MOVE h TO exchain(n)
        CALL "exc_get" USING h "previous" l8 prv
        MOVE 0 TO h
        IF prv-t = T-UOBJ MOVE prv-h TO h END-IF
    END-PERFORM
    MOVE 1 TO p
    PERFORM VARYING i FROM n BY -1 UNTIL i < 1
        MOVE exchain(i) TO h
        MOVE uo-cls(h) TO cls
        CALL "exc_get" USING h "message" l7 msg
        CALL "exc_get" USING h "file" l4 fil
        CALL "exc_get" USING h "line" l4 lin
        MOVE lin-i TO ln-ed
        MOVE 0 TO ml fl
        IF msg-t = T-STRING MOVE FUNCTION MIN(msg-i, 4000) TO ml END-IF
        IF fil-t = T-STRING MOVE FUNCTION MIN(fil-i, 1000) TO fl END-IF
        IF i < n
            STRING x"0A0A" "Next " DELIMITED BY SIZE INTO buf WITH POINTER p
        END-IF
        STRING uc-name(cls)(1:uc-nlen(cls)) DELIMITED BY SIZE INTO buf WITH POINTER p
        IF ml > 0
            STRING ": " g-heap(msg-h:ml) DELIMITED BY SIZE INTO buf WITH POINTER p
        END-IF
        STRING " in " DELIMITED BY SIZE INTO buf WITH POINTER p
        IF fl > 0
            STRING g-heap(fil-h:fl) DELIMITED BY SIZE INTO buf WITH POINTER p
        END-IF
        STRING ":" FUNCTION TRIM(ln-ed) x"0A" "Stack trace:" x"0A" "#0 {main}"
            DELIMITED BY SIZE INTO buf WITH POINTER p
    END-PERFORM
    SUBTRACT 1 FROM p
    CALL "str_make" USING buf p p-out
    GOBACK.
END PROGRAM exc_string.
