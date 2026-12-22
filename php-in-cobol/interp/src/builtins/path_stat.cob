>>SOURCE FORMAT IS FREE
*> path_stat BI-CALL path kind info: argument 1 as a path, looked up with
*> GnuCOBOL's CBL_CHECK_FILE_EXIST. kind 0 nothing there, 1 a file, 2 a
*> directory (a name followed by "/." exists only for a directory).
*> path_kind path len kind info does the same for a given string.
IDENTIFICATION DIVISION.
PROGRAM-ID. path_stat.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 l     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-path PIC X(1028).
01 p-kind BINARY-LONG.
01 p-info PIC X(16).
PROCEDURE DIVISION USING BI-CALL p-path p-kind p-info.
    CALL "bi_str" USING BI-CALL one-n s
    MOVE SPACES TO p-path
    MOVE 0 TO p-kind l
    IF s-i >= 1 AND s-i <= 1024
        MOVE s-i TO l
        MOVE g-heap(s-h:l) TO p-path(1:l)
    END-IF
    CALL "path_kind" USING p-path l p-kind p-info
    GOBACK.
END PROGRAM path_stat.

IDENTIFICATION DIVISION.
PROGRAM-ID. path_kind.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 probe PIC X(1028).
01 cwd   PIC X(4096).
01 cwd-flags BINARY-LONG VALUE 0.
01 cwd-len   BINARY-LONG VALUE 4096.
01 l     BINARY-LONG.
01 i     BINARY-LONG.
LINKAGE SECTION.
01 p-path PIC X(1028).
01 p-len  BINARY-LONG.
01 p-kind BINARY-LONG.
01 p-info PIC X(16).
PROCEDURE DIVISION USING p-path p-len p-kind p-info.
    MOVE 0 TO p-kind
    MOVE p-len TO l
    IF l < 1 GOBACK END-IF
    *> a NUL byte is never part of a path
    MOVE 0 TO i
    INSPECT p-path(1:l) TALLYING i FOR ALL x"00"
    IF i > 0 GOBACK END-IF
    MOVE p-path TO probe
    CALL "path_sys" USING probe
    CALL "CBL_CHECK_FILE_EXIST" USING probe p-info
    IF RETURN-CODE = 0
        MOVE 1 TO p-kind
        *> a directory is what can be changed into ("x/." exists for a
        *> plain file too in the browser's file system)
        CALL "CBL_GET_CURRENT_DIR" USING BY VALUE cwd-flags cwd-len BY REFERENCE cwd
        CALL "path_sys" USING cwd
        CALL "CBL_CHANGE_DIR" USING probe
        IF RETURN-CODE = 0
            MOVE 2 TO p-kind
            CALL "CBL_CHANGE_DIR" USING cwd
        END-IF
    END-IF
    MOVE 0 TO RETURN-CODE
    GOBACK.
END PROGRAM path_kind.

*> path_sys path: ready a path for GnuCOBOL's CBL_ routines, which turn a
*> one-character name into an empty one.
IDENTIFICATION DIVISION.
PROGRAM-ID. path_sys.
DATA DIVISION.
LINKAGE SECTION.
01 p-path PIC X(1028).
PROCEDURE DIVISION USING p-path.
    IF p-path(1:1) NOT = SPACE AND (p-path(2:1) = SPACE OR p-path(2:1) = x"00")
        IF p-path(1:1) = "/"
            MOVE "/." TO p-path(1:2)
        ELSE
            MOVE p-path(1:1) TO p-path(3:1)
            MOVE "./" TO p-path(1:2)
        END-IF
    END-IF
    GOBACK.
END PROGRAM path_sys.
