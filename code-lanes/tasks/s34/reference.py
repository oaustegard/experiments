from collections import deque


def window_ranges(nums, k):
    if isinstance(k, bool) or not isinstance(k, int) or k < 1:
        raise ValueError("bad k")
    n = len(nums)
    if k > n:
        return []
    mx, mn = deque(), deque()   # indices; values decreasing / increasing
    out = []
    for i, v in enumerate(nums):
        while mx and nums[mx[-1]] <= v:
            mx.pop()
        mx.append(i)
        while mn and nums[mn[-1]] >= v:
            mn.pop()
        mn.append(i)
        if mx[0] <= i - k:
            mx.popleft()
        if mn[0] <= i - k:
            mn.popleft()
        if i >= k - 1:
            out.append(nums[mx[0]] - nums[mn[0]])
    return out
