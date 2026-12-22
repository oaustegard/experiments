>>SOURCE FORMAT IS FREE
*> cls_init: the built-in classes, with fixed numbers (copy/defs.cpy CLS-*):
*> 1 DateTime, 2 stdClass, 2 + i for exception i of exctab.cpy, then the
*> built-in interfaces, Closure and Generator. Methods with mm-fn < 0 are
*> native (vm_native); mm-fn = 0 is an abstract built-in method.
IDENTIFICATION DIVISION.
PROGRAM-ID. cls_init.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "exctab.cpy".
01 i      BINARY-LONG.
01 j      BINARY-LONG.
01 cno      BINARY-LONG.
01 kind   BINARY-LONG.
01 flags  BINARY-LONG.
01 name-v PIC X(48).
01 pname  PIC X(48).
01 iname  PIC X(48).
01 mname  PIC X(48).
01 lname  PIC X(48).
01 mfn    BINARY-LONG.
01 mfl    BINARY-LONG.
01 mm     BINARY-LONG.
01 pp     BINARY-LONG.
01 kc     BINARY-LONG.
01 l      BINARY-LONG.
01 n      BINARY-LONG.
01 kn     BINARY-LONG.
01 kl     BINARY-LONG.
01 zero-n BINARY-LONG VALUE 0.
01 pfl    BINARY-LONG.
01 pname-s PIC X(16).
01 empty-s PIC X VALUE SPACE.
01 ok     BINARY-LONG.
01 miss   BINARY-LONG.
01 order-v.
   05 filler PIC X(40) VALUE "3334353637383940414203010204050000000000".
01 lorder REDEFINES order-v.
   05 lo PIC 99 OCCURS 20 TIMES.
PROCEDURE DIVISION.
MAIN.
    IF g-nucls > 0 GOBACK END-IF
    COMPUTE g-kscr = g-htop
    ADD 64 TO g-htop
    PERFORM DECLARE-ALL
    PERFORM VARYING i FROM 1 BY 1 UNTIL lo(i) = 0
        MOVE lo(i) TO cno
        PERFORM LINK
    END-PERFORM
    PERFORM VARYING cno FROM 6 BY 1 UNTIL cno > 32
        IF uc-nlen(cno) > 0
            PERFORM LINK
        END-IF
    END-PERFORM
    MOVE CLS-CLOSURE TO cno
    PERFORM LINK
    MOVE CLS-GENERATOR TO cno
    PERFORM LINK
    GOBACK.

LINK.
    CALL "cls_link" USING cno ok miss.

