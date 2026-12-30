#include <stdio.h>
#include <string.h>
static char comp[1000001];
int main(void) {
    int n, c = 0;
    scanf("%d", &n);
    for (int i = 2; i <= n; i++) {
        if (comp[i]) continue;
        c++;
        for (long long j = (long long)i * i; j <= n; j += i) comp[j] = 1;
    }
    printf("%d\n", c);
    return 0;
}
