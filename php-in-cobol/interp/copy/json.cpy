*> json_encode state, shared by src/builtins/json_encode.cob and
*> json_last_error.cob (EXTERNAL: one copy per run)
01 jx-state EXTERNAL.
   05 jx-err   BINARY-LONG.   *> json_last_error(): the last error code
   05 jx-fail  BINARY-LONG.   *> 1 once the encode in progress has failed
   05 jx-flags BINARY-LONG.   *> flags of the encode in progress
   05 jx-maxd  BINARY-LONG.   *> maximum depth of the encode in progress
   05 jx-sp    BINARY-LONG.   *> ancestors on the stack
   05 jx-stk   BINARY-LONG OCCURS 512 TIMES. *> ancestor: array handle * 2, object index * 2 + 1
