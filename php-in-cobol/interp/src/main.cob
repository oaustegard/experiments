>>SOURCE FORMAT IS FREE
*> phpcob: a PHP interpreter written in COBOL.
*> Usage: phpcob <file.php> [request-file]   (web.cob reads the request)
*> Pipeline: lex.cob -> parse_*.cob -> compile*.cob (bytecode) -> vm*.cob
IDENTIFICATION DIVISION.
PROGRAM-ID. phpcob.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT php-file ASSIGN TO g-filepath
        ORGANIZATION IS SEQUENTIAL
        FILE STATUS IS ws-status.
DATA DIVISION.
FILE SECTION.
FD php-file.
01 php-rec PIC X.
WORKING-STORAGE SECTION.
01 gi BINARY-LONG.
COPY "defs.cpy".
COPY "state.cpy".
01 ws-status PIC XX.
01 ws-root   BINARY-LONG.
01 ws-arg    PIC X(1024).
01 ws-req    PIC X(1024).
01 ws-argn   BINARY-LONG.

PROCEDURE DIVISION.
    ACCEPT ws-arg FROM ARGUMENT-VALUE
    MOVE ws-arg TO g-filepath
    COMPUTE g-filelen = FUNCTION LENGTH(FUNCTION TRIM(ws-arg TRAILING))
    OPEN INPUT php-file
    IF ws-status NOT = "00"
        DISPLAY "Could not open input file: " FUNCTION TRIM(ws-arg) UPON SYSERR
        MOVE 1 TO RETURN-CODE
        STOP RUN
    END-IF
    MOVE 0 TO g-srclen
    PERFORM UNTIL ws-status NOT = "00"
        READ php-file
        IF ws-status = "00" AND g-srclen < 4194000
            ADD 1 TO g-srclen
            MOVE php-rec TO g-src(g-srclen:1)
        END-IF
    END-PERFORM
    CLOSE php-file
    PERFORM INIT-STATE
    MOVE SPACES TO ws-req
    ACCEPT ws-argn FROM ARGUMENT-NUMBER
    IF ws-argn > 1
        ACCEPT ws-req FROM ARGUMENT-VALUE
    END-IF
    CALL "web_init" USING ws-req
    CALL "lex_run"
    CALL "parse_run" USING ws-root
    IF g-halt = 0
        CALL "compile_run" USING ws-root
    END-IF
    CALL "web_prologue"
    IF g-halt = 0
        CALL "vm_main"
    END-IF
    CALL "out_flush_all"
    CALL "web_finish"
    MOVE g-exit TO RETURN-CODE
    STOP RUN.

INIT-STATE.
    MOVE 1 TO g-htop
    MOVE 1 TO g-nent
    MOVE 0 TO g-ntok g-nnode g-ncode g-nconst g-nfunc g-nvn g-nucls g-nmm g-npp g-ncc
    MOVE 0 TO g-nuobj g-ngen g-gtop g-ngd g-vmdepth g-yielded g-curcls
    MOVE 0 TO g-sp g-fp g-ncl g-narr g-nbox g-nclos g-nstat g-nstc
    MOVE 0 TO g-halt g-exit g-silence g-oblvl g-obtop g-nq
    PERFORM VARYING gi FROM 1 BY 1 UNTIL gi > 24
        MOVE 0 TO g-gfree(gi)
    END-PERFORM
    MOVE 14 TO g-prec
    MOVE 1 TO g-gcon
    CALL "arr_alloc" USING g-constarr
    CALL "arr_alloc" USING g-globarr
    CALL "cls_init".
END PROGRAM phpcob.
