"""The coding practice problem bank.

Every problem reads standard input and writes standard output, so the same tests work in Python, C++ and C. Each
problem carries a Python reference solution: expected outputs are computed from it the first time a problem is
judged (not at import, so a cold start stays fast), which keeps the tests and their answers from drifting apart.
Hidden inputs come from a seeded generator, so they are the same on every server.

The judge's /run takes at most 8 cases, so samples plus hidden tests stay within that.
"""

from __future__ import annotations

import random
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass, field
from functools import cache
from typing import Literal

Difficulty = Literal["easy", "medium"]
PracticeLanguage = Literal["py", "cpp", "c"]
LANGUAGES: tuple[PracticeLanguage, ...] = ("py", "cpp", "c")
MAX_CASES = 8


@dataclass(frozen=True)
class Problem:
    slug: str
    title: str
    difficulty: Difficulty
    topics: tuple[str, ...]
    statement: str
    input_format: str
    output_format: str
    constraints: str
    samples: tuple[str, ...]
    hidden: Callable[[random.Random], list[str]]
    solve: Callable[[str], str]
    hint: str = ""
    starter: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class Case:
    input: str
    output: str
    sample: bool


def _lines(*rows: object) -> str:
    return "\n".join(str(r) for r in rows) + "\n"


def _ints(xs: list[int]) -> str:
    return " ".join(map(str, xs))


# ------------------------------------------------------------------------------------------------ reference code


def _sum_of_array(s: str) -> str:
    t = s.split()
    n = int(t[0])
    return str(sum(int(x) for x in t[1:1 + n]))


def _reverse_words(s: str) -> str:
    return " ".join(reversed(s.split()))


def _balanced(s: str) -> str:
    pairs = {")": "(", "]": "[", "}": "{"}
    stack: list[str] = []
    for ch in s.strip():
        if ch in "([{":
            stack.append(ch)
        elif ch in pairs:
            if not stack or stack.pop() != pairs[ch]:
                return "NO"
    return "NO" if stack else "YES"


def _best_subarray(s: str) -> str:
    t = s.split()
    n = int(t[0])
    best = cur = int(t[1])
    for x in map(int, t[2:1 + n]):
        cur = max(x, cur + x)
        best = max(best, cur)
    return str(best)


def _first_position(s: str) -> str:
    from bisect import bisect_left

    t = s.split()
    n, q = int(t[0]), int(t[1])
    a = list(map(int, t[2:2 + n]))
    out = []
    for x in map(int, t[2 + n:2 + n + q]):
        i = bisect_left(a, x)
        out.append(str(i) if i < n and a[i] == x else "-1")
    return "\n".join(out)


def _count_primes(s: str) -> str:
    n = int(s.split()[0])
    if n < 2:
        return "0"
    sieve = bytearray([1]) * (n + 1)
    sieve[0] = sieve[1] = 0
    i = 2
    while i * i <= n:
        if sieve[i]:
            sieve[i * i::i] = bytearray(len(range(i * i, n + 1, i)))
        i += 1
    return str(sum(sieve))


def _stairs(s: str) -> str:
    n = int(s.split()[0])
    mod = 1_000_000_007
    a, b = 1, 1  # ways to reach step 0 and step 1
    for _ in range(n - 1):
        a, b = b, (a + b) % mod
    return str(b if n >= 1 else 1)


def _islands(s: str) -> str:
    rows = s.split()
    r, c = int(rows[0]), int(rows[1])
    grid = [list(x) for x in rows[2:2 + r]]
    count = 0
    for i in range(r):
        for j in range(c):
            if grid[i][j] != "#":
                continue
            count += 1
            grid[i][j] = "."
            dq = deque([(i, j)])
            while dq:
                y, x = dq.popleft()
                for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                    if 0 <= ny < r and 0 <= nx < c and grid[ny][nx] == "#":
                        grid[ny][nx] = "."
                        dq.append((ny, nx))
    return str(count)


def _longest_unique(s: str) -> str:
    text = s.strip()
    last: dict[str, int] = {}
    start = best = 0
    for i, ch in enumerate(text):
        if last.get(ch, -1) >= start:
            start = last[ch] + 1
        last[ch] = i
        best = max(best, i - start + 1)
    return str(best)


