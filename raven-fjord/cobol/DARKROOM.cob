      ******************************************************************
      * DARKROOM - turns the light that RAVEN measured into a picture. *
      *                                                                *
      * It adds strips of light together, spreads a soft glow around   *
      * bright areas, fits the range of light to the screen (a filmic  *
      * curve called AgX) and leaves bytes: red, green, blue, 255.     *
      *                                                                *
      *   OPEN    arg 1-2 width and height (up to 2,304,000 pixels)    *
      *   EXPOSE  arg 1-2 first and last row, 3 samples per pixel;     *
      *           adds the light in STRIP-TABLE to those rows          *
      *   DEVELOP makes the bytes from the light so far                *
      *   WHERE   returns the addresses of the strip and the bytes     *
      ******************************************************************
       IDENTIFICATION DIVISION.
       PROGRAM-ID. DARKROOM.
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01  STRIP-TABLE.
           05  STRIP           COMP-1 OCCURS 184320 TIMES.
       01  FILM-TABLE.
           05  FILM            OCCURS 2304000 TIMES.
               10  FILM-C      COMP-1 OCCURS 3 TIMES.
       01  LIGHT-TABLE.
           05  LIGHT           OCCURS 2304000 TIMES.
               10  LIGHT-C     COMP-1 OCCURS 3 TIMES.
       01  PLANE-TABLE.
           05  PLANE           COMP-1 OCCURS 2304000 TIMES.
       01  PICTURE-TABLE.
           05  PIXEL           OCCURS 2304000 TIMES.
               10  PIXEL-R     BINARY-CHAR UNSIGNED.
               10  PIXEL-G     BINARY-CHAR UNSIGNED.
               10  PIXEL-B     BINARY-CHAR UNSIGNED.
               10  PIXEL-A     BINARY-CHAR UNSIGNED.
       01  ROW-TABLE.
           05  ROW-SAMPLES     COMP-2 OCCURS 4000 TIMES.
       01  LINE-TABLE.
           05  LINE-A          COMP-2 OCCURS 5000 TIMES.
           05  LINE-B          COMP-2 OCCURS 5000 TIMES.
       01  WORK-FIELDS.
           05  PIC-W           BINARY-LONG.
           05  PIC-H           BINARY-LONG.
           05  PIXEL-COUNT     BINARY-LONG.
           05  X               BINARY-LONG.
           05  Y               BINARY-LONG.
           05  K               BINARY-LONG.
           05  KK              BINARY-LONG.
           05  C               BINARY-LONG.
           05  N               BINARY-LONG.
           05  PAD             BINARY-LONG.
           05  PASS-NO         BINARY-LONG.
           05  GLOW-NO         BINARY-LONG.
           05  RAD             BINARY-LONG.
           05  RADII.
               10  RADIUS-P    BINARY-LONG OCCURS 3 TIMES.
           05  FROM-I          BINARY-LONG.
           05  TO-I            BINARY-LONG.
           05  I               BINARY-LONG.
           05  AVG             COMP-2.
           05  SIGMA           COMP-2.
           05  SHARE           COMP-2.
           05  WIDE            COMP-2.
           05  TOTAL           COMP-2.
           05  R               COMP-2.
           05  G               COMP-2.
           05  B               COMP-2.
           05  TR              COMP-2.
           05  TG              COMP-2.
           05  TB              COMP-2.
           05  V               COMP-2.
           05  L               COMP-2.
       LINKAGE SECTION.
       01  REQUEST-BLOCK.
           05  JOB             PIC X(8).
           05  ARG             BINARY-LONG OCCURS 8 TIMES.
           05  ADDR            USAGE POINTER OCCURS 10 TIMES.
       PROCEDURE DIVISION USING REQUEST-BLOCK.
       MAIN-LINE.
           EVALUATE JOB
             WHEN "OPEN"     PERFORM OPEN-FILM
             WHEN "EXPOSE"   PERFORM EXPOSE-ROWS
             WHEN "DEVELOP"  PERFORM DEVELOP-FILM
             WHEN "WHERE"
               SET ADDR (1) TO ADDRESS OF STRIP-TABLE
               SET ADDR (2) TO ADDRESS OF PICTURE-TABLE
             WHEN OTHER      DISPLAY "DARKROOM: UNKNOWN JOB " JOB
           END-EVALUATE
           GOBACK.

       OPEN-FILM.
           MOVE ARG (1) TO PIC-W
           MOVE ARG (2) TO PIC-H
           COMPUTE PIXEL-COUNT = PIC-W * PIC-H
           PERFORM VARYING K FROM 1 BY 1 UNTIL K > PIXEL-COUNT
             MOVE 0 TO FILM-C (K 1) FILM-C (K 2) FILM-C (K 3)
           END-PERFORM
           PERFORM VARYING Y FROM 1 BY 1 UNTIL Y > PIC-H
             MOVE 0 TO ROW-SAMPLES (Y)
           END-PERFORM.

       EXPOSE-ROWS.
           COMPUTE KK = 0
           COMPUTE K = ARG (1) * PIC-W
           PERFORM VARYING Y FROM ARG (1) BY 1 UNTIL Y > ARG (2)
             ADD ARG (3) TO ROW-SAMPLES (Y + 1)
             PERFORM VARYING X FROM 1 BY 1 UNTIL X > PIC-W
               ADD 1 TO K
               PERFORM VARYING C FROM 1 BY 1 UNTIL C > 3
                 ADD 1 TO KK
                 COMPUTE FILM-C (K C) = FILM-C (K C)
                   + STRIP (KK) * ARG (3)
               END-PERFORM
             END-PERFORM
           END-PERFORM.

       DEVELOP-FILM.
           PERFORM VARYING C FROM 1 BY 1 UNTIL C > 3
             PERFORM VARYING GLOW-NO FROM 0 BY 1 UNTIL GLOW-NO > 3
               PERFORM LOAD-PLANE
               EVALUATE GLOW-NO
                 WHEN 0 MOVE 0.89 TO SHARE
                 WHEN 1 MOVE 0.05 TO SHARE
                        MOVE 4 TO SIGMA
                 WHEN 2 MOVE 0.035 TO SHARE
                        MOVE 18 TO SIGMA
                 WHEN 3 MOVE 0.025 TO SHARE
                        MOVE 70 TO SIGMA
               END-EVALUATE
               IF GLOW-NO = 0
                 PERFORM VARYING K FROM 1 BY 1 UNTIL K > PIXEL-COUNT
                   COMPUTE LIGHT-C (K C) = PLANE (K) * SHARE
                 END-PERFORM
               ELSE
                 PERFORM BLUR-PLANE
                 PERFORM VARYING K FROM 1 BY 1 UNTIL K > PIXEL-COUNT
                   COMPUTE LIGHT-C (K C) = LIGHT-C (K C)
                     + PLANE (K) * SHARE
                 END-PERFORM
               END-IF
             END-PERFORM
           END-PERFORM
           PERFORM VARYING K FROM 1 BY 1 UNTIL K > PIXEL-COUNT
             PERFORM TONE-PIXEL
           END-PERFORM.

      * One colour, averaged over the samples each row has had
       LOAD-PLANE.
           MOVE 0 TO K
           PERFORM VARYING Y FROM 1 BY 1 UNTIL Y > PIC-H
             MOVE 0 TO AVG
             IF ROW-SAMPLES (Y) > 0
               COMPUTE AVG = 1 / ROW-SAMPLES (Y)
             END-IF
             PERFORM VARYING X FROM 1 BY 1 UNTIL X > PIC-W
               ADD 1 TO K
               COMPUTE PLANE (K) = FILM-C (K C) * AVG
             END-PERFORM
           END-PERFORM.

      * Three box blurs in a row come close to a Gaussian blur.
       BLUR-PLANE.
           COMPUTE SIGMA = SIGMA * PIC-H / 1000
           COMPUTE WIDE = FUNCTION SQRT (4 * SIGMA * SIGMA + 1)
           COMPUTE RAD = FUNCTION INTEGER ((WIDE - 1) / 2)
           COMPUTE N = FUNCTION INTEGER (0.5 + (12 * SIGMA * SIGMA
             - 3 * (2 * RAD + 1) * (2 * RAD + 1)
             - 12 * (2 * RAD + 1) - 9) / (-8 * RAD - 8))
           PERFORM VARYING PASS-NO FROM 1 BY 1 UNTIL PASS-NO > 3
             MOVE RAD TO RADIUS-P (PASS-NO)
             IF PASS-NO > N
               ADD 1 TO RADIUS-P (PASS-NO)
             END-IF
           END-PERFORM
           COMPUTE PAD = RADIUS-P (1) + RADIUS-P (2) + RADIUS-P (3)
           MOVE PIC-W TO N
           PERFORM VARYING Y FROM 0 BY 1 UNTIL Y >= PIC-H
             COMPUTE K = Y * PIC-W
             PERFORM VARYING X FROM 1 BY 1 UNTIL X > PIC-W
               MOVE PLANE (K + X) TO LINE-A (PAD + X)
             END-PERFORM
             PERFORM BLUR-LINE
             PERFORM VARYING X FROM 1 BY 1 UNTIL X > PIC-W
               MOVE LINE-A (PAD + X) TO PLANE (K + X)
             END-PERFORM
           END-PERFORM
           MOVE PIC-H TO N
           PERFORM VARYING X FROM 1 BY 1 UNTIL X > PIC-W
             MOVE X TO K
             PERFORM VARYING Y FROM 1 BY 1 UNTIL Y > PIC-H
               MOVE PLANE (K) TO LINE-A (PAD + Y)
               ADD PIC-W TO K
             END-PERFORM
             PERFORM BLUR-LINE
             MOVE X TO K
             PERFORM VARYING Y FROM 1 BY 1 UNTIL Y > PIC-H
               MOVE LINE-A (PAD + Y) TO PLANE (K)
               ADD PIC-W TO K
             END-PERFORM
           END-PERFORM.

      * LINE-A holds N values after PAD empty places. Mirror the ends
      * outward, then blur three times.
       BLUR-LINE.
           PERFORM VARYING I FROM 1 BY 1 UNTIL I > PAD
             COMPUTE FROM-I = PAD + FUNCTION MIN (I N)
             COMPUTE TO-I = PAD + 1 - I
             MOVE LINE-A (FROM-I) TO LINE-A (TO-I)
             COMPUTE FROM-I = PAD + N + 1 - FUNCTION MIN (I N)
             COMPUTE TO-I = PAD + N + I
             MOVE LINE-A (FROM-I) TO LINE-A (TO-I)
           END-PERFORM
           MOVE 1 TO FROM-I
           COMPUTE TO-I = N + 2 * PAD
           PERFORM VARYING PASS-NO FROM 1 BY 1 UNTIL PASS-NO > 3
             MOVE RADIUS-P (PASS-NO) TO RAD
             ADD RAD TO FROM-I
             SUBTRACT RAD FROM TO-I
             MOVE 0 TO TOTAL
             COMPUTE I = FROM-I - RAD
             PERFORM UNTIL I >= FROM-I + RAD
               ADD LINE-A (I) TO TOTAL
               ADD 1 TO I
             END-PERFORM
             PERFORM VARYING I FROM FROM-I BY 1 UNTIL I > TO-I
               ADD LINE-A (I + RAD) TO TOTAL
               COMPUTE LINE-B (I) = TOTAL / (2 * RAD + 1)
               SUBTRACT LINE-A (I - RAD) FROM TOTAL
             END-PERFORM
             PERFORM VARYING I FROM FROM-I BY 1 UNTIL I > TO-I
               MOVE LINE-B (I) TO LINE-A (I)
             END-PERFORM
           END-PERFORM.

      * AgX: bright light fades toward white the way it does on film.
       TONE-PIXEL.
           COMPUTE TR = LIGHT-C (K 1) * 1.15
           COMPUTE TG = LIGHT-C (K 2) * 1.15
           COMPUTE TB = LIGHT-C (K 3) * 1.15
           COMPUTE V = 0.842479 * TR + 0.0784336 * TG + 0.0792237 * TB
           PERFORM FILM-CURVE
           MOVE V TO R
           COMPUTE V = 0.0423283 * TR + 0.878469 * TG + 0.0791661 * TB
           PERFORM FILM-CURVE
           MOVE V TO G
           COMPUTE V = 0.0423757 * TR + 0.0784336 * TG + 0.879142 * TB
           PERFORM FILM-CURVE
           MOVE V TO B
      *    A little more colour, then back to screen colours
           COMPUTE L = 0.2126 * R + 0.7152 * G + 0.0722 * B
           COMPUTE R = L + (R - L) * 1.35
           COMPUTE G = L + (G - L) * 1.35
           COMPUTE B = L + (B - L) * 1.35
           COMPUTE V = 1.196879 * R - 0.098021 * G
             - 0.099030 * B
           PERFORM TO-BYTE
           MOVE V TO PIXEL-R (K)
           COMPUTE V = -0.052897 * R + 1.151903 * G
             - 0.098961 * B
           PERFORM TO-BYTE
           MOVE V TO PIXEL-G (K)
           COMPUTE V = -0.052972 * R - 0.098044 * G
             + 1.151075 * B
           PERFORM TO-BYTE
           MOVE V TO PIXEL-B (K)
           MOVE 255 TO PIXEL-A (K).

       FILM-CURVE.
           COMPUTE V = (FUNCTION LOG (FUNCTION MAX (V 0.0000000001))
             / 0.693147180559945 + 12.47393) / 16.5
           COMPUTE V = FUNCTION MAX (0 FUNCTION MIN (1 V))
           COMPUTE V = (((((15.5 * V - 40.14) * V + 31.96) * V - 6.868)
             * V + 0.4298) * V + 0.1191) * V - 0.00232
           COMPUTE V = FUNCTION MAX (V 0) ** 1.18.

       TO-BYTE.
           COMPUTE V = FUNCTION INTEGER (FUNCTION MAX (0
             FUNCTION MIN (1 V)) * 255 + 0.5).
       END PROGRAM DARKROOM.
