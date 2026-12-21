*> All shared state of the interpreter. Every program that needs state copies
*> this into WORKING-STORAGE. EXTERNAL storage starts zero-filled and is
*> initialised once by phpcob (main.cob).

*> ---- scalars -----------------------------------------------------------
01 g-rt EXTERNAL.
   05 g-srclen    BINARY-LONG.
   05 g-htop      BINARY-LONG.    *> next free byte in string heap (1-based)
   05 g-ntok      BINARY-LONG.
   05 g-pos       BINARY-LONG.    *> parser cursor (token index)
   05 g-nnode     BINARY-LONG.
   05 g-ncode     BINARY-LONG.
   05 g-nconst    BINARY-LONG.
   05 g-nfunc     BINARY-LONG.
   05 g-nvn       BINARY-LONG.
   05 g-sp        BINARY-LONG.    *> top of value stack
   05 g-fp        BINARY-LONG.    *> current frame
   05 g-ncl       BINARY-LONG.    *> pending-call depth
   05 g-narr      BINARY-LONG.
   05 g-nent      BINARY-LONG.    *> next free array entry
   05 g-nbox      BINARY-LONG.
   05 g-nclos     BINARY-LONG.
   05 g-nstat     BINARY-LONG.
   05 g-pc        BINARY-LONG.
   05 g-halt      BINARY-LONG.
   05 g-exit      BINARY-LONG.
   05 g-silence   BINARY-LONG.
   05 g-oblvl     BINARY-LONG.
   05 g-obtop     BINARY-LONG.
   05 g-line      BINARY-LONG.    *> line of the instruction being run
   05 g-constarr  BINARY-LONG.    *> array handle of user constants
   05 g-compfn    BINARY-LONG.    *> function being compiled
   05 g-nq        BINARY-LONG.    *> queued functions to compile
   05 g-globarr   BINARY-LONG.
   05 g-lineref   BINARY-LONG.
   05 g-nexc      BINARY-LONG.    *> exception objects created
   05 g-nhnd      BINARY-LONG.    *> open try blocks
   05 g-vmdepth   BINARY-LONG.    *> nested vm_run (builtin callbacks)
   05 g-excobj    BINARY-LONG.    *> the object being thrown
01 g-filepath  PIC X(1024) EXTERNAL.
01 g-filelen   BINARY-LONG EXTERNAL.

*> ---- source and string heap --------------------------------------------
01 g-src       PIC X(4194304)   EXTERNAL.
01 g-heap      PIC X(201326592) EXTERNAL.   *> 192 MB

*> ---- tokens ---------------------------------------------------------------
01 g-toks EXTERNAL.
   05 g-tok OCCURS 300000 TIMES.
      10 tk-type BINARY-LONG.
      10 tk-off  BINARY-LONG.     *> text in g-heap
      10 tk-len  BINARY-LONG.
      10 tk-line BINARY-LONG.

*> ---- AST ----------------------------------------------------------------
01 g-nodes EXTERNAL.
   05 g-node OCCURS 300000 TIMES.
      10 n-kind BINARY-LONG.
      10 n-a    BINARY-LONG.
      10 n-b    BINARY-LONG.
      10 n-c    BINARY-LONG.
      10 n-d    BINARY-LONG.
      10 n-next BINARY-LONG.      *> next sibling in a list
      10 n-line BINARY-LONG.
      10 n-v    BINARY-LONG.      *> operator / flags / constant index

*> ---- bytecode -----------------------------------------------------------
01 g-codes EXTERNAL.
   05 g-code OCCURS 500000 TIMES.
      10 c-op   BINARY-LONG.
      10 c-a    BINARY-LONG.
      10 c-b    BINARY-LONG.
      10 c-line BINARY-LONG.

*> ---- constant pool: value cells ----------------------------------------
01 g-consts EXTERNAL.
   05 g-const OCCURS 100000 TIMES.
      10 kn-t BINARY-LONG.
      10 kn-h BINARY-LONG.
      10 kn-i BINARY-DOUBLE SIGNED.

*> ---- value stack ---------------------------------------------------------
01 g-stack EXTERNAL.
   05 g-stk OCCURS 1000000 TIMES.
      10 sk-t BINARY-LONG.
      10 sk-h BINARY-LONG.
      10 sk-i BINARY-DOUBLE SIGNED.

*> ---- references (boxes) -------------------------------------------------
01 g-boxes EXTERNAL.
   05 g-box OCCURS 1000000 TIMES.
      10 bx-t BINARY-LONG.
      10 bx-h BINARY-LONG.
      10 bx-i BINARY-DOUBLE SIGNED.

