>>SOURCE FORMAT IS FREE
*> $obj[...] on objects implementing ArrayAccess.

*> aa_check obj ok: ok 0 after raising the Error for any other object
IDENTIFICATION DIVISION.
PROGRAM-ID. aa_check.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 kt   BINARY-LONG.
01 flag BINARY-LONG.
01 cls  BINARY-LONG.
01 msg  PIC X(128).
LINKAGE SECTION.
01 p-obj BINARY-LONG.
01 p-ok  BINARY-LONG.
PROCEDURE DIVISION USING p-obj p-ok.
    MOVE uo-cls(p-obj) TO cls
    MOVE CLS-ARRAYACCESS TO kt
    CALL "cls_isa" USING cls kt flag
    MOVE flag TO p-ok
    IF flag = 0
        MOVE SPACES TO msg
        STRING "Cannot use object of type " uc-name(cls)(1:uc-nlen(cls)) " as array\"
            DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "Error\" msg
    END-IF
    GOBACK.
END PROGRAM aa_check.

*> aa_method obj name argc arg1 arg2 out: call an ArrayAccess method
IDENTIFICATION DIVISION.
PROGRAM-ID. aa_method IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 five-n BINARY-LONG VALUE 5.
LOCAL-STORAGE SECTION.
01 mm   BINARY-LONG.
01 cls  BINARY-LONG.
01 nm   PIC X(48).
01 args.
   05 arg PIC X(16) OCCURS 16 TIMES.
LINKAGE SECTION.
01 p-obj  BINARY-LONG.
01 p-name PIC X(16).
01 p-argc BINARY-LONG.
01 p-a1   PIC X(16).
01 p-a2   PIC X(16).
01 p-out.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-obj p-name p-argc p-a1 p-a2 p-out.
    MOVE p-a1 TO arg(1)
    IF p-argc > 1 MOVE p-a2 TO arg(2) END-IF
    MOVE T-NULL TO o-t
    MOVE 0 TO o-h o-i
    IF g-halt NOT = 0 GOBACK END-IF
    MOVE p-name TO nm
    INSPECT nm REPLACING ALL "\" BY SPACE
    MOVE uo-cls(p-obj) TO cls
    CALL "cls_meth48" USING cls nm mm
    IF mm NOT = 0
        CALL "vm_callm" USING p-obj mm p-argc args five-n p-out
    END-IF
    GOBACK.
END PROGRAM aa_method.

*> aa_fetch obj key quiet out: quiet 0 offsetGet; 1 offsetExists then
*> offsetGet (??, empty); 2 offsetExists only (isset)
IDENTIFICATION DIVISION.
PROGRAM-ID. aa_fetch IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
LOCAL-STORAGE SECTION.
01 obj  BINARY-LONG.
01 ok   BINARY-LONG.
01 flag BINARY-LONG.
01 k    PIC X(16).
01 r    PIC X(16).
LINKAGE SECTION.
01 p-obj   BINARY-LONG.
01 p-key   PIC X(16).
01 p-quiet BINARY-LONG.
01 p-out.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-obj p-key p-quiet p-out.
    MOVE p-obj TO obj
    MOVE p-key TO k
    CALL "aa_check" USING obj ok
    IF ok = 0 GOBACK END-IF
    IF p-quiet NOT = 0
        CALL "aa_method" USING obj "offsetexists\" one-n k k r
        CALL "val_bool" USING r flag
        IF flag = 0 OR g-halt NOT = 0
            MOVE T-NULL TO o-t
            MOVE 0 TO o-h o-i
            GOBACK
        END-IF
        IF p-quiet = 2
            MOVE T-TRUE TO o-t
            MOVE 0 TO o-h o-i
            GOBACK
        END-IF
    END-IF
    CALL "aa_method" USING obj "offsetget\" one-n k k p-out
    GOBACK.
END PROGRAM aa_fetch.

*> aa_assign obj key value: offsetSet; a T-APPEND key is null
IDENTIFICATION DIVISION.
PROGRAM-ID. aa_assign IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 two-n BINARY-LONG VALUE 2.
LOCAL-STORAGE SECTION.
01 obj BINARY-LONG.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
01 v PIC X(16).
01 r PIC X(16).
LINKAGE SECTION.
01 p-obj BINARY-LONG.
01 p-key PIC X(16).
01 p-val PIC X(16).
PROCEDURE DIVISION USING p-obj p-key p-val.
    MOVE p-obj TO obj
    MOVE p-key TO k
    MOVE p-val TO v
    IF k-t = T-APPEND
        MOVE T-NULL TO k-t
        MOVE 0 TO k-h k-i
    END-IF
    CALL "aa_method" USING obj "offsetset\" two-n k v r
    GOBACK.
END PROGRAM aa_assign.

*> aa_unset obj key
IDENTIFICATION DIVISION.
PROGRAM-ID. aa_unset IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 one-n BINARY-LONG VALUE 1.
LOCAL-STORAGE SECTION.
01 obj BINARY-LONG.
01 k   PIC X(16).
01 r   PIC X(16).
LINKAGE SECTION.
01 p-obj BINARY-LONG.
01 p-key PIC X(16).
PROCEDURE DIVISION USING p-obj p-key.
    MOVE p-obj TO obj
    MOVE p-key TO k
    CALL "aa_method" USING obj "offsetunset\" one-n k k r
    GOBACK.
END PROGRAM aa_unset.

*> aa_indirect obj key out: $obj[key][...] = ..., which works on what
*> offsetGet returns
IDENTIFICATION DIVISION.
PROGRAM-ID. aa_indirect IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 zero-n BINARY-LONG VALUE 0.
LOCAL-STORAGE SECTION.
01 obj BINARY-LONG.
01 cls BINARY-LONG.
01 msg PIC X(200).
LINKAGE SECTION.
01 p-obj BINARY-LONG.
01 p-key PIC X(16).
01 p-out.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-obj p-key p-out.
    MOVE p-obj TO obj
    CALL "aa_fetch" USING obj p-key zero-n p-out
    IF g-halt = 0 AND o-t NOT = T-UOBJ AND o-t NOT = T-REF
        MOVE uo-cls(obj) TO cls
        MOVE SPACES TO msg
        STRING "Indirect modification of overloaded element of "
            uc-name(cls)(1:uc-nlen(cls)) " has no effect\" DELIMITED BY SIZE INTO msg
        CALL "rt_message" USING "Notice\" msg g-line
    END-IF
    GOBACK.
END PROGRAM aa_indirect.
