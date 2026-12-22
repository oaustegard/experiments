>>SOURCE FORMAT IS FREE
*> const_web name(64) out found: constants of the web-script functions (files,
*> dates, random numbers, maths, filter_var, http_build_query). Called by
*> const_json for a name it does not know.
IDENTIFICATION DIVISION.
PROGRAM-ID. const_web.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
01 txt PIC X(32).
01 l   BINARY-LONG.
LINKAGE SECTION.
01 p-name PIC X(64).
COPY "cell.cpy" REPLACING ==:X:== BY ==p-out==.
01 p-found BINARY-LONG.
PROCEDURE DIVISION USING p-name p-out p-found.
    MOVE 1 TO p-found
    MOVE T-INT TO p-out-t
    MOVE 0 TO p-out-h p-out-i l
    EVALUATE p-name
        WHEN "PHP_SESSION_DISABLED" MOVE 0 TO p-out-i
        WHEN "PHP_SESSION_NONE" MOVE 1 TO p-out-i
        WHEN "PHP_SESSION_ACTIVE" MOVE 2 TO p-out-i
        WHEN "FILE_USE_INCLUDE_PATH" MOVE 1 TO p-out-i
        WHEN "FILE_IGNORE_NEW_LINES" MOVE 2 TO p-out-i
        WHEN "FILE_SKIP_EMPTY_LINES" MOVE 4 TO p-out-i
        WHEN "LOCK_SH" MOVE 1 TO p-out-i
        WHEN "LOCK_UN" MOVE 3 TO p-out-i
        WHEN "MT_RAND_MT19937" MOVE 0 TO p-out-i
        WHEN "MT_RAND_PHP" MOVE 1 TO p-out-i
        WHEN "PHP_QUERY_RFC1738" MOVE 1 TO p-out-i
        WHEN "PHP_QUERY_RFC3986" MOVE 2 TO p-out-i
        WHEN "STR_PAD_LEFT" MOVE 0 TO p-out-i
        WHEN "STR_PAD_RIGHT" MOVE 1 TO p-out-i
        WHEN "STR_PAD_BOTH" MOVE 2 TO p-out-i
        WHEN "FILTER_VALIDATE_INT" MOVE 257 TO p-out-i
        WHEN "FILTER_VALIDATE_BOOLEAN" MOVE 258 TO p-out-i
        WHEN "FILTER_VALIDATE_BOOL" MOVE 258 TO p-out-i
        WHEN "FILTER_VALIDATE_FLOAT" MOVE 259 TO p-out-i
        WHEN "FILTER_VALIDATE_REGEXP" MOVE 272 TO p-out-i
        WHEN "FILTER_VALIDATE_URL" MOVE 273 TO p-out-i
        WHEN "FILTER_VALIDATE_EMAIL" MOVE 274 TO p-out-i
        WHEN "FILTER_VALIDATE_IP" MOVE 275 TO p-out-i
        WHEN "FILTER_VALIDATE_MAC" MOVE 276 TO p-out-i
        WHEN "FILTER_VALIDATE_DOMAIN" MOVE 277 TO p-out-i
        WHEN "FILTER_SANITIZE_STRING" MOVE 513 TO p-out-i
        WHEN "FILTER_SANITIZE_STRIPPED" MOVE 513 TO p-out-i
        WHEN "FILTER_SANITIZE_ENCODED" MOVE 514 TO p-out-i
        WHEN "FILTER_SANITIZE_SPECIAL_CHARS" MOVE 515 TO p-out-i
        WHEN "FILTER_UNSAFE_RAW" MOVE 516 TO p-out-i
        WHEN "FILTER_DEFAULT" MOVE 516 TO p-out-i
        WHEN "FILTER_SANITIZE_EMAIL" MOVE 517 TO p-out-i
        WHEN "FILTER_SANITIZE_URL" MOVE 518 TO p-out-i
        WHEN "FILTER_SANITIZE_NUMBER_INT" MOVE 519 TO p-out-i
        WHEN "FILTER_SANITIZE_NUMBER_FLOAT" MOVE 520 TO p-out-i
        WHEN "FILTER_SANITIZE_FULL_SPECIAL_CHARS" MOVE 522 TO p-out-i
        WHEN "FILTER_SANITIZE_ADD_SLASHES" MOVE 523 TO p-out-i
        WHEN "FILTER_CALLBACK" MOVE 1024 TO p-out-i
        WHEN "FILTER_FLAG_NONE" MOVE 0 TO p-out-i
        WHEN "FILTER_REQUIRE_SCALAR" MOVE 33554432 TO p-out-i
        WHEN "FILTER_REQUIRE_ARRAY" MOVE 16777216 TO p-out-i
        WHEN "FILTER_FORCE_ARRAY" MOVE 67108864 TO p-out-i
        WHEN "FILTER_NULL_ON_FAILURE" MOVE 134217728 TO p-out-i
        WHEN "FILTER_FLAG_ALLOW_OCTAL" MOVE 1 TO p-out-i
        WHEN "FILTER_FLAG_ALLOW_HEX" MOVE 2 TO p-out-i
        WHEN "FILTER_FLAG_STRIP_LOW" MOVE 4 TO p-out-i
        WHEN "FILTER_FLAG_STRIP_HIGH" MOVE 8 TO p-out-i
        WHEN "FILTER_FLAG_ENCODE_LOW" MOVE 16 TO p-out-i
        WHEN "FILTER_FLAG_ENCODE_HIGH" MOVE 32 TO p-out-i
        WHEN "FILTER_FLAG_ENCODE_AMP" MOVE 64 TO p-out-i
        WHEN "FILTER_FLAG_NO_ENCODE_QUOTES" MOVE 128 TO p-out-i
        WHEN "FILTER_FLAG_EMPTY_STRING_NULL" MOVE 256 TO p-out-i
        WHEN "FILTER_FLAG_STRIP_BACKTICK" MOVE 512 TO p-out-i
        WHEN "FILTER_FLAG_ALLOW_FRACTION" MOVE 4096 TO p-out-i
        WHEN "FILTER_FLAG_ALLOW_THOUSAND" MOVE 8192 TO p-out-i
        WHEN "FILTER_FLAG_ALLOW_SCIENTIFIC" MOVE 16384 TO p-out-i
        WHEN "FILTER_FLAG_PATH_REQUIRED" MOVE 262144 TO p-out-i
        WHEN "FILTER_FLAG_QUERY_REQUIRED" MOVE 524288 TO p-out-i
        WHEN "FILTER_FLAG_HOSTNAME" MOVE 1048576 TO p-out-i
        WHEN "FILTER_FLAG_EMAIL_UNICODE" MOVE 1048576 TO p-out-i
        WHEN "FILTER_FLAG_IPV4" MOVE 1048576 TO p-out-i
        WHEN "FILTER_FLAG_IPV6" MOVE 2097152 TO p-out-i
        WHEN "FILTER_FLAG_NO_RES_RANGE" MOVE 4194304 TO p-out-i
        WHEN "FILTER_FLAG_NO_PRIV_RANGE" MOVE 8388608 TO p-out-i
        WHEN "FILTER_FLAG_GLOBAL_RANGE" MOVE 268435456 TO p-out-i
        WHEN "M_E"
            MOVE T-FLOAT TO p-out-t
            MOVE 4613303445314885481 TO p-out-i
        WHEN "M_LOG2E"
            MOVE T-FLOAT TO p-out-t
            MOVE 4609176140021203710 TO p-out-i
        WHEN "M_LOG10E"
            MOVE T-FLOAT TO p-out-t
            MOVE 4601495173785380110 TO p-out-i
        WHEN "M_LN2"
            MOVE T-FLOAT TO p-out-t
            MOVE 4604418534313441775 TO p-out-i
        WHEN "M_LN10"
            MOVE T-FLOAT TO p-out-t
            MOVE 4612367379483415830 TO p-out-i
        WHEN "M_PI_2"
            MOVE T-FLOAT TO p-out-t
            MOVE 4609753056924675352 TO p-out-i
        WHEN "M_PI_4"
            MOVE T-FLOAT TO p-out-t
            MOVE 4605249457297304856 TO p-out-i
        WHEN "M_1_PI"
            MOVE T-FLOAT TO p-out-t
            MOVE 4599405781057128579 TO p-out-i
        WHEN "M_2_PI"
            MOVE T-FLOAT TO p-out-t
            MOVE 4603909380684499075 TO p-out-i
        WHEN "M_SQRTPI"
            MOVE T-FLOAT TO p-out-t
            MOVE 4610661241675116395 TO p-out-i
        WHEN "M_2_SQRTPI"
            MOVE T-FLOAT TO p-out-t
            MOVE 4607760587169110893 TO p-out-i
        WHEN "M_SQRT2"
            MOVE T-FLOAT TO p-out-t
            MOVE 4609047870845172685 TO p-out-i
        WHEN "M_SQRT3"
            MOVE T-FLOAT TO p-out-t
            MOVE 4610479282544200874 TO p-out-i
        WHEN "M_SQRT1_2"
            MOVE T-FLOAT TO p-out-t
            MOVE 4604544271217802189 TO p-out-i
        WHEN "M_LNPI"
            MOVE T-FLOAT TO p-out-t
            MOVE 4607834224259998141 TO p-out-i
        WHEN "M_EULER"
            MOVE T-FLOAT TO p-out-t
            MOVE 4603374316052002329 TO p-out-i
        WHEN "DATE_ATOM"
            MOVE "Y-m-d\TH:i:sP" TO txt
            MOVE 13 TO l
        WHEN "DATE_COOKIE"
            MOVE "l, d-M-Y H:i:s T" TO txt
            MOVE 16 TO l
        WHEN "DATE_ISO8601"
            MOVE "Y-m-d\TH:i:sO" TO txt
            MOVE 13 TO l
        WHEN "DATE_RFC822"
            MOVE "D, d M y H:i:s O" TO txt
            MOVE 16 TO l
        WHEN "DATE_RFC850"
            MOVE "l, d-M-y H:i:s T" TO txt
            MOVE 16 TO l
        WHEN "DATE_RFC1036"
            MOVE "D, d M y H:i:s O" TO txt
            MOVE 16 TO l
        WHEN "DATE_RFC1123"
            MOVE "D, d M Y H:i:s O" TO txt
            MOVE 16 TO l
        WHEN "DATE_RFC7231"
            MOVE "D, d M Y H:i:s \G\M\T" TO txt
            MOVE 21 TO l
        WHEN "DATE_RFC2822"
            MOVE "D, d M Y H:i:s O" TO txt
            MOVE 16 TO l
        WHEN "DATE_RFC3339"
            MOVE "Y-m-d\TH:i:sP" TO txt
            MOVE 13 TO l
        WHEN "DATE_RFC3339_EXTENDED"
            MOVE "Y-m-d\TH:i:s.vP" TO txt
            MOVE 15 TO l
        WHEN "DATE_RSS"
            MOVE "D, d M Y H:i:s O" TO txt
            MOVE 16 TO l
        WHEN "DATE_W3C"
            MOVE "Y-m-d\TH:i:sP" TO txt
            MOVE 13 TO l
        WHEN OTHER
            MOVE 0 TO p-found
            MOVE T-NULL TO p-out-t
    END-EVALUATE
    IF l > 0
        CALL "str_make" USING txt l p-out
    END-IF
    GOBACK.
END PROGRAM const_web.
