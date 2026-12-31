      ******************************************************************
      * RAVEN - a raven on a rock above a fjord at low sun.            *
      *                                                                *
      * No drawing, model, texture or height map goes in: the program  *
      * computes the sky, raises mountains, lets 2.2 million raindrops *
      * erode them, dresses the bird in feathers and follows light     *
      * paths through the lot. It is a port of ../raven.cpp and uses   *
      * the same random numbers, so both make the same picture.        *
      *                                                                *
      * The caller fills in REQUEST and calls once per job:            *
      *   SKY     arg 1-2 first and last row of the sky table (0-255)  *
      *   AMBIENT the light that arrives from the whole sky            *
      *   LAND    arg 1-2 first and last row of the map (0-2063)       *
      *   RAIN    arg 1-2 first and last raindrop (1-2200000)          *
      *   SHADOWS where the mountains shade each other                 *
      *   MODEL   the raven and its rock, as triangles                 *
      *   TREE    sorts the triangles into boxes for fast searching    *
      *   PAINT   arg 1-2 width and height, 3-4 first and last row,    *
      *           5 samples per pixel, 6 pass number (0, 1, 2 ...)     *
      *   WHERE   returns the addresses of the tables                  *
      ******************************************************************
       IDENTIFICATION DIVISION.
       PROGRAM-ID. RAVEN.
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       78  PIE                 VALUE 3.14159265358979.
       78  MAP-W               VALUE 1500.
       78  MAP-L               VALUE 2064.
       78  MAP-CELLS           VALUE 3096000.
       78  MAX-VERTS           VALUE 640000.
       78  MAX-TRIS            VALUE 1000000.
       78  MAX-NODES           VALUE 800000.
       78  STRIP-SIZE          VALUE 184320.
      * Materials
       78  SKIN                VALUE 0.
       78  PLUME               VALUE 1.
       78  BILL                VALUE 2.
       78  EYE                 VALUE 3.
       78  SHANK               VALUE 4.
       78  ROCK                VALUE 5.
      * What the hash multiplies x, y and z by
       78  HASH-X              VALUE 374761393.
       78  HASH-Y              VALUE 668265263.
       78  HASH-Z              VALUE 3421609822.
       78  WORD-MASK           VALUE 4294967295.

      * The land: height, height of the shadow above it, openness.
      * One cell is 8 metres.
       01  LAND-TABLE.
           05  LAND-H          COMP-1 OCCURS 3096000 TIMES.
       01  SHADE-TABLE.
           05  SHADE-H         COMP-1 OCCURS 3096000 TIMES.
       01  OPEN-TABLE.
           05  OPEN-V          COMP-1 OCCURS 3096000 TIMES.
       01  SKY-TABLE.
           05  SKY-TEXEL       OCCURS 131072 TIMES.
               10  SKY-R       COMP-1.
               10  SKY-G       COMP-1.
               10  SKY-B       COMP-1.
       01  VERTEX-TABLE.
           05  VERTEX          OCCURS 640000 TIMES.
               10  VPX         COMP-1.
               10  VPY         COMP-1.
               10  VPZ         COMP-1.
               10  VNX         COMP-1.
               10  VNY         COMP-1.
               10  VNZ         COMP-1.
               10  VTU         COMP-1.
               10  VTV         COMP-1.
       01  TRIANGLE-TABLE.
           05  TRIANGLE        OCCURS 1000000 TIMES.
               10  TRA         BINARY-LONG.
               10  TRB         BINARY-LONG.
               10  TRC         BINARY-LONG.
               10  TRM         BINARY-LONG.
               10  TRID        COMP-1.
       01  NODE-TABLE.
           05  NODE            OCCURS 800000 TIMES.
               10  LOX         COMP-1.
               10  LOY         COMP-1.
               10  LOZ         COMP-1.
               10  HIX         COMP-1.
               10  HIY         COMP-1.
               10  HIZ         COMP-1.
               10  NFIRST      BINARY-LONG.
               10  NCOUNT      BINARY-LONG.
       01  STRIP-TABLE.
           05  STRIP           COMP-1 OCCURS 184320 TIMES.
       01  COUNTS.
           05  VERTS           BINARY-LONG VALUE 0.
           05  TRIS            BINARY-LONG VALUE 0.
           05  NODES           BINARY-LONG VALUE 0.
           05  PLUMES          BINARY-LONG VALUE 0.
      * Only the TREE and MODEL jobs use these
       01  CENTRE-TABLE.
           05  CENTRE          OCCURS 1000000 TIMES.
               10  CEN         COMP-1 OCCURS 3 TIMES.
               10  CORD        BINARY-LONG.
       01  NORMAL-TABLE.
           05  NORMAL-SUM      OCCURS 384400 TIMES.
               10  NSX         COMP-1.
               10  NSY         COMP-1.
               10  NSZ         COMP-1.
       01  PLUME-TABLE.
           05  PLUME-ROOT      OCCURS 4000 TIMES.
               10  PRX         COMP-2.
               10  PRY         COMP-2.
               10  PRZ         COMP-2.
               10  PRL         COMP-2.
       01  BUILD-STACK.
           05  BUILD-ENTRY     OCCURS 100 TIMES.
               10  BSN         BINARY-LONG.
               10  BSB         BINARY-LONG.
               10  BSE         BINARY-LONG.
       01  TREE-STACK.
           05  TSK             BINARY-LONG OCCURS 100 TIMES.
       01  SHEAR-TABLE.
           05  SHEAR           COMP-2 OCCURS 2100 TIMES.
      * The spine of the feather or tube being made
       01  SPINE-TABLE.
           05  SPINE           OCCURS 30 TIMES.
               10  FCX         COMP-2.
               10  FCY         COMP-2.
               10  FCZ         COMP-2.
               10  FUX         COMP-2.
               10  FUY         COMP-2.
               10  FUZ         COMP-2.
               10  FRR         COMP-2.
      * The raven's body: eight spheres joined by cones (x, y, radius)
       01  BODY-VALUES.
           05  FILLER PIC X(15) VALUE "+21500+15000030".
           05  FILLER PIC X(15) VALUE "+13000+19500066".
           05  FILLER PIC X(15) VALUE "+03000+23800092".
           05  FILLER PIC X(15) VALUE "-05500+28500094".
           05  FILLER PIC X(15) VALUE "-11800+35500070".
           05  FILLER PIC X(15) VALUE "-15800+41200053".
           05  FILLER PIC X(15) VALUE "-18800+44300047".
           05  FILLER PIC X(15) VALUE "-22200+44400031".
       01  BODY-DIGITS REDEFINES BODY-VALUES.
           05  BODY-DIGIT      OCCURS 8 TIMES.
               10  BDX         PIC SV9(5) SIGN LEADING SEPARATE.
               10  BDY         PIC SV9(5) SIGN LEADING SEPARATE.
               10  BDR         PIC V9(3).
       01  BODY-TABLE.
           05  BODY-PART       OCCURS 8 TIMES.
               10  BPX         COMP-2.
               10  BPY         COMP-2.
               10  BPR         COMP-2.
               10  BQX         COMP-2.
               10  BQY         COMP-2.
               10  BQQ         COMP-2.
               10  BQR         COMP-2.

       01  RANDOM-NUMBERS.
           05  RS              BINARY-DOUBLE VALUE 777.
           05  RV              COMP-2.
           05  RAIN-SEED       BINARY-DOUBLE VALUE 12345.
       01  NOISE-FIELDS.
           05  NX              COMP-2.
           05  NY              COMP-2.
           05  NZ              COMP-2.
           05  NV              COMP-2.
           05  NI              BINARY-DOUBLE.
           05  NJ              BINARY-DOUBLE.
           05  NK              BINARY-DOUBLE.
           05  NFX             COMP-2.
           05  NFY             COMP-2.
           05  NFZ             COMP-2.
           05  NP              COMP-2.
           05  NQ              COMP-2.
           05  NC              BINARY-DOUBLE.
           05  NC1             COMP-2.
           05  NC2             COMP-2.
           05  NC3             COMP-2.
           05  HC              BINARY-DOUBLE.
           05  HU              BINARY-DOUBLE.
           05  HV              COMP-2.
           05  QX              COMP-2.
           05  QY              COMP-2.
           05  QZ              COMP-2.
           05  QO              BINARY-LONG.
           05  QN              BINARY-LONG.
           05  QV              COMP-2.
           05  QA              COMP-2.
           05  QT              COMP-2.
           05  QW              COMP-2.
           05  QR              COMP-2.
       01  SMOOTH-FIELDS.
           05  S1              COMP-2.
           05  S2              COMP-2.
           05  S3              COMP-2.
           05  SV              COMP-2.
       01  SUN-FIELDS.
           05  SUN-X           COMP-2.
           05  SUN-Y           COMP-2.
           05  SUN-Z           COMP-2.
           05  SUN-R           COMP-2.
           05  SUN-G           COMP-2.
           05  SUN-B           COMP-2.
           05  AMB-R           COMP-2 VALUE 0.
           05  AMB-G           COMP-2 VALUE 0.
           05  AMB-B           COMP-2 VALUE 0.
           05  SUN-READY       BINARY-LONG VALUE 0.
      * Optical depth from a point to the sun
       01  DEPTH-FIELDS.
           05  DPX             COMP-2.
           05  DPY             COMP-2.
           05  DPZ             COMP-2.
           05  ODR             COMP-2.
           05  ODG             COMP-2.
           05  ODB             COMP-2.
           05  DPB             COMP-2.
           05  DPT             COMP-2.
           05  DPU             COMP-2.
           05  DPS             COMP-2.
           05  DPD             COMP-2.
           05  DPH             COMP-2.
           05  DPR             COMP-2.
           05  DPM             COMP-2.
           05  DPN             BINARY-LONG.
       01  SCATTER-FIELDS.
           05  HGC             COMP-2.
           05  HGG             COMP-2.
           05  HGV             COMP-2.
           05  HGW             COMP-2.
       01  SKY-FIELDS.
           05  KDX             COMP-2.
           05  KDY             COMP-2.
           05  KDZ             COMP-2.
           05  KB              COMP-2.
           05  KT              COMP-2.
           05  KU              COMP-2.
           05  KS              COMP-2.
           05  KD              COMP-2.
           05  KH              COMP-2.
           05  KR              COMP-2.
           05  KM              COMP-2.
           05  KPR             COMP-2.
           05  KPM             COMP-2.
           05  KC              COMP-2.
           05  KOR             COMP-2.
           05  KOG             COMP-2.
           05  KOB             COMP-2.
           05  KLR             COMP-2.
           05  KLG             COMP-2.
           05  KLB             COMP-2.
           05  KN              BINARY-LONG.
           05  KE              COMP-2.
           05  KA              COMP-2.
           05  KI              BINARY-LONG.
           05  KJ              BINARY-LONG.
           05  KP              BINARY-LONG.
      * Looking up the sky: direction in, colour out
       01  LOOK-FIELDS.
           05  LDX             COMP-2.
           05  LDY             COMP-2.
           05  LDZ             COMP-2.
           05  LCR             COMP-2.
           05  LCG             COMP-2.
           05  LCB             COMP-2.
           05  LAZ             COMP-2.
           05  LUU             COMP-2.
           05  LVV             COMP-2.
           05  LI              BINARY-LONG.
           05  LJ              BINARY-LONG.
           05  LK              BINARY-LONG.
           05  LK2             BINARY-LONG.
           05  LW1             COMP-2.
           05  LW2             COMP-2.
           05  LW3             COMP-2.
           05  LW4             COMP-2.
           05  CLX             COMP-2.
           05  CLZ             COMP-2.
           05  CLT             COMP-2.
           05  CLW             COMP-2.
           05  CLV             COMP-2.
           05  CLA             COMP-2.
           05  CL1             COMP-2.
           05  CLC             COMP-2.
           05  SHOW-DISK       BINARY-LONG.
      * Reading the map: x and z in metres in, table index and weights
       01  MAP-FIELDS.
           05  MX              COMP-2.
           05  MZ              COMP-2.
           05  MA              COMP-2.
           05  MB              COMP-2.
           05  MK              BINARY-LONG.
           05  MI              BINARY-LONG.
           05  MJ              BINARY-LONG.
           05  MV              COMP-2.
           05  MW1             COMP-2.
           05  MW2             COMP-2.
           05  MW3             COMP-2.
           05  MW4             COMP-2.
       01  LAND-FIELDS.
           05  AX              COMP-2.
           05  AZ              COMP-2.
           05  AWX             COMP-2.
           05  AWZ             COMP-2.
           05  AD              COMP-2.
           05  AR              COMP-2.
           05  AH              COMP-2.
           05  AI              BINARY-LONG.
           05  AJ              BINARY-LONG.
           05  AK              BINARY-LONG.
           05  AN              BINARY-LONG.
           05  AM              BINARY-LONG.
           05  AF              COMP-2.
           05  ASUM            COMP-2.
           05  ASTEP           COMP-2.
           05  ADROP           COMP-2.
       01  RAIN-FIELDS.
           05  DX              COMP-2.
           05  DZ              COMP-2.
           05  DDX             COMP-2.
           05  DDZ             COMP-2.
           05  DSPEED          COMP-2.
           05  DWATER          COMP-2.
           05  DLOAD           COMP-2.
           05  DROP            BINARY-LONG.
           05  DSTEP           BINARY-LONG.
           05  DDONE           BINARY-LONG.
           05  DI              BINARY-LONG.
           05  DJ              BINARY-LONG.
           05  DK              BINARY-LONG.
           05  DK2             BINARY-LONG.
           05  DA              COMP-2.
           05  DB              COMP-2.
           05  DC              COMP-2.
           05  DE1             COMP-2.
           05  DGX             COMP-2.
           05  DGZ             COMP-2.
           05  DH0             COMP-2.
           05  DH1             COMP-2.
           05  DDH             COMP-2.
           05  DLEN            COMP-2.
           05  DCAP            COMP-2.
           05  DQ              COMP-2.
      * Ground height with boulders and trees on it
       01  GROUND-FIELDS.
           05  GX              COMP-2.
           05  GZ              COMP-2.
           05  GT              COMP-2.
           05  GV              COMP-2.
           05  GB              COMP-2.
           05  GA              COMP-2.
           05  GTREE           COMP-2.
           05  TX              COMP-2.
           05  TZ              COMP-2.
           05  TV              COMP-2.
           05  TFX             COMP-2.
           05  TFZ             COMP-2.
           05  TI              BINARY-LONG.
           05  TJ              BINARY-LONG.
           05  TA              BINARY-LONG.
           05  TB              BINARY-LONG.
           05  TDX             COMP-2.
           05  TDZ             COMP-2.
           05  TQ              COMP-2.
      * A ray over the land: origin, direction, colour
       01  RAY-FIELDS.
           05  ROX             COMP-2.
           05  ROY             COMP-2.
           05  ROZ             COMP-2.
           05  RDX             COMP-2.
           05  RDY             COMP-2.
           05  RDZ             COMP-2.
           05  CR              COMP-2.
           05  CG              COMP-2.
           05  CB              COMP-2.
           05  RT              COMP-2.
           05  RTMAX           COMP-2.
           05  RHIT            BINARY-LONG.
           05  RSTOP           BINARY-LONG.
           05  RN              BINARY-LONG.
           05  RE1             COMP-2.
           05  RPT             COMP-2.
           05  RA              COMP-2.
           05  RB              COMP-2.
           05  RM              COMP-2.
           05  RBN             BINARY-LONG.
           05  RLEG            BINARY-LONG.
           05  RTW             COMP-2.
           05  WATER           BINARY-LONG.
       01  WATER-FIELDS.
           05  WPX             COMP-2.
           05  WPZ             COMP-2.
           05  WE              COMP-2.
           05  WK              COMP-2.
           05  WVX             COMP-2.
           05  WVZ             COMP-2.
           05  WV              COMP-2.
           05  WN1             COMP-2.
           05  WN2             COMP-2.
           05  WNX             COMP-2.
           05  WNZ             COMP-2.
           05  WNL             COMP-2.
           05  WC              COMP-2.
           05  WF              COMP-2.
           05  WG              COMP-2.
           05  WOX             COMP-2.
           05  WOY             COMP-2.
           05  WOZ             COMP-2.
           05  WDX             COMP-2.
           05  WDY             COMP-2.
           05  WDZ             COMP-2.
           05  WQX             COMP-2.
           05  WQY             COMP-2.
           05  WQZ             COMP-2.
           05  WTW             COMP-2.
      * Colouring the ground at a point
       01  GROUND-COLOUR.
           05  PX              COMP-2.
           05  PY              COMP-2.
           05  PZ              COMP-2.
           05  PE              COMP-2.
           05  PNX             COMP-2.
           05  PNY             COMP-2.
           05  PNZ             COMP-2.
           05  PNL             COMP-2.
           05  PBASE           COMP-2.
           05  P1              COMP-2.
           05  P2              COMP-2.
           05  PSLOPE          COMP-2.
           05  PTREE           COMP-2.
           05  PM              COMP-2.
           05  PG              COMP-2.
           05  PAR             COMP-2.
           05  PAG             COMP-2.
           05  PAB             COMP-2.
           05  PSUN            COMP-2.
           05  POPEN           COMP-2.
           05  LITV            COMP-2.
           05  LITY            COMP-2.
       01  AIR-FIELDS.
           05  AIT             COMP-2.
           05  AIJ             COMP-2.
           05  AIU             COMP-2.
           05  AIS             COMP-2.
           05  AID             COMP-2.
           05  AIC             COMP-2.
           05  AIPM            COMP-2.
           05  AIPR            COMP-2.
           05  AIN             BINARY-LONG.
           05  AIX             COMP-2.
           05  AIY             COMP-2.
           05  AIZ             COMP-2.
           05  AIF             COMP-2.
           05  AIB             COMP-2.
           05  AITOP           COMP-2.
           05  AISR            COMP-2.
           05  AISG            COMP-2.
           05  AISB            COMP-2.
           05  ATR             COMP-2.
           05  ATG             COMP-2.
           05  ATB             COMP-2.
           05  AAR             COMP-2.
           05  AAG             COMP-2.
           05  AAB             COMP-2.
       01  BODY-FIELDS.
           05  EX              COMP-2.
           05  EY              COMP-2.
           05  EZ              COMP-2.
           05  ED              COMP-2.
           05  EQ1             COMP-2.
           05  EBEST           COMP-2.
           05  ET              COMP-2.
           05  EE              COMP-2.
           05  EN              BINARY-LONG.
           05  EDX             COMP-2.
           05  EDY             COMP-2.
           05  EZZ             COMP-2.
           05  EH              COMP-2.
           05  BX              COMP-2.
           05  BY1             COMP-2.
           05  BZ              COMP-2.
           05  BNX             COMP-2.
           05  BNY             COMP-2.
           05  BNZ             COMP-2.
           05  BND             COMP-2.
           05  BNL             COMP-2.
      * Building the model
       01  MODEL-FIELDS.
           05  GRID-NU         BINARY-LONG.
           05  GRID-NV         BINARY-LONG.
           05  GRID-M          BINARY-LONG.
           05  GRID-ID         COMP-2.
           05  GRID-BASE       BINARY-LONG.
           05  GI              BINARY-LONG.
           05  GJ              BINARY-LONG.
           05  GQ              BINARY-LONG.
           05  GP1             BINARY-LONG.
           05  GP2             BINARY-LONG.
           05  GP3             BINARY-LONG.
           05  G1X             COMP-2.
           05  G1Y             COMP-2.
           05  G1Z             COMP-2.
           05  G2X             COMP-2.
           05  G2Y             COMP-2.
           05  G2Z             COMP-2.
           05  GCX             COMP-2.
           05  GCY             COMP-2.
           05  GCZ             COMP-2.
           05  GL              COMP-2.
           05  FK              BINARY-LONG.
           05  FW              COMP-2.
           05  FTIP            COMP-2.
           05  FCAMBER         COMP-2.
           05  FU              COMP-2.
           05  FV              COMP-2.
           05  FTX             COMP-2.
           05  FTY             COMP-2.
           05  FTZ             COMP-2.
           05  FSX             COMP-2.
           05  FSY             COMP-2.
           05  FSZ             COMP-2.
           05  FBX             COMP-2.
           05  FBY             COMP-2.
           05  FBZ             COMP-2.
           05  FWW             COMP-2.
           05  FJ1             BINARY-LONG.
           05  FJ2             BINARY-LONG.
           05  BCX             COMP-2.
           05  BCY             COMP-2.
           05  BCZ             COMP-2.
           05  BCR             COMP-2.
           05  BA              COMP-2.
           05  BB              COMP-2.
           05  VX              COMP-2.
           05  VY              COMP-2.
           05  VZ              COMP-2.
           05  VQ              COMP-2.
           05  VL              COMP-2.
           05  VS              COMP-2.
           05  VHEAD           COMP-2.
           05  VTHROAT         COMP-2.
           05  VAX             COMP-2.
           05  VAY             COMP-2.
           05  VFX             COMP-2.
           05  VFY             COMP-2.
           05  VFZ             COMP-2.
           05  VLIFT           COMP-2.
           05  VOK             BINARY-LONG.
           05  VN              BINARY-LONG.
           05  VK              BINARY-LONG.
           05  VTRY            BINARY-LONG.
           05  VX2             COMP-2.
           05  VY2             COMP-2.
           05  VZ2             COMP-2.
           05  VT              COMP-2.
           05  SIDE            BINARY-LONG.
           05  XX0             COMP-2.
           05  YY0             COMP-2.
           05  XX1             COMP-2.
           05  YY1             COMP-2.
           05  BOW             COMP-2.
           05  OFFS            COMP-2.
           05  WN              BINARY-LONG.
           05  WROW            BINARY-LONG.
           05  WROWS           BINARY-LONG.
           05  WQ              COMP-2.
           05  WB              COMP-2.
           05  WX              COMP-2.
           05  WY              COMP-2.
           05  WZ              COMP-2.
           05  WS              COMP-2.
           05  WH              COMP-2.
           05  JAW             BINARY-LONG.
           05  JV              COMP-2.
           05  JMID            COMP-2.
           05  JUP             COMP-2.
           05  JLOW            COMP-2.
           05  JWID            COMP-2.
           05  JC              COMP-2.
           05  JS              COMP-2.
           05  JA              COMP-2.
           05  HPX             COMP-2.
           05  HPY             COMP-2.
           05  HPZ             COMP-2.
           05  ANX             COMP-2.
           05  ANY1            COMP-2.
           05  FTFX            COMP-2.
           05  TOE             BINARY-LONG.
           05  TOE-A           COMP-2.
           05  TOE-L           COMP-2.
           05  KX              COMP-2.
           05  KY              COMP-2.
           05  KZ              COMP-2.
           05  KQ              COMP-2.
           05  YAW-C           COMP-2.
           05  YAW-S           COMP-2.
       01  TREE-FIELDS.
           05  BUILT           BINARY-LONG.
           05  BN              BINARY-LONG.
           05  BFROM           BINARY-LONG.
           05  BTO             BINARY-LONG.
           05  BMID            BINARY-LONG.
           05  BSP             BINARY-LONG.
           05  BAXIS           BINARY-LONG.
           05  BI              BINARY-LONG.
           05  BJ              BINARY-LONG.
           05  BLO             BINARY-LONG.
           05  BHI             BINARY-LONG.
           05  BPIVOT          COMP-2.
           05  BT              BINARY-LONG.
           05  BLX             COMP-2.
           05  BLY             COMP-2.
           05  BLZ             COMP-2.
           05  BHX             COMP-2.
           05  BHY             COMP-2.
           05  BHZ             COMP-2.
           05  CLX1            COMP-2.
           05  CLY1            COMP-2.
           05  CLZ1            COMP-2.
           05  CHX1            COMP-2.
           05  CHY1            COMP-2.
           05  CHZ1            COMP-2.
           05  CENTRE-SAVE     PIC X(16).
           05  TRIANGLE-SAVE   PIC X(20).
      * Finding the triangle that a ray hits
       01  SEARCH-FIELDS.
           05  IOX             COMP-2.
           05  IOY             COMP-2.
           05  IOZ             COMP-2.
           05  IDX             COMP-2.
           05  IDY             COMP-2.
           05  IDZ             COMP-2.
           05  IVX             COMP-2.
           05  IVY             COMP-2.
           05  IVZ             COMP-2.
           05  ITT             COMP-2.
           05  IU              COMP-2.
           05  IV              COMP-2.
           05  IHIT            BINARY-LONG.
           05  IANY            BINARY-LONG.
           05  ISP             BINARY-LONG.
           05  INODE           BINARY-LONG.
           05  II              BINARY-LONG.
           05  ILAST           BINARY-LONG.
           05  I1              COMP-2.
           05  I2              COMP-2.
           05  I3              COMP-2.
           05  I4              COMP-2.
           05  I5              COMP-2.
           05  I6              COMP-2.
           05  INEAR           COMP-2.
           05  IFAR            COMP-2.
           05  IA              BINARY-LONG.
           05  IB              BINARY-LONG.
           05  IC              BINARY-LONG.
           05  E1X             COMP-2.
           05  E1Y             COMP-2.
           05  E1Z             COMP-2.
           05  E2X             COMP-2.
           05  E2Y             COMP-2.
           05  E2Z             COMP-2.
           05  IQX             COMP-2.
           05  IQY             COMP-2.
           05  IQZ             COMP-2.
           05  ISX             COMP-2.
           05  ISY             COMP-2.
           05  ISZ             COMP-2.
           05  IWX             COMP-2.
           05  IWY             COMP-2.
           05  IWZ             COMP-2.
           05  IDET            COMP-2.
           05  ITU             COMP-2.
           05  ITV             COMP-2.
           05  IT              COMP-2.
      * A light path that starts at the raven or the rock
       01  PATH-FIELDS.
           05  BOX             COMP-2.
           05  BOY             COMP-2.
           05  BOZ             COMP-2.
           05  BDIX            COMP-2.
           05  BDIY            COMP-2.
           05  BDIZ            COMP-2.
           05  TR1             COMP-2.
           05  TG1             COMP-2.
           05  TB1             COMP-2.
           05  PLR             COMP-2.
           05  PLG             COMP-2.
           05  PLB             COMP-2.
           05  BOUNCE          BINARY-LONG.
           05  PDONE           BINARY-LONG.
           05  PHIT            BINARY-LONG.
           05  XM              BINARY-LONG.
           05  XID             COMP-2.
           05  XW              COMP-2.
           05  XU              COMP-2.
           05  XV              COMP-2.
           05  XNX             COMP-2.
           05  XNY             COMP-2.
           05  XNZ             COMP-2.
           05  XGX             COMP-2.
           05  XGY             COMP-2.
           05  XGZ             COMP-2.
           05  XPX             COMP-2.
           05  XPY             COMP-2.
           05  XPZ             COMP-2.
           05  XAR             COMP-2.
           05  XAG             COMP-2.
           05  XAB             COMP-2.
           05  XFR             COMP-2.
           05  XFG             COMP-2.
           05  XFB             COMP-2.
           05  XRO             COMP-2.
           05  XL              COMP-2.
           05  XC              COMP-2.
           05  XK              COMP-2.
           05  XS              COMP-2.
           05  XE              COMP-2.
           05  XSX             COMP-2.
           05  XSY             COMP-2.
           05  XSZ             COMP-2.
           05  XM1             COMP-2.
           05  XM2             COMP-2.
           05  XQX             COMP-2.
           05  XQY             COMP-2.
           05  XQZ             COMP-2.
           05  SLX             COMP-2.
           05  SLY             COMP-2.
           05  SLZ             COMP-2.
           05  SLC             COMP-2.
           05  SLF             BINARY-LONG.
           05  HHX             COMP-2.
           05  HHY             COMP-2.
           05  HHZ             COMP-2.
           05  HNH             COMP-2.
           05  HA2             COMP-2.
           05  HD              COMP-2.
           05  HK              COMP-2.
           05  HNV             COMP-2.
           05  HG              COMP-2.
           05  HF              COMP-2.
           05  XPS             COMP-2.
           05  T1X             COMP-2.
           05  T1Y             COMP-2.
           05  T1Z             COMP-2.
           05  T2X             COMP-2.
           05  T2Y             COMP-2.
           05  T2Z             COMP-2.
           05  CSA             COMP-2.
           05  CSS             COMP-2.
           05  CSC             COMP-2.
           05  CSX             COMP-2.
           05  CSY             COMP-2.
           05  CSZ             COMP-2.
       01  CAMERA-FIELDS.
           05  CFX             COMP-2.
           05  CFY             COMP-2.
           05  CFZ             COMP-2.
           05  CRX             COMP-2.
           05  CRZ             COMP-2.
           05  CUX             COMP-2.
           05  CUY             COMP-2.
           05  CUZ             COMP-2.
           05  CTAN            COMP-2.
           05  CXX             COMP-2.
           05  CYY             COMP-2.
           05  CDX             COMP-2.
           05  CDY             COMP-2.
           05  CDZ             COMP-2.
           05  CLEN            COMP-2.
           05  CANG            COMP-2.
           05  CRAD            COMP-2.
           05  COX             COMP-2.
           05  COY             COMP-2.
           05  COZ             COMP-2.
           05  IMG-W           BINARY-LONG.
           05  IMG-H           BINARY-LONG.
           05  IMG-X           BINARY-LONG.
           05  IMG-Y           BINARY-LONG.
           05  IMG-S           BINARY-LONG.
           05  IMG-K           BINARY-LONG.
           05  SUM-R           COMP-2.
           05  SUM-G           COMP-2.
           05  SUM-B           COMP-2.
           05  CMAX            COMP-2.
       01  SHOWN               PIC ZZZ,ZZZ,ZZ9.

       LINKAGE SECTION.
       01  REQUEST-BLOCK.
           05  JOB             PIC X(8).
           05  ARG             BINARY-LONG OCCURS 8 TIMES.
           05  ADDR            USAGE POINTER OCCURS 10 TIMES.

       PROCEDURE DIVISION USING REQUEST-BLOCK.
       MAIN-LINE.
           IF SUN-READY = 0
             PERFORM RAISE-THE-SUN
             PERFORM READ-BODY
             MOVE 1 TO SUN-READY
           END-IF
           EVALUATE JOB
             WHEN "SKY"      PERFORM MAKE-SKY
             WHEN "AMBIENT"  PERFORM MEASURE-AMBIENT
             WHEN "LAND"     PERFORM RAISE-LAND
             WHEN "RAIN"     PERFORM LET-IT-RAIN
             WHEN "SHADOWS"  PERFORM CAST-SHADOWS
             WHEN "MODEL"    PERFORM MAKE-MODEL
             WHEN "TREE"     PERFORM PLANT-TREE
             WHEN "PAINT"    PERFORM PAINT-ROWS
             WHEN "WHERE"    PERFORM TELL-ADDRESSES
             WHEN OTHER      DISPLAY "RAVEN: UNKNOWN JOB " JOB
           END-EVALUATE
           GOBACK.

       TELL-ADDRESSES.
           SET ADDR (1) TO ADDRESS OF LAND-TABLE
           SET ADDR (2) TO ADDRESS OF SHADE-TABLE
           SET ADDR (3) TO ADDRESS OF OPEN-TABLE
           SET ADDR (4) TO ADDRESS OF SKY-TABLE
           SET ADDR (5) TO ADDRESS OF VERTEX-TABLE
           SET ADDR (6) TO ADDRESS OF TRIANGLE-TABLE
           SET ADDR (7) TO ADDRESS OF NODE-TABLE
           SET ADDR (8) TO ADDRESS OF COUNTS
           SET ADDR (9) TO ADDRESS OF STRIP-TABLE.

      ******************************************************************
      * Random numbers, noise and small tools                          *
      ******************************************************************
      * xorshift: RS is the state, RV the number from 0 up to 1
       NEXT-RANDOM.
           COMPUTE RS = (RS B-XOR (RS * 8192)) B-AND WORD-MASK
           COMPUTE RS = RS B-XOR (RS B-SHIFT-R 17)
           COMPUTE RS = (RS B-XOR (RS * 32)) B-AND WORD-MASK
           COMPUTE RV = (RS B-SHIFT-R 8) / 16777216.

      * HC in, HV out: a fixed "random" number from 0 to 1 per HC
       HASH.
           COMPUTE HU = HC B-AND WORD-MASK
           COMPUTE HU = ((HU B-XOR (HU B-SHIFT-R 13)) * 1274126177)
             B-AND WORD-MASK
           COMPUTE HV = ((HU B-XOR (HU B-SHIFT-R 16)) B-AND 16777215)
             / 16777215.

      * Smooth noise from 0 to 1 at NX NY NZ
       NOISE.
           COMPUTE NI = FUNCTION INTEGER (NX)
           COMPUTE NJ = FUNCTION INTEGER (NY)
           COMPUTE NK = FUNCTION INTEGER (NZ)
           COMPUTE NFX = NX - NI
           COMPUTE NFY = NY - NJ
           COMPUTE NFZ = NZ - NK
           COMPUTE NFX = NFX * NFX * NFX
             * (NFX * (NFX * 6 - 15) + 10)
           COMPUTE NFY = NFY * NFY * NFY
             * (NFY * (NFY * 6 - 15) + 10)
           COMPUTE NFZ = NFZ * NFZ * (3 - 2 * NFZ)
           COMPUTE NC = NI * HASH-X + NJ * HASH-Y + NK * HASH-Z
           PERFORM NOISE-PLANE
           IF NFZ = 0
             MOVE NP TO NV
           ELSE
             MOVE NP TO NQ
             ADD HASH-Z TO NC
             PERFORM NOISE-PLANE
             COMPUTE NV = NQ + (NP - NQ) * NFZ
           END-IF.

       NOISE-PLANE.
           MOVE NC TO HC
           PERFORM HASH
           MOVE HV TO NC1
           COMPUTE HC = NC + HASH-X
           PERFORM HASH
           MOVE HV TO NC2
           COMPUTE HC = NC + HASH-Y
           PERFORM HASH
           MOVE HV TO NC3
           COMPUTE HC = NC + HASH-X + HASH-Y
           PERFORM HASH
           COMPUTE NC1 = NC1 + (NC2 - NC1) * NFX
           COMPUTE NC3 = NC3 + (HV - NC3) * NFX
           COMPUTE NP = NC1 + (NC3 - NC1) * NFY.

      * QO layers of noise at QX QY QZ, each finer and weaker; out QV
       LAYERED-NOISE.
           MOVE QX TO NX
           MOVE QY TO NY
           MOVE QZ TO NZ
           MOVE 0.5 TO QA
           MOVE 0 TO QV
           PERFORM VARYING QN FROM 1 BY 1 UNTIL QN > QO
             PERFORM NOISE
             COMPUTE QV = QV + QA * NV
             COMPUTE QT = 0.8 * NX - 0.6 * NY
             COMPUTE NY = (0.6 * NX + 0.8 * NY) * 2.03 + 7.1
             COMPUTE NX = QT * 2.03 + 3.7
             COMPUTE NZ = NZ * 2.01
             COMPUTE QA = QA * 0.5
           END-PERFORM.

      * The same, folded so that it forms sharp crests
       RIDGED-NOISE.
           MOVE QX TO NX
           MOVE QY TO NY
           MOVE 0 TO NZ
           MOVE 0.5 TO QA
           MOVE 0 TO QV
           MOVE 1 TO QW
           PERFORM VARYING QN FROM 1 BY 1 UNTIL QN > QO
             PERFORM NOISE
             COMPUTE QR = 1 - FUNCTION ABS (2 * NV - 1)
             COMPUTE QR = QR * QR
             COMPUTE QV = QV + QA * QR * QW
             COMPUTE QW = FUNCTION MIN (1 QR * 1.6)
             COMPUTE QT = 0.8 * NX - 0.6 * NY
             COMPUTE NY = (0.6 * NX + 0.8 * NY) * 2.07 + 5
             COMPUTE NX = QT * 2.07 + 9
             COMPUTE QA = QA * 0.5
           END-PERFORM.

      * SV rises smoothly from 0 to 1 while S3 goes from S1 to S2
       SMOOTH-STEP.
           COMPUTE SV = (S3 - S1) / (S2 - S1)
           IF SV < 0
             MOVE 0 TO SV
           ELSE
             IF SV > 1
               MOVE 1 TO SV
             ELSE
               COMPUTE SV = SV * SV * (3 - 2 * SV)
             END-IF
           END-IF.

      ******************************************************************
      * Sunlight and sky                                               *
      ******************************************************************
      * The sun stands 7.5 degrees up, 13 degrees left of the view.
       RAISE-THE-SUN.
           COMPUTE SUN-X = FUNCTION SIN (-13 * PIE / 180)
             * FUNCTION COS (7.5 * PIE / 180)
           COMPUTE SUN-Y = FUNCTION SIN (7.5 * PIE / 180)
           COMPUTE SUN-Z = FUNCTION COS (-13 * PIE / 180)
             * FUNCTION COS (7.5 * PIE / 180)
           MOVE 0 TO DPX DPZ
           MOVE 500 TO DPY
           PERFORM DEPTH-TO-SUN
           COMPUTE SUN-R = FUNCTION EXP (0 - ODR) * 20
           COMPUTE SUN-G = FUNCTION EXP (0 - ODG) * 20
           COMPUTE SUN-B = FUNCTION EXP (0 - ODB) * 20.

      * How much air and haze lies between DPX DPY DPZ and the sun
       DEPTH-TO-SUN.
           ADD 6371000 TO DPY
           COMPUTE DPB = DPX * SUN-X + DPY * SUN-Y + DPZ * SUN-Z
           COMPUTE DPT = FUNCTION SQRT (FUNCTION MAX (0 DPB * DPB
             - (DPX * DPX + DPY * DPY + DPZ * DPZ)
             + 6471000 * 6471000)) - DPB
           MOVE 0 TO DPR DPM
           PERFORM VARYING DPN FROM 0 BY 1 UNTIL DPN > 15
             COMPUTE DPU = (DPN + 0.5) / 16
             COMPUTE DPS = DPT * DPU * DPU
             COMPUTE DPD = DPT * 2 * DPU / 16
             COMPUTE DPH = FUNCTION SQRT (
                 (DPX + SUN-X * DPS) * (DPX + SUN-X * DPS)
               + (DPY + SUN-Y * DPS) * (DPY + SUN-Y * DPS)
               + (DPZ + SUN-Z * DPS) * (DPZ + SUN-Z * DPS)) - 6371000
             COMPUTE DPR = DPR + FUNCTION EXP (0 - DPH / 8000) * DPD
             COMPUTE DPM = DPM + FUNCTION EXP (0 - DPH / 1200) * DPD
           END-PERFORM
           COMPUTE ODR = 0.0000058 * DPR + 0.0000099 * DPM
           COMPUTE ODG = 0.0000135 * DPR + 0.0000099 * DPM
           COMPUTE ODB = 0.0000331 * DPR + 0.0000099 * DPM.

      * How haze spreads light (Henyey-Greenstein)
       HAZE-GLOW.
           COMPUTE HGW = 1 + HGG * HGG - 2 * HGG * HGC
           COMPUTE HGV = (1 - HGG * HGG)
             / (4 * PIE * HGW * FUNCTION SQRT (HGW)).

       MAKE-SKY.
           PERFORM VARYING KJ FROM ARG (1) BY 1 UNTIL KJ > ARG (2)
             COMPUTE KE = KJ / 255
             COMPUTE KE = KE * KE * PIE / 2
             PERFORM VARYING KI FROM 0 BY 1 UNTIL KI > 511
               COMPUTE KA = (KI / 512 - 0.5) * 2 * PIE
               COMPUTE KDX = FUNCTION SIN (KA) * FUNCTION COS (KE)
               COMPUTE KDY = FUNCTION SIN (KE) + 0.0005
               COMPUTE KDZ = FUNCTION COS (KA) * FUNCTION COS (KE)
               PERFORM SKY-COLOUR
               COMPUTE KP = KJ * 512 + KI + 1
               MOVE KLR TO SKY-R (KP)
               MOVE KLG TO SKY-G (KP)
               MOVE KLB TO SKY-B (KP)
             END-PERFORM
           END-PERFORM.

      * Colour of the clear sky toward KDX KDY KDZ
       SKY-COLOUR.
           COMPUTE KB = 6371400 * KDY
           COMPUTE KT = FUNCTION SQRT (KB * KB - 6371400 * 6371400
             + 6471000 * 6471000) - KB
           COMPUTE KC = KDX * SUN-X + KDY * SUN-Y + KDZ * SUN-Z
           COMPUTE KPR = 3 / (16 * PIE) * (1 + KC * KC)
           MOVE KC TO HGC
           MOVE 0.78 TO HGG
           PERFORM HAZE-GLOW
           MOVE HGV TO KPM
           MOVE 0 TO KOR KOG KOB
           MOVE 0 TO KLR KLG KLB
           PERFORM VARYING KN FROM 0 BY 1 UNTIL KN > 39
             COMPUTE KU = (KN + 0.5) / 40
             COMPUTE KS = KT * KU * KU
             COMPUTE KD = KT * 2 * KU / 40
             COMPUTE DPX = KDX * KS
             COMPUTE DPY = 6371400 + KDY * KS
             COMPUTE DPZ = KDZ * KS
             COMPUTE KH = FUNCTION SQRT (DPX * DPX + DPY * DPY
               + DPZ * DPZ) - 6371000
             COMPUTE KR = FUNCTION EXP (0 - KH / 8000) * KD
             COMPUTE KM = FUNCTION EXP (0 - KH / 1200) * KD
             COMPUTE KOR = KOR + 0.0000058 * KR + 0.0000099 * KM
             COMPUTE KOG = KOG + 0.0000135 * KR + 0.0000099 * KM
             COMPUTE KOB = KOB + 0.0000331 * KR + 0.0000099 * KM
             SUBTRACT 6371000 FROM DPY
             PERFORM DEPTH-TO-SUN
             COMPUTE KLR = KLR + FUNCTION EXP (0 - KOR - ODR)
               * (0.0000058 * KR * KPR + 0.000009 * KM * KPM)
               + FUNCTION EXP (0 - KOR) * 0.0000058 * KR * 0.0242
             COMPUTE KLG = KLG + FUNCTION EXP (0 - KOG - ODG)
               * (0.0000135 * KR * KPR + 0.000009 * KM * KPM)
               + FUNCTION EXP (0 - KOG) * 0.0000135 * KR * 0.0264
             COMPUTE KLB = KLB + FUNCTION EXP (0 - KOB - ODB)
               * (0.0000331 * KR * KPR + 0.000009 * KM * KPM)
               + FUNCTION EXP (0 - KOB) * 0.0000331 * KR * 0.0308
           END-PERFORM
           COMPUTE KLR = KLR * 20
           COMPUTE KLG = KLG * 20
           COMPUTE KLB = KLB * 20.

      * Clear sky from the table: LDX LDY LDZ in, LCR LCG LCB out
       LOOK-AT-SKY.
           COMPUTE LVV = FUNCTION SQRT (FUNCTION ASIN (FUNCTION MAX (0
             FUNCTION MIN (1 LDY))) / (PIE / 2)) * 255
           IF LDZ = 0
             COMPUTE LAZ = PIE / 2
             IF LDX < 0
               COMPUTE LAZ = 0 - LAZ
             END-IF
           ELSE
             COMPUTE LAZ = FUNCTION ATAN (LDX / LDZ)
             IF LDZ < 0
               IF LDX < 0
                 COMPUTE LAZ = LAZ - PIE
               ELSE
                 COMPUTE LAZ = LAZ + PIE
               END-IF
             END-IF
           END-IF
           COMPUTE LUU = (LAZ / (2 * PIE) + 0.5) * 512
           COMPUTE LI = FUNCTION INTEGER-PART (LUU)
           COMPUTE LJ = FUNCTION INTEGER-PART (LVV)
           IF LJ > 254
             MOVE 254 TO LJ
           END-IF
           COMPUTE LUU = LUU - LI
           COMPUTE LVV = LVV - LJ
           IF LI > 511
             MOVE 0 TO LI
           END-IF
           COMPUTE LK = LJ * 512 + LI + 1
           IF LI = 511
             COMPUTE LK2 = LK - 511
           ELSE
             COMPUTE LK2 = LK + 1
           END-IF
           COMPUTE LW1 = (1 - LUU) * (1 - LVV)
           COMPUTE LW2 = LUU * (1 - LVV)
           COMPUTE LW3 = (1 - LUU) * LVV
           COMPUTE LW4 = LUU * LVV
           COMPUTE LCR = LW1 * SKY-R (LK) + LW2 * SKY-R (LK2)
             + LW3 * SKY-R (LK + 512) + LW4 * SKY-R (LK2 + 512)
           COMPUTE LCG = LW1 * SKY-G (LK) + LW2 * SKY-G (LK2)
             + LW3 * SKY-G (LK + 512) + LW4 * SKY-G (LK2 + 512)
           COMPUTE LCB = LW1 * SKY-B (LK) + LW2 * SKY-B (LK2)
             + LW3 * SKY-B (LK + 512) + LW4 * SKY-B (LK2 + 512).

       MEASURE-AMBIENT.
           MOVE 777 TO RS
           MOVE 0 TO AMB-R AMB-G AMB-B
           PERFORM 4000 TIMES
             MOVE 0 TO XNX XNZ
             MOVE 1 TO XNY
             PERFORM SCATTER-AROUND-NORMAL
             MOVE CSX TO LDX
             MOVE CSY TO LDY
             MOVE CSZ TO LDZ
             PERFORM LOOK-AT-SKY
             COMPUTE AMB-R = AMB-R + LCR * PIE / 4000
             COMPUTE AMB-G = AMB-G + LCG * PIE / 4000
             COMPUTE AMB-B = AMB-B + LCB * PIE / 4000
           END-PERFORM.

      * Cloud cover at CLX CLZ
       CLOUD-COVER.
           COMPUTE QX = CLX / 9000
           COMPUTE QY = CLZ / 9000
           MOVE 2 TO QZ
           MOVE 3 TO QO
           PERFORM LAYERED-NOISE
           MOVE QV TO CLW
           COMPUTE QX = CLX / 3300 + 3 * CLW
           COMPUTE QY = CLZ / 1500 + 2 * CLW
           MOVE 0 TO QZ
           MOVE 7 TO QO
           PERFORM LAYERED-NOISE
           MOVE 0.47 TO S1
           MOVE 0.80 TO S2
           COMPUTE S3 = QV + 0.25 * (CLW - 0.45)
           PERFORM SMOOTH-STEP
           MOVE SV TO CLV.

      * Sky with clouds, and the sun's disk if SHOW-DISK is 1
       LOOK-AT-CLOUDS.
           PERFORM LOOK-AT-SKY
           COMPUTE CLC = LDX * SUN-X + LDY * SUN-Y + LDZ * SUN-Z
           IF LDY > 0.012
             COMPUTE CLT = 5200 / LDY
             COMPUTE CLX = LDX * CLT
             COMPUTE CLZ = LDZ * CLT
             PERFORM CLOUD-COVER
             IF CLV > 0
               MOVE CLV TO CL1
               COMPUTE CLX = CLX + SUN-X * 700
               COMPUTE CLZ = CLZ + SUN-Z * 700
               PERFORM CLOUD-COVER
               MOVE CLC TO HGC
               MOVE 0.65 TO HGG
               PERFORM HAZE-GLOW
               COMPUTE CLT = FUNCTION EXP (-1.6 * CLV)
                 * (0.055 + 0.16 * HGV)
               MOVE 0.012 TO S1
               MOVE 0.09 TO S2
               MOVE LDY TO S3
               PERFORM SMOOTH-STEP
               COMPUTE CLA = (1 - FUNCTION EXP (-2.2 * CL1))
                 * SV * 0.85
               COMPUTE LCR = LCR + CLA
                 * (SUN-R * CLT + AMB-R * 0.24 - LCR)
               COMPUTE LCG = LCG + CLA
                 * (SUN-G * CLT + AMB-G * 0.24 - LCG)
               COMPUTE LCB = LCB + CLA
                 * (SUN-B * CLT + AMB-B * 0.24 - LCB)
             END-IF
           END-IF
           IF SHOW-DISK = 1 AND CLC > 0.99996
             COMPUTE LCR = LCR + SUN-R * 250
             COMPUTE LCG = LCG + SUN-G * 250
             COMPUTE LCB = LCB + SUN-B * 250
           END-IF.

      ******************************************************************
      * The land                                                       *
      ******************************************************************
      * Mountains on both sides of a fjord that winds away
       RAISE-LAND.
           PERFORM VARYING AJ FROM ARG (1) BY 1 UNTIL AJ > ARG (2)
             PERFORM VARYING AI FROM 0 BY 1 UNTIL AI > 1499
               COMPUTE AX = AI * 8 - 7500
               COMPUTE AZ = AJ * 8 - 500
               COMPUTE QX = AX / 1400
               COMPUTE QY = AZ / 1400
               MOVE 0 TO QZ
               MOVE 4 TO QO
               PERFORM LAYERED-NOISE
               COMPUTE AWX = AX + 500 * (QV - 0.5)
               ADD 40 TO QX
               PERFORM LAYERED-NOISE
               COMPUTE AWZ = AZ + 500 * (QV - 0.5)
               COMPUTE AD = FUNCTION ABS (AWX + 0.2 * AZ - 60
                 - 430 * FUNCTION SIN (AZ / 1500 + 0.5))
                 - (430 + AZ * 0.022)
               COMPUTE QX = AWX / 2600 + 3
               COMPUTE QY = AWZ / 2600 + 8
               MOVE 8 TO QO
               PERFORM RIDGED-NOISE
               MOVE QV TO AR
               IF AD < 0
                 COMPUTE AH = AD * 0.5
               ELSE
                 MOVE 0 TO S1
                 MOVE 2600 TO S2
                 MOVE AD TO S3
                 PERFORM SMOOTH-STEP
                 COMPUTE AH = (620 * (1 - FUNCTION EXP (0 - AD / 260))
                   + SV * 550) * (0.45 + AR)
                 MOVE 100 TO S1
                 MOVE 1500 TO S2
                 PERFORM SMOOTH-STEP
                 COMPUTE AH = AH + SV * 650 * (AR - 0.25)
               END-IF
               MOVE 12500 TO S1
               MOVE 15000 TO S2
               MOVE AZ TO S3
               PERFORM SMOOTH-STEP
               COMPUTE AH = AH + (250 + 900 * AR - AH) * SV * 0.8
               COMPUTE AK = AJ * MAP-W + AI + 1
               MOVE AH TO LAND-H (AK)
             END-PERFORM
           END-PERFORM.

      * Each drop runs downhill for up to 48 cells, digs where it
      * speeds up and drops its load where it slows down.
       LET-IT-RAIN.
           MOVE RAIN-SEED TO RS
           PERFORM VARYING DROP FROM ARG (1) BY 1 UNTIL DROP > ARG (2)
             PERFORM NEXT-RANDOM
             COMPUTE DX = RV * (MAP-W - 4) + 1
             PERFORM NEXT-RANDOM
             COMPUTE DZ = RV * (MAP-L - 4) + 1
             MOVE 0 TO DDX DDZ DLOAD
             MOVE 1 TO DSPEED DWATER
             MOVE 0 TO DDONE
             PERFORM VARYING DSTEP FROM 1 BY 1
                 UNTIL DSTEP > 48 OR DDONE = 1
               PERFORM RUN-DOWNHILL
             END-PERFORM
           END-PERFORM
           MOVE RS TO RAIN-SEED.

       RUN-DOWNHILL.
           COMPUTE DI = FUNCTION INTEGER-PART (DX)
           COMPUTE DJ = FUNCTION INTEGER-PART (DZ)
           COMPUTE DA = DX - DI
           COMPUTE DB = DZ - DJ
           COMPUTE DK = DJ * MAP-W + DI + 1
           COMPUTE DGX = (LAND-H (DK + 1) - LAND-H (DK)) * (1 - DB)
             + (LAND-H (DK + 1501) - LAND-H (DK + 1500)) * DB
           COMPUTE DGZ = (LAND-H (DK + 1500) - LAND-H (DK)) * (1 - DA)
             + (LAND-H (DK + 1501) - LAND-H (DK + 1)) * DA
           COMPUTE DH0 = (LAND-H (DK) * (1 - DA)
             + LAND-H (DK + 1) * DA) * (1 - DB)
             + (LAND-H (DK + 1500) * (1 - DA)
             + LAND-H (DK + 1501) * DA) * DB
           IF DH0 < -5
             MOVE 1 TO DDONE
             EXIT PARAGRAPH
           END-IF
           COMPUTE DDX = DDX * 0.12 - DGX * 0.88
           COMPUTE DDZ = DDZ * 0.12 - DGZ * 0.88
           COMPUTE DLEN = FUNCTION SQRT (DDX * DDX + DDZ * DDZ)
           IF DLEN < 0.000001
             MOVE 1 TO DDONE
             EXIT PARAGRAPH
           END-IF
           COMPUTE DDX = DDX / DLEN
           COMPUTE DDZ = DDZ / DLEN
           ADD DDX TO DX
           ADD DDZ TO DZ
           IF DX < 1 OR DZ < 1 OR DX > 1497 OR DZ > 2061
             MOVE 1 TO DDONE
             EXIT PARAGRAPH
           END-IF
           COMPUTE DI = FUNCTION INTEGER-PART (DX)
           COMPUTE DJ = FUNCTION INTEGER-PART (DZ)
           COMPUTE DC = DX - DI
           COMPUTE DE1 = DZ - DJ
           COMPUTE DK2 = DJ * MAP-W + DI + 1
           COMPUTE DH1 = (LAND-H (DK2) * (1 - DC)
             + LAND-H (DK2 + 1) * DC) * (1 - DE1)
             + (LAND-H (DK2 + 1500) * (1 - DC)
             + LAND-H (DK2 + 1501) * DC) * DE1
           COMPUTE DDH = DH1 - DH0
           COMPUTE DCAP = FUNCTION MAX (0 - DDH 0.05)
             * DSPEED * DWATER * 1.2
           IF DDH > 0 OR DLOAD > DCAP
             IF DDH > 0
               COMPUTE DQ = FUNCTION MIN (DDH DLOAD)
             ELSE
               COMPUTE DQ = (DLOAD - DCAP) * 0.25
             END-IF
           ELSE
             COMPUTE DQ = 0 - FUNCTION MIN ((DCAP - DLOAD) * 0.22
               0 - DDH * 0.8)
           END-IF
           SUBTRACT DQ FROM DLOAD
           COMPUTE LAND-H (DK) = LAND-H (DK)
             + DQ * (1 - DA) * (1 - DB)
           COMPUTE LAND-H (DK + 1) = LAND-H (DK + 1)
             + DQ * DA * (1 - DB)
           COMPUTE LAND-H (DK + 1500) = LAND-H (DK + 1500)
             + DQ * (1 - DA) * DB
           COMPUTE LAND-H (DK + 1501) = LAND-H (DK + 1501)
             + DQ * DA * DB
           COMPUTE DSPEED = FUNCTION SQRT (FUNCTION MAX (0.01
             FUNCTION MIN (DSPEED * DSPEED - DDH * 0.15 16)))
           COMPUTE DWATER = DWATER * 0.97.

      * OPEN-V: 1 on ridges, less in hollows, which see less sky.
      * SHADE-H: a point is in shadow if it lies below this height.
       CAST-SHADOWS.
           MOVE LAND-TABLE TO OPEN-TABLE
           PERFORM 3 TIMES
             PERFORM BLUR-ROWS
             PERFORM BLUR-COLUMNS
           END-PERFORM
           PERFORM VARYING AK FROM 1 BY 1 UNTIL AK > MAP-CELLS
             COMPUTE OPEN-V (AK) = FUNCTION MAX (0.2 FUNCTION MIN (1
               0.72 + (LAND-H (AK) - OPEN-V (AK)) / 170))
           END-PERFORM
      *    Walk from the far end toward the viewer along the sun's
      *    direction, carrying the shadow line down as it goes.
           COMPUTE ASTEP = 0 - SUN-X / SUN-Z
           COMPUTE ADROP = 8 / SUN-Z * SUN-Y
           PERFORM VARYING AI FROM 1 BY 1 UNTIL AI > 2100
             MOVE -10000 TO SHEAR (AI)
           END-PERFORM
           PERFORM VARYING AJ FROM 2063 BY -1 UNTIL AJ < 0
             IF AJ < 2062
               COMPUTE AF = (2063 - AJ - 2) * ASTEP
               COMPUTE AN = FUNCTION INTEGER-PART (AF)
               COMPUTE AF = AF - AN
               COMPUTE AK = (AJ + 2) * MAP-W
               PERFORM VARYING AI FROM 1 BY 1 UNTIL AI > 1499
                 COMPUTE AM = AI + 480 - AN
                 COMPUTE MK = AK + AI
                 COMPUTE AH = LAND-H (MK)
                   + (LAND-H (MK + 1) - LAND-H (MK)) * AF
                 COMPUTE SHEAR (AM) = FUNCTION MAX (SHEAR (AM)
                   - ADROP AH - 2 * ADROP)
               END-PERFORM
             END-IF
             COMPUTE AF = (2063 - AJ) * ASTEP
             COMPUTE AN = FUNCTION INTEGER-PART (AF)
             COMPUTE AF = AF - AN
             COMPUTE AK = AJ * MAP-W
             PERFORM VARYING AI FROM 1 BY 1 UNTIL AI > MAP-W
               COMPUTE AM = AI + 480 - AN
               COMPUTE SHADE-H (AK + AI) = SHEAR (AM - 1) * AF
                 + SHEAR (AM) * (1 - AF)
             END-PERFORM
           END-PERFORM.

       BLUR-ROWS.
           PERFORM VARYING AJ FROM 0 BY 1 UNTIL AJ > 2063
             COMPUTE AK = AJ * MAP-W + 1
             COMPUTE ASUM = OPEN-V (AK) * 10
             PERFORM VARYING AI FROM 1 BY 1 UNTIL AI > 9
               ADD OPEN-V (AK + AI) TO ASUM
             END-PERFORM
             PERFORM VARYING AI FROM 0 BY 1 UNTIL AI > 1499
               COMPUTE SHADE-H (AK + AI) = ASUM / 19
               COMPUTE AN = AK + FUNCTION MIN (AI + 10 1499)
               COMPUTE AM = AK + FUNCTION MAX (AI - 9 0)
               COMPUTE ASUM = ASUM + OPEN-V (AN) - OPEN-V (AM)
             END-PERFORM
           END-PERFORM.

       BLUR-COLUMNS.
           PERFORM VARYING AI FROM 1 BY 1 UNTIL AI > MAP-W
             COMPUTE ASUM = SHADE-H (AI) * 10
             PERFORM VARYING AJ FROM 1 BY 1 UNTIL AJ > 9
               COMPUTE AK = AJ * MAP-W + AI
               ADD SHADE-H (AK) TO ASUM
             END-PERFORM
             PERFORM VARYING AJ FROM 0 BY 1 UNTIL AJ > 2063
               COMPUTE AK = AJ * MAP-W + AI
               COMPUTE OPEN-V (AK) = ASUM / 19
               COMPUTE AN = FUNCTION MIN (AJ + 10 2063) * MAP-W + AI
               COMPUTE AM = FUNCTION MAX (AJ - 9 0) * MAP-W + AI
               COMPUTE ASUM = ASUM + SHADE-H (AN) - SHADE-H (AM)
             END-PERFORM
           END-PERFORM.

      * The four map cells around MX MZ and their weights
       FIND-CELL.
           COMPUTE MA = FUNCTION MAX (0 FUNCTION MIN (1498.99
             (MX + 7500) * 0.125))
           COMPUTE MB = FUNCTION MAX (0 FUNCTION MIN (2062.99
             (MZ + 500) * 0.125))
           COMPUTE MI = FUNCTION INTEGER-PART (MA)
           COMPUTE MJ = FUNCTION INTEGER-PART (MB)
           COMPUTE MA = MA - MI
           COMPUTE MB = MB - MJ
           COMPUTE MK = MJ * MAP-W + MI + 1
           COMPUTE MW1 = (1 - MA) * (1 - MB)
           COMPUTE MW2 = MA * (1 - MB)
           COMPUTE MW3 = (1 - MA) * MB
           COMPUTE MW4 = MA * MB.

       LAND-HEIGHT.
           PERFORM FIND-CELL
           COMPUTE MV = MW1 * LAND-H (MK) + MW2 * LAND-H (MK + 1)
             + MW3 * LAND-H (MK + 1500) + MW4 * LAND-H (MK + 1501).

      * LITV: 1 if MX LITY MZ is in the sun, 0 in shadow
       SUN-REACHES.
           PERFORM FIND-CELL
           COMPUTE SV = (LITY - (MW1 * SHADE-H (MK)
             + MW2 * SHADE-H (MK + 1) + MW3 * SHADE-H (MK + 1500)
             + MW4 * SHADE-H (MK + 1501)) + 14) / 28
           COMPUTE SV = FUNCTION MAX (0 FUNCTION MIN (1 SV))
           COMPUTE LITV = SV * SV * (3 - 2 * SV).

      * Treetops: one cone per 6.5 m cell
       CONIFERS.
           COMPUTE TFX = TX / 6.5
           COMPUTE TFZ = TZ / 6.5
           COMPUTE TI = FUNCTION INTEGER (TFX)
           COMPUTE TJ = FUNCTION INTEGER (TFZ)
           MOVE 0 TO TV
           PERFORM VARYING TB FROM -1 BY 1 UNTIL TB > 1
             PERFORM VARYING TA FROM -1 BY 1 UNTIL TA > 1
               COMPUTE NC = (TI + TA) * HASH-X + (TJ + TB) * HASH-Y
                 + 11 * HASH-Z
               MOVE NC TO HC
               PERFORM HASH
               COMPUTE TDX = TI + TA + HV - TFX
               COMPUTE HC = NC + HASH-Z
               PERFORM HASH
               COMPUTE TDZ = TJ + TB + HV - TFZ
               COMPUTE TDX = TDX * TDX + TDZ * TDZ
               IF TDX < 0.7225
                 COMPUTE HC = NC + 2 * HASH-Z
                 PERFORM HASH
                 COMPUTE TQ = 0.45 + 0.55 * HV
                 COMPUTE TV = FUNCTION MAX (TV TQ * (1
                   - FUNCTION SQRT (TDX) / (0.45 + 0.4 * TQ)))
               END-IF
             END-PERFORM
           END-PERFORM.

      * Height GV of the ground at GX GZ, seen from GT metres away
       GROUND-HEIGHT.
           MOVE GX TO MX
           MOVE GZ TO MZ
           PERFORM LAND-HEIGHT
           MOVE MV TO GB GV
           IF GT > 9000 OR GB < -2
             EXIT PARAGRAPH
           END-IF
           COMPUTE QX = GX / 38
           COMPUTE QY = GZ / 38
           MOVE 0 TO QZ
           IF GT < 3000
             MOVE 5 TO QO
           ELSE
             MOVE 3 TO QO
           END-IF
           PERFORM LAYERED-NOISE
           COMPUTE GA = (QV - 0.5) * 26
           MOVE 2 TO S1
           MOVE 14 TO S2
           MOVE GB TO S3
           PERFORM SMOOTH-STEP
           IF SV > 0 AND GB < 580
             MOVE SV TO GTREE
             COMPUTE NX = GX / 170
             COMPUTE NY = GZ / 170
             MOVE 0 TO NZ
             PERFORM NOISE
             MOVE 520 TO S1
             MOVE 330 TO S2
             COMPUTE S3 = GB + 120 * (NV - 0.5)
             PERFORM SMOOTH-STEP
             COMPUTE GTREE = GTREE * SV
             IF GTREE > 0
               IF GT < 6000
                 MOVE GX TO TX
                 MOVE GZ TO TZ
                 PERFORM CONIFERS
                 COMPUTE GA = GA + GTREE * 15 * TV
               ELSE
                 COMPUTE GA = GA + GTREE * 6
               END-IF
             END-IF
           END-IF
           MOVE -2 TO S1
           MOVE 25 TO S2
           MOVE GB TO S3
           PERFORM SMOOTH-STEP
           COMPUTE GV = GB + GA * SV.

      ******************************************************************
      * Following a ray over the land                                  *
      ******************************************************************
      * RHIT is 1 if the ray meets the ground at RT < RTMAX
       FIND-GROUND.
           PERFORM NEXT-RANDOM
           COMPUTE RT = 3 + RV * 4
           MOVE RT TO RPT
           MOVE 0 TO RHIT RSTOP
           PERFORM VARYING RN FROM 1 BY 1
               UNTIL RN > 420 OR RT >= RTMAX OR RSTOP = 1
             IF ROY + RDY * RT > 2300 AND RDY > 0
               EXIT PARAGRAPH
             END-IF
             COMPUTE GX = ROX + RDX * RT
             COMPUTE GZ = ROZ + RDZ * RT
             MOVE RT TO GT
             PERFORM GROUND-HEIGHT
             COMPUTE RE1 = ROY + RDY * RT - GV
             IF RE1 < 0.0008 * RT
               MOVE RPT TO RA
               MOVE RT TO RB
               PERFORM VARYING RBN FROM 1 BY 1 UNTIL RBN > 7
                 COMPUTE RM = (RA + RB) / 2
                 COMPUTE GX = ROX + RDX * RM
                 COMPUTE GZ = ROZ + RDZ * RM
                 MOVE RM TO GT
                 PERFORM GROUND-HEIGHT
                 IF ROY + RDY * RM < GV
                   MOVE RM TO RB
                 ELSE
                   MOVE RM TO RA
                 END-IF
               END-PERFORM
               MOVE RB TO RT
               MOVE 1 TO RHIT RSTOP
             ELSE
               MOVE RT TO RPT
               COMPUTE RT = RT
                 + FUNCTION MAX (RE1 * 0.36 0.0009 * RT)
             END-IF
           END-PERFORM.

      * Rock, forest, grass and snow at PX PY PZ; out CR CG CB
       COLOUR-GROUND.
           COMPUTE PE = FUNCTION MAX (1.2 RT * 0.0011)
           MOVE RT TO GT
           MOVE PZ TO GZ
           COMPUTE GX = PX - PE
           PERFORM GROUND-HEIGHT
           MOVE GV TO PNX
           COMPUTE GX = PX + PE
           PERFORM GROUND-HEIGHT
           COMPUTE PNX = PNX - GV
           MOVE PX TO GX
           COMPUTE GZ = PZ - PE
           PERFORM GROUND-HEIGHT
           MOVE GV TO PNZ
           COMPUTE GZ = PZ + PE
           PERFORM GROUND-HEIGHT
           COMPUTE PNZ = PNZ - GV
           COMPUTE PNY = 2 * PE
           COMPUTE PNL = 1 / FUNCTION SQRT (PNX * PNX + PNY * PNY
             + PNZ * PNZ)
           COMPUTE PNX = PNX * PNL
           COMPUTE PNY = PNY * PNL
           COMPUTE PNZ = PNZ * PNL
           MOVE PX TO MX
           MOVE PZ TO MZ
           PERFORM LAND-HEIGHT
           MOVE MV TO PBASE
           COMPUTE POPEN = MW1 * OPEN-V (MK) + MW2 * OPEN-V (MK + 1)
             + MW3 * OPEN-V (MK + 1500) + MW4 * OPEN-V (MK + 1501)
           COMPUTE QX = PX / 60
           COMPUTE QY = PZ / 60
           MOVE 0 TO QZ
           MOVE 4 TO QO
           PERFORM LAYERED-NOISE
           MOVE QV TO P1
           COMPUTE QX = PX / 9
           COMPUTE QY = PY / 5
           COMPUTE QZ = PZ / 9
           MOVE 3 TO QO
           PERFORM LAYERED-NOISE
           MOVE QV TO P2
           COMPUTE PM = 0.65 + 0.7 * P1
           COMPUTE PAR = (0.12 + 0.15 * P2) * PM
           COMPUTE PAG = (0.115 + 0.135 * P2) * PM
           COMPUTE PAB = (0.11 + 0.12 * P2) * PM
      *    Slope of the land without trees and boulders
           COMPUTE MX = PX - 14
           PERFORM LAND-HEIGHT
           MOVE MV TO G1X
           COMPUTE MX = PX + 14
           PERFORM LAND-HEIGHT
           COMPUTE G1X = G1X - MV
           MOVE PX TO MX
           COMPUTE MZ = PZ - 14
           PERFORM LAND-HEIGHT
           MOVE MV TO G1Z
           COMPUTE MZ = PZ + 14
           PERFORM LAND-HEIGHT
           COMPUTE G1Z = G1Z - MV
           COMPUTE PSLOPE = 28 / FUNCTION SQRT (G1X * G1X + 784
             + G1Z * G1Z)
           MOVE 540 TO S1
           MOVE 330 TO S2
           COMPUTE S3 = PBASE + 260 * (P1 - 0.5)
           PERFORM SMOOTH-STEP
           MOVE SV TO PTREE
           MOVE 0.36 TO S1
           MOVE 0.56 TO S2
           COMPUTE S3 = PSLOPE + 0.3 * (P1 - 0.4)
           PERFORM SMOOTH-STEP
           COMPUTE PTREE = PTREE * SV
           IF PTREE > 0
             COMPUTE NX = PX / 23
             COMPUTE NY = PZ / 23
             MOVE 0 TO NZ
             PERFORM NOISE
             MOVE NV TO PG
             COMPUTE NX = PX / 40
             COMPUTE NY = PZ / 40
             PERFORM NOISE
             COMPUTE PM = 0.7 + 0.6 * NV
             IF RT < 6000
               MOVE PX TO TX
               MOVE PZ TO TZ
               PERFORM CONIFERS
               COMPUTE PM = PM * (0.25 + 2.1 * TV)
             END-IF
             COMPUTE PAR = PAR
               + ((0.018 + 0.042 * PG) * PM - PAR) * PTREE
             COMPUTE PAG = PAG
               + ((0.032 + 0.043 * PG) * PM - PAG) * PTREE
             COMPUTE PAB = PAB
               + ((0.012 + 0.010 * PG) * PM - PAB) * PTREE
           END-IF
           MOVE 0.6 TO S1
           MOVE 0.8 TO S2
           MOVE PNY TO S3
           PERFORM SMOOTH-STEP
           COMPUTE PM = SV * (1 - PTREE) * 0.7
           COMPUTE PAR = PAR + (0.10 - PAR) * PM
           COMPUTE PAG = PAG + (0.095 - PAG) * PM
           COMPUTE PAB = PAB + (0.04 - PAB) * PM
           MOVE 560 TO S1
           MOVE 860 TO S2
           COMPUTE S3 = PBASE + 420 * (P1 - 0.5)
           PERFORM SMOOTH-STEP
           MOVE SV TO PM
           MOVE 0.52 TO S1
           MOVE 0.72 TO S2
           COMPUTE S3 = PNY + 0.12 * (P2 - 0.5)
           PERFORM SMOOTH-STEP
           COMPUTE PM = PM * SV
           COMPUTE PAR = PAR + (0.82 - PAR) * PM
           COMPUTE PAG = PAG + (0.85 - PAG) * PM
           COMPUTE PAB = PAB + (0.9 - PAB) * PM
      *    Sunlight, and light from the open part of the sky
           COMPUTE PSUN = FUNCTION MAX (0 PNX * SUN-X + PNY * SUN-Y
             + PNZ * SUN-Z) / PIE
           IF PSUN > 0
             MOVE PX TO MX
             MOVE PZ TO MZ
             COMPUTE LITY = PY + 2
             PERFORM SUN-REACHES
             COMPUTE PSUN = PSUN * LITV
           END-IF
           COMPUTE POPEN = POPEN * (0.55 + 0.45 * PNY)
           COMPUTE CR = PAR * (SUN-R * PSUN + AMB-R * POPEN)
           COMPUTE CG = PAG * (SUN-G * PSUN + AMB-G * POPEN)
           COMPUTE CB = PAB * (SUN-B * PSUN + AMB-B * POPEN).

      * Haze everywhere, mist banks low over the water; out AIF
       MIST.
           COMPUTE AIF = FUNCTION EXP (0 - FUNCTION MAX (0 AIY) / 420)
             * 0.000017
           IF AIY >= 225 OR AIZ <= 1500
             EXIT PARAGRAPH
           END-IF
           COMPUTE NX = AIX / 700
           COMPUTE NY = AIZ / 700
           MOVE 0 TO NZ
           PERFORM NOISE
           COMPUTE AITOP = 95 + 140 * (NV - 0.5)
           IF AIY < AITOP + 60
             COMPUTE QX = AIX / 330
             COMPUTE QY = AIZ / 330
             COMPUTE QZ = AIY / 110 + 3
             MOVE 4 TO QO
             PERFORM LAYERED-NOISE
             MOVE 0.42 TO S1
             MOVE 0.66 TO S2
             MOVE QV TO S3
             PERFORM SMOOTH-STEP
             IF SV > 0
               MOVE SV TO AIB
               COMPUTE S1 = AITOP + 60
               COMPUTE S2 = AITOP - 50
               MOVE AIY TO S3
               PERFORM SMOOTH-STEP
               COMPUTE AIB = AIB * SV
               MOVE 1500 TO S1
               MOVE 4200 TO S2
               MOVE AIZ TO S3
               PERFORM SMOOTH-STEP
               COMPUTE AIF = AIF + AIB * SV * 0.0015
             END-IF
           END-IF.

      * What AIT metres of air do to the colour CR CG CB behind them
       THROUGH-THE-AIR.
           COMPUTE AIC = RDX * SUN-X + RDY * SUN-Y + RDZ * SUN-Z
           MOVE AIC TO HGC
           MOVE 0.72 TO HGG
           PERFORM HAZE-GLOW
           COMPUTE AIPM = 0.75 * HGV
           MOVE -0.1 TO HGG
           PERFORM HAZE-GLOW
           COMPUTE AIPM = AIPM + 0.25 * HGV
           COMPUTE AIPR = 3 / (16 * PIE) * (1 + AIC * AIC)
           MOVE 1 TO ATR ATG ATB
           MOVE 0 TO AAR AAG AAB
           PERFORM NEXT-RANDOM
           MOVE RV TO AIJ
           PERFORM VARYING AIN FROM 0 BY 1 UNTIL AIN > 35
             COMPUTE AIU = (AIN + AIJ) / 36
             COMPUTE AID = FUNCTION SQRT (AIU)
             COMPUTE AIS = AIT * AIU * AID
             COMPUTE AID = AIT * 1.5 * AID / 36
             COMPUTE AIX = ROX + RDX * AIS
             COMPUTE AIY = ROY + RDY * AIS
             COMPUTE AIZ = ROZ + RDZ * AIS
             PERFORM MIST
             COMPUTE AIU = 1.3 * FUNCTION EXP (0 - AIY / 8000)
             COMPUTE AISR = 0.0000058 * AIU
             COMPUTE AISG = 0.0000135 * AIU
             COMPUTE AISB = 0.0000331 * AIU
             MOVE AIX TO MX
             MOVE AIZ TO MZ
             MOVE AIY TO LITY
             PERFORM SUN-REACHES
             COMPUTE AIU = AIF * AIPM
             COMPUTE AAR = AAR + ATR * AID
               * (SUN-R * LITV * (AISR * AIPR + AIU)
               + AMB-R / PIE * (AISR + AIF) * 0.8)
             COMPUTE AAG = AAG + ATG * AID
               * (SUN-G * LITV * (AISG * AIPR + AIU)
               + AMB-G / PIE * (AISG + AIF) * 0.8)
             COMPUTE AAB = AAB + ATB * AID
               * (SUN-B * LITV * (AISB * AIPR + AIU)
               + AMB-B / PIE * (AISB + AIF) * 0.8)
             COMPUTE ATR = ATR * FUNCTION EXP (0 - (AISR + AIF) * AID)
             COMPUTE ATG = ATG * FUNCTION EXP (0 - (AISG + AIF) * AID)
             COMPUTE ATB = ATB * FUNCTION EXP (0 - (AISB + AIF) * AID)
           END-PERFORM
           COMPUTE CR = CR * ATR + AAR
           COMPUTE CG = CG * ATG + AAG
           COMPUTE CB = CB * ATB + AAB.

      * Height WV of the waves at WVX WVZ
       WAVES.
           COMPUTE QX = WVX / 9
           COMPUTE QY = WVZ / 5
           MOVE 1 TO QZ
           MOVE 4 TO QO
           PERFORM LAYERED-NOISE
           COMPUTE WV = 0.55 * QV
           COMPUTE QX = WVX / 60
           COMPUTE QY = WVZ / 38
           MOVE 4 TO QZ
           MOVE 2 TO QO
           PERFORM LAYERED-NOISE
           COMPUTE WV = WV + 1.3 * QV.

      * One leg of a ray: it ends on the ground, on the water
      * (WATER = 1, first leg only) or in the sky.
       ONE-LEG.
           MOVE 0 TO WATER
           IF RDY < 0
             COMPUTE RTW = 0 - ROY / RDY
           ELSE
             MOVE 1000000000 TO RTW
           END-IF
           COMPUTE RTMAX = FUNCTION MIN (RTW 17500)
           PERFORM FIND-GROUND
           IF RHIT = 1
             COMPUTE PX = ROX + RDX * RT
             COMPUTE PY = ROY + RDY * RT
             COMPUTE PZ = ROZ + RDZ * RT
             PERFORM COLOUR-GROUND
             MOVE RT TO AIT
             PERFORM THROUGH-THE-AIR
             EXIT PARAGRAPH
           END-IF
           IF RTW < 30000 AND RLEG = 0
             MOVE 1 TO WATER
             EXIT PARAGRAPH
           END-IF
           IF RDY < 0.002
             MOVE 0.002 TO RDY
             COMPUTE WNL = 1 / FUNCTION SQRT (RDX * RDX + RDY * RDY
               + RDZ * RDZ)
             COMPUTE RDX = RDX * WNL
             COMPUTE RDY = RDY * WNL
             COMPUTE RDZ = RDZ * WNL
           END-IF
           MOVE RDX TO LDX
           MOVE RDY TO LDY
           MOVE RDZ TO LDZ
           COMPUTE SHOW-DISK = 1 - RLEG
           PERFORM LOOK-AT-CLOUDS
           MOVE LCR TO CR
           MOVE LCG TO CG
           MOVE LCB TO CB
           MOVE 16000 TO AIT
           PERFORM THROUGH-THE-AIR.

      * Colour CR CG CB of the land along ROX.. RDX..
       LOOK-OVER-LAND.
           MOVE 0 TO RLEG
           PERFORM ONE-LEG
           IF WATER = 0
             EXIT PARAGRAPH
           END-IF
      *    The ray met the fjord: tilt the mirror by the waves
           COMPUTE WPX = ROX + RDX * RTW
           COMPUTE WPZ = ROZ + RDZ * RTW
           COMPUTE WE = 0.35 + RTW * 0.0004
           COMPUTE QX = WPX / 420
           COMPUTE QY = WPZ / 900
           MOVE 0 TO QZ
           MOVE 3 TO QO
           PERFORM LAYERED-NOISE
           MOVE 0.35 TO S1
           MOVE 0.65 TO S2
           MOVE QV TO S3
           PERFORM SMOOTH-STEP
           COMPUTE WK = 0.55 / (1 + RTW / 5000) * (0.35 + SV)
           MOVE WPX TO WVX
           COMPUTE WVZ = WPZ - WE
           PERFORM WAVES
           MOVE WV TO WN2
           COMPUTE WVZ = WPZ + WE
           PERFORM WAVES
           COMPUTE WN2 = (WN2 - WV) / WE * WK * 0.5
           PERFORM NEXT-RANDOM
           COMPUTE WNZ = WN2 + (RV - 0.5) * 0.06
           MOVE WPZ TO WVZ
           COMPUTE WVX = WPX - WE
           PERFORM WAVES
           MOVE WV TO WN1
           COMPUTE WVX = WPX + WE
           PERFORM WAVES
           COMPUTE WN1 = (WN1 - WV) / WE * WK * 0.5
           PERFORM NEXT-RANDOM
           COMPUTE WNX = WN1 + (RV - 0.5) * 0.035
           COMPUTE WNL = 1 / FUNCTION SQRT (WNX * WNX + 1 + WNZ * WNZ)
           COMPUTE WNX = WNX * WNL
           COMPUTE WNZ = WNZ * WNL
           COMPUTE WC = FUNCTION MAX (0.02
             0 - (RDX * WNX + RDY * WNL + RDZ * WNZ))
           COMPUTE WQX = RDX + WNX * 2 * WC
           COMPUTE WQY = FUNCTION ABS (RDY + WNL * 2 * WC)
           COMPUTE WQZ = RDZ + WNZ * 2 * WC
           COMPUTE WG = 1 / FUNCTION SQRT (WQX * WQX + WQY * WQY
             + WQZ * WQZ)
           COMPUTE WQX = WQX * WG
           COMPUTE WQY = WQY * WG + 0.002
           COMPUTE WQZ = WQZ * WG
           COMPUTE WG = 1 / FUNCTION SQRT (WQX * WQX + WQY * WQY
             + WQZ * WQZ)
           COMPUTE WQX = WQX * WG
           COMPUTE WQY = WQY * WG
           COMPUTE WQZ = WQZ * WG
           COMPUTE WF = (1 - WC) * (1 - WC)
           COMPUTE WF = 0.02 + 0.98 * WF * WF * (1 - WC)
           MOVE ROX TO WOX
           MOVE ROY TO WOY
           MOVE ROZ TO WOZ
           MOVE RDX TO WDX
           MOVE RDY TO WDY
           MOVE RDZ TO WDZ
           MOVE RTW TO WTW
      *    See what the mirror shows
           MOVE WPX TO ROX
           MOVE 0.55 TO ROY
           MOVE WPZ TO ROZ
           MOVE WQX TO RDX
           MOVE WQY TO RDY
           MOVE WQZ TO RDZ
           MOVE 1 TO RLEG
           PERFORM ONE-LEG
           IF WQX * SUN-X + WQY * SUN-Y + WQZ * SUN-Z > 0.9985
             MOVE WPX TO GX
             MOVE WPZ TO GZ
             MOVE 99 TO GT
             PERFORM GROUND-HEIGHT
             IF GV < 30
               MOVE WPX TO MX
               MOVE WPZ TO MZ
               MOVE 0.05 TO LITY
               PERFORM SUN-REACHES
               COMPUTE CR = CR + SUN-R * 9 * LITV
               COMPUTE CG = CG + SUN-G * 9 * LITV
               COMPUTE CB = CB + SUN-B * 9 * LITV
             END-IF
           END-IF
           COMPUTE CR = CR * WF + 0.004 * AMB-R * (1 - WF)
           COMPUTE CG = CG * WF + 0.013 * AMB-G * (1 - WF)
           COMPUTE CB = CB * WF + 0.016 * AMB-B * (1 - WF)
           MOVE WOX TO ROX
           MOVE WOY TO ROY
           MOVE WOZ TO ROZ
           MOVE WDX TO RDX
           MOVE WDY TO RDY
           MOVE WDZ TO RDZ
           COMPUTE AIT = FUNCTION MIN (WTW 17500)
           PERFORM THROUGH-THE-AIR.

      ******************************************************************
      * The raven                                                      *
      ******************************************************************
       READ-BODY.
           PERFORM VARYING EN FROM 1 BY 1 UNTIL EN > 8
             MOVE BDX (EN) TO BPX (EN)
             MOVE BDY (EN) TO BPY (EN)
             MOVE BDR (EN) TO BPR (EN)
           END-PERFORM
           PERFORM VARYING EN FROM 1 BY 1 UNTIL EN > 7
             COMPUTE BQX (EN) = BPX (EN + 1) - BPX (EN)
             COMPUTE BQY (EN) = BPY (EN + 1) - BPY (EN)
             COMPUTE BQR (EN) = BPR (EN + 1) - BPR (EN)
             COMPUTE BQQ (EN) = BQX (EN) * BQX (EN)
               + BQY (EN) * BQY (EN)
           END-PERFORM.

      * ED: distance from EX EY EZ to the skin, negative inside.
      * EQ1: place along the body, 0 at the tail to 7 at the bill.
       BODY-DISTANCE.
           COMPUTE EZZ = EZ * EZ * 1.1664
           MOVE 1000000000 TO ED EBEST
           PERFORM VARYING EN FROM 1 BY 1 UNTIL EN > 7
             COMPUTE EDX = EX - BPX (EN)
             COMPUTE EDY = EY - BPY (EN)
             COMPUTE ET = FUNCTION MAX (0 FUNCTION MIN (1
               (EDX * BQX (EN) + EDY * BQY (EN)) / BQQ (EN)))
             COMPUTE EDX = EDX - BQX (EN) * ET
             COMPUTE EDY = EDY - BQY (EN) * ET
             COMPUTE EE = FUNCTION SQRT (EDX * EDX + EDY * EDY + EZZ)
               - BPR (EN) - BQR (EN) * ET
             IF EE < EBEST
               MOVE EE TO EBEST
               COMPUTE EQ1 = EN - 1 + ET
             END-IF
             COMPUTE EH = FUNCTION MAX (0
               1 - FUNCTION ABS (ED - EE) / 0.03)
             COMPUTE ED = FUNCTION MIN (ED EE) - EH * EH * 0.0075
           END-PERFORM.

      * BNX BNY BNZ: outward direction of the skin at BX BY1 BZ;
      * BND: distance there
       BODY-NORMAL.
           MOVE BY1 TO EY
           MOVE BZ TO EZ
           COMPUTE EX = BX + 0.001
           PERFORM BODY-DISTANCE
           MOVE ED TO BNX
           COMPUTE EX = BX - 0.001
           PERFORM BODY-DISTANCE
           COMPUTE BNX = BNX - ED
           MOVE BX TO EX
           COMPUTE EY = BY1 + 0.001
           PERFORM BODY-DISTANCE
           MOVE ED TO BNY
           COMPUTE EY = BY1 - 0.001
           PERFORM BODY-DISTANCE
           COMPUTE BNY = BNY - ED
           MOVE BY1 TO EY
           COMPUTE EZ = BZ + 0.001
           PERFORM BODY-DISTANCE
           MOVE ED TO BNZ
           COMPUTE EZ = BZ - 0.001
           PERFORM BODY-DISTANCE
           COMPUTE BNZ = BNZ - ED
           COMPUTE BNL = 1 / FUNCTION MAX (0.000000000001
             FUNCTION SQRT (BNX * BNX + BNY * BNY + BNZ * BNZ))
           COMPUTE BNX = BNX * BNL
           COMPUTE BNY = BNY * BNL
           COMPUTE BNZ = BNZ * BNL
           MOVE BZ TO EZ
           PERFORM BODY-DISTANCE
           MOVE ED TO BND.

       MAKE-MODEL.
           MOVE 0 TO VERTS TRIS PLUMES
      *    raven.cpp has drawn 8000 numbers by the time it gets here
           MOVE 777 TO RS
           PERFORM 8000 TIMES
             PERFORM NEXT-RANDOM
           END-PERFORM
           PERFORM MAKE-BODY
           PERFORM GROW-PLUMAGE
           PERFORM MAKE-WINGS
           PERFORM MAKE-TAIL
           PERFORM MAKE-BILL
           PERFORM VARYING SIDE FROM -1 BY 2 UNTIL SIDE > 1
             PERFORM MAKE-BRISTLES
             PERFORM MAKE-EYE
             PERFORM MAKE-LEG
           END-PERFORM
           PERFORM TURN-RAVEN
           PERFORM MAKE-ROCK
           MOVE TRIS TO SHOWN
           DISPLAY "TRIANGLES:     " SHOWN.

       MAKE-BODY.
           PERFORM VARYING VN FROM 1 BY 1 UNTIL VN > 7
             PERFORM VARYING VK FROM 0 BY 1 UNTIL VK > 5
               COMPUTE BCX = BPX (VN) + BQX (VN) * VK / 6
               COMPUTE BCY = BPY (VN) + BQY (VN) * VK / 6
               MOVE 0 TO BCZ
               COMPUTE BCR = (BPR (VN) + BQR (VN) * VK / 6) * 0.9
               MOVE SKIN TO GRID-M
               PERFORM MAKE-BALL
             END-PERFORM
           END-PERFORM.

      * Throws 260,000 darts at the skin and roots a feather where
      * there is room for one.
       GROW-PLUMAGE.
           PERFORM VARYING VTRY FROM 1 BY 1 UNTIL VTRY > 260000
             PERFORM TRY-A-FEATHER
           END-PERFORM
           MOVE PLUMES TO SHOWN
           DISPLAY "BODY FEATHERS: " SHOWN.

       TRY-A-FEATHER.
           PERFORM NEXT-RANDOM
           COMPUTE BZ = -0.12 + 0.24 * RV
           PERFORM NEXT-RANDOM
           COMPUTE BY1 = 0.08 + 0.44 * RV
           PERFORM NEXT-RANDOM
           COMPUTE BX = -0.27 + 0.52 * RV
           PERFORM 5 TIMES
             PERFORM BODY-NORMAL
             COMPUTE BX = BX - BNX * BND
             COMPUTE BY1 = BY1 - BNY * BND
             COMPUTE BZ = BZ - BNZ * BND
           END-PERFORM
           PERFORM BODY-NORMAL
           MOVE EQ1 TO VQ
      *    No feathers on the bill or the eye
           IF VQ > 6.75 AND BX < -0.236
             EXIT PARAGRAPH
           END-IF
           COMPUTE VX2 = BX + 0.205
           COMPUTE VY2 = BY1 - 0.453
           IF VX2 * VX2 + VY2 * VY2 < 0.00007744 OR (VX2 > -0.024
               AND VX2 < 0 AND FUNCTION ABS (VY2 - 0.002) < 0.007)
             EXIT PARAGRAPH
           END-IF
           MOVE 4 TO S1
           MOVE 5.6 TO S2
           MOVE VQ TO S3
           PERFORM SMOOTH-STEP
           MOVE SV TO VHEAD
           COMPUTE VL = 0.052 - 0.035 * VHEAD
           COMPUTE VS = VL * 0.27 * 0.27
           PERFORM VARYING VN FROM 1 BY 1 UNTIL VN > PLUMES
             COMPUTE VX2 = BX - PRX (VN)
             COMPUTE VY2 = BY1 - PRY (VN)
             COMPUTE VZ2 = BZ - PRZ (VN)
             IF VX2 * VX2 + VY2 * VY2 + VZ2 * VZ2 < VS * PRL (VN)
               EXIT PARAGRAPH
             END-IF
           END-PERFORM
           ADD 1 TO PLUMES
           MOVE BX TO PRX (PLUMES)
           MOVE BY1 TO PRY (PLUMES)
           MOVE BZ TO PRZ (PLUMES)
           MOVE VL TO PRL (PLUMES)
      *    Feathers point along the body; those on the throat hang
           COMPUTE VN = FUNCTION MIN (7 FUNCTION INTEGER (VQ) + 1)
           COMPUTE VT = 1 / FUNCTION SQRT (BQQ (VN))
           COMPUTE VAX = 0 - BQX (VN) * VT
           COMPUTE VAY = 0 - BQY (VN) * VT
           MOVE 0.1 TO S1
           MOVE 0.7 TO S2
           COMPUTE S3 = -0.8 * BNX - 0.6 * BNY
           PERFORM SMOOTH-STEP
           MOVE SV TO VTHROAT
           MOVE 3.2 TO S1
           MOVE 4.2 TO S2
           MOVE VQ TO S3
           PERFORM SMOOTH-STEP
           COMPUTE VTHROAT = VTHROAT * SV
           MOVE 6.3 TO S1
           MOVE 5.2 TO S2
           PERFORM SMOOTH-STEP
           COMPUTE VTHROAT = VTHROAT * SV
           IF VTHROAT > 0.3
             MOVE 0.045 TO VL
           END-IF
           PERFORM NEXT-RANDOM
           COMPUTE VFZ = (RV - 0.5) * 0.22
           PERFORM NEXT-RANDOM
           COMPUTE VFY = VAY - 0.25 * (1 - VHEAD) + (RV - 0.5) * 0.22
           PERFORM NEXT-RANDOM
           COMPUTE VFX = VAX + (RV - 0.5) * 0.22
           PERFORM NEXT-RANDOM
           COMPUTE VLIFT = VL * (0.10 + 0.10 * RV) + VTHROAT * 0.009
           MOVE 7 TO FK
           PERFORM VARYING VK FROM 1 BY 1 UNTIL VK > 7
             PERFORM BODY-NORMAL
             COMPUTE VX = BX - BNX * BND
             COMPUTE VY = BY1 - BNY * BND
             COMPUTE VZ = BZ - BNZ * BND
             COMPUTE VT = 0.0015 + VLIFT * (VK - 1) / 6
             COMPUTE FCX (VK) = VX + BNX * VT
             COMPUTE FCY (VK) = VY + BNY * VT
             COMPUTE FCZ (VK) = VZ + BNZ * VT
             MOVE BNX TO FUX (VK)
             MOVE BNY TO FUY (VK)
             MOVE BNZ TO FUZ (VK)
             COMPUTE VT = VFX * BNX + VFY * BNY + VFZ * BNZ
             COMPUTE VX2 = VFX - BNX * VT
             COMPUTE VY2 = VFY - BNY * VT
             COMPUTE VZ2 = VFZ - BNZ * VT
             COMPUTE VT = VL / 6 / FUNCTION MAX (0.000000000001
               FUNCTION SQRT (VX2 * VX2 + VY2 * VY2 + VZ2 * VZ2))
             COMPUTE BX = VX + VX2 * VT
             COMPUTE BY1 = VY + VY2 * VT
             COMPUTE BZ = VZ + VZ2 * VT
           END-PERFORM
           IF VTHROAT > 0.3
             COMPUTE FW = VL * 0.13
             MOVE 1.5 TO FTIP
           ELSE
             COMPUTE FW = VL * 0.33
             MOVE 3.2 TO FTIP
           END-IF
           MOVE 0.28 TO FCAMBER
           PERFORM NEXT-RANDOM
           MOVE RV TO GRID-ID
           PERFORM MAKE-FEATHER.

      * A row of feathers per line: primaries, secondaries, then the
      * coverts that overlap them. The far wing needs fewer.
       MAKE-WINGS.
           PERFORM VARYING SIDE FROM -1 BY 2 UNTIL SIDE > 1
             PERFORM VARYING WN FROM 0 BY 1 UNTIL WN > 8
               COMPUTE WQ = WN / 8
               COMPUTE XX0 = 0.03 + 0.05 * WQ
               COMPUTE YY0 = 0.215 + 0.012 * WQ
               COMPUTE XX1 = 0.235 + 0.150 * WQ
               COMPUTE YY1 = 0.102 - 0.012 * WQ
               MOVE 0.012 TO BOW
               MOVE 0.0125 TO FW
               COMPUTE OFFS = 0.001 + 0.00072 * (8 - WN)
               MOVE 7 TO FTIP
               PERFORM MAKE-WING-FEATHER
             END-PERFORM
             PERFORM VARYING WN FROM 0 BY 1 UNTIL WN > 10
               COMPUTE WQ = WN / 10
               COMPUTE XX0 = -0.045 + 0.10 * WQ
               COMPUTE YY0 = 0.215 + 0.045 * WQ
               COMPUTE XX1 = 0.095 + 0.165 * WQ
               COMPUTE YY1 = 0.142 + 0.012 * WQ - 0.010 * WQ * WQ
               MOVE 0.010 TO BOW
               MOVE 0.0165 TO FW
               COMPUTE OFFS = 0.009 + 0.0009 * WN
               MOVE 6 TO FTIP
               PERFORM MAKE-WING-FEATHER
             END-PERFORM
             PERFORM VARYING WN FROM 0 BY 1 UNTIL WN > 12
               COMPUTE WQ = WN / 12
               COMPUTE XX0 = -0.075 + 0.10 * WQ
               COMPUTE YY0 = 0.225 + 0.065 * WQ
               COMPUTE XX1 = 0.012 + 0.135 * WQ
               COMPUTE YY1 = 0.176 + 0.045 * WQ
               MOVE 0.006 TO BOW
               MOVE 0.0135 TO FW
               COMPUTE OFFS = 0.0195 + 0.0005 * WN
               MOVE 4 TO FTIP
               PERFORM MAKE-WING-FEATHER
             END-PERFORM
             MOVE 3 TO WROWS
             IF SIDE > 0
               MOVE 0 TO WROWS
             END-IF
             PERFORM VARYING WROW FROM 0 BY 1 UNTIL WROW > WROWS
               PERFORM VARYING WN FROM 0 BY 1 UNTIL WN > 12
                 COMPUTE WQ = WN / 12
                 IF WROW = 1 OR WROW = 3
                   ADD 0.04 TO WQ
                 END-IF
                 COMPUTE WB = WROW * 0.020
                 COMPUTE XX0 = -0.092 + 0.10 * WQ + WB * 0.1
                 COMPUTE YY0 = 0.236 + 0.066 * WQ + WB
                 COMPUTE XX1 = -0.035 + 0.115 * WQ + WB * 0.1
                 COMPUTE YY1 = 0.208 + 0.056 * WQ + WB
                 MOVE 0.003 TO BOW
                 MOVE 0.0105 TO FW
                 COMPUTE OFFS = 0.0225 - 0.0035 * WROW + 0.0004 * WN
                 MOVE 3.4 TO FTIP
                 PERFORM MAKE-WING-FEATHER
               END-PERFORM
             END-PERFORM
           END-PERFORM.

      * From XX0 YY0 to XX1 YY1, lying on the body or the folded wing
       MAKE-WING-FEATHER.
           MOVE 14 TO FK
           COMPUTE WS = 1 / FUNCTION SQRT (1.1325)
           PERFORM VARYING VK FROM 1 BY 1 UNTIL VK > 14
             COMPUTE VT = (VK - 1) / 13
             COMPUTE WX = XX0 + (XX1 - XX0) * VT
             COMPUTE WY = YY0 + (YY1 - YY0) * VT
               + BOW * 4 * VT * (1 - VT)
             MOVE WX TO EX
             MOVE WY TO EY
             MOVE 0.13 TO EZ
             MOVE 0 TO WZ
             PERFORM UNTIL EZ <= 0
               PERFORM BODY-DISTANCE
               IF ED < 0
                 MOVE EZ TO WZ
                 MOVE 0 TO EZ
               ELSE
                 SUBTRACT 0.002 FROM EZ
               END-IF
             END-PERFORM
             MOVE -0.02 TO S1
             MOVE 0.34 TO S2
             MOVE WX TO S3
             PERFORM SMOOTH-STEP
             COMPUTE WH = WY - 0.27 + 0.18 * FUNCTION MAX (0
               FUNCTION MIN (1 (WX + 0.08) / 0.44))
             COMPUTE WH = 0.094 - 0.074 * SV - 1.6 * WH * WH
             MOVE WX TO FCX (VK)
             MOVE WY TO FCY (VK)
             COMPUTE FCZ (VK) = SIDE * (FUNCTION MAX (WZ * 0.985 WH)
               + 0.006 + OFFS + 0.002 * VT)
             COMPUTE FUX (VK) = 0.1 * WS
             COMPUTE FUY (VK) = 0.35 * WS
             COMPUTE FUZ (VK) = SIDE * WS
           END-PERFORM
           MOVE 0.16 TO FCAMBER
           PERFORM NEXT-RANDOM
           MOVE RV TO GRID-ID
           PERFORM MAKE-FEATHER.

       MAKE-TAIL.
           PERFORM VARYING WN FROM 0 BY 1 UNTIL WN > 11
             COMPUTE WROW = FUNCTION INTEGER (WN / 2)
             COMPUTE SIDE = (WN - WROW * 2) * 2 - 1
             COMPUTE WQ = WROW / 5
             COMPUTE WS = 1 / FUNCTION SQRT (0.9864
               + 0.0625 * WQ * WQ)
             MOVE 12 TO FK
             PERFORM VARYING VK FROM 1 BY 1 UNTIL VK > 12
               COMPUTE VT = (VK - 1) / 11
               COMPUTE FCX (VK) = 0.17 + (0.285 - 0.05 * WQ) * VT
               COMPUTE FCY (VK) = 0.162 + (0.012 * WQ - 0.134) * VT
                 - 0.00792 * WQ
               COMPUTE FCZ (VK) = SIDE * (0.004 + 0.046 * WQ
                 * (0.35 + 0.65 * VT))
               COMPUTE FUX (VK) = 0.42 * WS
               COMPUTE FUY (VK) = 0.9 * WS
               COMPUTE FUZ (VK) = SIDE * 0.25 * WQ * WS
             END-PERFORM
             MOVE 0.021 TO FW
             MOVE 7 TO FTIP
             MOVE 0.1 TO FCAMBER
             PERFORM NEXT-RANDOM
             MOVE RV TO GRID-ID
             PERFORM MAKE-FEATHER
           END-PERFORM.

       MAKE-BILL.
           PERFORM VARYING JAW FROM 0 BY 1 UNTIL JAW > 1
             PERFORM OPEN-GRID
             MOVE 25 TO GRID-NU
             MOVE 30 TO GRID-NV
             MOVE BILL TO GRID-M
             MOVE JAW TO GRID-ID
             PERFORM VARYING GJ FROM 0 BY 1 UNTIL GJ > 29
               COMPUTE JV = GJ / 29
               COMPUTE JMID = 0.4395 - 0.004 * JV
               IF JAW = 0
                 COMPUTE JMID = JMID - 0.013 * JV * JV * JV * JV
               END-IF
               COMPUTE JUP = 0.0235 * FUNCTION MAX (0
                 1 - JV ** 2.6) ** 0.62
               COMPUTE JLOW = 0.0145 * FUNCTION MAX (0
                 1 - JV ** 1.9) ** 0.7
               COMPUTE JWID = 0.0165 * FUNCTION MAX (0
                 1 - JV ** 1.7) ** 0.75 + 0.0004
               PERFORM VARYING GI FROM 0 BY 1 UNTIL GI > 24
                 COMPUTE JA = GI * 2 * PIE / 24
                 COMPUTE JC = FUNCTION COS (JA)
                 COMPUTE JS = FUNCTION SIN (JA)
                 IF JAW = 0
                   COMPUTE VX = -0.215 - 0.127 * JV
                   IF JS > 0
                     COMPUTE VY = JMID + JS * JUP
                   ELSE
                     COMPUTE VY = JMID + JS * 0.0012
                   END-IF
                 ELSE
                   COMPUTE VX = -0.215 - 0.111 * JV
                   IF JS < 0
                     COMPUTE VY = JMID - 0.0008 + JS * JLOW
                   ELSE
                     COMPUTE VY = JMID - 0.0008 + JS * 0.001
                   END-IF
                 END-IF
                 ADD 1 TO VERTS
                 MOVE VX TO VPX (VERTS)
                 MOVE VY TO VPY (VERTS)
                 COMPUTE VPZ (VERTS) = JC * JWID
                 MOVE 0 TO VNX (VERTS) VNY (VERTS) VNZ (VERTS)
                 MOVE JV TO VTU (VERTS)
                 MOVE JA TO VTV (VERTS)
               END-PERFORM
             END-PERFORM
             PERFORM CLOSE-GRID
           END-PERFORM.

      * The stiff hairs that cover a raven's nostrils
       MAKE-BRISTLES.
           PERFORM 34 TIMES
             PERFORM NEXT-RANDOM
             MOVE RV TO KQ
             PERFORM NEXT-RANDOM
             MOVE RV TO JA
             MOVE 5 TO FK
             PERFORM VARYING VK FROM 1 BY 1 UNTIL VK > 5
               COMPUTE VT = (VK - 1) / 4
               COMPUTE FCX (VK) = -0.212 - 0.004 * KQ - 0.034 * VT
               COMPUTE FCY (VK) = 0.442 + 0.0205 * JA - 0.002 * VT
                 + 0.001 * KQ
               COMPUTE FCZ (VK) = SIDE * (0.0185 - 0.0125 * JA * JA
                 - 0.0035 * VT)
               MOVE 0 TO FUX (VK)
               COMPUTE FUY (VK) = 0.5 / FUNCTION SQRT (1.25)
               COMPUTE FUZ (VK) = SIDE / FUNCTION SQRT (1.25)
             END-PERFORM
             MOVE 0.0009 TO FW
             MOVE 2 TO FTIP
             MOVE 0.1 TO FCAMBER
             PERFORM NEXT-RANDOM
             MOVE RV TO GRID-ID
             PERFORM MAKE-FEATHER
           END-PERFORM.

       MAKE-EYE.
           MOVE -0.205 TO EX
           MOVE 0.453 TO EY
           MOVE 0.06 TO EZ
           PERFORM BODY-DISTANCE
           PERFORM UNTIL EZ <= 0 OR ED <= 0
             SUBTRACT 0.0005 FROM EZ
             PERFORM BODY-DISTANCE
           END-PERFORM
           MOVE EX TO BCX
           MOVE EY TO BCY
           COMPUTE BCZ = SIDE * (EZ + 0.0012)
           MOVE 0.008 TO BCR
           MOVE EYE TO GRID-M
           PERFORM MAKE-BALL.

       MAKE-LEG.
           COMPUTE HPZ = SIDE * 0.036
           MOVE 0.035 TO HPX
           MOVE 0.17 TO HPY
           COMPUTE ANX = 0.028 + 0.01 * SIDE
           MOVE 0.052 TO ANY1
           COMPUTE FTFX = 0.02 * SIDE
           MOVE HPX TO FCX (1)
           MOVE HPY TO FCY (1)
           MOVE 0.03 TO FRR (1)
           COMPUTE FCX (2) = (HPX + ANX) / 2
           COMPUTE FCY (2) = (HPY + ANY1) / 2
           MOVE 0.022 TO FRR (2)
           MOVE ANX TO FCX (3)
           MOVE ANY1 TO FCY (3)
           MOVE 0.009 TO FRR (3)
           MOVE HPZ TO FCZ (1) FCZ (2) FCZ (3)
           MOVE 3 TO FK
           MOVE SKIN TO GRID-M
           PERFORM MAKE-TUBE
      *    Trousers
           PERFORM 170 TIMES
             PERFORM NEXT-RANDOM
             COMPUTE JA = RV * 2 * PIE
             PERFORM NEXT-RANDOM
             COMPUTE KQ = RV * 0.85
             COMPUTE KX = HPX + (ANX - HPX) * KQ
             COMPUTE KY = HPY + (ANY1 - HPY) * KQ
             COMPUTE JC = FUNCTION COS (JA)
             COMPUTE JS = FUNCTION SIN (JA)
             COMPUTE WS = 1 / FUNCTION SQRT (1.01)
             MOVE 6 TO FK
             PERFORM VARYING VK FROM 1 BY 1 UNTIL VK > 6
               COMPUTE VT = (VK - 1) / 5
               COMPUTE KZ = 0.033 - 0.022 * KQ - 0.008 * VT
               COMPUTE FCX (VK) = KX + JC * KZ
               COMPUTE FCY (VK) = KY + 0.1 * KZ - 0.034 * VT
               COMPUTE FCZ (VK) = HPZ + JS * KZ
               COMPUTE FUX (VK) = JC * WS
               COMPUTE FUY (VK) = 0.1 * WS
               COMPUTE FUZ (VK) = JS * WS
             END-PERFORM
             MOVE 0.0065 TO FW
             MOVE 2.5 TO FTIP
             MOVE 0.2 TO FCAMBER
             PERFORM NEXT-RANDOM
             MOVE RV TO GRID-ID
             PERFORM MAKE-FEATHER
           END-PERFORM
      *    Shank, with rings of scales
           MOVE 24 TO FK
           MOVE 0.8 TO S1
           MOVE 1 TO S2
           PERFORM VARYING VK FROM 1 BY 1 UNTIL VK > 24
             COMPUTE VT = (VK - 1) / 23
             COMPUTE FCX (VK) = ANX + (FTFX - ANX) * VT
             COMPUTE FCY (VK) = 0.062 - 0.052 * VT
             MOVE HPZ TO FCZ (VK)
             MOVE VT TO S3
             PERFORM SMOOTH-STEP
             COMPUTE FRR (VK) = 0.0054 + 0.0015 * SV
             IF FUNCTION INTEGER (VK / 2) * 2 = VK
               ADD 0.0007 TO FRR (VK)
             END-IF
           END-PERFORM
           MOVE SHANK TO GRID-M
           PERFORM MAKE-TUBE
           PERFORM VARYING TOE FROM 0 BY 1 UNTIL TOE > 3
             COMPUTE TOE-A = PIE + (TOE - 1) * 0.42
             MOVE 0.042 TO TOE-L
             IF TOE = 1
               MOVE 0.052 TO TOE-L
             END-IF
             IF TOE = 3
               MOVE 0 TO TOE-A
               MOVE 0.034 TO TOE-L
             END-IF
             MOVE 22 TO FK
             PERFORM VARYING VK FROM 1 BY 1 UNTIL VK > 22
               COMPUTE VT = (VK - 1) / 21
               COMPUTE FCX (VK) = FTFX
                 + FUNCTION COS (TOE-A) * TOE-L * VT
               COMPUTE FCZ (VK) = HPZ
                 + FUNCTION SIN (TOE-A) * TOE-L * VT
               COMPUTE FCY (VK) = 0.007 + 0.00525
                 * FUNCTION SIN (VT * PIE)
                 - FUNCTION MAX (0 VT - 0.75) * 0.05
               IF VT < 0.76
                 MOVE 0.0052 TO FRR (VK)
                 IF FUNCTION INTEGER (VK / 2) * 2 = VK
                   ADD 0.0008 TO FRR (VK)
                 END-IF
               ELSE
                 COMPUTE FRR (VK) = 0.0003 + 0.0042
                   * (1 - (VT - 0.76) / 0.25) ** 0.7
               END-IF
             END-PERFORM
             PERFORM MAKE-TUBE
           END-PERFORM.

       TURN-RAVEN.
           COMPUTE YAW-C = FUNCTION COS (0.3)
           COMPUTE YAW-S = FUNCTION SIN (0.3)
           PERFORM VARYING VN FROM 1 BY 1 UNTIL VN > VERTS
             COMPUTE VT = VPX (VN) * YAW-C + VPZ (VN) * YAW-S
             COMPUTE VPZ (VN) = VPZ (VN) * YAW-C - VPX (VN) * YAW-S
             MOVE VT TO VPX (VN)
             COMPUTE VT = VNX (VN) * YAW-C + VNZ (VN) * YAW-S
             COMPUTE VNZ (VN) = VNZ (VN) * YAW-C - VNX (VN) * YAW-S
             MOVE VT TO VNX (VN)
           END-PERFORM.

      * The rock is a small terraced landscape of its own.
       MAKE-ROCK.
           PERFORM OPEN-GRID
           MOVE 620 TO GRID-NU GRID-NV
           MOVE ROCK TO GRID-M
           PERFORM VARYING GJ FROM 0 BY 1 UNTIL GJ > 619
             PERFORM VARYING GI FROM 0 BY 1 UNTIL GI > 619
               COMPUTE VX = (GI / 619 - 0.42) * 2.4
               COMPUTE VZ = (GJ / 619 - 0.45) * 1.7
               COMPUTE VY = -0.02 - 0.42 * FUNCTION MAX (0
                 FUNCTION SQRT (VX * VX * 0.55 + VZ * VZ * 2.2)
                 - 0.10) ** 1.35
               MOVE 0.05 TO S1
               MOVE 0.22 TO S2
               COMPUTE S3 = FUNCTION SQRT (VX * VX + VZ * VZ)
               PERFORM SMOOTH-STEP
               MOVE SV TO VS
               COMPUTE QX = VX * 3.1 + 5
               COMPUTE QY = VZ * 3.1
               MOVE 2 TO QZ
               MOVE 3 TO QO
               PERFORM LAYERED-NOISE
               COMPUTE VT = ((QV - 0.45) * 0.34 + VY) / 0.055
               MOVE 0.25 TO S1
               MOVE 0.8 TO S2
               COMPUTE S3 = VT - FUNCTION INTEGER (VT)
               PERFORM SMOOTH-STEP
               COMPUTE VT = (FUNCTION INTEGER (VT) + SV) * 0.055
               COMPUTE VY = VY + 0.02 + (VT - VY - 0.02) * VS * 0.85
               COMPUTE QX = VX * 7 + 2
               COMPUTE QY = VZ * 7
               MOVE 5 TO QO
               PERFORM RIDGED-NOISE
               COMPUTE VY = VY + (QV - 0.4) * 0.055
                 * (0.12 + 0.88 * VS)
               COMPUTE QX = VX * 34
               COMPUTE QY = VZ * 34
               MOVE 1 TO QZ
               PERFORM LAYERED-NOISE
               COMPUTE VY = VY + (QV - 0.5) * 0.016
               ADD 1 TO VERTS
               MOVE VX TO VPX (VERTS) VTU (VERTS)
               MOVE VY TO VPY (VERTS)
               MOVE VZ TO VPZ (VERTS) VTV (VERTS)
               MOVE 0 TO VNX (VERTS) VNY (VERTS) VNZ (VERTS)
             END-PERFORM
           END-PERFORM
           PERFORM CLOSE-GRID.

      * Every surface is a grid of GRID-NU by GRID-NV points. The
      * makers below add the points between OPEN-GRID and CLOSE-GRID.
       OPEN-GRID.
           MOVE VERTS TO GRID-BASE
           MOVE 0 TO GRID-ID.

      * Joins the points by triangles; averages the directions of the
      * triangles around a point where it has no direction yet
       CLOSE-GRID.
           PERFORM VARYING GQ FROM 1 BY 1 UNTIL GQ > GRID-NU * GRID-NV
             MOVE 0 TO NSX (GQ) NSY (GQ) NSZ (GQ)
           END-PERFORM
           PERFORM VARYING GJ FROM 0 BY 1 UNTIL GJ > GRID-NV - 2
             PERFORM VARYING GI FROM 1 BY 1 UNTIL GI > GRID-NU - 1
               COMPUTE GP1 = GJ * GRID-NU + GI
               COMPUTE GP2 = GP1 + 1
               COMPUTE GP3 = GP1 + GRID-NU
               PERFORM ADD-TRIANGLE
               MOVE GP2 TO GP1
               COMPUTE GP2 = GP3 + 1
               PERFORM ADD-TRIANGLE
             END-PERFORM
           END-PERFORM
           PERFORM VARYING GQ FROM 1 BY 1 UNTIL GQ > GRID-NU * GRID-NV
             COMPUTE GP1 = GRID-BASE + GQ
             IF VNX (GP1) = 0 AND VNY (GP1) = 0 AND VNZ (GP1) = 0
               COMPUTE GL = 1 / FUNCTION MAX (0.000000000001
                 FUNCTION SQRT (NSX (GQ) * NSX (GQ)
                 + NSY (GQ) * NSY (GQ) + NSZ (GQ) * NSZ (GQ)))
               COMPUTE VNX (GP1) = NSX (GQ) * GL
               COMPUTE VNY (GP1) = NSY (GQ) * GL
               COMPUTE VNZ (GP1) = NSZ (GQ) * GL
             END-IF
           END-PERFORM.

       ADD-TRIANGLE.
           ADD 1 TO TRIS
           COMPUTE TRA (TRIS) = GRID-BASE + GP1
           COMPUTE TRB (TRIS) = GRID-BASE + GP2
           COMPUTE TRC (TRIS) = GRID-BASE + GP3
           MOVE GRID-M TO TRM (TRIS)
           MOVE GRID-ID TO TRID (TRIS)
           COMPUTE FJ1 = GRID-BASE + GP1
           COMPUTE FJ2 = GRID-BASE + GP2
           COMPUTE G1X = VPX (FJ2) - VPX (FJ1)
           COMPUTE G1Y = VPY (FJ2) - VPY (FJ1)
           COMPUTE G1Z = VPZ (FJ2) - VPZ (FJ1)
           COMPUTE FJ2 = GRID-BASE + GP3
           COMPUTE G2X = VPX (FJ2) - VPX (FJ1)
           COMPUTE G2Y = VPY (FJ2) - VPY (FJ1)
           COMPUTE G2Z = VPZ (FJ2) - VPZ (FJ1)
           COMPUTE GCX = G1Y * G2Z - G1Z * G2Y
           COMPUTE GCY = G1Z * G2X - G1X * G2Z
           COMPUTE GCZ = G1X * G2Y - G1Y * G2X
           ADD GCX TO NSX (GP1) NSX (GP2) NSX (GP3)
           ADD GCY TO NSY (GP1) NSY (GP2) NSY (GP3)
           ADD GCZ TO NSZ (GP1) NSZ (GP2) NSZ (GP3).

       MAKE-BALL.
           PERFORM OPEN-GRID
           MOVE 33 TO GRID-NU
           MOVE 17 TO GRID-NV
           PERFORM VARYING GJ FROM 0 BY 1 UNTIL GJ > 16
             COMPUTE BB = GJ * PIE / 16
             PERFORM VARYING GI FROM 0 BY 1 UNTIL GI > 32
               COMPUTE BA = GI * PIE / 16
               ADD 1 TO VERTS
               COMPUTE VNX (VERTS) = FUNCTION SIN (BB)
                 * FUNCTION COS (BA)
               COMPUTE VNY (VERTS) = FUNCTION COS (BB)
               COMPUTE VNZ (VERTS) = FUNCTION SIN (BB)
                 * FUNCTION SIN (BA)
               COMPUTE VPX (VERTS) = BCX + BCR * VNX (VERTS)
               COMPUTE VPY (VERTS) = BCY + BCR * VNY (VERTS)
               COMPUTE VPZ (VERTS) = BCZ + BCR * VNZ (VERTS)
               MOVE 0 TO VTU (VERTS) VTV (VERTS)
             END-PERFORM
           END-PERFORM
           PERFORM CLOSE-GRID.

      * Direction of the spine at point GJ (from 0); out FTX FTY FTZ
       SPINE-DIRECTION.
           COMPUTE FJ1 = FUNCTION MIN (GJ + 1 FK - 1) + 1
           COMPUTE FJ2 = FUNCTION MAX (GJ - 1 0) + 1
           COMPUTE FTX = FCX (FJ1) - FCX (FJ2)
           COMPUTE FTY = FCY (FJ1) - FCY (FJ2)
           COMPUTE FTZ = FCZ (FJ1) - FCZ (FJ2)
           COMPUTE GL = 1 / FUNCTION MAX (0.000000000001
             FUNCTION SQRT (FTX * FTX + FTY * FTY + FTZ * FTZ))
           COMPUTE FTX = FTX * GL
           COMPUTE FTY = FTY * GL
           COMPUTE FTZ = FTZ * GL.

       MAKE-TUBE.
           PERFORM OPEN-GRID
           MOVE 17 TO GRID-NU
           MOVE FK TO GRID-NV
           PERFORM VARYING GJ FROM 0 BY 1 UNTIL GJ >= FK
             PERFORM SPINE-DIRECTION
             IF FUNCTION ABS (FTY) > 0.9
               MOVE 0 TO FSX
               MOVE FTZ TO FSY
               COMPUTE FSZ = 0 - FTY
             ELSE
               COMPUTE FSX = 0 - FTZ
               MOVE 0 TO FSY
               MOVE FTX TO FSZ
             END-IF
             COMPUTE GL = 1 / FUNCTION SQRT (FSX * FSX + FSY * FSY
               + FSZ * FSZ)
             COMPUTE FSX = FSX * GL
             COMPUTE FSY = FSY * GL
             COMPUTE FSZ = FSZ * GL
             COMPUTE FBX = FSY * FTZ - FSZ * FTY
             COMPUTE FBY = FSZ * FTX - FSX * FTZ
             COMPUTE FBZ = FSX * FTY - FSY * FTX
             PERFORM VARYING GI FROM 0 BY 1 UNTIL GI > 16
               COMPUTE BA = GI * PIE / 8
               COMPUTE JC = FUNCTION COS (BA) * FRR (GJ + 1)
               COMPUTE JS = FUNCTION SIN (BA) * FRR (GJ + 1)
               ADD 1 TO VERTS
               COMPUTE VPX (VERTS) = FCX (GJ + 1) + FSX * JC
                 + FBX * JS
               COMPUTE VPY (VERTS) = FCY (GJ + 1) + FSY * JC
                 + FBY * JS
               COMPUTE VPZ (VERTS) = FCZ (GJ + 1) + FSZ * JC
                 + FBZ * JS
               MOVE 0 TO VNX (VERTS) VNY (VERTS) VNZ (VERTS)
               COMPUTE VTU (VERTS) = GI / 16
               COMPUTE VTV (VERTS) = GJ / (FK - 1)
             END-PERFORM
           END-PERFORM
           PERFORM CLOSE-GRID.

      * A vane 7 points wide along the spine: width FW, tip shape
      * FTIP (higher is blunter), curled by FCAMBER
       MAKE-FEATHER.
           MOVE VERTS TO GRID-BASE
           MOVE 7 TO GRID-NU
           MOVE FK TO GRID-NV
           MOVE PLUME TO GRID-M
           PERFORM VARYING GJ FROM 0 BY 1 UNTIL GJ >= FK
             COMPUTE FV = GJ / (FK - 1)
             PERFORM SPINE-DIRECTION
             COMPUTE GQ = GJ + 1
             COMPUTE FSX = FUY (GQ) * FTZ - FUZ (GQ) * FTY
             COMPUTE FSY = FUZ (GQ) * FTX - FUX (GQ) * FTZ
             COMPUTE FSZ = FUX (GQ) * FTY - FUY (GQ) * FTX
             COMPUTE GL = 1 / FUNCTION MAX (0.000000000001
               FUNCTION SQRT (FSX * FSX + FSY * FSY + FSZ * FSZ))
             COMPUTE FSX = FSX * GL
             COMPUTE FSY = FSY * GL
             COMPUTE FSZ = FSZ * GL
             MOVE 0 TO S1
             MOVE 0.3 TO S2
             MOVE FV TO S3
             PERFORM SMOOTH-STEP
             COMPUTE FWW = FW * (0.45 + 0.55 * SV)
               * FUNCTION MAX (0 1 - FV ** FTIP) ** 0.55
             PERFORM VARYING GI FROM 0 BY 1 UNTIL GI > 6
               COMPUTE FU = GI / 3 - 1
               COMPUTE GL = FU * FCAMBER * 1.6
               COMPUTE GCX = FUX (GQ) + FSX * GL
               COMPUTE GCY = FUY (GQ) + FSY * GL
               COMPUTE GCZ = FUZ (GQ) + FSZ * GL
               COMPUTE GL = 1 / FUNCTION SQRT (GCX * GCX + GCY * GCY
                 + GCZ * GCZ)
               ADD 1 TO VERTS
               COMPUTE VNX (VERTS) = GCX * GL
               COMPUTE VNY (VERTS) = GCY * GL
               COMPUTE VNZ (VERTS) = GCZ * GL
               COMPUTE BA = FU * FWW
               COMPUTE BB = FU * BA * FCAMBER
               COMPUTE VPX (VERTS) = FCX (GQ) + FSX * BA
                 - FUX (GQ) * BB
               COMPUTE VPY (VERTS) = FCY (GQ) + FSY * BA
                 - FUY (GQ) * BB
               COMPUTE VPZ (VERTS) = FCZ (GQ) + FSZ * BA
                 - FUZ (GQ) * BB
               MOVE FU TO VTU (VERTS)
               MOVE FV TO VTV (VERTS)
             END-PERFORM
           END-PERFORM
           PERFORM CLOSE-GRID.

      ******************************************************************
      * Boxes within boxes, so that a ray skips most triangles         *
      ******************************************************************
       PLANT-TREE.
           PERFORM VARYING BI FROM 1 BY 1 UNTIL BI > TRIS
             MOVE BI TO CORD (BI)
             COMPUTE CEN (BI 1) = VPX (TRA (BI)) + VPX (TRB (BI))
               + VPX (TRC (BI))
             COMPUTE CEN (BI 2) = VPY (TRA (BI)) + VPY (TRB (BI))
               + VPY (TRC (BI))
             COMPUTE CEN (BI 3) = VPZ (TRA (BI)) + VPZ (TRB (BI))
               + VPZ (TRC (BI))
           END-PERFORM
           MOVE 1 TO NODES BSP BSN (1) BSB (1)
           MOVE TRIS TO BSE (1)
           PERFORM UNTIL BSP = 0
             MOVE BSN (BSP) TO BN
             MOVE BSB (BSP) TO BFROM
             MOVE BSE (BSP) TO BTO
             SUBTRACT 1 FROM BSP
             PERFORM MAKE-NODE
           END-PERFORM
           PERFORM SORT-TRIANGLES
           MOVE NODES TO SHOWN
           DISPLAY "SEARCH BOXES:  " SHOWN.

       MAKE-NODE.
           MOVE 1000000000 TO BLX BLY BLZ CLX1 CLY1 CLZ1
           MOVE -1000000000 TO BHX BHY BHZ CHX1 CHY1 CHZ1
           PERFORM VARYING BI FROM BFROM BY 1 UNTIL BI > BTO
             MOVE CORD (BI) TO BT
             MOVE TRA (BT) TO IA
             MOVE TRB (BT) TO IB
             MOVE TRC (BT) TO IC
             COMPUTE BLX = FUNCTION MIN (BLX VPX (IA) VPX (IB)
               VPX (IC))
             COMPUTE BLY = FUNCTION MIN (BLY VPY (IA) VPY (IB)
               VPY (IC))
             COMPUTE BLZ = FUNCTION MIN (BLZ VPZ (IA) VPZ (IB)
               VPZ (IC))
             COMPUTE BHX = FUNCTION MAX (BHX VPX (IA) VPX (IB)
               VPX (IC))
             COMPUTE BHY = FUNCTION MAX (BHY VPY (IA) VPY (IB)
               VPY (IC))
             COMPUTE BHZ = FUNCTION MAX (BHZ VPZ (IA) VPZ (IB)
               VPZ (IC))
             COMPUTE CLX1 = FUNCTION MIN (CLX1 CEN (BI 1))
             COMPUTE CLY1 = FUNCTION MIN (CLY1 CEN (BI 2))
             COMPUTE CLZ1 = FUNCTION MIN (CLZ1 CEN (BI 3))
             COMPUTE CHX1 = FUNCTION MAX (CHX1 CEN (BI 1))
             COMPUTE CHY1 = FUNCTION MAX (CHY1 CEN (BI 2))
             COMPUTE CHZ1 = FUNCTION MAX (CHZ1 CEN (BI 3))
           END-PERFORM
           MOVE BLX TO LOX (BN)
           MOVE BLY TO LOY (BN)
           MOVE BLZ TO LOZ (BN)
           MOVE BHX TO HIX (BN)
           MOVE BHY TO HIY (BN)
           MOVE BHZ TO HIZ (BN)
           IF BTO - BFROM < 4
             MOVE BFROM TO NFIRST (BN)
             COMPUTE NCOUNT (BN) = BTO - BFROM + 1
             EXIT PARAGRAPH
           END-IF
      *    Split in two equal halves along the longest side
           SUBTRACT CLX1 FROM CHX1
           SUBTRACT CLY1 FROM CHY1
           SUBTRACT CLZ1 FROM CHZ1
           IF CHX1 > CHY1
             MOVE 1 TO BAXIS
             IF CHZ1 >= CHX1
               MOVE 3 TO BAXIS
             END-IF
           ELSE
             MOVE 2 TO BAXIS
             IF CHZ1 >= CHY1
               MOVE 3 TO BAXIS
             END-IF
           END-IF
           COMPUTE BMID = FUNCTION INTEGER ((BFROM + BTO + 1) / 2)
           PERFORM PARTITION-AT-MIDDLE
           COMPUTE NFIRST (BN) = NODES + 1
           MOVE 0 TO NCOUNT (BN)
           ADD 1 TO BSP
           COMPUTE BSN (BSP) = NODES + 2
           MOVE BMID TO BSB (BSP)
           MOVE BTO TO BSE (BSP)
           ADD 1 TO BSP
           COMPUTE BSN (BSP) = NODES + 1
           MOVE BFROM TO BSB (BSP)
           COMPUTE BSE (BSP) = BMID - 1
           ADD 2 TO NODES.

      * Moves the smaller half (along BAXIS) below BMID
       PARTITION-AT-MIDDLE.
           MOVE BFROM TO BLO
           MOVE BTO TO BHI
           PERFORM UNTIL BLO >= BHI
             COMPUTE BT = FUNCTION INTEGER ((BLO + BHI) / 2)
             MOVE CEN (BT BAXIS) TO BPIVOT
             MOVE BLO TO BI
             MOVE BHI TO BJ
             PERFORM UNTIL BI > BJ
               PERFORM UNTIL CEN (BI BAXIS) >= BPIVOT
                 ADD 1 TO BI
               END-PERFORM
               PERFORM UNTIL CEN (BJ BAXIS) <= BPIVOT
                 SUBTRACT 1 FROM BJ
               END-PERFORM
               IF BI <= BJ
                 MOVE CENTRE (BI) TO CENTRE-SAVE
                 MOVE CENTRE (BJ) TO CENTRE (BI)
                 MOVE CENTRE-SAVE TO CENTRE (BJ)
                 ADD 1 TO BI
                 SUBTRACT 1 FROM BJ
               END-IF
             END-PERFORM
             IF BMID <= BJ
               MOVE BJ TO BHI
             ELSE
               IF BMID >= BI
                 MOVE BI TO BLO
               ELSE
                 MOVE BHI TO BLO
               END-IF
             END-IF
           END-PERFORM.

      * Puts the triangles in the order in which the tree lists them
       SORT-TRIANGLES.
           PERFORM VARYING BI FROM 1 BY 1 UNTIL BI > TRIS
             IF CORD (BI) > 0
               MOVE TRIANGLE (BI) TO TRIANGLE-SAVE
               MOVE BI TO BJ
               PERFORM UNTIL CORD (BJ) = BI
                 MOVE CORD (BJ) TO BT
                 MOVE TRIANGLE (BT) TO TRIANGLE (BJ)
                 MOVE 0 TO CORD (BJ)
                 MOVE BT TO BJ
               END-PERFORM
               MOVE TRIANGLE-SAVE TO TRIANGLE (BJ)
               MOVE 0 TO CORD (BJ)
             END-IF
           END-PERFORM.

      * The nearest triangle along IOX.. IDX.. closer than ITT; any
      * triangle at all if IANY is 1. IHIT is its number, or 0.
       FIND-TRIANGLE.
           MOVE 0 TO IHIT
           IF IDX = 0
             MOVE 0.000000000001 TO IDX
           END-IF
           IF IDY = 0
             MOVE 0.000000000001 TO IDY
           END-IF
           IF IDZ = 0
             MOVE 0.000000000001 TO IDZ
           END-IF
           COMPUTE IVX = 1 / IDX
           COMPUTE IVY = 1 / IDY
           COMPUTE IVZ = 1 / IDZ
           MOVE 1 TO ISP TSK (1)
           PERFORM UNTIL ISP = 0
             MOVE TSK (ISP) TO INODE
             SUBTRACT 1 FROM ISP
             COMPUTE I1 = (LOX (INODE) - IOX) * IVX
             COMPUTE I2 = (HIX (INODE) - IOX) * IVX
             COMPUTE I3 = (LOY (INODE) - IOY) * IVY
             COMPUTE I4 = (HIY (INODE) - IOY) * IVY
             COMPUTE I5 = (LOZ (INODE) - IOZ) * IVZ
             COMPUTE I6 = (HIZ (INODE) - IOZ) * IVZ
             COMPUTE INEAR = FUNCTION MAX (0 FUNCTION MIN (I1 I2)
               FUNCTION MIN (I3 I4) FUNCTION MIN (I5 I6))
             COMPUTE IFAR = FUNCTION MIN (ITT FUNCTION MAX (I1 I2)
               FUNCTION MAX (I3 I4) FUNCTION MAX (I5 I6))
             IF INEAR <= IFAR
               IF NCOUNT (INODE) = 0
                 MOVE NFIRST (INODE) TO TSK (ISP + 1)
                 COMPUTE TSK (ISP + 2) = NFIRST (INODE) + 1
                 ADD 2 TO ISP
               ELSE
                 COMPUTE ILAST = NFIRST (INODE) + NCOUNT (INODE) - 1
                 PERFORM VARYING II FROM NFIRST (INODE) BY 1
                     UNTIL II > ILAST
                   PERFORM TEST-TRIANGLE
                 END-PERFORM
                 IF IANY = 1 AND IHIT > 0
                   EXIT PARAGRAPH
                 END-IF
               END-IF
             END-IF
           END-PERFORM.

       TEST-TRIANGLE.
           MOVE TRA (II) TO IA
           MOVE TRB (II) TO IB
           MOVE TRC (II) TO IC
           COMPUTE E1X = VPX (IB) - VPX (IA)
           COMPUTE E1Y = VPY (IB) - VPY (IA)
           COMPUTE E1Z = VPZ (IB) - VPZ (IA)
           COMPUTE E2X = VPX (IC) - VPX (IA)
           COMPUTE E2Y = VPY (IC) - VPY (IA)
           COMPUTE E2Z = VPZ (IC) - VPZ (IA)
           COMPUTE IQX = IDY * E2Z - IDZ * E2Y
           COMPUTE IQY = IDZ * E2X - IDX * E2Z
           COMPUTE IQZ = IDX * E2Y - IDY * E2X
           COMPUTE IDET = E1X * IQX + E1Y * IQY + E1Z * IQZ
           IF FUNCTION ABS (IDET) < 0.00000000000001
             EXIT PARAGRAPH
           END-IF
           COMPUTE IDET = 1 / IDET
           COMPUTE ISX = IOX - VPX (IA)
           COMPUTE ISY = IOY - VPY (IA)
           COMPUTE ISZ = IOZ - VPZ (IA)
           COMPUTE ITU = (ISX * IQX + ISY * IQY + ISZ * IQZ) * IDET
           IF ITU < 0 OR ITU > 1
             EXIT PARAGRAPH
           END-IF
           COMPUTE IWX = ISY * E1Z - ISZ * E1Y
           COMPUTE IWY = ISZ * E1X - ISX * E1Z
           COMPUTE IWZ = ISX * E1Y - ISY * E1X
           COMPUTE ITV = (IDX * IWX + IDY * IWY + IDZ * IWZ) * IDET
           IF ITV < 0 OR ITU + ITV > 1
             EXIT PARAGRAPH
           END-IF
           COMPUTE IT = (E2X * IWX + E2Y * IWY + E2Z * IWZ) * IDET
           IF IT > 0.00001 AND IT < ITT
             MOVE IT TO ITT
             MOVE ITU TO IU
             MOVE ITV TO IV
             MOVE II TO IHIT
           END-IF.

      ******************************************************************
      * Light paths on the raven and the rock                          *
      ******************************************************************
      * Two directions at right angles to XNX XNY XNZ
       MAKE-TANGENTS.
           IF FUNCTION ABS (XNX) > 0.7
             COMPUTE T1X = 0 - XNZ
             MOVE 0 TO T1Y
             MOVE XNX TO T1Z
           ELSE
             MOVE 0 TO T1X
             MOVE XNZ TO T1Y
             COMPUTE T1Z = 0 - XNY
           END-IF
           COMPUTE CSS = 1 / FUNCTION SQRT (T1X * T1X + T1Y * T1Y
             + T1Z * T1Z)
           COMPUTE T1X = T1X * CSS
           COMPUTE T1Y = T1Y * CSS
           COMPUTE T1Z = T1Z * CSS
           COMPUTE T2X = XNY * T1Z - XNZ * T1Y
           COMPUTE T2Y = XNZ * T1X - XNX * T1Z
           COMPUTE T2Z = XNX * T1Y - XNY * T1X.

      * A random direction CSX CSY CSZ around XNX XNY XNZ
       SCATTER-AROUND-NORMAL.
           PERFORM NEXT-RANDOM
           COMPUTE CSA = 2 * PIE * RV
           PERFORM NEXT-RANDOM
           PERFORM MAKE-TANGENTS
           COMPUTE CSS = FUNCTION SQRT (RV)
           COMPUTE CSC = CSS * FUNCTION COS (CSA)
           COMPUTE CSS = CSS * FUNCTION SIN (CSA)
           COMPUTE CSA = FUNCTION SQRT (1 - RV)
           COMPUTE CSX = T1X * CSC + T2X * CSS + XNX * CSA
           COMPUTE CSY = T1Y * CSC + T2Y * CSS + XNY * CSA
           COMPUTE CSZ = T1Z * CSC + T2Z * CSS + XNZ * CSA
           COMPUTE CSA = 1 / FUNCTION SQRT (CSX * CSX + CSY * CSY
             + CSZ * CSZ)
           COMPUTE CSX = CSX * CSA
           COMPUTE CSY = CSY * CSA
           COMPUTE CSZ = CSZ * CSA.

      * PHIT is 1 if BOX.. BDIX.. meets the raven or the rock; PLR PLG
      * PLB is then the light that comes back
       FOLLOW-LIGHT.
           MOVE 1 TO TR1 TG1 TB1
           MOVE 0 TO PLR PLG PLB PHIT PDONE
           PERFORM VARYING BOUNCE FROM 0 BY 1
               UNTIL BOUNCE > 3 OR PDONE = 1
             MOVE BOX TO IOX
             MOVE BOY TO IOY
             MOVE BOZ TO IOZ
             MOVE BDIX TO IDX
             MOVE BDIY TO IDY
             MOVE BDIZ TO IDZ
             MOVE 1000000000 TO ITT
             MOVE 0 TO IANY
             PERFORM FIND-TRIANGLE
             IF IHIT = 0
               MOVE 1 TO PDONE
               IF BOUNCE > 0
                 PERFORM ADD-SURROUNDINGS
               END-IF
             ELSE
               MOVE 1 TO PHIT
               PERFORM READ-SURFACE
               PERFORM CHOOSE-MATERIAL
               PERFORM ADD-SUNLIGHT
               PERFORM CHOOSE-BOUNCE
             END-IF
           END-PERFORM.

       ADD-SURROUNDINGS.
           MOVE BDIX TO LDX
           MOVE BDIY TO LDY
           MOVE BDIZ TO LDZ
           IF BDIY > 0
             MOVE 0 TO SHOW-DISK
             PERFORM LOOK-AT-CLOUDS
           ELSE
             MOVE 0.01 TO LDY
             PERFORM LOOK-AT-SKY
             COMPUTE XK = FUNCTION EXP (BDIY * 9) * 0.6
             COMPUTE LCR = 0.05 * AMB-R * (1 - XK) + LCR * XK
             COMPUTE LCG = 0.06 * AMB-G * (1 - XK) + LCG * XK
             COMPUTE LCB = 0.07 * AMB-B * (1 - XK) + LCB * XK
           END-IF
           COMPUTE PLR = PLR + TR1 * LCR
           COMPUTE PLG = PLG + TG1 * LCG
           COMPUTE PLB = PLB + TB1 * LCB.

      * Point, directions and feather coordinates where the ray hit
       READ-SURFACE.
           MOVE TRM (IHIT) TO XM
           MOVE TRID (IHIT) TO XID
           MOVE TRA (IHIT) TO IA
           MOVE TRB (IHIT) TO IB
           MOVE TRC (IHIT) TO IC
           COMPUTE XW = 1 - IU - IV
           COMPUTE XNX = VNX (IA) * XW + VNX (IB) * IU + VNX (IC) * IV
           COMPUTE XNY = VNY (IA) * XW + VNY (IB) * IU + VNY (IC) * IV
           COMPUTE XNZ = VNZ (IA) * XW + VNZ (IB) * IU + VNZ (IC) * IV
           PERFORM UNIT-NORMAL
           COMPUTE XU = VTU (IA) * XW + VTU (IB) * IU + VTU (IC) * IV
           COMPUTE XV = VTV (IA) * XW + VTV (IB) * IU + VTV (IC) * IV
           COMPUTE E1X = VPX (IB) - VPX (IA)
           COMPUTE E1Y = VPY (IB) - VPY (IA)
           COMPUTE E1Z = VPZ (IB) - VPZ (IA)
           COMPUTE E2X = VPX (IC) - VPX (IA)
           COMPUTE E2Y = VPY (IC) - VPY (IA)
           COMPUTE E2Z = VPZ (IC) - VPZ (IA)
           COMPUTE XGX = E1Y * E2Z - E1Z * E2Y
           COMPUTE XGY = E1Z * E2X - E1X * E2Z
           COMPUTE XGZ = E1X * E2Y - E1Y * E2X
           COMPUTE XL = 1 / FUNCTION MAX (0.000000000001
             FUNCTION SQRT (XGX * XGX + XGY * XGY + XGZ * XGZ))
           IF XGX * BDIX + XGY * BDIY + XGZ * BDIZ > 0
             COMPUTE XL = 0 - XL
           END-IF
           COMPUTE XGX = XGX * XL
           COMPUTE XGY = XGY * XL
           COMPUTE XGZ = XGZ * XL
           IF XNX * XGX + XNY * XGY + XNZ * XGZ < 0
             COMPUTE XNX = 0 - XNX
             COMPUTE XNY = 0 - XNY
             COMPUTE XNZ = 0 - XNZ
           END-IF
           COMPUTE XPX = BOX + BDIX * ITT
           COMPUTE XPY = BOY + BDIY * ITT
           COMPUTE XPZ = BOZ + BDIZ * ITT.

       UNIT-NORMAL.
           COMPUTE XL = 1 / FUNCTION MAX (0.000000000001
             FUNCTION SQRT (XNX * XNX + XNY * XNY + XNZ * XNZ))
           COMPUTE XNX = XNX * XL
           COMPUTE XNY = XNY * XL
           COMPUTE XNZ = XNZ * XL.

      * XAR.. dull colour, XFR.. shine, XRO roughness
       CHOOSE-MATERIAL.
           EVALUATE XM
             WHEN PLUME PERFORM PLUME-MATERIAL
             WHEN ROCK  PERFORM ROCK-MATERIAL
             WHEN SKIN
               MOVE 0.006 TO XAR XAG XAB
               MOVE 0.04 TO XFR XFG XFB
               MOVE 0.4 TO XRO
             WHEN BILL
               MOVE 0.018 TO XAR XAG
               MOVE 0.020 TO XAB
               COMPUTE NX = XPX * 900
               COMPUTE NY = XPY * 900
               COMPUTE NZ = XPZ * 300
               PERFORM NOISE
               COMPUTE XRO = 0.30 + 0.1 * NV
               MOVE 0.05 TO XFR XFG XFB
               COMPUTE NX = XPX * 160
               COMPUTE NY = XPY * 1500
               COMPUTE NZ = XPZ * 1500
               PERFORM NOISE
               COMPUTE XNY = XNY + (NV - 0.5) * 0.12
               COMPUTE XNZ = XNZ + (NV - 0.5) * 0.1
               PERFORM UNIT-NORMAL
             WHEN EYE
               MOVE 0.010 TO XAR
               MOVE 0.005 TO XAG
               MOVE 0.003 TO XAB
               MOVE 0.05 TO XRO
               MOVE 0.07 TO XFR XFG XFB
             WHEN OTHER
               MOVE 0.02 TO XAR XAG XAB
               MOVE 0.42 TO XRO
               MOVE 0.05 TO XFR XFG XFB
           END-EVALUATE
      *    Keep the surface turned toward the viewer
           COMPUTE XC = XNX * BDIX + XNY * BDIY + XNZ * BDIZ
           IF XC > -0.02
             COMPUTE XNX = XNX - BDIX * (XC + 0.02)
             COMPUTE XNY = XNY - BDIY * (XC + 0.02)
             COMPUTE XNZ = XNZ - BDIZ * (XC + 0.02)
             PERFORM UNIT-NORMAL
           END-IF.

      * Black with a sheen from purple to blue-green, fine barbs, and
      * a slightly paler shaft down the middle
       PLUME-MATERIAL.
           COMPUTE XSX = 0.5 * XNZ
           COMPUTE XSY = 0.8 * XNZ
           COMPUTE XSZ = -0.5 * XNX - 0.8 * XNY
           COMPUTE XL = 1 / FUNCTION MAX (0.000000000001
             FUNCTION SQRT (XSX * XSX + XSY * XSY + XSZ * XSZ))
           COMPUTE XK = 0.05 * XL * FUNCTION SIN ((XV * 46
             - FUNCTION ABS (XU) * 9) * 6.283 * 0.9)
           IF XU <= 0
             COMPUTE XK = 0 - XK
           END-IF
           COMPUTE XNX = XNX + XSX * XK
           COMPUTE XNY = XNY + XSY * XK
           COMPUTE XNZ = XNZ + XSZ * XK
           PERFORM UNIT-NORMAL
           MOVE 0 TO XK
           IF FUNCTION ABS (XU) < 0.05
             MOVE 0.012 TO XK
           END-IF
           COMPUTE XE = 0.7 + 0.7 * XID
           COMPUTE XAR = 0.011 * XE + XK
           COMPUTE XAG = 0.010 * XE + XK
           COMPUTE XAB = 0.0095 * XE + XK
           MOVE 0.72 TO S1
           MOVE 1 TO S2
           COMPUTE S3 = FUNCTION MAX (FUNCTION ABS (XU) XV)
           PERFORM SMOOTH-STEP
           COMPUTE XE = (1 - 0.65 * SV) * (0.75 + 0.5 * XID)
           MOVE 0.25 TO S1
           MOVE 0.8 TO S2
           COMPUTE S3 = FUNCTION ABS (XNX * BDIX + XNY * BDIY
             + XNZ * BDIZ) + 0.3 * (XID - 0.5)
           PERFORM SMOOTH-STEP
           COMPUTE XFR = ((0.066 - 0.020 * SV) * 0.42 + 0.012) * XE
           COMPUTE XFG = ((0.046 + 0.012 * SV) * 0.42 + 0.012) * XE
           COMPUTE XFB = ((0.082 - 0.016 * SV) * 0.42 + 0.012) * XE
           COMPUTE XRO = 0.33 + 0.14 * XID.

      * Grey stone with patches of lichen and moss
       ROCK-MATERIAL.
           COMPUTE QX = XU * 9
           COMPUTE QY = XV * 9
           COMPUTE QZ = XPY * 9
           MOVE 6 TO QO
           PERFORM LAYERED-NOISE
           MOVE QV TO XM1
           COMPUTE QX = XU * 60
           COMPUTE QY = XV * 60
           COMPUTE QZ = XPY * 60
           MOVE 4 TO QO
           PERFORM LAYERED-NOISE
           MOVE QV TO XM2
           COMPUTE XE = 0.55 + 0.9 * XM1
           COMPUTE XAR = (0.13 + 0.21 * XM2) * XE
           COMPUTE XAG = (0.125 + 0.195 * XM2) * XE
           COMPUTE XAB = (0.12 + 0.18 * XM2) * XE
           COMPUTE QX = XU * 13 + 9
           COMPUTE QY = XV * 13
           COMPUTE QZ = XPY * 7
           MOVE 5 TO QO
           PERFORM LAYERED-NOISE
           MOVE 0.56 TO S1
           MOVE 0.62 TO S2
           MOVE QV TO S3
           PERFORM SMOOTH-STEP
           MOVE SV TO XK
           MOVE 0.3 TO S1
           MOVE 0.7 TO S2
           MOVE XNY TO S3
           PERFORM SMOOTH-STEP
           COMPUTE XK = XK * SV * 0.75
           COMPUTE NX = XU * 7 + 4
           COMPUTE NY = XV * 7
           MOVE 0 TO NZ
           PERFORM NOISE
           MOVE 0.45 TO S1
           MOVE 0.6 TO S2
           MOVE NV TO S3
           PERFORM SMOOTH-STEP
           COMPUTE XAR = XAR + (0.42 + 0.08 * SV - XAR) * XK
           COMPUTE XAG = XAG + (0.43 - 0.16 * SV - XAG) * XK
           COMPUTE XAB = XAB + (0.33 - 0.28 * SV - XAB) * XK
           COMPUTE QX = XU * 5 + 31
           COMPUTE QY = XV * 5
           MOVE 1 TO QZ
           MOVE 5 TO QO
           PERFORM LAYERED-NOISE
           MOVE 0.52 TO S1
           MOVE 0.66 TO S2
           MOVE QV TO S3
           PERFORM SMOOTH-STEP
           MOVE SV TO XK
           MOVE 0.6 TO S1
           MOVE 0.9 TO S2
           MOVE XNY TO S3
           PERFORM SMOOTH-STEP
           COMPUTE XK = XK * SV * 0.85
           COMPUTE XAR = XAR + (0.045 - XAR) * XK
           COMPUTE XAG = XAG + (0.06 - XAG) * XK
           COMPUTE XAB = XAB + (0.015 - XAB) * XK
           MOVE 0.7 TO XRO
           MOVE 0.03 TO XFR XFG XFB
           COMPUTE NX = XU * 90
           COMPUTE NY = XV * 90
           MOVE 0 TO NZ
           PERFORM NOISE
           COMPUTE XNX = XNX + (XM2 - 0.5) * 0.35
           COMPUTE XNZ = XNZ + (NV - 0.5) * 0.35
           PERFORM UNIT-NORMAL.

       ADD-SUNLIGHT.
           PERFORM NEXT-RANDOM
           COMPUTE SLZ = SUN-Z + (RV - 0.5) * 0.01
           PERFORM NEXT-RANDOM
           COMPUTE SLY = SUN-Y + (RV - 0.5) * 0.01
           PERFORM NEXT-RANDOM
           COMPUTE SLX = SUN-X + (RV - 0.5) * 0.01
           COMPUTE XL = 1 / FUNCTION SQRT (SLX * SLX + SLY * SLY
             + SLZ * SLZ)
           COMPUTE SLX = SLX * XL
           COMPUTE SLY = SLY * XL
           COMPUTE SLZ = SLZ * XL
           COMPUTE SLC = XNX * SLX + XNY * SLY + XNZ * SLZ
           IF SLC <= 0 AND XM NOT = PLUME
             EXIT PARAGRAPH
           END-IF
      *    Start just outside the surface, on the sun's side of it
           MOVE 0 TO SLF
           MOVE -0.0002 TO XS
           IF XGX * SLX + XGY * SLY + XGZ * SLZ > 0
             MOVE 1 TO SLF
             MOVE 0.0002 TO XS
           END-IF
           COMPUTE IOX = XPX + XGX * XS
           COMPUTE IOY = XPY + XGY * XS
           COMPUTE IOZ = XPZ + XGZ * XS
           MOVE SLX TO IDX
           MOVE SLY TO IDY
           MOVE SLZ TO IDZ
           MOVE 1000000000 TO ITT
           MOVE 1 TO IANY
           PERFORM FIND-TRIANGLE
           IF IHIT > 0
             EXIT PARAGRAPH
           END-IF
           IF SLC > 0 AND SLF = 1
             COMPUTE HHX = SLX - BDIX
             COMPUTE HHY = SLY - BDIY
             COMPUTE HHZ = SLZ - BDIZ
             COMPUTE XL = 1 / FUNCTION SQRT (HHX * HHX + HHY * HHY
               + HHZ * HHZ)
             COMPUTE HHX = HHX * XL
             COMPUTE HHY = HHY * XL
             COMPUTE HHZ = HHZ * XL
             COMPUTE HNH = FUNCTION MAX (0 XNX * HHX + XNY * HHY
               + XNZ * HHZ)
             COMPUTE HA2 = XRO * XRO * XRO * XRO
             COMPUTE HD = HNH * HNH * (HA2 - 1) + 1
             COMPUTE HD = HA2 / (PIE * HD * HD)
             COMPUTE HK = XRO * XRO / 2
             COMPUTE HNV = FUNCTION MAX (0.02
               0 - (XNX * BDIX + XNY * BDIY + XNZ * BDIZ))
             COMPUTE HG = FUNCTION MIN (40 HD / ((SLC * (1 - HK) + HK)
               * (HNV * (1 - HK) + HK) * 4))
             COMPUTE XE = 1 - FUNCTION MAX (0 HHX * SLX + HHY * SLY
               + HHZ * SLZ)
             COMPUTE HF = XE * XE * XE * XE * XE
             COMPUTE PLR = PLR + TR1 * SUN-R * SLC * (XAR / PIE
               + (XFR + (1 - XFR) * HF) * HG)
             COMPUTE PLG = PLG + TG1 * SUN-G * SLC * (XAG / PIE
               + (XFG + (1 - XFG) * HF) * HG)
             COMPUTE PLB = PLB + TB1 * SUN-B * SLC * (XAB / PIE
               + (XFB + (1 - XFB) * HF) * HG)
           ELSE
             IF XM = PLUME AND SLF = 0
      *        A little light shines through the vane
               COMPUTE XE = FUNCTION ABS (SLC)
               COMPUTE PLR = PLR + TR1 * SUN-R * 0.0012 * XE
               COMPUTE PLG = PLG + TG1 * SUN-G * 0.0007 * XE
               COMPUTE PLB = PLB + TB1 * SUN-B * 0.0005 * XE
             END-IF
           END-IF.

      * Reflect off the shine or scatter off the dull colour
       CHOOSE-BOUNCE.
           COMPUTE HNV = FUNCTION MAX (0
             0 - (XNX * BDIX + XNY * BDIY + XNZ * BDIZ))
           COMPUTE XE = 1 - HNV
           COMPUTE HF = XE * XE * XE * XE * XE
           COMPUTE XE = FUNCTION MAX (1 - XRO XFR)
           COMPUTE HHX = XFR + (XE - XFR) * HF
           COMPUTE HHY = XFG + (XE - XFG) * HF
           COMPUTE HHZ = XFB + (XE - XFB) * HF
           COMPUTE XPS = (HHX + HHY + HHZ)
             / (HHX + HHY + HHZ + XAR + XAG + XAB)
           COMPUTE XPS = FUNCTION MAX (0.1 FUNCTION MIN (0.9 XPS))
           PERFORM NEXT-RANDOM
           IF RV < XPS
             COMPUTE TR1 = TR1 * HHX / XPS
             COMPUTE TG1 = TG1 * HHY / XPS
             COMPUTE TB1 = TB1 * HHZ / XPS
             PERFORM NEXT-RANDOM
             COMPUTE HA2 = XRO * XRO * XRO * XRO
             COMPUTE HK = FUNCTION SQRT ((1 - RV)
               / (1 + (HA2 - 1) * RV))
             COMPUTE HD = FUNCTION SQRT (FUNCTION MAX (0
               1 - HK * HK))
             PERFORM NEXT-RANDOM
             COMPUTE XE = 2 * PIE * RV
             PERFORM MAKE-TANGENTS
             COMPUTE HG = HD * FUNCTION COS (XE)
             COMPUTE HD = HD * FUNCTION SIN (XE)
             COMPUTE XQX = T1X * HG + T2X * HD + XNX * HK
             COMPUTE XQY = T1Y * HG + T2Y * HD + XNY * HK
             COMPUTE XQZ = T1Z * HG + T2Z * HD + XNZ * HK
             COMPUTE XE = 2 * (BDIX * XQX + BDIY * XQY + BDIZ * XQZ)
             COMPUTE BDIX = BDIX - XQX * XE
             COMPUTE BDIY = BDIY - XQY * XE
             COMPUTE BDIZ = BDIZ - XQZ * XE
             IF BDIX * XGX + BDIY * XGY + BDIZ * XGZ <= 0
               MOVE 1 TO PDONE
             END-IF
           ELSE
             COMPUTE TR1 = TR1 * XAR / (1 - XPS)
             COMPUTE TG1 = TG1 * XAG / (1 - XPS)
             COMPUTE TB1 = TB1 * XAB / (1 - XPS)
             PERFORM SCATTER-AROUND-NORMAL
             COMPUTE XE = CSX * XGX + CSY * XGY + CSZ * XGZ
             IF XE <= 0
               COMPUTE XE = 0.001 - 2 * XE
               COMPUTE CSX = CSX + XGX * XE
               COMPUTE CSY = CSY + XGY * XE
               COMPUTE CSZ = CSZ + XGZ * XE
               COMPUTE XE = 1 / FUNCTION SQRT (CSX * CSX + CSY * CSY
                 + CSZ * CSZ)
               COMPUTE CSX = CSX * XE
               COMPUTE CSY = CSY * XE
               COMPUTE CSZ = CSZ * XE
             END-IF
             MOVE CSX TO BDIX
             MOVE CSY TO BDIY
             MOVE CSZ TO BDIZ
           END-IF
           COMPUTE BOX = XPX + XGX * 0.0002
           COMPUTE BOY = XPY + XGY * 0.0002
           COMPUTE BOZ = XPZ + XGZ * 0.0002.

      ******************************************************************
      * The camera                                                     *
      ******************************************************************
       PAINT-ROWS.
           MOVE ARG (1) TO IMG-W
           MOVE ARG (2) TO IMG-H
           MOVE ARG (5) TO IMG-S
           COMPUTE CFX = FUNCTION SIN (-0.09) * FUNCTION COS (-0.085)
           COMPUTE CFY = FUNCTION SIN (-0.085)
           COMPUTE CFZ = FUNCTION COS (-0.09) * FUNCTION COS (-0.085)
           COMPUTE CLEN = 1 / FUNCTION SQRT (CFX * CFX + CFZ * CFZ)
           COMPUTE CRX = CFZ * CLEN
           COMPUTE CRZ = 0 - CFX * CLEN
           COMPUTE CUX = CFY * CRZ
           COMPUTE CUY = CFZ * CRX - CFX * CRZ
           COMPUTE CUZ = 0 - CFY * CRX
           COMPUTE CTAN = FUNCTION TAN (20.5 * PIE / 180)
           MOVE 1 TO IMG-K
           PERFORM VARYING IMG-Y FROM ARG (3) BY 1
               UNTIL IMG-Y > ARG (4)
             PERFORM VARYING IMG-X FROM 0 BY 1 UNTIL IMG-X >= IMG-W
               COMPUTE RS = ((IMG-Y * IMG-W + IMG-X) * 2654435761
                 + 99 + ARG (6) * 1000003) B-AND WORD-MASK
               IF RS = 0
                 MOVE 1 TO RS
               END-IF
               PERFORM 5 TIMES
                 PERFORM NEXT-RANDOM
               END-PERFORM
               MOVE 0 TO SUM-R SUM-G SUM-B
               PERFORM IMG-S TIMES
                 PERFORM TAKE-SAMPLE
               END-PERFORM
               COMPUTE STRIP (IMG-K) = SUM-R / IMG-S
               COMPUTE STRIP (IMG-K + 1) = SUM-G / IMG-S
               COMPUTE STRIP (IMG-K + 2) = SUM-B / IMG-S
               ADD 3 TO IMG-K
             END-PERFORM
           END-PERFORM.

       TAKE-SAMPLE.
           PERFORM NEXT-RANDOM
           COMPUTE CXX = ((IMG-X + RV) / IMG-W * 2 - 1) * CTAN
             * IMG-W / IMG-H
           PERFORM NEXT-RANDOM
           COMPUTE CYY = (1 - (IMG-Y + RV) / IMG-H * 2) * CTAN
           COMPUTE CDX = CFX + CRX * CXX + CUX * CYY
           COMPUTE CDY = CFY + CUY * CYY
           COMPUTE CDZ = CFZ + CRZ * CXX + CUZ * CYY
           COMPUTE CLEN = 1 / FUNCTION SQRT (CDX * CDX + CDY * CDY
             + CDZ * CDZ)
           COMPUTE CDX = CDX * CLEN
           COMPUTE CDY = CDY * CLEN
           COMPUTE CDZ = CDZ * CLEN
      *    A lens 2.2 mm wide, in focus 1.5 m away
           PERFORM NEXT-RANDOM
           COMPUTE CANG = RV * 2 * PIE
           PERFORM NEXT-RANDOM
           COMPUTE CRAD = FUNCTION SQRT (RV) * 0.0011
           COMPUTE CXX = FUNCTION COS (CANG) * CRAD
           COMPUTE CYY = FUNCTION SIN (CANG) * CRAD
           COMPUTE COX = CRX * CXX + CUX * CYY
           COMPUTE COY = CUY * CYY
           COMPUTE COZ = CRZ * CXX + CUZ * CYY
           COMPUTE CLEN = 1.5 / (CDX * CFX + CDY * CFY + CDZ * CFZ)
           COMPUTE CDX = CDX * CLEN - COX
           COMPUTE CDY = CDY * CLEN - COY
           COMPUTE CDZ = CDZ * CLEN - COZ
           COMPUTE CLEN = 1 / FUNCTION SQRT (CDX * CDX + CDY * CDY
             + CDZ * CDZ)
           COMPUTE CDX = CDX * CLEN
           COMPUTE CDY = CDY * CLEN
           COMPUTE CDZ = CDZ * CLEN
           COMPUTE BOX = -0.21 + COX
           COMPUTE BOY = 0.44 + COY
           COMPUTE BOZ = -1.5 + COZ
           MOVE CDX TO BDIX
           MOVE CDY TO BDIY
           MOVE CDZ TO BDIZ
           PERFORM FOLLOW-LIGHT
           IF PHIT = 1
             MOVE PLR TO CR
             MOVE PLG TO CG
             MOVE PLB TO CB
           ELSE
             MOVE 0 TO ROX ROZ
             MOVE 560 TO ROY
             MOVE CDX TO RDX
             MOVE CDY TO RDY
             MOVE CDZ TO RDZ
             PERFORM LOOK-OVER-LAND
           END-IF
           COMPUTE CMAX = FUNCTION MAX (CR CG CB)
           IF CMAX < 1000000
             MOVE 1 TO CLEN
             IF CMAX > 60
               COMPUTE CLEN = 60 / CMAX
             END-IF
             COMPUTE SUM-R = SUM-R + CR * CLEN
             COMPUTE SUM-G = SUM-G + CG * CLEN
             COMPUTE SUM-B = SUM-B + CB * CLEN
           END-IF.
       END PROGRAM RAVEN.
