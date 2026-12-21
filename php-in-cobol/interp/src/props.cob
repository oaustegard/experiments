>>SOURCE FORMAT IS FREE
*> Declared properties of user classes. A class whose body holds only property
*> declarations (`[public|protected|private|var] $name [= literal];`, see
*> parse_stmt.cob PS-IPROP) is CK-PLAIN: prop_add registers each declaration
*> (g-dprop) while parsing, and every new object gets its declared properties
*> in order (prop_init; the values are kept in uo-props, see objects.cob).
*> Reads and writes of $o->p are in objects.cob, which asks prop_vis for the
*> visibility. There are no methods yet, so all code runs in global scope:
*> public properties are read, written, unset and iterated; a protected or
*> private one is unsupported where it is used, except in var_dump and foreach
*> (which skip it, as PHP does from outside the class).

*> prop_add cls h l vis node ok: declare property h,l (heap text) of class cls
*> with visibility vis; node is the default's literal (0: none, null).
*> ok 0 when the name is declared twice or the default is not a literal.
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_add.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i     BINARY-LONG.
01 lastx  BINARY-LONG.
01 kc    BINARY-LONG.
01 dt    BINARY-LONG.
01 dh    BINARY-LONG.
01 di    BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-cls  BINARY-LONG.
01 p-h    BINARY-LONG.
01 p-l    BINARY-LONG.
01 p-vis  BINARY-LONG.
01 p-node BINARY-LONG.
01 p-ok   BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-h p-l p-vis p-node p-ok.
    MOVE 1 TO p-ok
    MOVE T-NULL TO dt
    MOVE 0 TO dh
    MOVE 0 TO di
    IF p-node NOT = 0
        EVALUATE n-kind(p-node)
            WHEN N-INT WHEN N-FLOAT WHEN N-STR
                MOVE n-v(p-node) TO kc
                MOVE kn-t(kc) TO dt
                MOVE kn-h(kc) TO dh
                MOVE kn-i(kc) TO di
            WHEN N-TRUE MOVE T-TRUE TO dt
            WHEN N-FALSE MOVE T-FALSE TO dt
            WHEN N-NULL CONTINUE
            WHEN OTHER
                MOVE 0 TO p-ok
                GOBACK
        END-EVALUATE
    END-IF
    IF uc-pnum(p-cls) > 0
        COMPUTE lastx = uc-pfirst(p-cls) + uc-pnum(p-cls) - 1
        PERFORM VARYING i FROM uc-pfirst(p-cls) BY 1 UNTIL i > lastx
            IF dp-l(i) = p-l AND p-l > 0
                IF g-heap(dp-h(i):dp-l(i)) = g-heap(p-h:p-l)
                    MOVE 0 TO p-ok
                    GOBACK
                END-IF
            END-IF
        END-PERFORM
    END-IF
    IF g-ndprop >= 4999
        MOVE 0 TO p-ok
        GOBACK
    END-IF
    ADD 1 TO g-ndprop
    MOVE g-ndprop TO i
    MOVE p-cls TO dp-cls(i)
    MOVE p-h TO dp-h(i)
    MOVE p-l TO dp-l(i)
    MOVE p-vis TO dp-vis(i)
    MOVE dt TO dp-t(i)
    MOVE dh TO dp-vh(i)
    MOVE di TO dp-vi(i)
    IF uc-pnum(p-cls) = 0
        MOVE i TO uc-pfirst(p-cls)
    END-IF
    ADD 1 TO uc-pnum(p-cls)
    GOBACK.
END PROGRAM prop_add.

*> prop_init obj: give a new object its declared properties, in order
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_init.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==k==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 props BINARY-LONG.
01 cls   BINARY-LONG.
01 i     BINARY-LONG.
01 lastx  BINARY-LONG.
LINKAGE SECTION.
01 p-obj BINARY-LONG.
PROCEDURE DIVISION USING p-obj.
    MOVE uo-cls(p-obj) TO cls
    MOVE 0 TO uo-props(p-obj)
    IF uc-pnum(cls) > 0
        CALL "arr_alloc" USING props
        MOVE props TO uo-props(p-obj)
        COMPUTE lastx = uc-pfirst(cls) + uc-pnum(cls) - 1
        PERFORM VARYING i FROM uc-pfirst(cls) BY 1 UNTIL i > lastx
            MOVE T-STRING TO k-t
            MOVE dp-h(i) TO k-h
            MOVE dp-l(i) TO k-i
            MOVE dp-t(i) TO v-t
            MOVE dp-vh(i) TO v-h
            MOVE dp-vi(i) TO v-i
            CALL "arr_set" USING props k v
        END-PERFORM
    END-IF
    GOBACK.
