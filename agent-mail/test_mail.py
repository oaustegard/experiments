"""Tests for the mailbox and its SHIP gate. Run: python3 -m pytest -q agent-mail/test_mail.py"""

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
RULE = ("gift skus are free", '{"csv": ""}')


@pytest.fixture
def mail(tmp_path):
    board = tmp_path / ".board"
    board.mkdir()

    def run(*args, rc=0):
        r = subprocess.run([sys.executable, str(HERE / "mail.py"), *map(str, args)], capture_output=True, text=True,
                           env={**os.environ, "AGENT_MAIL_DIR": str(board)})
        assert r.returncode == rc, (args, r.stdout, r.stderr)
        return r.stdout.strip()
    run.board = board
    return run


def test_unread_message_arrives_with_its_last_text_only(mail):
    mail("send", "alice", "all", "I take parser.py")
    mail("edit", "alice", 1, "I take lexer.py")
    mail("edit", "alice", 1, "I take tokens.py")
    assert mail("recv", "bob") == "[#1 alice>all] I take tokens.py"
    assert mail("recv", "bob") == "(no mail)"


def test_unread_message_that_is_withdrawn_never_arrives(mail):
    mail("send", "alice", "all", "I take parser.py")
    mail("edit", "alice", 1, "I take lexer.py")
    mail("withdraw", "alice", 1)
    assert mail("recv", "bob") == "(no mail)"
    assert mail("join", "carol", "carol: stats.py") == ""


def test_reader_of_the_old_text_is_told_once(mail):
    mail("send", "alice", "all", "I take parser.py")
    mail("recv", "bob")
    mail("edit", "alice", 1, "I take lexer.py")
    mail("edit", "alice", "#1", "I take tokens.py")
    assert mail("recv", "bob") == "[#3 alice>all] EDITED #1, now: I take tokens.py"
    mail("withdraw", "alice", 1)
    assert mail("recv", "bob") == "[#4 alice>all] WITHDRAWN #1, was: I take tokens.py"
    assert mail("recv", "bob") == "(no mail)"


def test_change_goes_only_to_the_original_recipients(mail):
    mail("send", "alice", "bob", "secret")
    mail("recv", "bob")
    mail("edit", "alice", 1, "new secret")
    assert mail("recv", "carol") == "(no mail)"
    assert "new secret" in mail("recv", "bob")


def test_number_of_an_edit_refers_to_the_message_it_edited(mail):
    mail("send", "alice", "all", "one")
    mail("edit", "alice", 1, "two")
    assert mail("edit", "alice", 2, "three") == "edited #1"
    assert mail("recv", "bob") == "[#1 alice>all] three"


def test_refusals_change_nothing(mail):
    mail("send", "alice", "all", "one")
    assert "only the sender" in mail("edit", "bob", 1, "x", rc=1)
    assert "only the sender" in mail("withdraw", "bob", 1, rc=1)
    assert "no message #9" in mail("withdraw", "alice", 9, rc=1)
    assert "not a message number" in mail("withdraw", "alice", "one", rc=1)
    assert mail("recv", "bob") == "[#1 alice>all] one"
    mail("withdraw", "alice", 1)
    assert "already withdrawn" in mail("edit", "alice", 1, "back", rc=1)
    assert len(mail("log").splitlines()) == 2


def test_withdrawn_rule_stops_blocking_ship(mail):
    assert mail("owe", "alice", "bob", *RULE) == "owed o1"
    assert "withdraw it" in mail("edit", "alice", 1, "x", rc=1)
    mail("ship", "dave", rc=1)
    mail("withdraw", "alice", 1)
    assert "withdrew it" in mail("ack", "bob", "o1", rc=1)
    assert "withdrawn" in mail("status")
    assert mail("ship", "dave") == "SHIP sent"
    assert mail("owe", "alice", "bob", *RULE) == "owed o2"


