*> Calling convention for builtin functions (PROGRAM-ID bi_<name>).
*> BI-MODE 1: set BI-REFMASK (bit n-1 set = parameter n is by reference)
*>            and return. BI-MODE 0: run and set BI-RESULT.
*> BI-PREFER 1 (set in mode 1): the parameters are prefer-ref, as PHP's
*>            array_multisort: a function result there gets no notice.
*> Argument n is the stack cell g-stk(BI-BASE + n - 1); by-reference
*> arguments are T-REF cells pointing into g-box.
01 BI-CALL.
   05 BI-MODE    BINARY-LONG.
   05 BI-ARGC    BINARY-LONG.
   05 BI-BASE    BINARY-LONG.
   05 BI-REFMASK BINARY-LONG.
   05 BI-RESULT.
      10 R-T BINARY-LONG.
      10 R-H BINARY-LONG.
      10 R-I BINARY-DOUBLE SIGNED.
   05 BI-NAME    PIC X(64).
   05 BI-PREFER  BINARY-LONG.
