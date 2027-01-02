// test_knock_code.cpp - the way into the game and the settings, pressed on a computer: what opens them and what does not.
//   c++ -std=c++17 -O2 -Wall -Wextra -Werror -fsanitize=address,undefined test/test_knock_code.cpp -o t && ./t
#include "../KnockCode.h"
#include <cstdio>
#include <vector>
static int failed = 0, ran = 0;
static void check(bool ok, const char *what) { ran++; if (!ok) { failed++; printf("FAIL %s\n", what); } }

// Presses at these times; spoilAt is a word said (0: none). Asked every 5 ms, as the loop does. What opened, as digits:
// 3 the game, 5 the settings, 33 the game twice, 0 nothing.
static int opens(const std::vector<uint32_t> &at, uint32_t start = 10000, uint32_t spoilAt = 0) {
  KnockCode k;
  int said = 0;
  size_t i = 0;
  for (uint32_t t = 0; t < 60000; t += 5) {
    const uint32_t now = start + t;   // may run past the end of the clock
    if (spoilAt && t == spoilAt) k.spoil(now);
    while (i < at.size() && at[i] <= t) { k.press(now); i++; }
    const int n = k.opened(now);
    if (n) said = said * 10 + n;
  }
  return said;
}

int main() {
  check(opens({}) == 0, "nothing pressed");
  for (int n = 1; n <= 40; n++) for (uint32_t gap = 100; gap <= 3000; gap += 100) {
    std::vector<uint32_t> v;
    for (int i = 0; i < n; i++) v.push_back(1000 + i * gap);
    const int want = gap > KnockCode::TOGETHER_MS ? 0 : n == 3 ? 3 : n == 5 ? 5 : 0;
    check(opens(v) == want, "a run of presses: only three and five open anything");
    check(opens(v, 0xFFFFFFFFu - 1500) == want, "the same across the end of the clock");
  }
  check(opens({ 1000, 1400, 1800, 5000, 5400, 5800 }) == 33, "three, and later three again");
  check(opens({ 1000, 1400, 1800, 3800, 4200 }) == 3, "three, then two: the game, once");
  check(opens({ 1000, 1400, 1800 }, 10000, 1200) == 0, "a word said between the presses");
  check(opens({ 1000, 1400, 1800 }, 10000, 2000) == 0, "a word said right after");
  check(opens({ 1000, 1400, 1800, 8000, 8400, 8800 }, 10000, 1200) == 3, "spoiled, then right later");
  printf("%d checks, %d failed\n", ran, failed);
  return failed ? 1 : 0;
}
