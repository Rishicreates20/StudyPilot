import sys
d = sys.stdin.buffer.read().split()
n = int(d[0])
print(sum(map(int, d[1:1 + n])))
