>>SOURCE FORMAT IS FREE
*> Built-in exceptions: the class table, exception objects, throw and catch
*> matching. Objects live in g-exc; a value cell of type T-OBJECT holds the
*> index in its h field. User-defined classes are not implemented.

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

*> exc_name idx proper-name len
IDENTIFICATION DIVISION.
PROGRAM-ID. exc_name.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "exctab.cpy".
LINKAGE SECTION.
01 p-idx  BINARY-LONG.
01 p-name PIC X(48).
01 p-len  BINARY-LONG.
PROCEDURE DIVISION USING p-idx p-name p-len.
    MOVE ex-proper(p-idx) TO p-name
    MOVE 0 TO p-len
    INSPECT p-name TALLYING p-len FOR CHARACTERS BEFORE INITIAL SPACE
    GOBACK.
END PROGRAM exc_name.

*> exc_isa idx target flag: is class idx the target class or one of its children
IDENTIFICATION DIVISION.
PROGRAM-ID. exc_isa.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "exctab.cpy".
01 c BINARY-LONG.
01 t BINARY-LONG.
LINKAGE SECTION.
01 p-idx    BINARY-LONG.
01 p-target PIC X(48).
01 p-flag   BINARY-LONG.
PROCEDURE DIVISION USING p-idx p-target p-flag.
    MOVE 0 TO p-flag
    CALL "exc_lookup" USING p-target t
    IF t = 0 GOBACK END-IF
    MOVE p-idx TO c
    PERFORM UNTIL c = 0
        IF c = t
            MOVE 1 TO p-flag
            EXIT PERFORM
        END-IF
        MOVE ex-parent(c) TO c
    END-PERFORM
    GOBACK.
END PROGRAM exc_isa.

*> exc_new class-idx message-cell code handle: a new exception at the current line
IDENTIFICATION DIVISION.
PROGRAM-ID. exc_new.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 p-cls  BINARY-LONG.
01 p-msg  PIC X(16).
01 p-code BINARY-DOUBLE SIGNED.
01 p-h    BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-msg p-code p-h.
    *> the table is a ring: old objects are reused in a long-running loop
    ADD 1 TO g-nexc
    COMPUTE p-h = FUNCTION MOD(g-nexc - 1, 20000) + 1
    MOVE p-cls TO x-class(p-h)
    MOVE p-msg TO x-msg(p-h)
    MOVE p-code TO x-code(p-h)
    MOVE g-line TO x-line(p-h)
    MOVE 0 TO x-prev(p-h)
    GOBACK.
END PROGRAM exc_new.

*> vm_throw handle: unwind to the innermost try, or report as uncaught.
*> g-halt = 2 means "unwinding"; vm_run does the unwinding between instructions.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_throw.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 nm    PIC X(48).
01 nl    BINARY-LONG.
01 ml    BINARY-LONG.
01 ln-ed PIC Z(9)9.
01 lnl   BINARY-LONG.
01 ed    PIC X(10).
01 tr-zero BINARY-LONG VALUE 0.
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
        MOVE T-OBJECT TO ex-arg-t(1)
        MOVE p-h TO ex-arg-h(1)
        MOVE 0 TO ex-arg-i(1)
        MOVE 1 TO ex-argc
        CALL "vm_call" USING exh ex-argc ex-args ex-res
        IF g-halt = 0
            MOVE 1 TO g-halt
            MOVE 255 TO g-exit
        END-IF
        GOBACK
    END-IF
    CALL "exc_name" USING x-class(p-h) nm nl
    MOVE xm-i(p-h) TO ml
    MOVE x-line(p-h) TO ln-ed
    MOVE FUNCTION TRIM(ln-ed) TO ed
    MOVE 0 TO lnl
    INSPECT ed TALLYING lnl FOR CHARACTERS BEFORE INITIAL SPACE
    IF nm(1:nl) = "ParseError"
        *> an uncaught ParseError is printed as a parse error
        CALL "out_text" USING x"0A" & "Parse error: \"
        CALL "out_str" USING x-msg(p-h)
        CALL "out_text" USING " in \"
        CALL "out_bytes" USING g-filepath g-filelen
        CALL "out_text" USING " on line \"
        CALL "out_bytes" USING ed lnl
        CALL "out_text" USING x"0A" & "\"
        MOVE 1 TO g-halt
        MOVE 255 TO g-exit
        GOBACK
    END-IF
    CALL "out_text" USING x"0A" & "Fatal error: Uncaught \"
    CALL "out_bytes" USING nm nl
    IF ml > 0
        CALL "out_text" USING ": \"
        CALL "out_str" USING x-msg(p-h)
    END-IF
    CALL "out_text" USING " in \"
    CALL "out_bytes" USING g-filepath g-filelen
    CALL "out_text" USING ":\"
    CALL "out_bytes" USING ed lnl
    CALL "out_text" USING x"0A" & "Stack trace:" & x"0A" & "\"
    CALL "exc_trace" USING tr-zero
    CALL "out_text" USING "  thrown in \"
    CALL "out_bytes" USING g-filepath g-filelen
    CALL "out_text" USING " on line \"
    CALL "out_bytes" USING ed lnl
    CALL "out_text" USING x"0A" & "\"
    MOVE 1 TO g-halt
    MOVE 255 TO g-exit
    GOBACK.
