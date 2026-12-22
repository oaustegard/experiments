>>SOURCE FORMAT IS FREE
*> vm_dyncheck name: a builtin that reads the caller's frame cannot be called
*> through a callback (vm_call); PHP throws Error "Cannot call X() dynamically".
IDENTIFICATION DIVISION.
PROGRAM-ID. vm_dyncheck.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 msg PIC X(128).
LINKAGE SECTION.
01 p-name PIC X(64).
PROCEDURE DIVISION USING p-name.
    IF p-name = "func_get_args" OR p-name = "func_num_args"
        OR p-name = "get_defined_vars" OR p-name = "compact"
        OR p-name = "extract"
        MOVE SPACES TO msg
        STRING "Cannot call " DELIMITED BY SIZE
            p-name DELIMITED BY SPACE
            "() dynamically\" DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "Error\" msg
    END-IF
    GOBACK.
END PROGRAM vm_dyncheck.
