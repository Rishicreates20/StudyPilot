import sys
from collections import deque
d = sys.stdin.read().split()
r, c = int(d[0]), int(d[1])
g = [bytearray(row, "ascii") for row in d[2:2 + r]]
count = 0
for i in range(r):
    for j in range(c):
        if g[i][j] != 35:
            continue
        count += 1
        g[i][j] = 46
        q = deque([(i, j)])
        while q:
            y, x = q.popleft()
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < r and 0 <= nx < c and g[ny][nx] == 35:
                    g[ny][nx] = 46
                    q.append((ny, nx))
print(count)
