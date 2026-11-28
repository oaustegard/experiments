def test_example_dup():
    assert dedupe_emails(["a@x.com", "b@x.com", "a@x.com"]) == ["a@x.com", "b@x.com"]

def test_example_single():
    assert dedupe_emails(["z@y.org"]) == ["z@y.org"]

def test_example_empty():
    assert dedupe_emails([]) == []

def test_order_preserved_not_sorted():
    assert dedupe_emails(["z@x.com", "a@x.com", "z@x.com", "m@x.com"]) == ["z@x.com", "a@x.com", "m@x.com"]

def test_keeps_first_occurrence_position():
    assert dedupe_emails(["b@x.com", "a@x.com", "b@x.com", "a@x.com"]) == ["b@x.com", "a@x.com"]

def test_all_same():
    assert dedupe_emails(["q@x.com"] * 5) == ["q@x.com"]

def test_no_dups_unchanged():
    assert dedupe_emails(["a@x.com", "b@y.org", "c@z.net"]) == ["a@x.com", "b@y.org", "c@z.net"]

def test_input_not_modified():
    src = ["a@x.com", "a@x.com", "b@x.com"]
    out = dedupe_emails(src)
    assert src == ["a@x.com", "a@x.com", "b@x.com"]
    assert out is not src

def test_new_list_when_no_dups():
    src = ["a@x.com"]
    assert dedupe_emails(src) is not src