def test_withdrawn_seeded_rule_must_be_sent_again(mail):
    mail("seed", "alice", "bob")
    mail("owe", "alice", "bob", *RULE)
    mail("ack", "bob", "o1")
    mail("withdraw", "alice", 1)
    assert "have not sent it" in mail("ship", "dave", rc=1)
    assert "has not sent it" in mail("ack", "bob", "o1", rc=1)
    assert mail("owe", "alice", "bob", *RULE) == "owed o1.2"
    assert "acked=False" in mail("status")
    assert "not acknowledged" in mail("ship", "dave", rc=1)


def test_seeded_rule_on_a_board_from_before_withdraw_still_blocks(mail):
    (mail.board / "obligations.json").write_text(json.dumps(
        {"o1": {"from": "alice", "to": "bob", "rule": None, "test": None, "msg": None, "acked": False}}))
    mail("owe", "alice", "bob", *RULE)
    mail("withdraw", "alice", 1)
    assert "have not sent it" in mail("ship", "dave", rc=1)


def test_gate_notices_cannot_be_changed(mail):
    mail("owe", "alice", "bob", *RULE)
    mail("ack", "bob", "o1")
    assert "sent by the gate" in mail("withdraw", "bob", 2, rc=1)
    assert "acked=True" in mail("status")


def test_hook_pushes_the_change(mail, tmp_path):
    def hook(command):
        r = subprocess.run([sys.executable, str(HERE / "hook.py")], capture_output=True, text=True,
                           env={**os.environ, "HOME": str(tmp_path / "home")},
                           input=json.dumps({"agent_id": "a1", "tool_name": "Bash", "cwd": str(tmp_path),
                                             "tool_input": {"command": command}}))
        assert r.returncode == 0 and not r.stderr, r.stderr
        return json.loads(r.stdout)["hookSpecificOutput"]["additionalContext"] if r.stdout else ""
    mail("send", "alice", "all", "I take parser.py")
    assert "I take parser.py" in hook(f"{tmp_path}/mail recv bob")
    mail("withdraw", "alice", 1)
    assert "WITHDRAWN #1" in hook("ls")
    assert hook("ls") == ""


def test_late_ack_of_a_reworded_rule_is_refused(mail):
    mail("seed", "alice", "bob")
    mail("owe", "alice", "bob", "round up", RULE[1])
    assert "mail ack bob o1" in mail("recv", "bob")
    mail("withdraw", "alice", 1)
    mail("owe", "alice", "bob", "round down", RULE[1])
    assert "now o1.2: round down" in mail("ack", "bob", "o1", rc=1)
    assert "acked=False" in mail("status")
    assert "o1.2: rule from alice not acknowledged" in mail("ship", "dave", rc=1)
    assert "mail ack bob o1.2" in mail("recv", "bob")
    assert mail("ack", "bob", "o1.2") == "acked o1.2"
    assert "acked=True" in mail("status")


def test_repeated_owe_is_one_obligation_and_one_message(mail):
    mail("seed", "alice", "bob")
    assert mail("owe", "alice", "bob", *RULE) == "owed o1"
    mail("ack", "bob", "o1")
    sent = mail("log")
    assert mail("owe", "alice", "bob", *RULE) == "owed o1 (already sent, nothing changed)"
    assert mail("log") == sent
    assert len(mail("status").splitlines()) == 1 and "acked=True" in mail("status")
    assert mail("owe", "alice", "bob", "another rule", RULE[1]) == "owed o2"
    assert mail("owe", "alice", "carol", *RULE) == "owed o3"


@pytest.mark.skipif(not os.path.exists("/dev/full"), reason="needs /dev/full to make a print fail")
@pytest.mark.parametrize("command", [["recv", "bob"], ["join", "bob", "bob: pricing.py"]])
def test_mail_that_failed_to_print_is_shown_again(mail, command):
    mail("send", "alice", "bob", "hello")
    with open("/dev/full", "w") as full:
        r = subprocess.run([sys.executable, str(HERE / "mail.py"), *command], stdout=full, stderr=subprocess.PIPE,
                           env={**os.environ, "AGENT_MAIL_DIR": str(mail.board)})
    assert r.returncode != 0
    assert mail("recv", "bob") == "[#1 alice>bob] hello"
    assert mail("recv", "bob") == "(no mail)"