def _pair_count(s: str) -> str:
    t = s.split()
    n, target = int(t[0]), int(t[1])
    seen: dict[int, int] = {}
    pairs = 0
    for x in map(int, t[2:2 + n]):
        pairs += seen.get(target - x, 0)
        seen[x] = seen.get(x, 0) + 1
    return str(pairs)


def _merge_intervals(s: str) -> str:
    t = list(map(int, s.split()))
    n = t[0]
    spans = sorted((t[1 + 2 * i], t[2 + 2 * i]) for i in range(n))
    merged: list[list[int]] = []
    for lo, hi in spans:
        if merged and lo <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], hi)
        else:
            merged.append([lo, hi])
    return "\n".join([str(len(merged)), *(f"{lo} {hi}" for lo, hi in merged)])


def _edit_distance(s: str) -> str:
    lines = s.split("\n")
    a, b = lines[0].strip(), lines[1].strip() if len(lines) > 1 else ""
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i] + [0] * len(b)
        for j, cb in enumerate(b, 1):
            cur[j] = prev[j - 1] if ca == cb else 1 + min(prev[j - 1], prev[j], cur[j - 1])
        prev = cur
    return str(prev[-1])


def _second_largest(s: str) -> str:
    t = s.split()
    n = int(t[0])
    distinct = sorted(set(map(int, t[1:1 + n])), reverse=True)
    return str(distinct[1]) if len(distinct) > 1 else "-1"


# ---------------------------------------------------------------------------------------------- hidden inputs


def _gen_sum(r: random.Random) -> list[str]:
    big = [r.randint(-10**9, 10**9) for _ in range(50_000)]
    return [_lines(1, 7), _lines(3, "-5 -5 -5"), _lines(4, _ints([10**9] * 4)), _lines(len(big), _ints(big))]


def _gen_reverse(r: random.Random) -> list[str]:
    words = ["".join(r.choice("abcdefghij") for _ in range(r.randint(1, 8))) for _ in range(20_000)]
    return [_lines("hello"), _lines("  lots   of   spaces  here "), _lines(" ".join(words))]


def _gen_brackets(r: random.Random) -> list[str]:
    def balanced(depth: int) -> str:
        out = []
        for _ in range(r.randint(1, 3)):
            o, c = r.choice(["()", "[]", "{}"])
            out.append(o + (balanced(depth - 1) if depth else "") + c)
        return "".join(out)

    deep = "(" * 50_000 + ")" * 50_000
    return [_lines("("), _lines("([)]"), _lines(")("), _lines(balanced(9)), _lines(deep), _lines(deep + "]")]


def _gen_kadane(r: random.Random) -> list[str]:
    big = [r.randint(-10_000, 10_000) for _ in range(50_000)]
    return [_lines(1, -4), _lines(5, "-8 -3 -6 -2 -5"), _lines(6, "5 -9 6 -2 3 -1"), _lines(len(big), _ints(big))]


def _gen_search(r: random.Random) -> list[str]:
    a = sorted(r.randint(0, 100_000) for _ in range(50_000))
    qs = [r.choice(a) if r.random() < 0.5 else r.randint(0, 100_000) for _ in range(20_000)]
    return [_lines("1 2", 5, "5 4"), _lines("6 3", "2 2 2 2 2 2", "2 1 3"),
            _lines(f"{len(a)} {len(qs)}", _ints(a), _ints(qs))]


def _gen_primes(_: random.Random) -> list[str]:
    return [_lines(1), _lines(2), _lines(97), _lines(1_000_000)]


def _gen_stairs(_: random.Random) -> list[str]:
    return [_lines(1), _lines(2), _lines(45), _lines(100_000)]


def _gen_islands(r: random.Random) -> list[str]:
    big = ["".join("#" if r.random() < 0.45 else "." for _ in range(400)) for _ in range(400)]
    snake = ["#" * 300 if i % 2 == 0 else ("." * 299 + "#" if i % 4 == 1 else "#" + "." * 299) for i in range(300)]
    return [_lines("1 1", "."), _lines("1 1", "#"), _lines("2 3", "#.#", ".#."), _lines("400 400", *big),
            _lines("300 300", *snake)]


