>>SOURCE FORMAT IS FREE
*> shutdown_run: after the script has ended normally, call the functions of
*> register_shutdown_function in order. A builtin runs with no active file and
*> line 0, so its errors say [no active file] and its trace line shows as
*> [internal function]; a user function keeps the script's file name.
*> Stops at a fatal error.
IDENTIFICATION DIVISION.
PROGRAM-ID. shutdown_run.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "shutdown.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
01 i        BINARY-LONG.
01 base     BINARY-LONG.
01 argc     BINARY-LONG.
01 kind     BINARY-LONG.
01 fx       BINARY-LONG.
01 clos     BINARY-LONG.
01 nm       PIC X(64).
01 keep-path PIC X(1024).
01 keep-len BINARY-LONG.
PROCEDURE DIVISION.
    IF g-nshut = 0 GOBACK END-IF
    MOVE g-filepath TO keep-path
    MOVE g-filelen TO keep-len
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > g-nshut OR g-halt NOT = 0
        CALL "vm_resolve" USING shd-fn(i) kind fx clos nm
        IF kind = 1
            MOVE keep-path TO g-filepath
            MOVE keep-len TO g-filelen
        ELSE
            MOVE "[no active file]" TO g-filepath
            MOVE 16 TO g-filelen
        END-IF
        MOVE 0 TO g-line
        COMPUTE base = (i - 1) * 16 + 1
        MOVE shd-argc(i) TO argc
        CALL "vm_call" USING shd-fn(i) argc shd-arg(base) res
    END-PERFORM
    GOBACK.
END PROGRAM shutdown_run.
