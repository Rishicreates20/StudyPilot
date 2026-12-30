#include <stdio.h>
int main(void) {
    int n, s = 0, x;  /* int overflows on the large tests */
    scanf("%d", &n);
    for (int i = 0; i < n; i++) { scanf("%d", &x); s += x; }
    printf("%d\n", s);
    return 0;
}
