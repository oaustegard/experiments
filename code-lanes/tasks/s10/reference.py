def check_brackets(s):
    pairs = {')': '(', ']': '[', '}': '{'}
    stack = []
    i = 0
    n = len(s)
    while i < n:
        c = s[i]
        if c == '"' or c == "'":
            j = i + 1
            while j < n and s[j] != c:
                j += 2 if s[j] == '\\' else 1
            if j >= n:
                return i
            i = j + 1
            continue
        if c in '([{':
            stack.append(i)
        elif c in pairs:
            if not stack or s[stack[-1]] != pairs[c]:
                return i
            stack.pop()
        i += 1
    return stack[0] if stack else -1
