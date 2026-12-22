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
   05 g-deprsil   BINARY-LONG.    *> 1 when error_reporting clears E_DEPRECATED (8192)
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
   05 g-yielded   BINARY-LONG.   *> parser: the body being parsed has a yield
   05 g-curcls    BINARY-LONG.   *> parser: class whose body is being parsed
   05 g-nsname    PIC X(120).    *> parser: current namespace name (as written)
   05 g-nsnlen    BINARY-LONG.   *> parser: its length, 0 for the global namespace
   05 g-kscr      BINARY-LONG.   *> 64 bytes of heap for lookup keys (cls_init)
   05 g-rthis     BINARY-LONG.   *> set by vm_resolve: $this,
   05 g-rscope    BINARY-LONG.   *> class scope,
   05 g-rstatic   BINARY-LONG.   *> static:: class,
   05 g-rmgh      BINARY-LONG.   *> and the forwarded name of a __call
   05 g-rmgl      BINARY-LONG.   *> (-1 none)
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
      10 tk-fq   BINARY-LONG.    *> name written with a namespace qualifier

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
      10 n-ns   BINARY-LONG.      *> 1 on an N-PROP/N-METHOD made by ?->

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
      10 fn-rtoff  BINARY-LONG.  *> return type int, float or bool: its name in g-heap
      10 fn-rtlen  BINARY-LONG.  *> (0 when the return type is not one of these)
      10 fn-cls     BINARY-LONG.  *> class it is written in (0 none)
      10 fn-this    BINARY-LONG.  *> local slot of $this (0 not used)
      10 fn-static  BINARY-LONG.  *> 1 for a static closure
      10 fn-gen     BINARY-LONG.  *> 1 when the body contains yield
      10 fn-rgbad  BINARY-LONG.  *> 1 when the return type is not a supertype of Generator
      10 fn-rgoff  BINARY-LONG.  *> that return type's source text in g-heap
      10 fn-rglen  BINARY-LONG.
      10 fn-rtxo   BINARY-LONG.  *> declared return type text in g-heap (any type)
      10 fn-rtxl   BINARY-LONG.  *> (0 when there is no return type)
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
      10 fr-this BINARY-LONG.    *> $this: index in g-uo (0 none)
      10 fr-class BINARY-LONG.   *> class scope (self), 0 outside a class
      10 fr-static BINARY-LONG.  *> late static binding class (static)
      10 fr-gen  BINARY-LONG.    *> generator running in this frame (0 none)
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
      10 cl-this    BINARY-LONG.  *> $this of the frame to be made
      10 cl-scope   BINARY-LONG.  *> its class scope
      10 cl-static  BINARY-LONG.  *> its static:: class
      10 cl-mgh     BINARY-LONG.  *> __call forwarding: called name (heap)
      10 cl-mgl     BINARY-LONG.  *> its length, -1 when not forwarding

*> ---- named arguments ------------------------------------------------------
*> A call with named arguments: DOCALL a = argument count, b = ng-base. Entry
*> ng-base + j - 1 is the name constant of argument j (0: positional). The
*> bytecode's name table is filled at compile time; g-nmsite hands ng-base
*> from DOCALL to vm_invoke, which binds the names (vm_bind_named).
01 g-named EXTERNAL.
   05 g-nmn      BINARY-LONG.    *> entries used
   05 ng-ent     BINARY-LONG OCCURS 100000 TIMES.
*> g-spn: for each value stack slot filled by a spread (vm_send_spread) whose
*> key was a string, the constant of that key (0 none). vm_invoke turns them
*> into the call's named-argument site, and clears them.
01 g-spn EXTERNAL.
   05 spn-ent BINARY-LONG OCCURS 1000000 TIMES.
01 g-nmsite EXTERNAL BINARY-LONG.
01 g-nmarr  EXTERNAL BINARY-LONG.  *> the variadic array vm_bind_named built (0 none)

