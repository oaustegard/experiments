>>SOURCE FORMAT IS FREE
*> const_json name(64) out found: the JSON_* constants (json_encode.cob,
*> json_last_error.cob). Called by const_builtin for a name it does not know.
IDENTIFICATION DIVISION.
PROGRAM-ID. const_json.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
LINKAGE SECTION.
01 p-name PIC X(64).
COPY "cell.cpy" REPLACING ==:X:== BY ==p-out==.
01 p-found BINARY-LONG.
PROCEDURE DIVISION USING p-name p-out p-found.
    MOVE 1 TO p-found
    MOVE T-INT TO p-out-t
    MOVE 0 TO p-out-h p-out-i
    EVALUATE p-name
        WHEN "JSON_HEX_TAG" MOVE 1 TO p-out-i
        WHEN "JSON_HEX_AMP" MOVE 2 TO p-out-i
        WHEN "JSON_HEX_APOS" MOVE 4 TO p-out-i
        WHEN "JSON_HEX_QUOT" MOVE 8 TO p-out-i
        WHEN "JSON_FORCE_OBJECT" MOVE 16 TO p-out-i
        WHEN "JSON_NUMERIC_CHECK" MOVE 32 TO p-out-i
        WHEN "JSON_UNESCAPED_SLASHES" MOVE 64 TO p-out-i
        WHEN "JSON_PRETTY_PRINT" MOVE 128 TO p-out-i
        WHEN "JSON_UNESCAPED_UNICODE" MOVE 256 TO p-out-i
        WHEN "JSON_PARTIAL_OUTPUT_ON_ERROR" MOVE 512 TO p-out-i
        WHEN "JSON_PRESERVE_ZERO_FRACTION" MOVE 1024 TO p-out-i
        WHEN "JSON_UNESCAPED_LINE_TERMINATORS" MOVE 2048 TO p-out-i
        WHEN "JSON_OBJECT_AS_ARRAY" MOVE 1 TO p-out-i
        WHEN "JSON_BIGINT_AS_STRING" MOVE 2 TO p-out-i
        WHEN "JSON_INVALID_UTF8_IGNORE" MOVE 1048576 TO p-out-i
        WHEN "JSON_INVALID_UTF8_SUBSTITUTE" MOVE 2097152 TO p-out-i
        WHEN "JSON_THROW_ON_ERROR" MOVE 4194304 TO p-out-i
        WHEN "JSON_ERROR_NONE" MOVE 0 TO p-out-i
        WHEN "JSON_ERROR_DEPTH" MOVE 1 TO p-out-i
        WHEN "JSON_ERROR_STATE_MISMATCH" MOVE 2 TO p-out-i
        WHEN "JSON_ERROR_CTRL_CHAR" MOVE 3 TO p-out-i
        WHEN "JSON_ERROR_SYNTAX" MOVE 4 TO p-out-i
        WHEN "JSON_ERROR_UTF8" MOVE 5 TO p-out-i
        WHEN "JSON_ERROR_RECURSION" MOVE 6 TO p-out-i
        WHEN "JSON_ERROR_INF_OR_NAN" MOVE 7 TO p-out-i
        WHEN "JSON_ERROR_UNSUPPORTED_TYPE" MOVE 8 TO p-out-i
        WHEN "JSON_ERROR_INVALID_PROPERTY_NAME" MOVE 9 TO p-out-i
        WHEN "JSON_ERROR_UTF16" MOVE 10 TO p-out-i
        WHEN OTHER
            MOVE 0 TO p-found
            MOVE T-NULL TO p-out-t
    END-EVALUATE
    GOBACK.
END PROGRAM const_json.
