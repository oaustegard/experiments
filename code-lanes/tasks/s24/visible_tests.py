def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_example():
    b = RingBuffer(3)
    r = None
    for x in [1, 2, 3, 4]:
        r = b.push(x)
    assert r == 1
    assert b.to_list() == [2, 3, 4]
    assert b.pop() == 2
    assert b[-1] == 4
    b.push(5)
    assert b.push(6) == 3
    assert b.to_list() == [4, 5, 6]


def test_push_returns_none_until_full():
    b = RingBuffer(2)
    assert b.push("a") is None
    assert b.push("b") is None
    assert b.is_full()
    assert b.push("c") == "a"


def test_dropped_none_item():
    b = RingBuffer(1)
    assert b.push(None) is None
    assert len(b) == 1
    assert b.push(7) is None
    assert b.to_list() == [7]


def test_len_and_is_full():
    b = RingBuffer(2)
    assert len(b) == 0
    assert not b.is_full()
    b.push(1)
    assert len(b) == 1 and not b.is_full()
    b.push(2)
    assert len(b) == 2 and b.is_full()
    b.push(3)
    assert len(b) == 2


def test_empty_errors():
    b = RingBuffer(2)
    assert _raises(IndexError, b.pop)
    assert _raises(IndexError, b.peek_newest)


def test_peek_newest_does_not_remove():
    b = RingBuffer(3)
    b.push(1)
    b.push(2)
    assert b.peek_newest() == 2
    assert b.to_list() == [1, 2]


def test_to_list_is_a_copy():
    b = RingBuffer(3)
    b.push(1)
    lst = b.to_list()
    lst.append(99)
    assert b.to_list() == [1]


def test_indexing():
    b = RingBuffer(3)
    for x in [10, 20, 30, 40]:
        b.push(x)
    assert b[0] == 20 and b[1] == 30 and b[2] == 40
    assert b[-1] == 40 and b[-3] == 20
    assert _raises(IndexError, lambda: b[3])
    assert _raises(IndexError, lambda: b[-4])


def test_invalid_capacity():
    assert _raises(ValueError, RingBuffer, 0)
    assert _raises(ValueError, RingBuffer, -2)
    assert _raises(ValueError, RingBuffer, True)
    assert _raises(ValueError, RingBuffer, 2.5)
