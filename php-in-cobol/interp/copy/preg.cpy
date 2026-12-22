*> Regular expressions: compiled programs (pcre_get, preg_compile.cob) and the
*> matcher's interface (pcre_exec, preg_exec.cob).
*> A program is a run of instructions; jump operands are relative to the
*> instruction, so a block of code can be moved or copied.

78 RX-OP-MATCH    VALUE 1.
78 RX-OP-CHAR     VALUE 2.    *> a = byte
78 RX-OP-STR      VALUE 3.    *> a = offset in rx-lit, b = length
78 RX-OP-CHARI    VALUE 4.    *> a, b = the two cases of a letter
78 RX-OP-SET      VALUE 5.    *> a = class, one byte
78 RX-OP-ANY      VALUE 6.    *> any character but newline
78 RX-OP-ALLANY   VALUE 7.
78 RX-OP-USET     VALUE 8.    *> a = class, one UTF-8 character
78 RX-OP-REP      VALUE 9.    *> a = min, b = max (-1 none), c = mode; atom follows
78 RX-OP-SPLIT    VALUE 10.   *> try pc + a, then pc + b
78 RX-OP-JMP      VALUE 11.   *> pc + a
78 RX-OP-MARK     VALUE 12.   *> register a = position
78 RX-OP-CLOSE    VALUE 13.   *> group a = register b .. position
78 RX-OP-LOOP     VALUE 14.   *> position = register a: pc + b, else pc + c
78 RX-OP-BOL      VALUE 15.
78 RX-OP-MBOL     VALUE 16.
78 RX-OP-EOL      VALUE 17.   *> at the end, or before a final newline
78 RX-OP-MEOL     VALUE 18.
78 RX-OP-EOS      VALUE 19.   *> at the very end
78 RX-OP-WORDB    VALUE 20.
78 RX-OP-NWORDB   VALUE 21.
78 RX-OP-GSTART   VALUE 22.
78 RX-OP-BACKREF  VALUE 23.   *> a = group, b = 1 caseless
78 RX-OP-ANYNL    VALUE 24.   *> \R
78 RX-OP-ATOMBEG  VALUE 25.   *> register a = backtrack depth
78 RX-OP-ATOMEND  VALUE 26.
78 RX-OP-LOOKBEG  VALUE 27.   *> a = depth register, b = position register
78 RX-OP-LOOKEND  VALUE 28.
78 RX-OP-NLOOKBEG VALUE 29.   *> a = relative continuation, b = depth register
78 RX-OP-NLOOKEND VALUE 30.
78 RX-OP-BACK     VALUE 31.   *> move a characters back (lookbehind)
78 RX-OP-SETSTART VALUE 32.   *> \K
78 RX-OP-COND     VALUE 33.   *> group a set: go on, else pc + b
78 RX-OP-FAIL     VALUE 34.

78 RX-MAXINST VALUE 32000.
78 RX-MAXCLS  VALUE 1500.
78 RX-MAXITEM VALUE 12000.
78 RX-MAXLIT  VALUE 65536.
78 RX-MAXPAT  VALUE 200.
78 RX-MAXNAME VALUE 800.
78 RX-MAXCAP  VALUE 199.
78 RX-MAXREG  VALUE 2000.

01 RX-PROG EXTERNAL.
   05 rx-ninst BINARY-LONG.
   05 rx-ncls  BINARY-LONG.
   05 rx-nitem BINARY-LONG.
   05 rx-nlit  BINARY-LONG.
   05 rx-npat  BINARY-LONG.
   05 rx-nname BINARY-LONG.
   05 rx-inst OCCURS 32000.
      10 rx-op BINARY-LONG.
      10 rx-a  BINARY-LONG.
      10 rx-b  BINARY-LONG.
      10 rx-c  BINARY-LONG.
   05 rx-cls OCCURS 1500.
      10 cls-map   PIC X(256).     *> "1" = byte / code point 0-255 matches
      10 cls-neg   BINARY-LONG.
      10 cls-icase BINARY-LONG.
      10 cls-first BINARY-LONG.    *> items, for code points past 255
      10 cls-cnt   BINARY-LONG.
   05 rx-item OCCURS 12000.
      10 it-kind BINARY-LONG.      *> 1 range, 2 property, 3 not property
      10 it-lo   BINARY-LONG.
      10 it-hi   BINARY-LONG.
   05 rx-lit PIC X(65536).
   05 rx-pat OCCURS 200.
      10 pt-h      BINARY-LONG.    *> the whole pattern string (cache key)
      10 pt-l      BINARY-LONG.
      10 pt-start  BINARY-LONG.
      10 pt-ncap   BINARY-LONG.
      10 pt-utf    BINARY-LONG.
      10 pt-anchor BINARY-LONG.    *> 1 only at the offset, 2 also at line starts
      10 pt-first  BINARY-LONG.    *> class of possible first bytes, 0 = any
      10 pt-name   BINARY-LONG.    *> first entry in rx-name
      10 pt-nnames BINARY-LONG.
      10 pt-need   BINARY-LONG.    *> a byte every match must take, -1 none
   05 rx-name OCCURS 800.
      10 nm-group BINARY-LONG.
      10 nm-h     BINARY-LONG.
      10 nm-l     BINARY-LONG.

*> one search: the caller sets the first five fields
01 RX-RUN EXTERNAL.
   05 rr-pat      BINARY-LONG.     *> program (index in rx-pat)
   05 rr-sh       BINARY-LONG.     *> subject in g-heap
   05 rr-sl       BINARY-LONG.
   05 rr-start    BINARY-LONG.     *> byte offset, 0-based
   05 rr-notempty BINARY-LONG.     *> 1: no empty match at rr-start
   05 rr-found    BINARY-LONG.     *> 1 match, 0 none, -1 error (in rr-error)
   05 rr-count    BINARY-LONG.     *> highest group that matched, plus 1
   05 rr-ov       BINARY-LONG OCCURS 400 TIMES.  *> start, end per group; -1 unset

*> where a required byte was last seen, to scan a subject once over many calls
01 RX-SEEN EXTERNAL.
   05 rs-sh   BINARY-LONG.
   05 rs-sl   BINARY-LONG.
   05 rs-byte BINARY-LONG.
   05 rs-at   BINARY-LONG.

*> preg_last_error()
01 rx-error BINARY-LONG EXTERNAL.
