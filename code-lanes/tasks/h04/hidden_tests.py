def test_ordinary_1():
    assert dedupe_emails(["a@x.com", "b@x.com", "a@x.com"]) == ["a@x.com", "b@x.com"]

def test_ordinary_2():
    assert dedupe_emails(["z@y.org"]) == ["z@y.org"]

def test_ordinary_3():
    assert dedupe_emails([]) == []

def test_ordinary_4():
    assert dedupe_emails(["a@x.com", "b@x.com", "c@x.com"]) == ["a@x.com", "b@x.com", "c@x.com"]

def test_ordinary_5():
    assert dedupe_emails(["a@x.com"] * 4) == ["a@x.com"]

def test_ordinary_6():
    assert dedupe_emails(["b@x.com", "a@x.com", "b@x.com", "a@x.com"]) == ["b@x.com", "a@x.com"]

def test_ordinary_7():
    assert dedupe_emails(["a@x.com", "a@y.com"]) == ["a@x.com", "a@y.com"]

def test_ordinary_8():
    assert dedupe_emails(["a@x.com", "a@x.co"]) == ["a@x.com", "a@x.co"]

def test_ordinary_9():
    assert dedupe_emails(["q@z.net", "r@z.net", "q@z.net", "s@z.net", "r@z.net"]) == ["q@z.net", "r@z.net", "s@z.net"]

def test_ordinary_10():
    assert dedupe_emails(["a.b@x.com", "ab@x.com"]) == ["a.b@x.com", "ab@x.com"]

def test_ordinary_11():
    assert dedupe_emails(["a+1@x.com", "a+2@x.com", "a+1@x.com"]) == ["a+1@x.com", "a+2@x.com"]

def test_ordinary_12():
    assert dedupe_emails(["u1@d.io", "u2@d.io", "u3@d.io", "u2@d.io", "u1@d.io"]) == ["u1@d.io", "u2@d.io", "u3@d.io"]

def test_rule_1():
    assert dedupe_emails(["A@x.com", "a@x.com"]) == ["A@x.com"]

def test_rule_2():
    assert dedupe_emails(["a@x.com", "A@X.COM", "b@x.com"]) == ["a@x.com", "b@x.com"]

def test_rule_3():
    assert dedupe_emails(["Bob@Example.com", "bob@example.com", "BOB@EXAMPLE.COM"]) == ["Bob@Example.com"]

def test_rule_4():
    assert dedupe_emails(["a@X.com", "a@x.com"]) == ["a@X.com"]

def test_rule_5():
    assert dedupe_emails(["x@y.com", "X@y.com", "z@y.com", "Z@Y.com"]) == ["x@y.com", "z@y.com"]

def test_ordinary_input_not_modified():
    xs = ["a@x.com", "a@x.com", "b@x.com"]
    r = dedupe_emails(xs)
    assert xs == ["a@x.com", "a@x.com", "b@x.com"] and r == ["a@x.com", "b@x.com"]
