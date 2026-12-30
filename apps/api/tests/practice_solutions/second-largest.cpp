#include <bits/stdc++.h>
using namespace std;
int main() {
    int n; cin >> n;
    long long a = LLONG_MIN, b = LLONG_MIN;
    for (int i = 0; i < n; i++) {
        long long x; cin >> x;
        if (x > a) { b = a; a = x; } else if (x < a && x > b) b = x;
    }
    cout << (b == LLONG_MIN ? -1 : b) << "\n";
}
