from pipeline import Model, conflicts

def S(i, **k):
    d = {"id": i, "party": "both", "quote": i}; d.update(k); return d

def test_numeric_drift():
    c = conflicts([S("a", var="cure.breach", kind="duration", op="=", value=30, unit="days"),
                   S("b", var="cure.breach", kind="duration", op="=", value=90, unit="days")])
    assert any(set(x["ids"]) == {"a", "b"} for x in c)

def test_units_agree():
    assert not conflicts([S("a", var="term.initial", kind="duration", op="=", value=1, unit="year"),
                          S("b", var="term.initial", kind="duration", op="<=", value=12, unit="months")])

def test_modal():
    c = conflicts([S("a", var="action.assign", kind="modal", modality="allowed"),
                   S("b", var="action.assign", kind="modal", modality="prohibited")])
    assert c

def test_parties_separate():
    assert not conflicts([S("a", var="action.assign", kind="modal", modality="allowed", party="A"),
                          S("b", var="action.assign", kind="modal", modality="prohibited", party="B")])

def test_forum():
    c = conflicts([S("a", var="forum.general", kind="forum", venue="courts of New Castle County, Delaware", exclusive=True),
                   S("b", var="forum.general", kind="forum", venue="any court of competent jurisdiction")])
    assert c

def test_condition_goes_to_judge_not_general():
    c = conflicts([S("a", var="cure.breach", kind="duration", op="=", value=30, unit="days"),
                   S("b", var="cure.breach", kind="duration", op="=", value=10, unit="days", condition="if payment")])
    assert [x["kind"] for x in c] == ["cross_condition"]

def test_exception_yields():
    assert not conflicts([S("a", var="cure.breach", kind="duration", op="=", value=30, unit="days"),
                          S("b", var="cure.breach", kind="duration", op="=", value=10, unit="days", exception="unless payment")])

def test_scenario():
    c = conflicts([S("a", var="arbitration.concurrent_batches", kind="number", op="=", value=10, unit="percent",
                     of="arbitration.total_batches"),
                   S("b", var="arbitration.concurrent_batches", kind="number", op="=", value=1, unit="batches")])
    assert any(x["kind"] == "scenario" or set(x["ids"]) == {"a", "b"} for x in c)

def test_one_sentence_two_readings_is_not_a_conflict():
    q = "A total of twenty-three (23) thirty second (:30) spots"
    assert not conflicts([S("a", var="other:spots", kind="number", op="=", value=23, unit="spots", quote=q),
                          S("b", var="other:spots", kind="number", op="=", value=30, unit="seconds", quote=q)])

def test_other_vars_keyed_by_sentence():
    from pipeline import align
    st = [S("a", var="other:annual_fee", kind="number", value=200000, quote="First Contract Year (2018/19): $ 200,000"),
          S("b", var="other:annual_fee", kind="number", value=204000, quote="Second Contract Year (2019/20): $ 204,000"),
          S("c", var="other:no_copy", kind="modal", modality="prohibited", quote="Distributor shall not make any copies of the Confidential Information"),
          S("d", var="other:copy_ok", kind="modal", modality="allowed", quote="Distributor may make any copies of the Confidential Information")]
    align(st)
    assert st[0]["var"] != st[1]["var"] and st[2]["var"] == st[3]["var"]
    assert len(conflicts(st)) == 1

def test_same_sentence_compared_despite_condition_text():
    q1 = "Licensee shall cure within thirty (30) days in the event of breach"
    q2 = "Licensee shall cure within ninety (90) days in the event of breach"
    c = conflicts([S("a", var="cure.breach", kind="duration", op="<=", value=30, unit="days", quote=q1, condition="in the event of breach"),
                   S("b", var="cure.breach", kind="duration", op="<=", value=90, unit="days", quote=q2)])
    assert any(x["kind"] == "same_sentence" for x in c)

def test_skeleton_number_words():
    from pipeline import skeleton
    assert skeleton("for more that one hundred and eighty (180) calendar days") == skeleton("for more that five hundred and forty (540) calendar days")

def test_sentence_of_expands_short_quotes():
    from pipeline import sentence_of, skeleton
    flat = "intro. distributor shall not obtain any other card shuffling machine from any third party, with the exception of shuffle master. next. distributor may obtain any other card shuffling machine from any third party, with the exception of shuffle master. end."
    a = sentence_of(flat, "Distributor shall not obtain any other card shuffling machine")[1]
    b = sentence_of(flat, "Distributor may obtain any other card shuffling machine from any third party, with the exception")[1]
    assert skeleton(a) == skeleton(b)


def test_two_parts_of_one_sentence_can_conflict():
    """Discord's batching clause: one batch at a time, and 10% of batches at once, in one conditioned sentence."""
    q = "(i) only one batch filed at a time; (iv) that 10% of the anticipated total number of batches may proceed simultaneously"
    st = [S("a", var="arbitration.concurrent_batches", kind="number", op="=", value=1, unit="count", quote=q, condition="in the event 100 or more"),
          S("b", var="arbitration.concurrent_batches", kind="number", op="=", value=10, unit="percent", of="arbitration.total_batches", quote=q, condition="in the event 100 or more")]
    for s in st:
        s["sent_at"], s["sentence"] = 0, q.lower()
    c = conflicts(st)
    assert any(x["kind"] == "scenario" for x in c), c

def test_sentence_of_picks_the_copy_that_states_the_value():
    from pipeline import sentence_of
    flat = "intro. the club may use the amount within thirty-six (36) months following expiry. middle. the club may use the amount within twelve (12) months following expiry. end."
    st = {"kind": "duration", "value": 12.0}
    i, sent = sentence_of(flat, "The Club may use the amount within", st)
    assert "(12)" in sent

def test_near_pairs_a_restated_clause():
    from pipeline import near_conflicts
    a = S("a", var="other@aaa#n0", group="aaa", kind="duration", op="<=", value=30, unit="days",
          sentence="The Distributor shall pay each invoice within thirty (30) days of receipt.")
    b = S("b", var="other@bbb#n0", group="bbb", kind="duration", op="<=", value=90, unit="days",
          sentence="Payment of every invoice by the Distributor is due no later than 90 days after it is received.")
    c = S("c", var="other@ccc#n0", group="ccc", kind="duration", op="<=", value=10, unit="days",
          sentence="The Company may audit the Distributor's records on 10 days' notice.")
    found = near_conflicts([a, b, c], k=3, tau=0.75)
    assert [set(x["ids"]) for x in found] == [{"a", "b"}]

def test_near_skips_different_measures_and_parties():
    from pipeline import near_conflicts
    a = S("a", var="other@aaa#n0", group="aaa", kind="duration", op="<=", value=30, unit="days", party="A",
          sentence="The Distributor shall pay each invoice within thirty (30) days of receipt.")
    b = S("b", var="other@bbb#n0", group="bbb", kind="duration", op="<=", value=90, unit="days", party="B",
          sentence="Payment of every invoice by the Distributor is due no later than 90 days after it is received.")
    d = S("d", var="other@ddd#n0", group="ddd", kind="number", op="=", value=90, unit="percent",
          sentence="The Distributor shall pay 90 percent of each invoice within thirty days of receipt.")
    assert near_conflicts([a, b], k=3, tau=0.5) == []
    assert near_conflicts([dict(a, party="both"), d], k=3, tau=0.5) == []
