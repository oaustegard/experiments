>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_getenv.
*> getenv(name [, local]): the value of an environment variable, or false.
*> Values come from GnuCOBOL's ENVIRONMENT-VALUE; a name removed by putenv("NAME")
*> is kept in the envtab table (GnuCOBOL cannot unset a variable).
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==rc==.
01 zero-n  BINARY-LONG VALUE 0.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 ok      BINARY-LONG.
01 ge-buf  PIC X(4096).
01 ge-val  PIC X(4096).
01 ge-op   BINARY-LONG VALUE 0.
01 ge-res  BINARY-LONG.
01 ge-fl   BINARY-LONG.
01 ge-vl   BINARY-LONG.
01 ge-vl4  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL zero-n two-n ok
    IF ok = 0 GOBACK END-IF
    IF BI-ARGC = 0
        CALL "unsupported" USING "getenv without a name\"
        GOBACK
    END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE T-FALSE TO R-T
    MOVE 0 TO R-H R-I
    IF s-i = 0 OR s-i >= 4095
        GOBACK
    END-IF
    MOVE g-heap(s-h:s-i) TO ge-buf(1:s-i)
    CALL "envtab" USING ge-op ge-buf s-i ge-res
    IF ge-res = 1
        GOBACK
    END-IF
    DISPLAY ge-buf(1:s-i) UPON ENVIRONMENT-NAME
    MOVE 0 TO ge-fl
    ACCEPT ge-val FROM ENVIRONMENT-VALUE
        ON EXCEPTION MOVE 1 TO ge-fl
    END-ACCEPT
    IF ge-fl = 1
        GOBACK
    END-IF
    *> length without trailing spaces
    MOVE 4096 TO ge-vl
    PERFORM UNTIL ge-vl < 1
        IF ge-val(ge-vl:1) NOT = SPACE EXIT PERFORM END-IF
        SUBTRACT 1 FROM ge-vl
    END-PERFORM
    MOVE ge-vl TO ge-vl4
    CALL "str_make" USING ge-val ge-vl4 rc
    MOVE rc-t TO R-T
    MOVE rc-h TO R-H
    MOVE rc-i TO R-I
    GOBACK.
END PROGRAM bi_getenv.

>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. envtab.
*> Names removed by putenv("NAME"). op 0: is the name in the table (res 1 or 0);
*> op 1: add it; op 2: remove it. Up to 64 names of at most 256 bytes.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 et-n    BINARY-LONG VALUE 0.
01 et-tab.
   05 et-ent OCCURS 64 TIMES.
      10 et-name PIC X(256).
      10 et-len  BINARY-DOUBLE SIGNED.
01 et-i    BINARY-LONG.
01 et-f    BINARY-LONG.
LINKAGE SECTION.
01 et-op   BINARY-LONG.
01 et-nm   PIC X(4096).
01 et-nl   BINARY-DOUBLE SIGNED.
01 et-res  BINARY-LONG.
PROCEDURE DIVISION USING et-op et-nm et-nl et-res.
    MOVE 0 TO et-res
    IF et-nl < 1 OR et-nl > 256 GOBACK END-IF
    MOVE 0 TO et-f
    PERFORM VARYING et-i FROM 1 BY 1 UNTIL et-i > et-n
        IF et-f = 0 AND et-len(et-i) = et-nl
            IF et-name(et-i)(1:et-nl) = et-nm(1:et-nl)
                MOVE et-i TO et-f
            END-IF
        END-IF
    END-PERFORM
    EVALUATE et-op
        WHEN 0
            IF et-f > 0 MOVE 1 TO et-res END-IF
        WHEN 1
            IF et-f = 0 AND et-n < 64
                ADD 1 TO et-n
                MOVE et-nm(1:et-nl) TO et-name(et-n)(1:et-nl)
                MOVE et-nl TO et-len(et-n)
            END-IF
        WHEN 2
            IF et-f > 0
                MOVE et-ent(et-n) TO et-ent(et-f)
                SUBTRACT 1 FROM et-n
            END-IF
    END-EVALUATE
    GOBACK.
END PROGRAM envtab.