*> ---- arrays: ordered hash maps -----------------------------------------
01 g-arrays EXTERNAL.
   05 g-arr OCCURS 500000 TIMES.
      10 a-n     BINARY-LONG.     *> live elements
      10 a-used  BINARY-LONG.     *> entry slots used, incl. deleted
      10 a-cap   BINARY-LONG.     *> slots in block (power of 2)
      10 a-base  BINARY-LONG.     *> first slot in g-ent / g-bkt
      10 a-next  BINARY-DOUBLE SIGNED.  *> next free integer key
      10 a-pos   BINARY-LONG.     *> internal pointer (current/next)
      10 a-flags BINARY-LONG.     *> 1 shared (copy before write), 2 packed
01 g-entries EXTERNAL.
   05 g-ent OCCURS 3000000 TIMES.
      10 e-kt   BINARY-LONG.      *> 0 deleted, 1 int key, 2 string key
      10 e-kh   BINARY-LONG.      *> string key offset
      10 e-ki   BINARY-DOUBLE SIGNED.  *> int key, or string key length
      10 e-next BINARY-LONG.      *> hash chain (slot index, 0 end)
      10 e-pad  BINARY-LONG.
      10 e-val.
         15 e-t BINARY-LONG.
         15 e-h BINARY-LONG.
         15 e-i BINARY-DOUBLE SIGNED.
01 g-buckets EXTERNAL.
   05 g-bkt BINARY-LONG OCCURS 3000000 TIMES.

*> ---- functions -----------------------------------------------------------
01 g-funcs EXTERNAL.
   05 g-func OCCURS 3000 TIMES.
      10 fn-name    PIC X(64).    *> lower case
      10 fn-orig    PIC X(64).
      10 fn-node    BINARY-LONG.
      10 fn-entry   BINARY-LONG.
      10 fn-nparams BINARY-LONG.
      10 fn-nreq    BINARY-LONG.
      10 fn-nlocals BINARY-LONG.
      10 fn-refmask BINARY-LONG.
      10 fn-variad  BINARY-LONG.
      10 fn-vars    BINARY-LONG.  *> first index in g-vn
      10 fn-retref  BINARY-LONG.
      10 fn-line    BINARY-LONG.
      10 fn-flags   BINARY-LONG.  *> 1 declared, 2 closure, 4 arrow
01 g-varnames EXTERNAL.
   05 g-vn OCCURS 100000 TIMES.
      10 vn-off BINARY-LONG.
      10 vn-len BINARY-LONG.

*> ---- call frames and pending calls --------------------------------------
01 g-frames EXTERNAL.
   05 g-frame OCCURS 20000 TIMES.
      10 fr-func  BINARY-LONG.
      10 fr-retpc BINARY-LONG.
      10 fr-base  BINARY-LONG.    *> stack index of local 1
      10 fr-argc  BINARY-LONG.
      10 fr-extra BINARY-LONG.    *> array of args beyond declared params
      10 fr-dyn   BINARY-LONG.    *> array of dynamic variables
      10 fr-line  BINARY-LONG.    *> line of the call
      10 fr-flags BINARY-LONG.    *> 1 = entered from a builtin callback
      10 fr-closure BINARY-LONG.
01 g-calls EXTERNAL.
   05 g-call OCCURS 5000 TIMES.
      10 cl-kind    BINARY-LONG.  *> 1 user function, 2 builtin
      10 cl-func    BINARY-LONG.
      10 cl-base    BINARY-LONG.  *> stack index of first argument
      10 cl-refmask BINARY-LONG.
      10 cl-closure BINARY-LONG.
      10 cl-name    PIC X(64).

*> ---- closures and static variables --------------------------------------
01 g-closures EXTERNAL.
   05 g-clos OCCURS 100000 TIMES.
      10 co-func  BINARY-LONG.
      10 co-bound BINARY-LONG.    *> array of use() variables
01 g-statics EXTERNAL.
   05 g-stat BINARY-LONG OCCURS 20000 TIMES.   *> box index, 0 = not initialised

*> ---- output buffering ----------------------------------------------------
01 g-ob        PIC X(33554432) EXTERNAL.
01 g-obstart EXTERNAL.
   05 g-obs BINARY-LONG OCCURS 64 TIMES.

*> ---- exceptions ---------------------------------------------------------
01 g-excs EXTERNAL.
   05 g-exc OCCURS 20000 TIMES.
      10 x-class BINARY-LONG.         *> number in exctab.cpy
      10 x-line  BINARY-LONG.
      10 x-code  BINARY-DOUBLE SIGNED.
      10 x-msg.
         15 xm-t BINARY-LONG.
         15 xm-h BINARY-LONG.
         15 xm-i BINARY-DOUBLE SIGNED.
      10 x-prev  BINARY-LONG.
01 g-handlers EXTERNAL.
   05 g-hnd OCCURS 10000 TIMES.
      10 hn-target  BINARY-LONG.     *> code to jump to
      10 hn-fp      BINARY-LONG.
      10 hn-sp      BINARY-LONG.
      10 hn-ncl     BINARY-LONG.
      10 hn-depth   BINARY-LONG.
      10 hn-silence BINARY-LONG.
