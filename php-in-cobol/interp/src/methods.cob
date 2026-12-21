>>SOURCE FORMAT IS FREE
*> Methods of user classes. The parser registers each method (meth_add) with
*> its class index, lower-case name and function index (g-func, fn-flags 8).
*> Calls find it with meth_find; there is no inheritance yet.
IDENTIFICATION DIVISION.
PROGRAM-ID. meth_find.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i BINARY-LONG.
LINKAGE SECTION.
01 p-cls  BINARY-LONG.
01 p-name PIC X(48).
01 p-fx   BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-name p-fx.
    MOVE 0 TO p-fx
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > g-nmeth
        IF mt-cls(i) = p-cls AND mt-name(i) = p-name
            MOVE mt-fn(i) TO p-fx
            GOBACK
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM meth_find.

*> meth_add cls name fx ok: register a method; ok 0 when the name is taken in
*> that class or the table is full
IDENTIFICATION DIVISION.
PROGRAM-ID. meth_add.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 found BINARY-LONG.
LINKAGE SECTION.
01 p-cls  BINARY-LONG.
01 p-name PIC X(48).
01 p-fx   BINARY-LONG.
01 p-ok   BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-name p-fx p-ok.
    MOVE 0 TO p-ok
    CALL "meth_find" USING p-cls p-name found
    IF found NOT = 0 GOBACK END-IF
    IF g-nmeth >= 2000 GOBACK END-IF
    ADD 1 TO g-nmeth
    MOVE p-cls TO mt-cls(g-nmeth)
    MOVE p-name TO mt-name(g-nmeth)
    MOVE p-fx TO mt-fn(g-nmeth)
    MOVE 1 TO p-ok
    GOBACK.
END PROGRAM meth_add.

*> obj_tostring a o: the string of an object of a user class, through its
*> __toString method, run as a nested call as vm_call runs a callback. The
*> object is pushed as $this, the method's first parameter (as vm_method does).
*> A class without __toString is an Error.
IDENTIFICATION DIVISION.
PROGRAM-ID. obj_tostring IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
01 cn    PIC X(48).
01 cnl   BINARY-LONG.
LOCAL-STORAGE SECTION.
01 obj   BINARY-LONG.
01 cls   BINARY-LONG.
01 fx    BINARY-LONG.
01 n     BINARY-LONG.
01 l     BINARY-LONG.
01 save-line BINARY-LONG.
01 nm    PIC X(48).
01 msg   PIC X(160).
01 res.
   05 res-t BINARY-LONG.
   05 res-h BINARY-LONG.
   05 res-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 a.
   05 a-t BINARY-LONG.
   05 a-h BINARY-LONG.
   05 a-i BINARY-DOUBLE SIGNED.
01 o.
   05 o-t BINARY-LONG.
   05 o-h BINARY-LONG.
   05 o-i BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING a o.
    MOVE a-h TO obj
    MOVE uo-cls(obj) TO cls
    MOVE "__tostring" TO nm
    CALL "meth_find" USING cls nm fx
    IF fx = 0
        CALL "obj_class_name" USING obj cn cnl
        MOVE SPACES TO msg
        STRING "Object of class " DELIMITED BY SIZE
            cn(1:cnl) DELIMITED BY SIZE
            " could not be converted to string\" DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "Error\" msg
        MOVE 0 TO l
        CALL "str_make" USING msg l o
        GOBACK
    END-IF
    IF fn-nreq(fx) > 1 OR fn-refmask(fx) NOT = 0
        CALL "unsupported" USING "__toString with parameters, or by reference\"
        GOBACK
    END-IF
    IF g-ncl >= 4999
        CALL "rt_fatal_msg" USING "Call stack too deep\"
        GOBACK
    END-IF
    MOVE g-line TO save-line
    ADD 1 TO g-sp
    MOVE a TO g-stk(g-sp)
    ADD 1 TO g-ncl
    MOVE g-ncl TO n
    MOVE g-sp TO cl-base(n)
    MOVE 1 TO cl-kind(n)
    MOVE fx TO cl-func(n)
    MOVE 0 TO cl-closure(n) cl-refmask(n) cl-argc(n)
    MOVE g-fp TO cl-fp(n)
    MOVE g-line TO cl-line(n)
    MOVE nm TO cl-name(n)
    CALL "vm_invoke" USING one-n
    IF g-halt = 0
        ADD 1 TO g-vmdepth
        CALL "vm_run"
        SUBTRACT 1 FROM g-vmdepth
    END-IF
    IF g-halt = 0
        MOVE g-stk(g-sp) TO res
        SUBTRACT 1 FROM g-sp
        CALL "val_str" USING res o
    ELSE
        MOVE 0 TO l
        CALL "str_make" USING msg l o
    END-IF
    MOVE save-line TO g-line
    GOBACK.
END PROGRAM obj_tostring.