*> ---- closures and static variables --------------------------------------
01 g-closures EXTERNAL.
   05 g-clos OCCURS 100000 TIMES.
      10 co-func  BINARY-LONG.
      10 co-bound BINARY-LONG.    *> array of use() variables
      10 co-this  BINARY-LONG.    *> bound object (g-uo), 0 none
      10 co-scope BINARY-LONG.    *> class scope
      10 co-stat BINARY-LONG.   *> static:: class
01 g-statics EXTERNAL.
   05 g-nstc BINARY-LONG.                       *> entries used in g-stc
   05 g-stc OCCURS 200000 TIMES.                *> one static variable per (class scope, declaration)
      10 stc-cls BINARY-LONG.                   *> class scope (fr-class), 0 outside a class
      10 stc-n   BINARY-LONG.                   *> static declaration number (g-nstat)
      10 stc-box BINARY-LONG.                   *> box index, 0 = not initialised

*> ---- output buffering ----------------------------------------------------
01 g-ob        PIC X(33554432) EXTERNAL.
01 g-obstart EXTERNAL.
   05 g-obs BINARY-LONG OCCURS 64 TIMES.

*> ---- try handlers (exception objects are ordinary objects, see g-uo) ------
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
*> previous handlers for restore_error_handler: a stack of (type, h, i, on)
01 g-errh-stk EXTERNAL.
   05 g-errh-sp   BINARY-LONG.
   05 g-errh-ent OCCURS 64 TIMES.
      10 g-errh-et BINARY-LONG.
      10 g-errh-eh BINARY-LONG.
      10 g-errh-ei BINARY-DOUBLE SIGNED.
      10 g-errh-eo BINARY-LONG.
*> previous exception handlers for restore_exception_handler: (type, h, i, set)
01 g-exhs-stk EXTERNAL.
   05 g-exhs-sp   BINARY-LONG.
   05 g-exhs-ent OCCURS 64 TIMES.
      10 g-exhs-et BINARY-LONG.
      10 g-exhs-eh BINARY-LONG.
      10 g-exhs-ei BINARY-DOUBLE SIGNED.
      10 g-exhs-eo BINARY-LONG.

*> ---- reference holders (var_dump "&"): scan marks, see src/refs.cob ---------
01 g-marks EXTERNAL.
   05 mk-base  BINARY-LONG.       *> stack index of the first var_dump argument
   05 mk-ready BINARY-LONG.       *> 1 when the holder counts are current
   05 mk-gen   BINARY-LONG.       *> scan generation (marks below match it)
   05 mk-arr   BINARY-LONG OCCURS 500000 TIMES.   *> generation an array was walked
   05 mk-clos  BINARY-LONG OCCURS 100000 TIMES.   *> generation a closure was walked
   05 mk-bgen  BINARY-LONG OCCURS 1000000 TIMES.  *> generation a box count is for
   05 mk-cnt   BINARY-LONG OCCURS 1000000 TIMES.  *> holders of the box this scan

*> ---- classes and objects (class.cob; see docs/CONTRACT.md) -----------------
01 g-ucls EXTERNAL.
   05 g-nucls BINARY-LONG.        *> class records (1-based)
   05 g-uc OCCURS 500 TIMES.
      10 uc-lname PIC X(48).      *> lower case name, for lookup
      10 uc-name  PIC X(48).      *> name as declared
      10 uc-nlen  BINARY-LONG.
      10 uc-kind  BINARY-LONG.    *> CK-*
      10 uc-flags BINARY-LONG.    *> CF-*
      10 uc-decl  BINARY-LONG.    *> 1 once linked: the name can be used
      10 uc-parent BINARY-LONG.   *> class index, 0 none
      10 uc-line  BINARY-LONG.
      *> what the class itself declares, as the parser found it
      10 uc-pname BINARY-LONG.    *> parent name (const index), 0 none
      10 uc-ilist BINARY-LONG.    *> implements / interface extends: N-ITEM chain
      10 uc-tlist BINARY-LONG.    *> use Trait: N-ITEM chain
      10 uc-alist BINARY-LONG.    *> use Trait { ... } rules: N-ITEM chain (n-v 1 insteadof, 2 as)
      10 uc-mfirst BINARY-LONG.   *> own members: lists in g-mm, g-pp, g-cc
      10 uc-mlast BINARY-LONG.
      10 uc-pfirst BINARY-LONG.
      10 uc-plast BINARY-LONG.
      10 uc-cfirst BINARY-LONG.
      10 uc-clast BINARY-LONG.
      *> the tables of the linked class, inherited members included (arrays)
      10 uc-meth  BINARY-LONG.    *> lower case name -> g-mm record
      10 uc-props BINARY-LONG.    *> property name -> g-pp record
      10 uc-layout BINARY-LONG.   *> object key (mangled name) -> g-pp record
      10 uc-consts BINARY-LONG.   *> constant name -> g-cc record
      10 uc-sp    BINARY-LONG.    *> static property name -> reference to its value
      10 uc-ifaces BINARY-LONG.   *> interface index -> true
      *> cached magic methods (g-mm records, 0 none)
      10 uc-ctor  BINARY-LONG.
      10 uc-get   BINARY-LONG.
      10 uc-set   BINARY-LONG.
      10 uc-isset BINARY-LONG.
      10 uc-unset BINARY-LONG.
      10 uc-call  BINARY-LONG.
      10 uc-scall BINARY-LONG.
      10 uc-tostr BINARY-LONG.
      10 uc-fname PIC X(120).    *> namespace-qualified name (for __CLASS__)
      10 uc-fnlen BINARY-LONG.   *> its length, 0 when no namespace
