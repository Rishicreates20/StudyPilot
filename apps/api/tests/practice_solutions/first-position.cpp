#include <bits/stdc++.h>
using namespace std;
int main() {
    ios::sync_with_stdio(false); cin.tie(nullptr);
    int n, q; cin >> n >> q;
    vector<int> a(n);
    for (auto &x : a) cin >> x;
    while (q--) {
        int x; cin >> x;
        auto it = lower_bound(a.begin(), a.end(), x);
        cout << (it != a.end() && *it == x ? int(it - a.begin()) : -1) << "\n";
    }
}