END PROGRAM prop_init.

*> prop_vis cls h l vis: visibility of property h,l of class cls (1 public;
*> also for a name that is not declared)
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_vis.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i     BINARY-LONG.
01 lastx  BINARY-LONG.
01 found BINARY-LONG.
LINKAGE SECTION.
01 p-cls BINARY-LONG.
01 p-h   BINARY-LONG.
01 p-l   BINARY-LONG.
01 p-vis BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-h p-l p-vis.
    MOVE 1 TO p-vis
    MOVE 0 TO found
    IF p-l < 1 OR uc-pnum(p-cls) = 0
        GOBACK
    END-IF
    COMPUTE lastx = uc-pfirst(p-cls) + uc-pnum(p-cls) - 1
    PERFORM VARYING i FROM uc-pfirst(p-cls) BY 1 UNTIL i > lastx OR found = 1
        IF dp-l(i) = p-l
            IF g-heap(dp-h(i):dp-l(i)) = g-heap(p-h:p-l)
                MOVE dp-vis(i) TO p-vis
                MOVE 1 TO found
            END-IF
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM prop_vis.

*> prop_unset obj name: unset($obj->name). An absent name does nothing.
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_unset.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==k==.
01 props BINARY-LONG.
01 slot  BINARY-LONG.
01 ob    BINARY-LONG.
01 cls   BINARY-LONG.
01 vis   BINARY-LONG.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-obj==.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-name==.
PROCEDURE DIVISION USING p-obj p-name.
    IF p-obj-t NOT = T-UOBJ OR p-name-t NOT = T-STRING
        CALL "unsupported" USING "property of a value that is not an object\"
        GOBACK
    END-IF
    MOVE p-obj-h TO ob
    MOVE uo-cls(ob) TO cls
    CALL "prop_vis" USING cls p-name-h p-name-i vis
    IF vis NOT = 1
        CALL "unsupported" USING "unsetting a protected or private property\"
        GOBACK
    END-IF
    MOVE uo-props(ob) TO props
    MOVE T-STRING TO k-t
    MOVE p-name-h TO k-h
    MOVE p-name-i TO k-i
    CALL "arr_find" USING props k slot
    IF slot NOT = 0
        CALL "arr_del" USING props k
    END-IF
    GOBACK.
END PROGRAM prop_unset.

*> prop_next obj pos slot: foreach over an object from outside its class.
*> Finds the next public property at or after array position pos; slot is
*> its entry (-1 at the end) and pos moves past it. Deleted entries are
*> skipped and added ones are seen, as the array is walked live.
IDENTIFICATION DIVISION.
PROGRAM-ID. prop_next.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==ko==.
01 props BINARY-LONG.
01 cls   BINARY-LONG.
01 s     BINARY-LONG.
01 vis   BINARY-LONG.
01 more  BINARY-LONG.
LINKAGE SECTION.
01 p-obj  BINARY-LONG.
01 p-pos  BINARY-LONG.
01 p-slot BINARY-LONG.
PROCEDURE DIVISION USING p-obj p-pos p-slot.
    MOVE -1 TO p-slot
    MOVE uo-props(p-obj) TO props
    IF props = 0
        GOBACK
    END-IF
    MOVE uo-cls(p-obj) TO cls
    MOVE 1 TO more
    PERFORM UNTIL more = 0
        CALL "arr_next" USING props p-pos
        IF p-pos < 0
            MOVE 0 TO more
        ELSE
            COMPUTE s = a-base(props) + p-pos
            ADD 1 TO p-pos
            CALL "arr_key" USING s ko
            MOVE 1 TO vis
            IF ko-t = T-STRING
                CALL "prop_vis" USING cls ko-h ko-i vis
            END-IF
            IF vis = 1
                MOVE s TO p-slot
                MOVE 0 TO more
            END-IF
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM prop_next.