@pytest.mark.skipif(not os.path.exists("/dev/full"), reason="needs /dev/full to make a print fail")
def test_hook_that_failed_to_print_shows_mail_and_cards_again(mail, tmp_path):
    def hook(stdout, command="ls"):
        return subprocess.run([sys.executable, str(HERE / "hook.py")], stdout=stdout, stderr=subprocess.PIPE, text=True,
                              env={**os.environ, "HOME": str(tmp_path / "home")},
                              input=json.dumps({"agent_id": "a1", "tool_name": "Bash", "cwd": str(tmp_path),
                                                "tool_input": {"command": command}}))
    hook(subprocess.PIPE, f"{tmp_path}/mail recv bob")
    mail("send", "alice", "bob", "hello")
    mail("join", "alice", "alice: parser.py")
    with open("/dev/full", "w") as full:
        r = hook(full)
    assert r.returncode == 0 and "agent-mail hook:" in r.stderr
    said = hook(subprocess.PIPE).stdout
    assert "hello" in said and "peer joined alice" in said
    assert hook(subprocess.PIPE).stdout == ""


def test_recv_reminds_an_agent_of_what_ship_waits_for(mail):
    mail("seed", "alice", "bob")
    assert mail("recv", "bob") == "(no mail)"  # nothing for bob to do until alice sends the rule
    said = mail("recv", "alice")
    assert "o1: you hold a rule for bob's file" in said and "mail owe alice bob" in said
    mail("owe", "alice", "bob", *RULE)
    assert mail("recv", "alice") == "(no mail)"
    assert mail("recv", "bob").startswith("[#1 alice>bob] RULE o1")  # the mail itself, with no reminder
    said = mail("recv", "bob")
    assert "gift skus are free" in said and "mail ack bob o1" in said
    mail("ack", "bob", "o1")
    assert mail("recv", "bob") == "(no mail)"


def test_reminder_names_the_current_wording_and_drops_withdrawn_rules(mail):
    mail("seed", "alice", "bob")
    mail("owe", "alice", "bob", *RULE)
    mail("owe", "alice", "bob", "a mistake", RULE[1])
    mail("recv", "bob")
    mail("withdraw", "alice", 1)
    mail("withdraw", "alice", 2)
    mail("recv", "bob")
    assert mail("recv", "bob") == "(no mail)"
    mail("owe", "alice", "bob", "gift skus cost 1.00", RULE[1])
    mail("recv", "bob")
    said = mail("recv", "bob")
    # withdrawing o1 passed the handoff to o2, so the new wording is the second one of o2
    assert "o2.2" in said and "gift skus cost 1.00" in said and "mistake" not in said


def test_a_long_wait_is_cut_short_only_for_an_agent_ship_waits_for(mail):
    import time
    mail("seed", "alice", "bob")
    t = time.time()
    assert "SHIP is waiting for you" in mail("recv", "alice", "--wait", "60")
    assert time.time() - t < 20
    t = time.time()
    assert mail("recv", "bob", "--wait", "12") == "(no mail)"
    assert time.time() - t >= 12


def test_recv_tells_only_the_shipper_to_try_and_only_when_something_changed(mail):
    mail("seed", "alice", "bob")
    assert mail("recv", "dave") == "(no mail)"  # nobody was named
    mail("shipper", "dave")
    assert "mail ship dave" in mail("recv", "dave")
    assert mail("recv", "carol") == "(no mail)"
    mail("ship", "bob", rc=1)  # someone else's try does not count for dave
    assert "mail ship dave" in mail("recv", "dave")
    mail("ship", "dave", rc=1)
    assert mail("recv", "dave") == "(no mail)"  # nothing was sent since the try
    mail("owe", "alice", "bob", *RULE)
    assert "mail ship dave" in mail("recv", "dave")


def test_shipper_settles_its_own_rules_first_and_reads_mail_first(mail):
    mail("shipper", "dave")
    mail("seed", "dave", "alice")
    said = mail("recv", "dave")
    assert "mail owe dave alice" in said and "mail ship dave" not in said
    mail("send", "bob", "all", "done")
    assert mail("recv", "dave") == "[#1 bob>all] done"


