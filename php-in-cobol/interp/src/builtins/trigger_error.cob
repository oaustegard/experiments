>>SOURCE FORMAT IS FREE
*> trigger_error(msg, level = E_USER_NOTICE): call the user error handler,
*> else print the message as PHP does for the level; E_USER_ERROR stops the run.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_trigger_error IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 lv    BINARY-LONG VALUE 1024.
01 mbuf  PIC X(4096).
01 ml    BINARY-LONG.
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==hres==.
01 hargs.
   05 ha OCCURS 4 TIMES.
      10 ha-t BINARY-LONG.
      10 ha-h BINARY-LONG.
      10 ha-i BINARY-DOUBLE SIGNED.
01 nargs BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    IF BI-ARGC >= 2
        CALL "bi_int" USING BI-CALL two-n lv
    END-IF
    IF lv NOT = 256 AND lv NOT = 512 AND lv NOT = 1024 AND lv NOT = 16384
        CALL "rt_throw" USING "ValueError\" "trigger_error(): Argument #2 ($error_level) must be one of E_USER_ERROR, E_USER_WARNING, E_USER_NOTICE, or E_USER_DEPRECATED\"
        GOBACK
    END-IF
    MOVE 0 TO ml
    IF s-i > 0
        MOVE s-i TO ml
        IF ml > 4096 MOVE 4096 TO ml END-IF
        MOVE g-heap(s-h:ml) TO mbuf
    END-IF
    IF g-errh-on = 1 AND g-errh-busy = 0
        MOVE T-INT TO ha-t(1)
        MOVE 0 TO ha-h(1)
        MOVE lv TO ha-i(1)
        MOVE T-STRING TO ha-t(2)
        MOVE s-h TO ha-h(2)
        MOVE s-i TO ha-i(2)
        MOVE T-STRING TO ha-t(3)
        CALL "str_make" USING g-filepath g-filelen ha(3)
        MOVE T-INT TO ha-t(4)
        MOVE 0 TO ha-h(4)
        MOVE g-line TO ha-i(4)
        MOVE 4 TO nargs
        MOVE 1 TO g-errh-busy
        CALL "vm_call" USING g-errh nargs hargs hres
        MOVE 0 TO g-errh-busy
        IF g-halt NOT = 0 GOBACK END-IF
        IF hres-t NOT = T-FALSE
            MOVE T-TRUE TO R-T
            GOBACK
        END-IF
    END-IF
    EVALUATE lv
        WHEN 256
            IF g-halt = 0
                CALL "rt_message_n" USING "Fatal error\" mbuf g-line ml
            END-IF
            MOVE 1 TO g-halt
            MOVE 255 TO g-exit
        WHEN 512
            IF g-silence = 0
                CALL "rt_message_n" USING "Warning\" mbuf g-line ml
            END-IF
        WHEN 16384
            IF g-silence = 0
                CALL "rt_message_n" USING "Deprecated\" mbuf g-line ml
            END-IF
        WHEN OTHER
            IF g-silence = 0
                CALL "rt_message_n" USING "Notice\" mbuf g-line ml
            END-IF
    END-EVALUATE
    MOVE T-TRUE TO R-T
    GOBACK.
END PROGRAM bi_trigger_error.
