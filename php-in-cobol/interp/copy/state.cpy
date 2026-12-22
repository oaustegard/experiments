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
   05 g-retbox   BINARY-LONG.    *> box of the last by-reference return (0 none)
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
   05 g-exh-t     BINARY-LONG.    *> set_exception_handler callable (type)
   05 g-exh-h     BINARY-LONG.    *> (handle)
   05 g-exh-i     BINARY-DOUBLE SIGNED. *> (int)
   05 g-exh-set   BINARY-LONG.    *> 1 when a handler is installed
   05 g-evalp    BINARY-LONG.    *> 1 while eval lexes and parses its code
   05 g-evalc    BINARY-LONG.    *> 1 while eval compiles into the running function
   05 g-brerr-tok BINARY-LONG.   *> token index of the first bracket error (0 none)
01 g-filepath  PIC X(1024) EXTERNAL.
01 g-filelen   BINARY-LONG EXTERNAL.
01 g-brmsg     PIC X(128) EXTERNAL.  *> that bracket error's message (ends with a backslash)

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
      10 fn-rstr    BINARY-LONG.  *> 1 when the return type is exactly "string"
      10 fn-rtyp    BINARY-LONG.  *> 1 declared non-void return type, 2 if it allows null
01 g-varnames EXTERNAL.
   05 g-vn OCCURS 100000 TIMES.
      10 vn-off BINARY-LONG.
      10 vn-len BINARY-LONG.
      10 vn-tc  BINARY-LONG.   *> parameter's class type (const index), 0 if none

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
      10 fr-nl   BINARY-LONG.    *> local slots allocated (real frames)
01 g-calls EXTERNAL.
   05 g-call OCCURS 5000 TIMES.
      10 cl-kind    BINARY-LONG.  *> 1 user function, 2 builtin
      10 cl-func    BINARY-LONG.
      10 cl-base    BINARY-LONG.  *> stack index of first argument
      10 cl-refmask BINARY-LONG.
      10 cl-closure BINARY-LONG.
      10 cl-name    PIC X(64).
      10 cl-fp      BINARY-LONG.  *> g-fp when the call was made
      10 cl-line    BINARY-LONG.  *> line of the call
      10 cl-argc    BINARY-LONG.  *> argument count (builtins, for traces)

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
*> user error handler (set_error_handler): the callable value, and flags
01 g-errh EXTERNAL.
   05 g-errh-t    BINARY-LONG.
   05 g-errh-h    BINARY-LONG.
   05 g-errh-i    BINARY-DOUBLE SIGNED.
01 g-errh-st EXTERNAL.
   05 g-errh-on   BINARY-LONG.    *> 1 when a handler is set
   05 g-errh-busy BINARY-LONG.    *> 1 while the handler runs

*> ---- reference holders (var_dump "&"): scan marks, see src/refs.cob ---------
01 g-marks EXTERNAL.
   05 mk-base  BINARY-LONG.       *> stack index of the first var_dump argument
   05 mk-ready BINARY-LONG.       *> 1 when the holder counts are current
   05 mk-gen   BINARY-LONG.       *> scan generation (marks below match it)
   05 mk-arr   BINARY-LONG OCCURS 500000 TIMES.   *> generation an array was walked
   05 mk-clos  BINARY-LONG OCCURS 100000 TIMES.   *> generation a closure was walked
   05 mk-bgen  BINARY-LONG OCCURS 1000000 TIMES.  *> generation a box count is for
   05 mk-cnt   BINARY-LONG OCCURS 1000000 TIMES.  *> holders of the box this scan

*> ---- user classes and objects (objs.cob) ----------------------------------
01 g-ucls EXTERNAL.
   05 g-nucls BINARY-LONG.        *> classes registered (1-based)
   05 g-uc OCCURS 500 TIMES.
      10 uc-lname PIC X(48).      *> lower case name, for lookup
      10 uc-name  PIC X(48).      *> name as declared
      10 uc-nlen  BINARY-LONG.
      10 uc-kind  BINARY-LONG.    *> CK-*
      10 uc-decl  BINARY-LONG.    *> 1 once the class statement has run (objects.cob)
      10 uc-sp    BINARY-LONG.    *> array handle: static property name -> value
      10 uc-pfirst BINARY-LONG.   *> CK-PLAIN: first declared property (g-dprop)
      10 uc-pnum  BINARY-LONG.    *> CK-PLAIN: number of declared properties