DECLARE-ALL.
    MOVE CF-BUILTIN TO flags
    MOVE CK-CLASS TO kind
    MOVE "DateTime" TO name-v
    PERFORM NEW-CLASS
    MOVE "__construct" TO mname
    COMPUTE mfn = 0 - NM-DATECTOR
    MOVE MF-PUBLIC TO mfl
    PERFORM ADD-M
    MOVE "stdClass" TO name-v
    COMPUTE flags = CF-BUILTIN + CF-DYNPROP
    PERFORM NEW-CLASS
    MOVE CF-BUILTIN TO flags
    PERFORM VARYING j FROM 1 BY 1 UNTIL j > 30
        PERFORM EXC-CLASS
    END-PERFORM
    *> the interfaces
    MOVE CK-INTERFACE TO kind
    MOVE "Traversable" TO name-v PERFORM NEW-CLASS
    MOVE "Iterator" TO name-v PERFORM NEW-CLASS
    MOVE "Traversable" TO iname PERFORM ADD-I
    COMPUTE mfl = MF-PUBLIC + MF-ABSTRACT
    MOVE 0 TO mfn
    MOVE "current" TO mname PERFORM ADD-M
    MOVE "key" TO mname PERFORM ADD-M
    MOVE "next" TO mname PERFORM ADD-M
    MOVE "rewind" TO mname PERFORM ADD-M
    MOVE "valid" TO mname PERFORM ADD-M
    MOVE "IteratorAggregate" TO name-v PERFORM NEW-CLASS
    MOVE "Traversable" TO iname PERFORM ADD-I
    MOVE "getIterator" TO mname PERFORM ADD-M
    MOVE "ArrayAccess" TO name-v PERFORM NEW-CLASS
    MOVE "offsetExists" TO mname PERFORM ADD-M
    MOVE "offsetGet" TO mname PERFORM ADD-M
    MOVE "offsetSet" TO mname PERFORM ADD-M
    MOVE "offsetUnset" TO mname PERFORM ADD-M
    MOVE "Countable" TO name-v PERFORM NEW-CLASS
    MOVE "count" TO mname PERFORM ADD-M
    MOVE "Stringable" TO name-v PERFORM NEW-CLASS
    MOVE "__toString" TO mname PERFORM ADD-M
    MOVE "Serializable" TO name-v PERFORM NEW-CLASS
    MOVE "serialize" TO mname PERFORM ADD-M
    MOVE "unserialize" TO mname PERFORM ADD-M
    MOVE "JsonSerializable" TO name-v PERFORM NEW-CLASS
    MOVE "jsonSerialize" TO mname PERFORM ADD-M
    MOVE "UnitEnum" TO name-v PERFORM NEW-CLASS
    MOVE "cases" TO mname
    COMPUTE mfn = 0 - NM-CASES
    COMPUTE mfl = MF-PUBLIC + MF-STATIC
    PERFORM ADD-M
    MOVE "BackedEnum" TO name-v PERFORM NEW-CLASS
    MOVE "UnitEnum" TO iname PERFORM ADD-I
    COMPUTE mfn = 0 - NM-FROM
    MOVE "from" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-TRYFROM
    MOVE "tryFrom" TO mname PERFORM ADD-M
    *> Closure and Generator
    MOVE CK-CLASS TO kind
    COMPUTE flags = CF-BUILTIN + CF-FINAL
    MOVE "Closure" TO name-v PERFORM NEW-CLASS
    MOVE MF-PUBLIC TO mfl
    COMPUTE mfn = 0 - NM-BINDTO
    MOVE "bindTo" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-CALL
    MOVE "call" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-CLINVOKE
    MOVE "__invoke" TO mname PERFORM ADD-M
    COMPUTE mfl = MF-PUBLIC + MF-STATIC
    COMPUTE mfn = 0 - NM-BIND
    MOVE "bind" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-FROMCALLABLE
    MOVE "fromCallable" TO mname PERFORM ADD-M
    MOVE "Generator" TO name-v PERFORM NEW-CLASS
    MOVE "Iterator" TO iname PERFORM ADD-I
    MOVE MF-PUBLIC TO mfl
    COMPUTE mfn = 0 - NM-CURRENT
    MOVE "current" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-KEY
    MOVE "key" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-NEXT
    MOVE "next" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-SEND
    MOVE "send" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-VALID
    MOVE "valid" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-REWIND
    MOVE "rewind" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-GETRETURN
    MOVE "getReturn" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-THROW
    MOVE "throw" TO mname PERFORM ADD-M.

*> exception class number j of exctab.cpy is class CLS-EXC0 + j
EXC-CLASS.
    MOVE CK-CLASS TO kind
    MOVE SPACES TO name-v
    MOVE ex-proper(j) TO name-v
    IF j = 1
        MOVE CK-INTERFACE TO kind
    END-IF
    PERFORM NEW-CLASS
    IF name-v = SPACES EXIT PARAGRAPH END-IF
    EVALUATE j
        WHEN 1
            MOVE "Stringable" TO iname PERFORM ADD-I
            COMPUTE mfl = MF-PUBLIC + MF-ABSTRACT
            MOVE 0 TO mfn
            MOVE "getMessage" TO mname PERFORM ADD-M
            MOVE "getCode" TO mname PERFORM ADD-M
            MOVE "getFile" TO mname PERFORM ADD-M
            MOVE "getLine" TO mname PERFORM ADD-M
            MOVE "getTrace" TO mname PERFORM ADD-M
            MOVE "getPrevious" TO mname PERFORM ADD-M
            MOVE "getTraceAsString" TO mname PERFORM ADD-M
        WHEN 2 WHEN 3
            MOVE "Throwable" TO iname PERFORM ADD-I
            PERFORM EXC-MEMBERS
        WHEN OTHER
            MOVE ex-parent(j) TO n
            MOVE ex-proper(n) TO pname
            PERFORM SET-PARENT
    END-EVALUATE
    IF j = 4
        MOVE "severity" TO pname-s
        MOVE MF-PROTECTED TO pfl
        PERFORM ADD-P
        MOVE T-INT TO pp-t(pp)
        MOVE 1 TO pp-vi(pp)
        COMPUTE mfn = 0 - NM-SEVERITY
        COMPUTE mfl = MF-PUBLIC + MF-FINAL
        MOVE "getSeverity" TO mname PERFORM ADD-M
        COMPUTE mfn = 0 - NM-EXCCTOR
        MOVE MF-PUBLIC TO mfl
        MOVE "__construct" TO mname PERFORM ADD-M
    END-IF.

