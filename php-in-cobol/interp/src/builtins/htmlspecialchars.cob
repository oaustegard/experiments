>>SOURCE FORMAT IS FREE
*> htmlspecialchars(string, flags, encoding, double_encode): the same as
*> htmlentities without the named entities for non-ASCII characters. The
*> work is done by bi_htmlentities, told by the html-mode flag.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_htmlspecialchars.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 html-mode PIC X EXTERNAL.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    MOVE "S" TO html-mode
    CALL "bi_htmlentities" USING BI-CALL
    MOVE " " TO html-mode
    GOBACK.
END PROGRAM bi_htmlspecialchars.
