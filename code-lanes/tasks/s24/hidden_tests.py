def test_spec_example():
    b = RingBuffer(3)
    rs = [b.push(x) for x in [1, 2, 3, 4]]
    assert rs == [None, None, None, 1]
    assert b.to_list() == [2, 3, 4]
    assert b.pop() == 2
    assert b[-1] == 4
    assert b.push(5) is None
    assert b.push(6) == 3
    assert b.to_list() == [4, 5, 6]

def test_bad_capacity():
    for bad in (0, -2, 2.0, "3", None, True):
        try:
            RingBuffer(bad)
        except ValueError:
            continue
        assert False, bad

def test_empty_ops():
    b = RingBuffer(2)
    assert len(b) == 0
    assert b.to_list() == []
    assert b.is_full() is False
    for call in (b.pop, b.peek_newest, lambda: b[0], lambda: b[-1]):
        try:
            call()
        except IndexError:
            continue
        assert False

def test_is_full():
    b = RingBuffer(2)
    b.push(1)
    assert not b.is_full()
    b.push(2)
    assert b.is_full()
    b.pop()
    assert not b.is_full()

def test_capacity_one():
    b = RingBuffer(1)
    assert b.push("a") is None
    assert b.push("b") == "a"
    assert b.to_list() == ["b"]
    assert b[0] == "b" and b[-1] == "b"
    assert b.pop() == "b"
    assert len(b) == 0

def test_pop_fifo():
    b = RingBuffer(4)
    for x in "abcd":
        b.push(x)
    assert [b.pop() for _ in range(4)] == list("abcd")
    try:
        b.pop()
    except IndexError:
        pass
    else:
        assert False

def test_wraparound_after_pops():
    b = RingBuffer(3)
    for x in (1, 2, 3):
        b.push(x)
    b.pop(); b.pop()
    b.push(4); b.push(5)
    assert b.to_list() == [3, 4, 5]
    assert b.push(6) == 3
    assert b.to_list() == [4, 5, 6]
    assert b.peek_newest() == 6

def test_none_items():
    b = RingBuffer(2)
    b.push(None); b.push(None)
    assert len(b) == 2
    assert b.push(None) is None
    assert len(b) == 2
    assert b.to_list() == [None, None]
    assert b.pop() is None
    assert len(b) == 1

def test_indexing():
    b = RingBuffer(4)
    for x in range(10):
        b.push(x)
    assert b.to_list() == [6, 7, 8, 9]
    assert [b[i] for i in range(4)] == [6, 7, 8, 9]
    assert [b[-i] for i in range(1, 5)] == [9, 8, 7, 6]

def test_index_out_of_range():
    b = RingBuffer(3)
    b.push(1); b.push(2)
    for i in (2, 5, -3, -10):
        try:
            b[i]
        except IndexError:
            continue
        assert False, i

def test_to_list_is_copy():
    b = RingBuffer(2)
    b.push(1)
    l = b.to_list()
    l.append(99)
    assert b.to_list() == [1]

def test_peek_does_not_remove():
    b = RingBuffer(2)
    b.push(1); b.push(2)
    assert b.peek_newest() == 2
    assert b.peek_newest() == 2
    assert len(b) == 2

def test_push_not_full_returns_none_after_pop():
    b = RingBuffer(2)
    b.push(1); b.push(2); b.pop()
    assert b.push(3) is None
    assert b.to_list() == [2, 3]

def test_large_cycle():
    b = RingBuffer(7)
    for i in range(10000):
        b.push(i)
    assert b.to_list() == list(range(9993, 10000))
    assert len(b) == 7

def test_independent_instances():
    a = RingBuffer(2); c = RingBuffer(2)
    a.push(1)
    assert c.to_list() == []
