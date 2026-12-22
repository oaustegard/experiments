>>SOURCE FORMAT IS FREE
*> Native methods of the built-in classes (mm-fn = -NM-*): exception getters
*> and constructor, DateTime, Generator (gen.cob), Closure and enum statics.

*> nat_copy obj this scope static: a copy of closure p-clos with a new binding
IDENTIFICATION DIVISION.
PROGRAM-ID. nat_bind.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 msg PIC X(64).
LINKAGE SECTION.
01 p-clos  BINARY-LONG.
01 p-this  PIC X(16).
01 p-scope PIC X(16).
01 p-has   BINARY-LONG.
01 p-out.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
01 v-this.
   05 t-t BINARY-LONG.
   05 t-h BINARY-LONG.
   05 t-i BINARY-DOUBLE SIGNED.
01 v-scope.
   05 s-t BINARY-LONG.
   05 s-h BINARY-LONG.
   05 s-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-clos p-this p-scope p-has p-out.
    SET ADDRESS OF v-this TO ADDRESS OF p-this
    SET ADDRESS OF v-scope TO ADDRESS OF p-scope
    MOVE T-NULL TO o-t
    MOVE 0 TO o-h o-i
    IF g-nclos >= 99999
        CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
        GOBACK
    END-IF
    IF t-t = T-UOBJ AND co-func(p-clos) > 0
        IF fn-static(co-func(p-clos)) = 1
            CALL "rt_warn" USING "Cannot bind an instance to a static closure\"
            GOBACK
        END-IF
    END-IF
    ADD 1 TO g-nclos
    MOVE g-clos(p-clos) TO g-clos(g-nclos)
    IF t-t = T-UOBJ
        MOVE t-h TO co-this(g-nclos)
        MOVE uo-cls(t-h) TO co-stat(g-nclos)
    ELSE
        MOVE 0 TO co-this(g-nclos)
    END-IF
    IF p-has = 1
        EVALUATE s-t
            WHEN T-UOBJ
                MOVE uo-cls(s-h) TO co-scope(g-nclos)
            WHEN T-STRING
                IF s-i = 6 AND g-heap(s-h:6) = "static"
                    CONTINUE
                ELSE
                    CALL "cls_findk" USING s-h s-i o-h
                    MOVE o-h TO co-scope(g-nclos)
                    MOVE 0 TO o-h
                END-IF
            WHEN OTHER
                MOVE 0 TO co-scope(g-nclos)
        END-EVALUATE
    END-IF
    IF co-this(g-nclos) = 0
        MOVE co-scope(g-nclos) TO co-stat(g-nclos)
    END-IF
    MOVE T-CLOSURE TO o-t
    MOVE g-nclos TO o-h
    GOBACK.
END PROGRAM nat_bind.

*> enum_from cls value try out
IDENTIFICATION DIVISION.
PROGRAM-ID. enum_from IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 l5    BINARY-LONG VALUE 5.
01 num-ed PIC -(20)9.
01 msg   PIC X(512).
01 l     BINARY-LONG.
LOCAL-STORAGE SECTION.
01 cc    BINARY-LONG.
01 flag  BINARY-LONG.
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
01 obj.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
01 bv.
   05 b-t BINARY-LONG.
   05 b-h BINARY-LONG.
   05 b-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-cls BINARY-LONG.
01 p-val PIC X(16).
01 p-try BINARY-LONG.
01 p-out.
   05 r-t BINARY-LONG.
   05 r-h BINARY-LONG.
   05 r-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-cls p-val p-try p-out.
    MOVE p-val TO v
    MOVE T-NULL TO r-t
    MOVE 0 TO r-h r-i
    MOVE uc-cfirst(p-cls) TO cc
    PERFORM UNTIL cc = 0 OR g-halt NOT = 0
        IF FUNCTION MOD(FUNCTION INTEGER(cc-flags(cc) / MF-CASE), 2) = 1
            CALL "const_value" USING cc obj
            IF g-halt = 0
                CALL "exc_get" USING o-h "value" l5 bv
                *> the argument takes the backing type of the enum
                IF b-t = T-INT AND v-t = T-STRING
                    CALL "val_int" USING v v-i
                    MOVE T-INT TO v-t
                END-IF
                IF b-t = T-STRING AND v-t = T-INT
                    CALL "val_str" USING v v
                END-IF
                CALL "val_ident" USING v bv flag
                IF flag = 1
                    MOVE obj TO p-out
                    GOBACK
                END-IF
            END-IF
        END-IF
        MOVE cc-next(cc) TO cc
    END-PERFORM
    IF p-try = 0 AND g-halt = 0
        MOVE SPACES TO msg
        IF v-t = T-STRING
            MOVE FUNCTION MIN(v-i, 200) TO l
            IF l > 0
                STRING '"' g-heap(v-h:l) '" is not a valid backing value for enum '
                    uc-name(p-cls)(1:uc-nlen(p-cls)) "\" DELIMITED BY SIZE INTO msg
            ELSE
                STRING '"" is not a valid backing value for enum '
                    uc-name(p-cls)(1:uc-nlen(p-cls)) "\" DELIMITED BY SIZE INTO msg
            END-IF
        ELSE
            MOVE v-i TO num-ed
            STRING FUNCTION TRIM(num-ed) " is not a valid backing value for enum "
                uc-name(p-cls)(1:uc-nlen(p-cls)) "\" DELIMITED BY SIZE INTO msg
        END-IF
        CALL "rt_throw" USING "ValueError\" msg
    END-IF
    GOBACK.