01 g-members EXTERNAL.
   05 g-nmm BINARY-LONG.
   05 g-mm OCCURS 4000 TIMES.    *> methods
      10 mm-fn    BINARY-LONG.    *> function; < 0 native (-NM-*); 0 abstract built-in
      10 mm-cls   BINARY-LONG.    *> declaring class (the scope it runs in)
      10 mm-flags BINARY-LONG.    *> MF-*
      10 mm-next  BINARY-LONG.
      10 mm-proto BINARY-LONG.    *> class that first declared it: protected access
      10 mm-name  PIC X(48).      *> as declared
      10 mm-lname PIC X(48).
   05 g-npp BINARY-LONG.
   05 g-pp OCCURS 6000 TIMES.    *> properties
      10 pp-cls   BINARY-LONG.
      10 pp-flags BINARY-LONG.    *> MF-* (visibility, static, readonly)
      10 pp-next  BINARY-LONG.
      10 pp-h     BINARY-LONG.    *> name in the heap
      10 pp-l     BINARY-LONG.
      10 pp-kh    BINARY-LONG.    *> object key: name, "\0*\0name" or "\0Class\0name"
      10 pp-kl    BINARY-LONG.
      10 pp-th    BINARY-LONG.    *> declared type text (heap), pp-tl = 0 none
      10 pp-tl    BINARY-LONG.
      10 pp-pad   BINARY-LONG.
      10 pp-val.                  *> default: a value cell, maybe T-THUNK
         15 pp-t  BINARY-LONG.
         15 pp-vh BINARY-LONG.
         15 pp-vi BINARY-DOUBLE SIGNED.
   05 g-ncc BINARY-LONG.
   05 g-cc OCCURS 5000 TIMES.    *> class constants and enum cases
      10 cc-cls   BINARY-LONG.
      10 cc-flags BINARY-LONG.    *> MF-*, MF-CASE for an enum case
      10 cc-next  BINARY-LONG.
      10 cc-h     BINARY-LONG.
      10 cc-l     BINARY-LONG.
      10 cc-state BINARY-LONG.    *> 1 while its expression is being evaluated
      10 cc-th    BINARY-LONG.    *> declared type (string in g-heap), 0 when none
      10 cc-tl    BINARY-LONG.
      10 cc-val.
         15 cc-t  BINARY-LONG.
         15 cc-vh BINARY-LONG.
         15 cc-vi BINARY-DOUBLE SIGNED.
01 g-uobjs EXTERNAL.
   05 g-nuobj BINARY-LONG.        *> objects created (never freed)
   05 g-uo OCCURS 300000 TIMES.
      10 uo-cls BINARY-LONG.      *> class index in g-uc
      10 uo-ts  BINARY-DOUBLE SIGNED. *> payload: DateTime timestamp, generator record
      10 uo-props BINARY-LONG.    *> array handle: object key -> value (0 until first set)

