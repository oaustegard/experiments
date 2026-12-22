>>SOURCE FORMAT IS FREE
*> json_last_error() and json_last_error_msg(): the state of the last
*> json_encode (copy/json.cpy)
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_json_last_error.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "json.cpy".
01 zero-n BINARY-LONG VALUE 0.
01 ok      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL zero-n zero-n ok
    IF ok = 0 GOBACK END-IF
    MOVE T-INT TO R-T
    MOVE 0 TO R-H
    MOVE jx-err TO R-I
    GOBACK.
END PROGRAM bi_json_last_error.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_json_last_error_msg.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "json.cpy".
01 zero-n BINARY-LONG VALUE 0.
01 ok      BINARY-LONG.
01 msg     PIC X(64).
01 mlen    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL zero-n zero-n ok
    IF ok = 0 GOBACK END-IF
    EVALUATE jx-err
        WHEN 0 MOVE "No error" TO msg
        WHEN 1 MOVE "Maximum stack depth exceeded" TO msg
        WHEN 2 MOVE "State mismatch (invalid or malformed JSON)" TO msg
        WHEN 3 MOVE "Control character error, possibly incorrectly encoded" TO msg
        WHEN 4 MOVE "Syntax error" TO msg
        WHEN 5 MOVE "Malformed UTF-8 characters, possibly incorrectly encoded" TO msg
        WHEN 6 MOVE "Recursion detected" TO msg
        WHEN 7 MOVE "Inf and NaN cannot be JSON encoded" TO msg
        WHEN 8 MOVE "Type is not supported" TO msg
        WHEN 9 MOVE "The decoded property name is invalid" TO msg
        WHEN 10 MOVE "Single unpaired UTF-16 surrogate in unicode escape" TO msg
        WHEN OTHER MOVE "Unknown error" TO msg
    END-EVALUATE
    MOVE FUNCTION LENGTH(FUNCTION TRIM(msg TRAILING)) TO mlen
    CALL "str_make" USING msg mlen BI-RESULT
    GOBACK.
END PROGRAM bi_json_last_error_msg.
