#include <bits/stdc++.h>
using namespace std;
int main() {
    string s; cin >> s;
    vector<char> st;
    for (char c : s) {
        if (c == '(' || c == '[' || c == '{') st.push_back(c);
        else {
            char o = c == ')' ? '(' : c == ']' ? '[' : '{';
            if (st.empty() || st.back() != o) { cout << "NO\n"; return 0; }
            st.pop_back();
        }
    }
    cout << (st.empty() ? "YES" : "NO") << "\n";
}
