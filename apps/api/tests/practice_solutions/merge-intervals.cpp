#include <bits/stdc++.h>
using namespace std;
int main() {
    ios::sync_with_stdio(false); cin.tie(nullptr);
    int n; cin >> n;
    vector<pair<long long, long long>> v(n);
    for (auto &p : v) cin >> p.first >> p.second;
    sort(v.begin(), v.end());
    vector<pair<long long, long long>> m;
    for (auto &p : v) {
        if (!m.empty() && p.first <= m.back().second) m.back().second = max(m.back().second, p.second);
        else m.push_back(p);
    }
    cout << m.size() << "\n";
    for (auto &p : m) cout << p.first << " " << p.second << "\n";
}