END PROGRAM enum_from.

*> vm_native fx obj basev argc clos: run native method fx. The arguments are
*> at g-stk(basev); the result replaces them and is left on top. For a static
*> method clos is the class it was called on.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_native IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 zero-n BINARY-LONG VALUE 0.
01 one-n  BINARY-LONG VALUE 1.
01 l4     BINARY-LONG VALUE 4.
01 l5     BINARY-LONG VALUE 5.
01 l7     BINARY-LONG VALUE 7.
01 l8     BINARY-LONG VALUE 8.
01 empty-s PIC X VALUE SPACE.
01 trace-s PIC X(9) VALUE "#0 {main}".
01 nine-n BINARY-LONG VALUE 9.
01 msg    PIC X(256).
LOCAL-STORAGE SECTION.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 h     BINARY-LONG.
01 st    BINARY-LONG.
01 cc    BINARY-LONG.
01 cls   BINARY-LONG.
01 ts    BINARY-DOUBLE SIGNED.
01 ok    BINARY-LONG.
01 has   BINARY-LONG.
01 cargc BINARY-LONG.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 b.
   05 b-t BINARY-LONG.
   05 b-h BINARY-LONG.
   05 b-i BINARY-DOUBLE SIGNED.
01 r.
   05 r-t BINARY-LONG.
   05 r-h BINARY-LONG.
   05 r-i BINARY-DOUBLE SIGNED.
01 cargs.
   05 carg OCCURS 16 TIMES PIC X(16).
LINKAGE SECTION.
01 p-fx    BINARY-LONG.
01 p-obj   BINARY-LONG.
01 p-basev BINARY-LONG.
01 p-argc  BINARY-LONG.
01 p-clos  BINARY-LONG.
PROCEDURE DIVISION USING p-fx p-obj p-basev p-argc p-clos.
MAIN.
    IF p-fx >= NM-CURRENT AND p-fx <= NM-THROW
        CALL "gen_method" USING p-fx p-obj p-basev p-argc
        GOBACK
    END-IF
    MOVE T-NULL TO r-t a-t b-t
    MOVE 0 TO r-h r-i a-h a-i b-h b-i
    IF p-argc >= 1
        CALL "val_deref" USING g-stk(p-basev) a
    END-IF
    IF p-argc >= 2
        COMPUTE j = p-basev + 1
        CALL "val_deref" USING g-stk(j) b
    END-IF
    COMPUTE g-sp = p-basev + p-argc - 1
    EVALUATE p-fx
        WHEN NM-GETMESSAGE
            CALL "exc_get" USING p-obj "message" l7 r
        WHEN NM-GETCODE
            CALL "exc_get" USING p-obj "code" l4 r
        WHEN NM-GETLINE
            CALL "exc_get" USING p-obj "line" l4 r
        WHEN NM-GETFILE
            CALL "exc_get" USING p-obj "file" l4 r
        WHEN NM-GETPREVIOUS
            CALL "exc_get" USING p-obj "previous" l8 r
        WHEN NM-SEVERITY
            CALL "exc_get" USING p-obj "severity" l8 r
        WHEN NM-GETTRACE
            CALL "arr_new_cell" USING r
        WHEN NM-GETTRACESTR
            CALL "str_make" USING trace-s nine-n r
        WHEN NM-EXCSTRING
            CALL "exc_string" USING p-obj r
        WHEN NM-EXCCTOR
            PERFORM EXC-CONSTRUCT
        WHEN NM-DATECTOR
            IF p-argc NOT = 1
                CALL "unsupported" USING "DateTime without a date string\"
                GOBACK
            END-IF
            CALL "dt_parse" USING a ts ok
            IF ok = 0
                CALL "unsupported" USING "DateTime from this string\"
                GOBACK
            END-IF
            MOVE ts TO uo-ts(p-obj)
        WHEN NM-CASES
            MOVE p-clos TO cls
            CALL "arr_new_cell" USING r
            MOVE uc-cfirst(cls) TO cc
            PERFORM UNTIL cc = 0 OR g-halt NOT = 0
                IF FUNCTION MOD(FUNCTION INTEGER(cc-flags(cc) / MF-CASE), 2) = 1
                    CALL "const_value" USING cc b
                    CALL "arr_append" USING r-h b st
                END-IF
                MOVE cc-next(cc) TO cc
            END-PERFORM
        WHEN NM-FROM
            MOVE p-clos TO cls
            CALL "enum_from" USING cls a zero-n r
        WHEN NM-TRYFROM
            MOVE p-clos TO cls
            CALL "enum_from" USING cls a one-n r
        WHEN NM-BINDTO
            MOVE 0 TO has
            IF p-argc >= 2 MOVE 1 TO has END-IF
            CALL "nat_bind" USING p-clos a b has r
        WHEN NM-BIND
            IF a-t NOT = T-CLOSURE
                CALL "rt_throw" USING "TypeError\"
                    "Closure::bind(): Argument #1 ($closure) must be of type Closure\"
            ELSE
                MOVE 0 TO has
                IF p-argc >= 3
                    MOVE 1 TO has
                    COMPUTE j = p-basev + 2
                    CALL "val_deref" USING g-stk(j) r
                END-IF
                MOVE r TO carg(1)
                CALL "nat_bind" USING a-h b carg(1) has r
            END-IF
        WHEN NM-CALL
            PERFORM CLOSURE-CALL
        WHEN NM-FROMCALLABLE
            PERFORM FROM-CALLABLE
        WHEN OTHER
            CALL "unsupported" USING "this built-in method\"
    END-EVALUATE
    IF g-halt NOT = 0 GOBACK END-IF
    MOVE p-basev TO g-sp
    MOVE r TO g-stk(g-sp)
    IF sk-t(g-sp) = T-ARRAY
        CALL "arr_share" USING g-stk(g-sp)
    END-IF
    GOBACK.

