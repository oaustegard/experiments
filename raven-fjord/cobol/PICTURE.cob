      ******************************************************************
      * PICTURE - runs RAVEN and DARKROOM and saves the picture.       *
      *                                                                *
      *   ./raven 960 600 6 raven.bmp                                  *
      *   width, height, samples per pixel (more is cleaner), file     *
      ******************************************************************
       IDENTIFICATION DIVISION.
       PROGRAM-ID. PICTURE-MAKER.
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01  ARGUMENT            PIC X(200).
       01  FILE-TITLE          PIC X(200) VALUE "raven.bmp".
       01  WIDTH-PX            BINARY-LONG VALUE 960.
       01  HEIGHT-PX           BINARY-LONG VALUE 600.
       01  SAMPLES             BINARY-LONG VALUE 6.
       01  RAVEN-REQUEST.
           05  RJOB            PIC X(8).
           05  RARG            BINARY-LONG OCCURS 8 TIMES.
           05  RADDR           USAGE POINTER OCCURS 10 TIMES.
       01  ROOM-REQUEST.
           05  DJOB            PIC X(8).
           05  DARG            BINARY-LONG OCCURS 8 TIMES.
           05  DADDR           USAGE POINTER OCCURS 10 TIMES.
       01  ROW-1               BINARY-LONG.
       01  ROW-2               BINARY-LONG.
       01  STRIP-BYTES         BINARY-LONG.
       01  PX                  BINARY-LONG.
       01  PY                  BINARY-LONG.
       01  PK                  BINARY-LONG.
       01  PO                  BINARY-LONG.
       01  ROW-BYTES           BINARY-LONG.
       01  FILE-NO             PIC X(4) COMP-X.
       01  OFFSET              PIC X(8) COMP-X VALUE 0.
       01  BYTE-CT             PIC X(4) COMP-X.
       01  FOR-WRITING         PIC X COMP-X VALUE 2.
       01  NO-FLAG             PIC X COMP-X VALUE 0.
       01  BMP-HEADER.
           05  FILLER          PIC XX VALUE "BM".
           05  BMP-SIZE        BINARY-LONG.
           05  FILLER          BINARY-LONG VALUE 0.
           05  FILLER          BINARY-LONG VALUE 54.
           05  FILLER          BINARY-LONG VALUE 40.
           05  BMP-W           BINARY-LONG.
           05  BMP-H           BINARY-LONG.
           05  FILLER          BINARY-SHORT VALUE 1.
           05  FILLER          BINARY-SHORT VALUE 24.
           05  FILLER          BINARY-LONG VALUE 0.
           05  BMP-DATA        BINARY-LONG.
           05  FILLER          BINARY-LONG VALUE 0.
           05  FILLER          BINARY-LONG VALUE 0.
           05  FILLER          BINARY-LONG VALUE 0.
           05  FILLER          BINARY-LONG VALUE 0.
       01  BMP-ROW             PIC X(6000).
       LINKAGE SECTION.
       01  FROM-STRIP          PIC X(737280).
       01  TO-STRIP            PIC X(737280).
       01  DEVELOPED.
           05  DEVELOPED-PIXEL OCCURS 2304000 TIMES.
               10  DR          PIC X.
               10  DG          PIC X.
               10  DB          PIC X.
               10  FILLER      PIC X.
       PROCEDURE DIVISION.
       MAIN-LINE.
           PERFORM READ-ARGUMENTS
           MOVE 0 TO RARG (1)
           MOVE 255 TO RARG (2)
           MOVE "SKY" TO RJOB
           PERFORM RUN-RAVEN
           MOVE "AMBIENT" TO RJOB
           PERFORM RUN-RAVEN
           MOVE 0 TO RARG (1)
           MOVE 2063 TO RARG (2)
           MOVE "LAND" TO RJOB
           PERFORM RUN-RAVEN
           MOVE 1 TO RARG (1)
           MOVE 2200000 TO RARG (2)
           MOVE "RAIN" TO RJOB
           PERFORM RUN-RAVEN
           MOVE "SHADOWS" TO RJOB
           PERFORM RUN-RAVEN
           MOVE "MODEL" TO RJOB
           PERFORM RUN-RAVEN
           MOVE "TREE" TO RJOB
           PERFORM RUN-RAVEN
           MOVE "WHERE" TO RJOB DJOB
           PERFORM RUN-RAVEN
           CALL "DARKROOM" USING ROOM-REQUEST
           SET ADDRESS OF FROM-STRIP TO RADDR (9)
           SET ADDRESS OF TO-STRIP TO DADDR (1)
           SET ADDRESS OF DEVELOPED TO DADDR (2)
           MOVE WIDTH-PX TO DARG (1) RARG (1)
           MOVE HEIGHT-PX TO DARG (2) RARG (2)
           MOVE "OPEN" TO DJOB
           CALL "DARKROOM" USING ROOM-REQUEST
           MOVE SAMPLES TO DARG (3) RARG (5)
           MOVE 0 TO RARG (6)
           DISPLAY FUNCTION CURRENT-DATE (9:6) " PAINT"
           PERFORM VARYING ROW-1 FROM 0 BY 16 UNTIL ROW-1 >= HEIGHT-PX
             COMPUTE ROW-2 = FUNCTION MIN (ROW-1 + 15 HEIGHT-PX - 1)
             MOVE ROW-1 TO RARG (3) DARG (1)
             MOVE ROW-2 TO RARG (4) DARG (2)
             MOVE "PAINT" TO RJOB
             CALL "RAVEN" USING RAVEN-REQUEST
             COMPUTE STRIP-BYTES = (ROW-2 - ROW-1 + 1) * WIDTH-PX * 12
             MOVE FROM-STRIP (1:STRIP-BYTES) TO TO-STRIP (1:STRIP-BYTES)
             MOVE "EXPOSE" TO DJOB
             CALL "DARKROOM" USING ROOM-REQUEST
           END-PERFORM
           DISPLAY FUNCTION CURRENT-DATE (9:6) " DEVELOP"
           MOVE "DEVELOP" TO DJOB
           CALL "DARKROOM" USING ROOM-REQUEST
           PERFORM SAVE-PICTURE
           DISPLAY FUNCTION CURRENT-DATE (9:6) " SAVED "
             FUNCTION TRIM (FILE-TITLE)
           STOP RUN.

       RUN-RAVEN.
           DISPLAY FUNCTION CURRENT-DATE (9:6) " " RJOB
           CALL "RAVEN" USING RAVEN-REQUEST.

       READ-ARGUMENTS.
           ACCEPT ARGUMENT FROM ARGUMENT-VALUE
             ON EXCEPTION EXIT PARAGRAPH
           END-ACCEPT
           COMPUTE WIDTH-PX = FUNCTION NUMVAL (ARGUMENT)
           ACCEPT ARGUMENT FROM ARGUMENT-VALUE
             ON EXCEPTION EXIT PARAGRAPH
           END-ACCEPT
           COMPUTE HEIGHT-PX = FUNCTION NUMVAL (ARGUMENT)
           ACCEPT ARGUMENT FROM ARGUMENT-VALUE
             ON EXCEPTION EXIT PARAGRAPH
           END-ACCEPT
           COMPUTE SAMPLES = FUNCTION NUMVAL (ARGUMENT)
           ACCEPT ARGUMENT FROM ARGUMENT-VALUE
             ON EXCEPTION EXIT PARAGRAPH
           END-ACCEPT
           MOVE ARGUMENT TO FILE-TITLE
           IF WIDTH-PX < 48 OR WIDTH-PX > 1920 OR HEIGHT-PX < 30
               OR HEIGHT-PX > 1200 OR SAMPLES < 1
             DISPLAY "SIZE MUST BE 48-1920 BY 30-1200, SAMPLES 1 OR UP"
             STOP RUN RETURNING 1
           END-IF.

      * A Windows bitmap: a header, then the rows from bottom to top
       SAVE-PICTURE.
           COMPUTE ROW-BYTES =
             FUNCTION INTEGER ((WIDTH-PX * 3 + 3) / 4) * 4
           MOVE WIDTH-PX TO BMP-W
           MOVE HEIGHT-PX TO BMP-H
           COMPUTE BMP-DATA = ROW-BYTES * HEIGHT-PX
           COMPUTE BMP-SIZE = BMP-DATA + 54
           CALL "CBL_CREATE_FILE" USING FILE-TITLE FOR-WRITING
             NO-FLAG NO-FLAG FILE-NO
           IF RETURN-CODE NOT = 0
             DISPLAY "CANNOT WRITE " FUNCTION TRIM (FILE-TITLE)
             STOP RUN RETURNING 1
           END-IF
           MOVE 54 TO BYTE-CT
           CALL "CBL_WRITE_FILE" USING FILE-NO OFFSET BYTE-CT
             NO-FLAG BMP-HEADER
           ADD 54 TO OFFSET
           MOVE ROW-BYTES TO BYTE-CT
           MOVE LOW-VALUES TO BMP-ROW
           PERFORM VARYING PY FROM HEIGHT-PX BY -1 UNTIL PY < 1
             COMPUTE PK = (PY - 1) * WIDTH-PX
             MOVE 1 TO PO
             PERFORM VARYING PX FROM 1 BY 1 UNTIL PX > WIDTH-PX
               ADD 1 TO PK
               MOVE DB (PK) TO BMP-ROW (PO:1)
               MOVE DG (PK) TO BMP-ROW (PO + 1:1)
               MOVE DR (PK) TO BMP-ROW (PO + 2:1)
               ADD 3 TO PO
             END-PERFORM
             CALL "CBL_WRITE_FILE" USING FILE-NO OFFSET BYTE-CT
               NO-FLAG BMP-ROW
             ADD ROW-BYTES TO OFFSET
           END-PERFORM
           CALL "CBL_CLOSE_FILE" USING FILE-NO.
       END PROGRAM PICTURE-MAKER.
