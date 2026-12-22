*> Parser helper paragraphs. Re-run TK-LOAD after every CALL to another
*> parser program: the cursor g-pos has moved.
TK-LOAD.
    MOVE tk-type(g-pos) TO cur-type
    MOVE tk-off(g-pos) TO cur-off
    MOVE tk-len(g-pos) TO cur-len
    MOVE tk-line(g-pos) TO cur-line
    MOVE SPACES TO cur-text
    IF (cur-type = TK-OP OR cur-type = TK-IDENT) AND cur-len > 0 AND cur-len <= 40
        IF cur-type = TK-IDENT
            MOVE FUNCTION LOWER-CASE(g-heap(cur-off:cur-len)) TO cur-text
        ELSE
            MOVE g-heap(cur-off:cur-len) TO cur-text
        END-IF
    END-IF.

TK-NEXT.
    IF g-pos < g-ntok ADD 1 TO g-pos END-IF
    PERFORM TK-LOAD.

*> consume operator `want` or report a parse error
EXPECT.
    IF cur-type = TK-OP AND cur-text = want
        PERFORM TK-NEXT
    ELSE
        PERFORM SYNTAX-ERROR
    END-IF.

SYNTAX-ERROR.
    IF g-halt = 0
        IF g-brerr-tok > 0 AND g-pos >= g-brerr-tok
            *> the lexer found a bad bracket at or before this token
            CALL "err_parse_msg" USING cur-line g-brmsg
        ELSE
            CALL "tk_syntax" USING g-pos cur-line
        END-IF
    END-IF
    MOVE g-ntok TO g-pos
    PERFORM TK-LOAD.

NEW-NODE.
    IF g-nnode >= 299999
        CALL "rt_fatal_msg" USING "program too large\"
        MOVE 1 TO new-idx
    ELSE
        ADD 1 TO g-nnode
        MOVE new-kind TO n-kind(g-nnode)
        MOVE 0 TO n-a(g-nnode) n-b(g-nnode) n-c(g-nnode) n-d(g-nnode)
                  n-next(g-nnode) n-v(g-nnode) n-ns(g-nnode)
        MOVE cur-line TO n-line(g-nnode)
        MOVE g-nnode TO new-idx
    END-IF.