*> Exception(message, code, previous); ErrorException(message, code,
*> severity, filename, line, previous)
EXC-CONSTRUCT.
    IF p-argc >= 1
        CALL "val_str" USING a a
        CALL "exc_put" USING p-obj "message" l7 a
    END-IF
    IF p-argc >= 2
        MOVE T-INT TO r-t
        CALL "val_int" USING b r-i
        CALL "exc_put" USING p-obj "code" l4 r
    END-IF
    MOVE uo-cls(p-obj) TO cls
    MOVE CLS-EXC0 TO h
    ADD 4 TO h
    CALL "cls_isa" USING cls h ok
    IF ok = 1
        IF p-argc >= 3
            COMPUTE j = p-basev + 2
            CALL "val_deref" USING g-stk(j) r
            CALL "exc_put" USING p-obj "severity" l8 r
        END-IF
        IF p-argc >= 4
            COMPUTE j = p-basev + 3
            CALL "val_deref" USING g-stk(j) r
            IF r-t = T-STRING CALL "exc_put" USING p-obj "file" l4 r END-IF
        END-IF
        IF p-argc >= 5
            COMPUTE j = p-basev + 4
            CALL "val_deref" USING g-stk(j) r
            IF r-t = T-INT CALL "exc_put" USING p-obj "line" l4 r END-IF
        END-IF
        IF p-argc >= 6
            COMPUTE j = p-basev + 5
            CALL "val_deref" USING g-stk(j) r
            CALL "exc_put" USING p-obj "previous" l8 r
        END-IF
    ELSE
        IF p-argc >= 3
            COMPUTE j = p-basev + 2
            CALL "val_deref" USING g-stk(j) r
            CALL "exc_put" USING p-obj "previous" l8 r
        END-IF
    END-IF
    MOVE T-NULL TO r-t
    MOVE 0 TO r-h r-i.

*> $closure->call($newThis, ...$args)
CLOSURE-CALL.
    IF a-t NOT = T-UOBJ
        CALL "rt_throw" USING "TypeError\"
            "Closure::call(): Argument #1 ($newThis) must be of type object\"
        EXIT PARAGRAPH
    END-IF
    MOVE 1 TO has
    CALL "nat_bind" USING p-clos a a has r
    IF r-t NOT = T-CLOSURE EXIT PARAGRAPH END-IF
    COMPUTE cargc = FUNCTION MIN(p-argc - 1, 16)
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > cargc
        COMPUTE j = p-basev + i
        MOVE g-stk(j) TO carg(i)
    END-PERFORM
    MOVE r TO b
    CALL "vm_call" USING b cargc cargs r.

*> Closure::fromCallable(callable)
FROM-CALLABLE.
    IF a-t = T-CLOSURE
        MOVE a TO r
        EXIT PARAGRAPH
    END-IF
    CALL "vm_pending" USING a
    IF g-halt = 0
        CALL "vm_makeclos"
        IF g-halt = 0
            MOVE g-stk(g-sp) TO r
            SUBTRACT 1 FROM g-sp
        END-IF
    END-IF.
END PROGRAM vm_native.
