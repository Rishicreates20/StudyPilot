import sys
from collections import Counter
d = sys.stdin.read().split()
n, t = int(d[0]), int(d[1])
seen = Counter()
pairs = 0
for x in map(int, d[2:2 + n]):
    pairs += seen[t - x]
    seen[x] += 1
print(pairs)