EXC-MEMBERS.
    MOVE MF-PROTECTED TO pfl
    MOVE "message" TO pname-s PERFORM ADD-P PERFORM EMPTY-DEFAULT
    MOVE MF-PRIVATE TO pfl
    MOVE "string" TO pname-s PERFORM ADD-P PERFORM EMPTY-DEFAULT
    MOVE MF-PROTECTED TO pfl
    MOVE "code" TO pname-s PERFORM ADD-P
    MOVE T-INT TO pp-t(pp)
    MOVE "file" TO pname-s PERFORM ADD-P PERFORM EMPTY-DEFAULT
    MOVE "line" TO pname-s PERFORM ADD-P
    MOVE T-INT TO pp-t(pp)
    MOVE MF-PRIVATE TO pfl
    MOVE "trace" TO pname-s PERFORM ADD-P
    CALL "arr_new_cell" USING pp-val(pp)
    MOVE "previous" TO pname-s PERFORM ADD-P
    COMPUTE mfl = MF-PUBLIC
    COMPUTE mfn = 0 - NM-EXCCTOR
    MOVE "__construct" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-EXCSTRING
    MOVE "__toString" TO mname PERFORM ADD-M
    COMPUTE mfl = MF-PUBLIC + MF-FINAL
    COMPUTE mfn = 0 - NM-GETMESSAGE
    MOVE "getMessage" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-GETCODE
    MOVE "getCode" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-GETFILE
    MOVE "getFile" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-GETLINE
    MOVE "getLine" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-GETPREVIOUS
    MOVE "getPrevious" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-GETTRACE
    MOVE "getTrace" TO mname PERFORM ADD-M
    COMPUTE mfn = 0 - NM-GETTRACESTR
    MOVE "getTraceAsString" TO mname PERFORM ADD-M.

EMPTY-DEFAULT.
    CALL "const_str" USING empty-s zero-n kc
    MOVE g-const(kc) TO pp-val(pp).

*> the record of class name-v (spaces: an unused number)
NEW-CLASS.
    ADD 1 TO g-nucls
    MOVE g-nucls TO cno
    INITIALIZE g-uc(cno)
    MOVE name-v TO uc-name(cno)
    MOVE FUNCTION LOWER-CASE(name-v) TO uc-lname(cno)
    MOVE 0 TO l
    INSPECT name-v TALLYING l FOR CHARACTERS BEFORE INITIAL SPACE
    MOVE l TO uc-nlen(cno)
    MOVE kind TO uc-kind(cno)
    MOVE flags TO uc-flags(cno).

SET-PARENT.
    MOVE 0 TO l
    INSPECT pname TALLYING l FOR CHARACTERS BEFORE INITIAL SPACE
    CALL "const_str" USING pname l kc
    MOVE kc TO uc-pname(cno).

*> add interface iname to class c
ADD-I.
    MOVE 0 TO l
    INSPECT iname TALLYING l FOR CHARACTERS BEFORE INITIAL SPACE
    CALL "const_str" USING iname l kc
    ADD 1 TO g-nnode
    MOVE N-ITEM TO n-kind(g-nnode)
    MOVE 0 TO n-a(g-nnode) n-b(g-nnode) n-c(g-nnode) n-d(g-nnode) n-line(g-nnode)
    MOVE kc TO n-v(g-nnode)
    MOVE uc-ilist(cno) TO n-next(g-nnode)
    MOVE g-nnode TO uc-ilist(cno).

ADD-M.
    MOVE FUNCTION LOWER-CASE(mname) TO lname
    CALL "cls_add_method" USING cno mname lname mfn mfl mm.

ADD-P.
    MOVE 0 TO l
    INSPECT pname-s TALLYING l FOR CHARACTERS BEFORE INITIAL SPACE
    CALL "const_str" USING pname-s l kc
    MOVE kn-h(kc) TO kn
    CALL "cls_add_prop" USING cno pfl kn l zero-n zero-n pp.
END PROGRAM cls_init.
