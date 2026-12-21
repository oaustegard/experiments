>>SOURCE FORMAT IS FREE
*> debug_print_backtrace(): prints the "#n file(line): fn(args)" lines of the
*> live call stack (the same lines as an uncaught exception's trace), without
*> the calling builtin itself and without the "{main}" line. Returns null.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_debug_print_backtrace.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-mode BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "exc_trace" USING one-mode
    GOBACK.
END PROGRAM bi_debug_print_backtrace.
