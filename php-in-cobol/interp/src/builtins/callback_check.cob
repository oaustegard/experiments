>>SOURCE FORMAT IS FREE
*> cb_check_callable cell fname argn ok: a string callable must name an
*> existing function (user or built-in) and not a language construct.
*> Otherwise throw the TypeError PHP gives for an invalid callback argument.
*> ok is 1 when the callable is fine (or not a string), else 0.
*> nullok 1: the parameter also takes null (the message says "or null").
IDENTIFICATION DIVISION.
PROGRAM-ID. cb_check_callable IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 l       BINARY-LONG.
01 i       BINARY-LONG.
01 flag    BINARY-LONG.
01 nmx     PIC X(64).
01 nm-orig PIC X(64).
01 w-prog  PIC X(72).
01 pp      USAGE PROGRAM-POINTER.
01 ed      PIC 9.
01 msg     PIC X(256).
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-cb==.
01 p-fname PIC X(32).
01 p-argn  BINARY-LONG.
01 p-ok    BINARY-LONG.
01 p-nullok BINARY-LONG.
PROCEDURE DIVISION USING p-cb p-fname p-argn p-ok p-nullok.
    MOVE 1 TO p-ok
    IF p-cb-t = T-ARRAY
        *> an array callable must have exactly two members ([object, method])
        IF a-n(p-cb-h) = 2 GOBACK END-IF
        MOVE 0 TO p-ok
        MOVE p-argn TO ed
        MOVE SPACES TO msg
        IF p-nullok = 1
            STRING FUNCTION TRIM(p-fname) DELIMITED BY SIZE
                "(): Argument #" DELIMITED BY SIZE
                ed DELIMITED BY SIZE
                " ($callback) must be a valid callback or null, array callback must have exactly two members\" DELIMITED BY SIZE
                INTO msg
        ELSE
            STRING FUNCTION TRIM(p-fname) DELIMITED BY SIZE
                "(): Argument #" DELIMITED BY SIZE
                ed DELIMITED BY SIZE
                " ($callback) must be a valid callback, array callback must have exactly two members\" DELIMITED BY SIZE
                INTO msg
        END-IF
        CALL "rt_throw" USING "TypeError\" msg
        GOBACK
    END-IF
    IF p-cb-t NOT = T-STRING GOBACK END-IF
    MOVE p-cb-i TO l
    MOVE 0 TO flag
    MOVE SPACES TO nmx nm-orig
    IF l > 0 AND l <= 64
        MOVE g-heap(p-cb-h:l) TO nm-orig
        MOVE FUNCTION LOWER-CASE(g-heap(p-cb-h:l)) TO nmx
        IF nmx(1:1) = "\" MOVE nmx(2:63) TO nmx END-IF
        PERFORM CHECK-NAME
    END-IF
    IF flag = 0
        MOVE 0 TO p-ok
        MOVE p-argn TO ed
        MOVE SPACES TO msg
        IF p-nullok = 1
            STRING FUNCTION TRIM(p-fname) DELIMITED BY SIZE
                "(): Argument #" DELIMITED BY SIZE
                ed DELIMITED BY SIZE
                " ($callback) must be a valid callback or null, function " DELIMITED BY SIZE
                QUOTE DELIMITED BY SIZE
                FUNCTION TRIM(nm-orig) DELIMITED BY SIZE
                QUOTE DELIMITED BY SIZE
                " not found or invalid function name\" DELIMITED BY SIZE
                INTO msg
        ELSE
            STRING FUNCTION TRIM(p-fname) DELIMITED BY SIZE
                "(): Argument #" DELIMITED BY SIZE
                ed DELIMITED BY SIZE
                " ($callback) must be a valid callback, function " DELIMITED BY SIZE
                QUOTE DELIMITED BY SIZE
                FUNCTION TRIM(nm-orig) DELIMITED BY SIZE
                QUOTE DELIMITED BY SIZE
                " not found or invalid function name\" DELIMITED BY SIZE
                INTO msg
        END-IF
        CALL "rt_throw" USING "TypeError\" msg
    END-IF
    GOBACK.

CHECK-NAME.
    *> language constructs are not callable
    IF nmx = "echo" OR nmx = "print" OR nmx = "isset" OR nmx = "empty"
       OR nmx = "eval" OR nmx = "list" OR nmx = "array" OR nmx = "unset"
       OR nmx = "exit" OR nmx = "die"
        EXIT PARAGRAPH
    END-IF
    PERFORM VARYING i FROM 2 BY 1 UNTIL i > g-nfunc
        IF fn-name(i) = nmx MOVE 1 TO flag END-IF
    END-PERFORM
    IF flag = 0
        MOVE SPACES TO w-prog
        STRING "bi_" DELIMITED BY SIZE nmx DELIMITED BY SPACE INTO w-prog
        SET pp TO ENTRY w-prog
        IF pp NOT = NULL MOVE 1 TO flag END-IF
    END-IF.
END PROGRAM cb_check_callable.