def _gen_unique(r: random.Random) -> list[str]:
    long = "".join(r.choice("abcdefghijklmnopqrstuvwxyz") for _ in range(100_000))
    return [_lines("a"), _lines("aaaaaa"), _lines("abcdefghijklmnopqrstuvwxyz"), _lines(long)]


def _gen_pairs(r: random.Random) -> list[str]:
    big = [r.randint(-1000, 1000) for _ in range(50_000)]
    return [_lines("1 2", 1), _lines("4 4", "2 2 2 2"), _lines("5 0", "-3 3 0 0 3"),
            _lines(f"{len(big)} 17", _ints(big))]


def _gen_intervals(r: random.Random) -> list[str]:
    spans = []
    for _ in range(30_000):
        lo = r.randint(0, 10**9 - 1000)
        spans.append(f"{lo} {lo + r.randint(0, 1000)}")
    return [_lines(1, "4 4"), _lines(3, "1 2", "2 3", "3 4"), _lines(3, "5 10", "1 2", "0 100"),
            _lines(len(spans), *spans)]


def _gen_edit(r: random.Random) -> list[str]:
    a = "".join(r.choice("acgt") for _ in range(1000))
    b = "".join(r.choice("acgt") for _ in range(1000))
    return [_lines("abc", "abc"), _lines("a", "bcd"), _lines("intention", "execution"), _lines(a, b)]


def _gen_second(r: random.Random) -> list[str]:
    big = [r.randint(-10**9, 10**9) for _ in range(50_000)]
    return [_lines(1, 5), _lines(4, "7 7 7 7"), _lines(3, "-1 -2 -3"), _lines(len(big), _ints(big))]


# ---------------------------------------------------------------------------------------------- starter code

_PY = "import sys\n\n\ndef main():\n    data = sys.stdin.read().split()\n    # Your code here\n\n\nmain()\n"
_PY_LINES = ("import sys\n\n\ndef main():\n    lines = sys.stdin.read().split(\"\\n\")\n    # Your code here\n\n\n"
             "main()\n")
_CPP = ("#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n"
        "    cin.tie(nullptr);\n    // Your code here\n    return 0;\n}\n")
_C = "#include <stdio.h>\n\nint main(void) {\n    // Your code here\n    return 0;\n}\n"
_DEFAULT_STARTER = {"py": _PY, "cpp": _CPP, "c": _C}
_LINE_STARTER = {"py": _PY_LINES, "cpp": _CPP, "c": _C}


