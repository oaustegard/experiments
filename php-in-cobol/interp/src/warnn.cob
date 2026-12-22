>>SOURCE FORMAT IS FREE
*> rt_warn_n msg len: like rt_warn, but the message length is given, so
*> the text may contain a backslash (rt_warn stops at one).
IDENTIFICATION DIVISION.
PROGRAM-ID. rt_warn_n IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==hres==.
01 hargs.
   05 ha OCCURS 4 TIMES.
      10 ha-t BINARY-LONG.
      10 ha-h BINARY-LONG.
      10 ha-i BINARY-DOUBLE SIGNED.
01 nargs BINARY-LONG.
LINKAGE SECTION.
01 msg PIC X(4096).
01 mlen BINARY-LONG.
PROCEDURE DIVISION USING msg mlen.
    IF g-errh-on = 1 AND g-errh-busy = 0
        MOVE T-INT TO ha-t(1)
        MOVE 0 TO ha-h(1)
        MOVE 2 TO ha-i(1)
        MOVE T-STRING TO ha-t(2)
        CALL "str_make" USING msg mlen ha(2)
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
        IF hres-t NOT = T-FALSE GOBACK END-IF
    END-IF
    IF g-silence = 0
        CALL "rt_message_n" USING "Warning\" msg g-line mlen
    END-IF
    GOBACK.
END PROGRAM rt_warn_n.

*> rt_message_n kind msg line len: as rt_message, with the length given
IDENTIFICATION DIVISION.
PROGRAM-ID. rt_message_n.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 buf PIC X(8192).
01 p   BINARY-LONG.
01 ln-ed PIC Z(9)9.
01 kl  BINARY-LONG.
LINKAGE SECTION.
01 kind PIC X(64).
01 msg  PIC X(4096).
01 lineno BINARY-LONG.
01 mlen BINARY-LONG.
PROCEDURE DIVISION USING kind msg lineno mlen.
    MOVE 0 TO kl
    PERFORM UNTIL kl >= 63 OR kind(kl + 1:1) = "\"
        ADD 1 TO kl
    END-PERFORM
    MOVE lineno TO ln-ed
    MOVE 1 TO p
    STRING x"0A" kind(1:kl) ": " msg(1:mlen) " in " g-filepath(1:g-filelen)
           " on line " FUNCTION TRIM(ln-ed) x"0A"
        DELIMITED BY SIZE INTO buf WITH POINTER p
    SUBTRACT 1 FROM p
    CALL "web_error_out" USING buf p
    GOBACK.
END PROGRAM rt_message_n.