*> magic methods running: a property they touch again is used directly
01 g-guards EXTERNAL.
   05 g-ngd BINARY-LONG.
   05 g-gd OCCURS 128 TIMES.
      10 gd-obj  BINARY-LONG.
      10 gd-kind BINARY-LONG.
      10 gd-h    BINARY-LONG.
      10 gd-l    BINARY-LONG.

*> anonymous classes: ps_expr hands `new class {...}` to ps_stmt
01 g-anonc EXTERNAL.
   05 g-anon-on BINARY-LONG.      *> 1 while the next ps_stmt call parses a class body

*> ---- generators (gen.cob) ---------------------------------------------------
01 g-gens EXTERNAL.
   05 g-ngen BINARY-LONG.
   05 g-gtop BINARY-LONG.         *> bytes of g-gpool handed out
   05 g-gfree BINARY-LONG OCCURS 24 TIMES.   *> free blocks by size class
   05 g-gn OCCURS 30000 TIMES.
      10 gn-state  BINARY-LONG.   *> GS-*
      10 gn-func   BINARY-LONG.
      10 gn-pc     BINARY-LONG.
      10 gn-off    BINARY-LONG.   *> saved block in g-gpool (1-based, 0 none)
      10 gn-class  BINARY-LONG.   *> size class of the block
      10 gn-ncell  BINARY-LONG.   *> saved stack cells
      10 gn-ncall  BINARY-LONG.   *> saved pending calls
      10 gn-nhnd   BINARY-LONG.   *> saved try handlers
      10 gn-nl     BINARY-LONG.
      10 gn-argc   BINARY-LONG.
      10 gn-extra  BINARY-LONG.
      10 gn-dyn    BINARY-LONG.
      10 gn-closure BINARY-LONG.
      10 gn-this   BINARY-LONG.
      10 gn-scope  BINARY-LONG.
      10 gn-static BINARY-LONG.
      10 gn-obj    BINARY-LONG.   *> the Generator object
      10 gn-yields BINARY-LONG.   *> resumptions from a yield
      10 gn-yf     BINARY-LONG.   *> 1 while suspended in yield from
      10 gn-auto   BINARY-DOUBLE SIGNED.   *> next automatic key
      10 gn-key.
         15 gk-t BINARY-LONG.
         15 gk-h BINARY-LONG.
         15 gk-i BINARY-DOUBLE SIGNED.
      10 gn-val.
         15 gv-t BINARY-LONG.
         15 gv-h BINARY-LONG.
         15 gv-i BINARY-DOUBLE SIGNED.
      10 gn-ret.
         15 gr-t BINARY-LONG.
         15 gr-h BINARY-LONG.
         15 gr-i BINARY-DOUBLE SIGNED.
01 g-gpool PIC X(4194304) EXTERNAL.

*> ---- default time zone (date_default_timezone_set) -------------------------
01 g-tzone EXTERNAL.
   05 g-tz-len BINARY-LONG.       *> 0 = not set (UTC)
   05 g-tz     PIC X(64).

*> ---- ini precision (ini_set('precision')): the digits of a float echoed or
*> converted to a string; -1 is the shortest round trip. main.cob sets 14.
01 g-prec BINARY-LONG EXTERNAL.

*> ---- gc_enable / gc_disable: 1 while the collector is on (zend.enable_gc). main.cob sets 1.
01 g-gcon BINARY-LONG EXTERNAL.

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
      10 sm-obj   BINARY-LONG.     *> user stream (stream_wrapper_register): object handle, 0 for a file

*> ---- user stream wrappers (stream_wrapper_register): scheme -> class name --
01 g-wregs EXTERNAL.
   05 g-nwrap BINARY-LONG.        *> registered wrappers
   05 g-wrap OCCURS 16 TIMES.
      10 wreg-nlen BINARY-LONG.   *> length of the scheme name
      10 wreg-name PIC X(32).     *> scheme name, without "://"
      10 wreg-cls  PIC X(48).     *> class name of the wrapper
