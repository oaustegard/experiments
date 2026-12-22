>>SOURCE FORMAT IS FREE
*> parse_ini_string(string [, process_sections [, scanner_mode]]): the ini text
*> of a string, parsed by ini_parse (the scanner modes and the unsupported
*> cases are described in parse_ini_file.cob).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_parse_ini_string.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==txt==.
COPY "cell.cpy" REPLACING ==:X:== BY ==flg==.
01 one-n     BINARY-LONG VALUE 1.
01 two-n     BINARY-LONG VALUE 2.
01 three-n   BINARY-LONG VALUE 3.
01 ok        BINARY-LONG.
01 proc-f    BINARY-LONG.
01 mode-w    BINARY-DOUBLE SIGNED.
01 mode-v    BINARY-LONG.
01 top-h     BINARY-LONG.
01 txt-len   BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n txt
    MOVE 0 TO proc-f
    IF BI-ARGC >= 2
        CALL "bi_arg" USING BI-CALL two-n flg
        CALL "val_bool" USING flg proc-f
    END-IF
    MOVE 0 TO mode-w
    IF BI-ARGC >= 3
        CALL "bi_int" USING BI-CALL three-n mode-w
    END-IF
    IF mode-w < 0 OR mode-w > 2
        CALL "unsupported" USING "parse_ini_string with an unknown scanner mode\"
        GOBACK
    END-IF
    MOVE mode-w TO mode-v
    MOVE txt-i TO txt-len
    CALL "ini_parse" USING txt-h txt-len proc-f mode-v top-h
    IF top-h < 0
        MOVE T-FALSE TO R-T
        MOVE 0 TO R-H R-I
        GOBACK
    END-IF
    MOVE T-ARRAY TO R-T
    MOVE top-h TO R-H
    MOVE 0 TO R-I
    GOBACK.
END PROGRAM bi_parse_ini_string.