01 g-uobjs EXTERNAL.
   05 g-nuobj BINARY-LONG.        *> objects created (never freed)
   05 g-uo OCCURS 300000 TIMES.
      10 uo-cls BINARY-LONG.      *> class index in g-uc
      10 uo-ts  BINARY-DOUBLE SIGNED. *> payload: DateTime timestamp
      10 uo-props BINARY-LONG.    *> array handle: property name -> value (0 until first set)

*> ---- declared properties of user classes (props.cob) ----------------------
01 g-dprops EXTERNAL.
   05 g-ndprop BINARY-LONG.       *> declarations made (1-based)
   05 g-dprop OCCURS 5000 TIMES.
      10 dp-cls BINARY-LONG.      *> class index in g-uc
      10 dp-h   BINARY-LONG.      *> name: heap offset
      10 dp-l   BINARY-LONG.      *> name: length
      10 dp-vis BINARY-LONG.      *> 1 public, 2 protected, 3 private
      10 dp-t   BINARY-LONG.      *> default value cell
      10 dp-vh  BINARY-LONG.
      10 dp-vi  BINARY-DOUBLE SIGNED.

*> ---- anonymous classes: ps_expr hands `new class {...}` to ps_stmt -----------
01 g-anonc EXTERNAL.
   05 g-anon-on BINARY-LONG.      *> 1 while the next ps_stmt call parses a class body

*> ---- methods of user classes (methods.cob): class index, lower-case name, function
01 g-methods EXTERNAL.
   05 g-nmeth BINARY-LONG.        *> methods registered (1-based)
   05 g-mt OCCURS 2000 TIMES.
      10 mt-cls  BINARY-LONG.     *> class index in g-uc
      10 mt-name PIC X(48).       *> lower case method name
      10 mt-fn   BINARY-LONG.     *> function index in g-func (fn-flags 8)

*> ---- default time zone (date_default_timezone_set) -------------------------
01 g-tzone EXTERNAL.
   05 g-tz-len BINARY-LONG.       *> 0 = not set (UTC)
   05 g-tz     PIC X(64).

*> ---- ini precision (ini_set('precision')): the digits of a float echoed or
*> converted to a string; -1 is the shortest round trip. main.cob sets 14.
01 g-prec BINARY-LONG EXTERNAL.

*> ---- __HALT_COMPILER (lex.cob): the script's data after it ------------------
01 g-hc EXTERNAL.
   05 g-hc-set BINARY-LONG.       *> 1 when __HALT_COMPILER(); was lexed
   05 g-hc-off BINARY-LONG.       *> byte offset just after its semicolon

*> ---- file streams (src/builtins/f*.cob): whole files read into the heap -----
01 g-streams EXTERNAL.
   05 g-nstm BINARY-LONG.         *> streams opened (ids are 1-based)
   05 g-stm OCCURS 256 TIMES.
      10 sm-h    BINARY-LONG.     *> heap offset of the contents
      10 sm-len  BINARY-LONG.     *> bytes in the file
      10 sm-pos  BINARY-LONG.     *> read position, 0-based
      10 sm-open BINARY-LONG.     *> 1 while open
      10 sm-eof  BINARY-LONG.     *> 1 once a read asked for more than was left
      10 sm-dir  BINARY-LONG.     *> 1 for a directory handle (opendir): no contents
      10 sm-write BINARY-LONG.    *> 1 for a write stream (fopen w/a): writes append to the file
      10 sm-ph    BINARY-LONG.     *> write stream: heap offset of the file path
      10 sm-plen  BINARY-LONG.     *> write stream: length of the file path
