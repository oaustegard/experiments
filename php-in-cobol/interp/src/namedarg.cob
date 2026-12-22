>>SOURCE FORMAT IS FREE
*> Named arguments of user functions (copy/state.cpy, g-named).
*> na_find fx cname pos: the 1-based position of the parameter of function fx
*> that is named by the string constant cname; 0 when there is none. The
*> variadic parameter is not named.
IDENTIFICATION DIVISION.
PROGRAM-ID. na_find.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 it   BINARY-LONG.
01 k    BINARY-LONG.
01 ln   BINARY-LONG.
LINKAGE SECTION.
01 p-fx    BINARY-LONG.
01 p-cname BINARY-LONG.
01 p-pos   BINARY-LONG.
PROCEDURE DIVISION USING p-fx p-cname p-pos.
    MOVE 0 TO p-pos
    MOVE n-a(fn-node(p-fx)) TO it
    MOVE 0 TO k
    PERFORM UNTIL it = 0 OR p-pos NOT = 0
        ADD 1 TO k
        IF n-v(it) < 2 AND kn-i(n-a(it)) = kn-i(p-cname)
            MOVE kn-i(p-cname) TO ln
            IF ln > 0
                IF g-heap(kn-h(n-a(it)):ln) = g-heap(kn-h(p-cname):ln)
                    MOVE k TO p-pos
                END-IF
            END-IF
        END-IF
        MOVE n-next(it) TO it
    END-PERFORM
    GOBACK.
END PROGRAM na_find.

*> vm_bind_named base argc fx obj scope refmask site: the call at base passed
*> named arguments (names at g-named site.. site+argc-1). They are put in
*> parameter order: a parameter that no argument reached is T-UNDEF, which
*> RECVDEF turns into its default. argc is updated to the new count. A
*> variadic function gets its array here (g-nmarr): the extra positional
*> arguments and the named ones that name no parameter, under their names.
*> The errors PHP raises for a bad call are thrown here, before the frame.
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_bind_named.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 np      BINARY-LONG.
01 nfix    BINARY-LONG.
01 nreq    BINARY-LONG.
01 j       BINARY-LONG.
01 p       BINARY-LONG.
01 nc      BINARY-LONG.
01 maxp    BINARY-LONG.
01 named   BINARY-LONG.
01 it      BINARY-LONG.
01 mbit    BINARY-LONG.
01 kq      BINARY-LONG.
01 flag    BINARY-LONG.
01 slot    BINARY-LONG.
01 arr     BINARY-LONG.
01 st      BINARY-LONG.
01 sl      BINARY-LONG OCCURS 64 TIMES.
01 isnm    BINARY-LONG OCCURS 64 TIMES.
01 tv.
   05 tc OCCURS 64 TIMES.
      10 tt BINARY-LONG.
      10 th BINARY-LONG.
      10 ti BINARY-DOUBLE SIGNED.
01 msg     PIC X(512).
01 fname   PIC X(128).
01 flen    BINARY-LONG.
01 ed      PIC Z(8)9.
01 kcell.
   05 kc-t BINARY-LONG.
   05 kc-h BINARY-LONG.
   05 kc-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-base    BINARY-LONG.
