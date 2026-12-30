n = int(input())
a = list(map(int, input().split()))
print(sorted(set(a))[-2])  # IndexError when every value is the same
