*> State of the web request runtime (src/web.cob, src/builtins/header.cob,
*> setcookie.cob, session.cob).
01 g-web EXTERNAL.
   05 wb-on       BINARY-LONG.    *> 1 when a request file was given
   05 wb-sent     BINARY-LONG.    *> 1 once output has gone out
   05 wb-sline    BINARY-LONG.    *> line where it started
   05 wb-status   BINARY-LONG.    *> response code, 0 = never set
   05 wb-nhdr     BINARY-LONG.
   05 wb-sess     BINARY-LONG.    *> 1 while a session is active
   05 wb-sessline BINARY-LONG.    *> line of the session_start
   05 wb-sidl     BINARY-LONG.
   05 wb-sid      PIC X(256).
   05 wb-csidl    BINARY-LONG.    *> PHPSESSID cookie of the request
   05 wb-csid     PIC X(256).
   05 wb-time     BINARY-DOUBLE SIGNED.   *> request time, epoch seconds
   05 wb-hund     BINARY-LONG.            *> hundredths of a second
   05 wb-respl    BINARY-LONG.
   05 wb-resp     PIC X(1024).    *> PHPCOB_RESPONSE_FILE
   05 wb-sfl      BINARY-LONG.
   05 wb-sfile    PIC X(1024).    *> PHPCOB_SESSION_FILE
   05 wb-reqlen   BINARY-LONG.
   05 wb-bodyoff  BINARY-LONG.    *> offset of the body in wb-req (1-based)
   05 wb-bodylen  BINARY-LONG.
   05 wb-npair    BINARY-LONG.    *> KEY=VALUE lines of the request
   05 wb-pair OCCURS 200 TIMES.
      10 wp-koff  BINARY-LONG.
      10 wp-klen  BINARY-LONG.
      10 wp-voff  BINARY-LONG.
      10 wp-vlen  BINARY-LONG.
01 g-webreq PIC X(2097152) EXTERNAL.
01 g-webhdrs EXTERNAL.
   05 wb-hdr OCCURS 200 TIMES.
      10 wh-len  BINARY-LONG.
      10 wh-text PIC X(4096).