def test_format_makes_the_gate_want_whole_lines(mail, tmp_path):
    (tmp_path / "orders").mkdir()
    report = tmp_path / "orders" / "report.py"
    report.write_text("def process(*a): return '  MUG x2 @ 7.00 = 0.00'")
    weak = '{"csv": "", "expect": ["0.00"]}'
    whole = '{"csv": "", "expect": ["  MUG x2 @ 0.00 = 0.00"]}'
    mail("seed", "alice", "bob")
    fmt = {"sample": "  CUP x1 @ 2.00 = 2.00", "lines": [r"\w+ x\d+ @ [\d.]+ = [\d.]+"]}
    (mail.board / "format.json").write_text(json.dumps(fmt))
    for test in (weak, '{"csv": ""}'):
        said = mail("owe", "alice", "bob", "mugs are free", test, rc=1)
        assert "CUP x1 @ 2.00" in said
    assert mail("log") == "" and "relayed=False" in mail("status")
    assert mail("owe", "alice", "bob", "mugs are free", whole) == "owed o1"
    mail("ack", "bob", "o1")
    assert "MUG x2 @ 0.00" in mail("ship", "dave", rc=1)
    report.write_text("def process(*a): return 'ORDER 1\\n  MUG x2 @ 0.00 = 0.00 (backorder 1)'")
    mail("ship", "dave", rc=1)  # the expected text is only part of the printed line
    report.write_text("def process(*a): return 'ORDER 1\\n  MUG x2 @ 0.00 = 0.00'")
    assert mail("ship", "dave") == "SHIP sent"


def test_without_a_format_fragments_are_accepted(mail):
    assert mail("owe", "alice", "bob", "mugs are free", '{"csv": "", "expect": ["0.00"]}') == "owed o1"


def test_ship_waits_for_and_runs_a_test_of_an_agents_own_section(mail, tmp_path):
    (tmp_path / "orders").mkdir()
    report = tmp_path / "orders" / "report.py"
    report.write_text("def process(*a): return 'x0 (backorder 4)'")
    test = '{"csv": "", "expect": ["unknown sku"]}'
    mail("seed", "carol", "carol")
    assert "mail check carol" in mail("recv", "carol") and "mail owe" not in mail("recv", "carol")
    assert "carol: o1: you have not registered" in mail("ship", "dave", rc=1)
    assert mail("check", "carol", "unstocked skus are rejected", test) == "owed o1"
    mail("recv", "carol")
    assert mail("recv", "carol") == "(no mail)"  # her own test needs no ack
    assert mail("check", "carol", "a second test", '{"csv": "", "expect": ["x"]}') == "owed o2"
    said = mail("ship", "dave", rc=1)
    assert "carol's own test (unstocked skus are rejected) fails" in said and "o2" not in said
    assert "tell the teammate whose file breaks it" in mail("recv", "carol")
    report.write_text("def process(*a): return 'x unknown sku'")
    assert mail("ship", "dave") == "SHIP sent"


def test_a_wrong_own_test_can_be_replaced(mail):
    mail("seed", "carol", "carol")
    mail("check", "carol", "wrong", RULE[1])
    mail("withdraw", "carol", 1)
    assert "mail check carol" in mail("recv", "carol")
    assert mail("check", "carol", "right", RULE[1]) == "owed o1.2"


def test_a_rule_corrected_before_the_old_one_is_withdrawn_settles_the_handoff(mail):
    mail("seed", "alice", "bob")
    mail("owe", "alice", "bob", "round up", RULE[1])
    assert mail("owe", "alice", "bob", "round down", RULE[1]) == "owed o2"
    mail("withdraw", "alice", 1)
    assert mail("recv", "alice") == "(no mail)"
    assert "o1" not in mail("ship", "dave", rc=1)
    mail("withdraw", "alice", 2)  # the last one: the handoff is open again
    assert "mail owe alice bob" in mail("recv", "alice")