END PROGRAM vm_throw.

*> exc_string handle cell: what "echo $e" prints
IDENTIFICATION DIVISION.
PROGRAM-ID. exc_string.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 nm    PIC X(48).
01 nl    BINARY-LONG.
01 ml    BINARY-LONG.
01 p     BINARY-LONG.
01 buf   PIC X(8192).
01 ln-ed PIC Z(9)9.
LINKAGE SECTION.
01 p-h BINARY-LONG.
01 p-out PIC X(16).
PROCEDURE DIVISION USING p-h p-out.
    CALL "exc_name" USING x-class(p-h) nm nl
    MOVE x-line(p-h) TO ln-ed
    MOVE FUNCTION MIN(xm-i(p-h), 4000) TO ml
    MOVE 1 TO p
    STRING nm(1:nl) DELIMITED BY SIZE INTO buf WITH POINTER p
    IF ml > 0
        STRING ": " g-heap(xm-h(p-h):ml) DELIMITED BY SIZE INTO buf WITH POINTER p
    END-IF
    STRING " in " g-filepath(1:g-filelen) ":" FUNCTION TRIM(ln-ed) x"0A"
           "Stack trace:" x"0A" "#0 {main}"
        DELIMITED BY SIZE INTO buf WITH POINTER p
    SUBTRACT 1 FROM p
    CALL "str_make" USING buf p p-out
    GOBACK.
END PROGRAM exc_string.

*> exc_method handle name result ok: $e->name(). ok = 0 for an unknown method.
IDENTIFICATION DIVISION.
PROGRAM-ID. exc_method.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 l   BINARY-LONG.
01 h   BINARY-LONG.
01 buf PIC X(64).
LINKAGE SECTION.
01 p-h    BINARY-LONG.
01 p-name PIC X(48).
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
01 p-ok   BINARY-LONG.
PROCEDURE DIVISION USING p-h p-name res p-ok.
    MOVE 1 TO p-ok
    MOVE T-NULL TO res-t
    MOVE 0 TO res-h res-i
    EVALUATE FUNCTION LOWER-CASE(p-name)
        WHEN "getmessage"
            MOVE x-msg(p-h) TO res
        WHEN "getcode"
            MOVE T-INT TO res-t
            MOVE x-code(p-h) TO res-i
        WHEN "getline"
            MOVE T-INT TO res-t
            MOVE x-line(p-h) TO res-i
        WHEN "getfile"
            CALL "str_make" USING g-filepath g-filelen res
        WHEN "getprevious"
            IF x-prev(p-h) NOT = 0
                MOVE T-OBJECT TO res-t
                MOVE x-prev(p-h) TO res-h
            END-IF
        WHEN "gettrace"
            CALL "arr_alloc" USING h
            MOVE T-ARRAY TO res-t
            MOVE h TO res-h
        WHEN "gettraceasstring"
            MOVE "#0 {main}" TO buf
            MOVE 9 TO l
            CALL "str_make" USING buf l res
        WHEN "__tostring"
            CALL "exc_string" USING p-h res
        WHEN OTHER
            MOVE 0 TO p-ok
    END-EVALUATE
    GOBACK.
END PROGRAM exc_method.