01 p-argc    BINARY-LONG.
01 p-fx      BINARY-LONG.
01 p-obj     BINARY-LONG.
01 p-scope   BINARY-LONG.
01 p-refmask BINARY-LONG.
01 p-site    BINARY-LONG.
PROCEDURE DIVISION USING p-base p-argc p-fx p-obj p-scope p-refmask p-site.
    MOVE fn-nparams(p-fx) TO np
    IF np > 64
        CALL "unsupported" USING "named arguments to a function with over 64 parameters\"
        GOBACK
    END-IF
    MOVE fn-nreq(p-fx) TO nreq
    *> the parameters before a variadic one (which collects the rest)
    COMPUTE nfix = np - fn-variad(p-fx)
    MOVE 0 TO named
    PERFORM VARYING p FROM 1 BY 1 UNTIL p > 64
        MOVE 0 TO sl(p) isnm(p)
    END-PERFORM
    *> positional arguments keep their positions
    PERFORM VARYING j FROM 1 BY 1 UNTIL j > p-argc
        IF ng-ent(p-site + j - 1) = 0 AND j <= nfix
            MOVE j TO sl(j)
        END-IF
    END-PERFORM
    *> each named argument takes the parameter it names
    PERFORM VARYING j FROM 1 BY 1 UNTIL j > p-argc OR g-halt NOT = 0
        MOVE ng-ent(p-site + j - 1) TO nc
        IF nc NOT = 0
            MOVE 1 TO named
            CALL "na_find" USING p-fx nc p
            IF p NOT = 0
                IF sl(p) NOT = 0
                    PERFORM OVERWRITE-ERROR
                    GOBACK
                END-IF
                MOVE j TO sl(p)
                MOVE 1 TO isnm(p)
            ELSE
                IF fn-variad(p-fx) = 0
                    PERFORM UNKNOWN-ERROR
                    GOBACK
                END-IF
            END-IF
        END-IF
    END-PERFORM
    IF named = 0 GOBACK END-IF
    IF fn-variad(p-fx) = 1
        *> the variadic array: the positional arguments past the fixed
        *> parameters, then the unknown names as keys
        CALL "arr_alloc" USING arr
        PERFORM VARYING j FROM 1 BY 1 UNTIL j > p-argc OR g-halt NOT = 0
            MOVE ng-ent(p-site + j - 1) TO nc
            COMPUTE slot = p-base + j - 1
            IF nc = 0
                IF j > nfix
                    CALL "arr_append" USING arr g-stk(slot) st
                END-IF
            ELSE
                CALL "na_find" USING p-fx nc p
                IF p = 0
                    MOVE T-STRING TO kc-t
                    MOVE kn-h(nc) TO kc-h
                    MOVE kn-i(nc) TO kc-i
                    CALL "arr_find" USING arr kcell slot
                    IF slot NOT = 0
                        PERFORM OVERWRITE-ERROR
                        GOBACK
                    END-IF
                    CALL "arr_set" USING arr kcell g-stk(p-base + j - 1)
                END-IF
            END-IF
        END-PERFORM
        MOVE arr TO g-nmarr
    END-IF
    *> the largest fixed parameter that an argument reached
    MOVE 0 TO maxp
    PERFORM VARYING p FROM 1 BY 1 UNTIL p > nfix
        IF sl(p) NOT = 0 MOVE p TO maxp END-IF
    END-PERFORM
    CALL "fn_display" USING p-fx p-scope p-obj fname flen
    PERFORM VARYING p FROM 1 BY 1 UNTIL p > maxp
        IF sl(p) = 0 AND p <= nreq
            *> a required parameter that no argument reached
            PERFORM PARAM-NAME
            MOVE p TO ed
            MOVE SPACES TO msg
            STRING fname(1:flen) DELIMITED BY SIZE
                "(): Argument #" DELIMITED BY SIZE
                FUNCTION TRIM(ed) DELIMITED BY SIZE
                " ($" DELIMITED BY SIZE
                g-heap(kn-h(nc):kn-i(nc)) DELIMITED BY SIZE
                ") not passed\" DELIMITED BY SIZE INTO msg
            CALL "rt_throw" USING "ArgumentCountError\" msg
            GOBACK
        END-IF
        IF isnm(p) = 1 AND p <= 31
            *> a named argument for a by-reference parameter needs a reference
            COMPUTE mbit = 2 ** (p - 1)
            DIVIDE p-refmask BY mbit GIVING kq
            DIVIDE kq BY 2 GIVING kq REMAINDER flag
            IF flag = 1
                COMPUTE it = p-base + sl(p) - 1
                IF sk-t(it) NOT = T-REF
                    CALL "unsupported" USING "named arguments for a by-reference parameter\"
                    GOBACK
                END-IF
            END-IF
        END-IF
    END-PERFORM
    PERFORM VARYING p FROM 1 BY 1 UNTIL p > maxp
        IF sl(p) = 0
            MOVE T-UNDEF TO tt(p)
            MOVE 0 TO th(p) ti(p)
        ELSE
            MOVE g-stk(p-base + sl(p) - 1) TO tc(p)
        END-IF
    END-PERFORM
    PERFORM VARYING p FROM 1 BY 1 UNTIL p > maxp
        MOVE tc(p) TO g-stk(p-base + p - 1)
    END-PERFORM
    MOVE maxp TO p-argc
    GOBACK.

*> the name of parameter p (the one not passed): its constant in nc
PARAM-NAME.
    MOVE n-a(fn-node(p-fx)) TO it
    PERFORM VARYING j FROM 1 BY 1 UNTIL j >= p OR it = 0
        MOVE n-next(it) TO it
    END-PERFORM
    MOVE n-a(it) TO nc.

*> the name nc is given twice (or names a parameter that an argument took)
OVERWRITE-ERROR.
    MOVE SPACES TO msg
    STRING "Named parameter $" DELIMITED BY SIZE
        g-heap(kn-h(nc):kn-i(nc)) DELIMITED BY SIZE
        " overwrites previous argument\" DELIMITED BY SIZE INTO msg
    CALL "rt_throw" USING "Error\" msg.

UNKNOWN-ERROR.
    MOVE SPACES TO msg
    STRING "Unknown named parameter $" DELIMITED BY SIZE
        g-heap(kn-h(nc):kn-i(nc)) DELIMITED BY SIZE
        "\" DELIMITED BY SIZE INTO msg
    CALL "rt_throw" USING "Error\" msg.
END PROGRAM vm_bind_named.

*> vm_unknown_named site argc: a call without a constructor (its arguments are
*> dropped) still refuses a named argument, which names no parameter
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_unknown_named.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 j      BINARY-LONG.
01 nc     BINARY-LONG.
01 msg    PIC X(512).
LINKAGE SECTION.
01 p-site BINARY-LONG.
01 p-argc BINARY-LONG.
PROCEDURE DIVISION USING p-site p-argc.
    PERFORM VARYING j FROM 1 BY 1 UNTIL j > p-argc
        MOVE ng-ent(p-site + j - 1) TO nc
        IF nc NOT = 0
            MOVE SPACES TO msg
            STRING "Unknown named parameter $" DELIMITED BY SIZE
                g-heap(kn-h(nc):kn-i(nc)) DELIMITED BY SIZE
                "\" DELIMITED BY SIZE INTO msg
            CALL "rt_throw" USING "Error\" msg
            GOBACK
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM vm_unknown_named.
