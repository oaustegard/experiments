>>SOURCE FORMAT IS FREE
*> Built-in constants: const_builtin name(64) out found
IDENTIFICATION DIVISION.
PROGRAM-ID. const_builtin.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
01 nl-ch  PIC X VALUE x"0A".
01 one-l  BINARY-LONG VALUE 1.
01 slash  PIC X VALUE "/".
01 colon  PIC X VALUE ":".
01 up-nm  PIC X(64).
01 iv     BINARY-DOUBLE SIGNED.
01 fv     BINARY-DOUBLE UNSIGNED.
01 fvs    REDEFINES fv BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-name PIC X(64).
COPY "cell.cpy" REPLACING ==:X:== BY ==p-out==.
01 p-found BINARY-LONG.
PROCEDURE DIVISION USING p-name p-out p-found.
    MOVE 1 TO p-found
    MOVE T-INT TO p-out-t
    MOVE 0 TO p-out-h p-out-i
    MOVE FUNCTION UPPER-CASE(p-name) TO up-nm
    EVALUATE up-nm
        WHEN "TRUE" MOVE T-TRUE TO p-out-t
        WHEN "FALSE" MOVE T-FALSE TO p-out-t
        WHEN "NULL" MOVE T-NULL TO p-out-t
        WHEN OTHER PERFORM CASE-SENSITIVE
    END-EVALUATE
    GOBACK.

CASE-SENSITIVE.
    EVALUATE p-name
        WHEN "PHP_EOL" CALL "str_make" USING nl-ch one-l p-out
        WHEN "DIRECTORY_SEPARATOR" CALL "str_make" USING slash one-l p-out
        WHEN "PATH_SEPARATOR" CALL "str_make" USING colon one-l p-out
        WHEN "PHP_INT_MAX" MOVE 9223372036854775807 TO p-out-i
        WHEN "PHP_INT_MIN" MOVE -9223372036854775808 TO p-out-i
        WHEN "PHP_OUTPUT_HANDLER_START" MOVE 1 TO p-out-i
        WHEN "PHP_OUTPUT_HANDLER_WRITE" MOVE 0 TO p-out-i
        WHEN "PHP_OUTPUT_HANDLER_FLUSH" MOVE 4 TO p-out-i
        WHEN "PHP_OUTPUT_HANDLER_CLEAN" MOVE 2 TO p-out-i
        WHEN "PHP_OUTPUT_HANDLER_FINAL" MOVE 8 TO p-out-i
        WHEN "PHP_OUTPUT_HANDLER_CONT" MOVE 0 TO p-out-i
        WHEN "PHP_OUTPUT_HANDLER_END" MOVE 8 TO p-out-i
        WHEN "PHP_INT_SIZE" MOVE 8 TO p-out-i
        WHEN "PHP_FLOAT_EPSILON"
            MOVE T-FLOAT TO p-out-t
            MOVE 4372995238176751616 TO p-out-i
        WHEN "PHP_FLOAT_MAX"
            MOVE T-FLOAT TO p-out-t
            MOVE 9218868437227405311 TO p-out-i
        WHEN "PHP_FLOAT_MIN"
            MOVE T-FLOAT TO p-out-t
            MOVE 4503599627370496 TO p-out-i
        WHEN "PHP_FLOAT_DIG" MOVE 15 TO p-out-i
        WHEN "NAN"
            MOVE T-FLOAT TO p-out-t
            MOVE 9221120237041090560 TO p-out-i
        WHEN "INF"
            MOVE T-FLOAT TO p-out-t
            MOVE 9218868437227405312 TO p-out-i
        WHEN "M_PI"
            MOVE T-FLOAT TO p-out-t
            MOVE 4614256656552045848 TO p-out-i
        WHEN "E_ERROR" MOVE 1 TO p-out-i
        WHEN "E_WARNING" MOVE 2 TO p-out-i
        WHEN "E_PARSE" MOVE 4 TO p-out-i
        WHEN "E_NOTICE" MOVE 8 TO p-out-i
        WHEN "E_CORE_ERROR" MOVE 16 TO p-out-i
        WHEN "E_CORE_WARNING" MOVE 32 TO p-out-i
        WHEN "E_COMPILE_ERROR" MOVE 64 TO p-out-i
        WHEN "E_COMPILE_WARNING" MOVE 128 TO p-out-i
        WHEN "E_USER_ERROR" MOVE 256 TO p-out-i
        WHEN "E_USER_WARNING" MOVE 512 TO p-out-i
        WHEN "E_USER_NOTICE" MOVE 1024 TO p-out-i
        WHEN "E_STRICT" MOVE 2048 TO p-out-i
        WHEN "E_RECOVERABLE_ERROR" MOVE 4096 TO p-out-i
        WHEN "E_DEPRECATED" MOVE 8192 TO p-out-i
        WHEN "E_USER_DEPRECATED" MOVE 16384 TO p-out-i
        WHEN "E_ALL" MOVE 30719 TO p-out-i
        WHEN OTHER
            MOVE 0 TO p-found
            MOVE T-NULL TO p-out-t
    END-EVALUATE.
END PROGRAM const_builtin.
