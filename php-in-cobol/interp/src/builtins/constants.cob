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
        WHEN "STDIN" MOVE T-RES TO p-out-t MOVE 1 TO p-out-h
        WHEN "STDOUT" MOVE T-RES TO p-out-t MOVE 2 TO p-out-h
        WHEN "STDERR" MOVE T-RES TO p-out-t MOVE 3 TO p-out-h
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
        WHEN "FILE_APPEND" MOVE 8 TO p-out-i
        WHEN "LOCK_EX" MOVE 2 TO p-out-i
        WHEN "INI_SCANNER_NORMAL" MOVE 0 TO p-out-i
        WHEN "INI_SCANNER_RAW" MOVE 1 TO p-out-i
        WHEN "INI_SCANNER_TYPED" MOVE 2 TO p-out-i
        WHEN "SORT_ASC" MOVE 4 TO p-out-i
        WHEN "SORT_DESC" MOVE 3 TO p-out-i
        WHEN "SORT_REGULAR" MOVE 0 TO p-out-i
        WHEN "SORT_NUMERIC" MOVE 1 TO p-out-i
        WHEN "SORT_STRING" MOVE 2 TO p-out-i
        WHEN "SORT_NATURAL" MOVE 6 TO p-out-i
        WHEN "SORT_FLAG_CASE" MOVE 8 TO p-out-i
        WHEN "SORT_LOCALE_STRING" MOVE 5 TO p-out-i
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
        WHEN "LC_CTYPE" MOVE 0 TO p-out-i
        WHEN "LC_NUMERIC" MOVE 1 TO p-out-i
        WHEN "LC_TIME" MOVE 2 TO p-out-i
        WHEN "LC_COLLATE" MOVE 3 TO p-out-i
        WHEN "LC_MONETARY" MOVE 4 TO p-out-i
        WHEN "LC_MESSAGES" MOVE 5 TO p-out-i
        WHEN "LC_ALL" MOVE 6 TO p-out-i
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
        WHEN "EXTR_OVERWRITE" MOVE 0 TO p-out-i
        WHEN "EXTR_SKIP" MOVE 1 TO p-out-i
        WHEN "EXTR_PREFIX_SAME" MOVE 2 TO p-out-i
        WHEN "EXTR_PREFIX_ALL" MOVE 3 TO p-out-i
        WHEN "EXTR_PREFIX_INVALID" MOVE 4 TO p-out-i
        WHEN "EXTR_PREFIX_IF_EXISTS" MOVE 5 TO p-out-i
        WHEN "EXTR_IF_EXISTS" MOVE 6 TO p-out-i
        WHEN "EXTR_REFS" MOVE 256 TO p-out-i
        WHEN "COUNT_NORMAL" MOVE 0 TO p-out-i
        WHEN "COUNT_RECURSIVE" MOVE 1 TO p-out-i
        WHEN "CASE_LOWER" MOVE 0 TO p-out-i
        WHEN "CASE_UPPER" MOVE 1 TO p-out-i
        WHEN "PHP_URL_SCHEME" MOVE 0 TO p-out-i
        WHEN "PHP_URL_HOST" MOVE 1 TO p-out-i
        WHEN "PHP_URL_PORT" MOVE 2 TO p-out-i
        WHEN "PHP_URL_USER" MOVE 3 TO p-out-i
        WHEN "PHP_URL_PASS" MOVE 4 TO p-out-i
        WHEN "PHP_URL_PATH" MOVE 5 TO p-out-i
        WHEN "PHP_URL_QUERY" MOVE 6 TO p-out-i
        WHEN "PHP_URL_FRAGMENT" MOVE 7 TO p-out-i
        WHEN "HTML_SPECIALCHARS" MOVE 0 TO p-out-i
        WHEN "HTML_ENTITIES" MOVE 1 TO p-out-i
        WHEN "ENT_HTML401" MOVE 0 TO p-out-i
        WHEN "ENT_NOQUOTES" MOVE 0 TO p-out-i
        WHEN "ENT_COMPAT" MOVE 2 TO p-out-i
        WHEN "ENT_QUOTES" MOVE 3 TO p-out-i
        WHEN "ENT_IGNORE" MOVE 4 TO p-out-i
        WHEN "ENT_SUBSTITUTE" MOVE 8 TO p-out-i
        WHEN "ENT_XML1" MOVE 16 TO p-out-i
        WHEN "ENT_XHTML" MOVE 32 TO p-out-i
        WHEN "ENT_HTML5" MOVE 48 TO p-out-i
        WHEN "ENT_DISALLOWED" MOVE 128 TO p-out-i
        *> the standard streams are resources numbered 1 to 3, as in PHP
        *> (not stream numbers: a resource id less than 5 is never a stream)
        WHEN "STDIN" MOVE T-RES TO p-out-t MOVE 1 TO p-out-h
        WHEN "STDOUT" MOVE T-RES TO p-out-t MOVE 2 TO p-out-h
        WHEN "STDERR" MOVE T-RES TO p-out-t MOVE 3 TO p-out-h
        WHEN OTHER
            CALL "const_preg" USING p-name p-out p-found
            IF p-found = 0
                CALL "const_web" USING p-name p-out p-found
            END-IF
    END-EVALUATE.
END PROGRAM const_builtin.
