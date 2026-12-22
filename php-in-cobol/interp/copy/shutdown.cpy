*> Shutdown functions of register_shutdown_function, run by shutdown_run in
*> call order. shd-fn(i) is the callable cell; its arguments are the cells
*> shd-arg((i - 1) * 16 + 1 .. + shd-argc(i) - 1), 16 bytes each.
01 g-shut EXTERNAL.
   05 g-nshut BINARY-LONG.
   05 shd-fn   PIC X(16) OCCURS 1024 TIMES.
   05 shd-argc BINARY-LONG OCCURS 1024 TIMES.
   05 shd-arg  PIC X(16) OCCURS 16384 TIMES.
