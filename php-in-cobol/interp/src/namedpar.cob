>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. np_lookup.
*> Parameter names and default values of builtin functions, used to bind
*> named arguments (compile time). pidx is 1-based; pok = 0 when there is no
*> such parameter. pdl = 0 means the parameter has no default.
DATA DIVISION.
WORKING-STORAGE SECTION.
LINKAGE SECTION.
01 fname PIC X(64).
01 pidx  BINARY-LONG.
01 pname PIC X(16).
01 pnl   BINARY-LONG.
01 pdef  PIC X(8).
01 pdl   BINARY-LONG.
01 pok   BINARY-LONG.
PROCEDURE DIVISION USING fname pidx pname pnl pdef pdl pok.
    MOVE 0 TO pok pnl pdl
    MOVE SPACES TO pname pdef
    EVALUATE FUNCTION TRIM(fname)
        WHEN "str_getcsv"
            EVALUATE pidx
                WHEN 1
                    MOVE "string" TO pname
                    MOVE 6 TO pnl
                    MOVE 1 TO pok
                WHEN 2
                    MOVE "separator" TO pname
                    MOVE 9 TO pnl
                    MOVE "," TO pdef
                    MOVE 1 TO pdl
                    MOVE 1 TO pok
                WHEN 3
                    MOVE "enclosure" TO pname
                    MOVE 9 TO pnl
                    MOVE '"' TO pdef
                    MOVE 1 TO pdl
                    MOVE 1 TO pok
                WHEN 4
                    MOVE "escape" TO pname
                    MOVE 6 TO pnl
                    MOVE X"5C" TO pdef
                    MOVE 1 TO pdl
                    MOVE 1 TO pok
            END-EVALUATE
        WHEN "dirname"
            EVALUATE pidx
                WHEN 1
                    MOVE "path" TO pname
                    MOVE 4 TO pnl
                    MOVE 1 TO pok
                WHEN 2
                    MOVE "levels" TO pname
                    MOVE 6 TO pnl
                    MOVE "1" TO pdef
                    MOVE 1 TO pdl
                    MOVE 1 TO pok
            END-EVALUATE
        WHEN "prev"
        WHEN "next"
        WHEN "reset"
        WHEN "end"
            IF pidx = 1
                MOVE "array" TO pname
                MOVE 5 TO pnl
                MOVE 1 TO pok
            END-IF
        WHEN "array_unique"
            EVALUATE pidx
                WHEN 1
                    MOVE "array" TO pname
                    MOVE 5 TO pnl
                    MOVE 1 TO pok
                WHEN 2
                    MOVE "flags" TO pname
                    MOVE 5 TO pnl
                    MOVE "2" TO pdef
                    MOVE 1 TO pdl
                    MOVE 1 TO pok
            END-EVALUATE
        WHEN "ob_start"
            EVALUATE pidx
                WHEN 1
                    MOVE "callback" TO pname
                    MOVE 8 TO pnl
                    MOVE 1 TO pok
                WHEN 2
                    MOVE "chunk_size" TO pname
                    MOVE 10 TO pnl
                    MOVE "0" TO pdef
                    MOVE 1 TO pdl
                    MOVE 1 TO pok
                WHEN 3
                    MOVE "flags" TO pname
                    MOVE 5 TO pnl
                    MOVE "112" TO pdef
                    MOVE 3 TO pdl
                    MOVE 1 TO pok
            END-EVALUATE
    END-EVALUATE
    GOBACK.
END PROGRAM np_lookup.