PROBLEMS: tuple[Problem, ...] = (
    Problem(
        slug="sum-of-array", title="Sum of an array", difficulty="easy", topics=("Arrays", "Basics"),
        statement="You are given a list of whole numbers. Print their total.",
        input_format="The first line has n. The second line has n whole numbers.",
        output_format="One number: the sum of all n numbers.",
        constraints="1 ≤ n ≤ 50,000. Each number is between -10^9 and 10^9, so the sum needs a 64-bit integer "
                    "(long long in C and C++).",
        samples=(_lines(5, "1 2 3 4 5"), _lines(3, "-2 10 -3")), hidden=_gen_sum, solve=_sum_of_array,
        hint="Keep a running total. In C or C++, an int overflows here.",
    ),
    Problem(
        slug="second-largest", title="Second largest value", difficulty="easy", topics=("Arrays",),
        statement="Find the second largest distinct value in a list. Equal values count once.",
        input_format="The first line has n. The second line has n whole numbers.",
        output_format="The second largest distinct value, or -1 if every value is the same.",
        constraints="1 ≤ n ≤ 50,000. Each number is between -10^9 and 10^9.",
        samples=(_lines(5, "4 9 2 9 7"), _lines(2, "3 3")), hidden=_gen_second, solve=_second_largest,
        hint="One pass is enough: track the largest and the second largest as you go.",
    ),
    Problem(
        slug="reverse-words", title="Reverse the words", difficulty="easy", topics=("Strings",),
        statement="Print the words of a sentence in reverse order. Words are separated by one or more spaces; "
                  "print them separated by exactly one space.",
        input_format="One line of text made of lowercase letters and spaces. It has at least one word.",
        output_format="The words in reverse order, joined by single spaces.",
        constraints="The line is at most 200,000 characters long.",
        samples=(_lines("the sky is blue"), _lines("  hello world  ")), hidden=_gen_reverse,
        solve=_reverse_words, starter=_LINE_STARTER,
        hint="Split on whitespace, then walk the words from the end.",
    ),
    Problem(
        slug="balanced-brackets", title="Balanced brackets", difficulty="easy", topics=("Stack", "Strings"),
        statement="A string of brackets is balanced when every opening bracket is closed by the same kind of "
                  "bracket, in the right order. Decide whether the given string is balanced.",
        input_format="One line with a string made only of the characters ()[]{}.",
        output_format="YES if the string is balanced, otherwise NO.",
        constraints="1 ≤ length ≤ 100,001.",
        samples=(_lines("{[()]}()"), _lines("(]")), hidden=_gen_brackets, solve=_balanced,
        starter=_LINE_STARTER,
        hint="Push opening brackets on a stack. A closing bracket must match the top of the stack.",
    ),
    Problem(
        slug="first-position", title="First position in a sorted list", difficulty="easy",
        topics=("Binary search",),
        statement="A list of whole numbers is sorted in non-decreasing order. For each query, print the index "
                  "(counting from 0) where the value first appears, or -1 if it isn't in the list.",
        input_format="The first line has n and q. The second line has the n sorted numbers. The third line has "
                     "the q query values.",
        output_format="q lines, one answer per query.",
        constraints="1 ≤ n ≤ 50,000 and 1 ≤ q ≤ 20,000. Values are between 0 and 100,000. A linear scan per query "
                    "is too slow for the largest test.",
        samples=(_lines("6 3", "1 3 3 5 8 8", "3 8 4"), _lines("1 1", 10, 10)), hidden=_gen_search,
        solve=_first_position,
        hint="Binary search for the leftmost index whose value is at least the query.",
    ),
    Problem(
        slug="count-primes", title="Count the primes", difficulty="easy", topics=("Math", "Sieve"),
        statement="Count how many prime numbers are less than or equal to N.",
        input_format="One whole number N.", output_format="The number of primes p with 2 ≤ p ≤ N.",
        constraints="1 ≤ N ≤ 1,000,000.",
        samples=(_lines(10), _lines(30)), hidden=_gen_primes, solve=_count_primes,
        hint="The Sieve of Eratosthenes crosses out multiples of each prime, starting at its square.",
    ),
    Problem(
        slug="climbing-stairs", title="Ways to climb the stairs", difficulty="easy",
        topics=("Dynamic programming",),
        statement="You climb a staircase of n steps, taking 1 or 2 steps at a time. Count the different ways to "
                  "reach the top. The number grows fast, so print it modulo 1,000,000,007.",
        input_format="One whole number n.", output_format="The number of ways, modulo 1,000,000,007.",
        constraints="1 ≤ n ≤ 100,000.",
        samples=(_lines(3), _lines(5)), hidden=_gen_stairs, solve=_stairs,
        hint="The ways to reach step i are the ways to reach i-1 plus the ways to reach i-2.",
    ),
    Problem(
        slug="best-subarray", title="Best contiguous sum", difficulty="medium",
        topics=("Arrays", "Dynamic programming"),
        statement="Find the largest sum of a non-empty run of consecutive numbers in the list.",
        input_format="The first line has n. The second line has n whole numbers.",
        output_format="The largest possible sum.",
        constraints="1 ≤ n ≤ 50,000. Each number is between -10,000 and 10,000. Checking every run is too slow "
                    "for the largest test.",
        samples=(_lines(9, "-2 1 -3 4 -1 2 1 -5 4"), _lines(3, "-3 -1 -2")), hidden=_gen_kadane,
        solve=_best_subarray,
        hint="Kadane's idea: the best run ending here either extends the best run ending one step earlier, or "
             "starts fresh.",
    ),
    Problem(
        slug="pair-count", title="Pairs with a target sum", difficulty="medium", topics=("Hashing", "Arrays"),
        statement="Count the pairs of positions i < j where the two numbers add up to the target.",
        input_format="The first line has n and the target. The second line has n whole numbers.",
        output_format="The number of pairs. It can be larger than a 32-bit integer holds.",
        constraints="1 ≤ n ≤ 50,000. Numbers and the target are between -2,000 and 2,000.",
        samples=(_lines("5 6", "1 5 7 -1 5"), _lines("3 10", "1 2 3")), hidden=_gen_pairs, solve=_pair_count,
        hint="Walk the list once and count how many earlier numbers equal target minus the current one.",
    ),
    Problem(
        slug="longest-unique-run", title="Longest run without repeats", difficulty="medium",
        topics=("Strings", "Sliding window"),
        statement="Find the length of the longest stretch of consecutive characters in which no character "
                  "repeats.",
        input_format="One line with a string of lowercase letters.", output_format="The length of that stretch.",
        constraints="1 ≤ length ≤ 100,000.",
        samples=(_lines("abcabcbb"), _lines("pwwkew")), hidden=_gen_unique, solve=_longest_unique,
        starter=_LINE_STARTER,
        hint="Keep a window and the last position of each letter. When a letter repeats inside the window, move "
             "the window's start past it.",
    ),
    Problem(
        slug="merge-intervals", title="Merge overlapping intervals", difficulty="medium",
        topics=("Sorting", "Intervals"),
        statement="Merge every set of overlapping intervals. Two intervals that share an end point overlap.",
        input_format="The first line has n. Each of the next n lines has two numbers l and r with l ≤ r.",
        output_format="First the number of merged intervals, then one line per interval with its l and r, "
                      "in increasing order.",
        constraints="1 ≤ n ≤ 30,000. 0 ≤ l ≤ r ≤ 10^9.",
        samples=(_lines(4, "1 3", "2 6", "8 10", "15 18"), _lines(2, "1 4", "4 5")), hidden=_gen_intervals,
        solve=_merge_intervals,
        hint="Sort by start, then extend the last merged interval while the next one starts before it ends.",
    ),
    Problem(
        slug="count-islands", title="Count the islands", difficulty="medium", topics=("Graphs", "BFS / DFS"),
        statement="A map is a grid of land (#) and water (.). Land cells that touch up, down, left or right "
                  "belong to the same island. Count the islands.",
        input_format="The first line has r and c. Each of the next r lines has c characters.",
        output_format="The number of islands.",
        constraints="1 ≤ r, c ≤ 400. One test is a single island that winds across the whole map, so an "
                    "explicit queue or stack is safer than deep recursion.",
        samples=(_lines("4 5", "##...", "##..#", "...##", "#...."), _lines("2 2", "..", "..")),
        hidden=_gen_islands, solve=_islands,
        hint="Scan the grid. Each time you find unvisited land, count an island and flood-fill all of it.",
    ),
    Problem(
        slug="edit-distance", title="Edit distance", difficulty="medium",
        topics=("Dynamic programming", "Strings"),
        statement="Find the fewest single-character insertions, deletions or replacements that turn the first "
                  "word into the second.",
        input_format="Two lines, each with a word of lowercase letters.",
        output_format="The minimum number of edits.",
        constraints="1 ≤ length of each word ≤ 1,000.",
        samples=(_lines("horse", "ros"), _lines("kitten", "sitting")), hidden=_gen_edit, solve=_edit_distance,
        starter=_LINE_STARTER,
        hint="dp[i][j] is the distance between the first i letters of one word and the first j of the other. "
             "Two rows of the table are enough.",
    ),
)

BY_SLUG: dict[str, Problem] = {p.slug: p for p in PROBLEMS}
_SEED = 20261230


def starter_code(problem: Problem) -> dict[str, str]:
    return {lang: problem.starter.get(lang, _DEFAULT_STARTER[lang]) for lang in LANGUAGES}


@cache
def sample_cases(slug: str) -> tuple[Case, ...]:
    p = BY_SLUG[slug]
    return tuple(Case(input=s, output=p.solve(s), sample=True) for s in p.samples)


@cache
def all_cases(slug: str) -> tuple[Case, ...]:
    """Samples first, then the hidden tests. Never more than the judge accepts in one call."""
    p = BY_SLUG[slug]
    rng = random.Random(f"{_SEED}:{slug}")
    hidden = tuple(Case(input=s, output=p.solve(s), sample=False) for s in p.hidden(rng))
    cases = (*sample_cases(slug), *hidden)
    assert len(cases) <= MAX_CASES, f"{slug} has {len(cases)} cases; the judge takes {MAX_CASES}"
    return cases
