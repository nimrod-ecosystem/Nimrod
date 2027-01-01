// test_knock_code.cpp - the way into the settings, pressed on a computer: what opens it and what does not.
//   c++ -std=c++17 -O2 -Wall -Wextra -Werror -fsanitize=address,undefined test/test_knock_code.cpp -o t && ./t
#include "../KnockCode.h"
#include <cstdio>
#include <vector>
static int failed = 0, ran = 0;
static void check(bool ok, const char *what) { ran++; if (!ok) { failed++; printf("FAIL %s\n", what); } }

// Presses at these times; spoilAt is a word said (0: none). Asked every 5 ms, as the loop does. How many times it opened.
static int opens(const std::vector<uint32_t> &at, uint32_t start = 10000, uint32_t spoilAt = 0) {
  KnockCode k;
  int n = 0;
  size_t i = 0;
  for (uint32_t t = 0; t < 120000; t += 5) {
    const uint32_t now = start + t;   // may run past the end of the clock
    if (spoilAt && t == spoilAt) k.spoil(now);
    while (i < at.size() && at[i] <= t) { k.press(now); i++; }
    if (k.opened(now)) n++;
  }
  return n;
}

int main() {
  const std::vector<uint32_t> right = { 1000, 1400, 1800, 3800, 4200 };
  check(opens(right) == 1, "three, a pause, two: opens, once");
  check(opens({ 1000, 1900, 2800, 5800, 6700 }) == 1, "the same, slowly");
  check(opens(right, 0xFFFFFFFFu - 2000) == 1, "across the end of the clock");
  check(opens({}) == 0, "nothing pressed");
  for (int n = 1; n <= 40; n++) for (uint32_t gap = 100; gap <= 6000; gap += 100) {
    std::vector<uint32_t> v;
    for (int i = 0; i < n; i++) v.push_back(1000 + i * gap);
    check(opens(v) == 0, "any number of presses at any even pace: nothing");
  }
  check(opens({ 1000, 1400, 3400, 3800 }) == 0, "two and two");
  check(opens({ 1000, 1400, 1800, 2200, 4200, 4600 }) == 0, "four and two");
  check(opens({ 1000, 1400, 1800, 3800, 4200, 4600 }) == 0, "three and three");
  check(opens({ 1000, 1400, 1800, 3800 }) == 0, "three and one");
  check(opens({ 1000, 1400, 1800, 9000, 9400 }) == 0, "too long a pause");
  check(opens({ 1000, 3000, 3400, 3800, 5800, 6200 }) == 0, "one stray press just before");
  check(opens({ 1000, 1400, 1800, 3800, 4200, 6500 }) == 1, "a press after it has opened does not undo it");
  check(opens(right, 10000, 2500) == 0, "a word said in the pause");
  check(opens(right, 10000, 4500) == 0, "a word said right after");
  check(opens({ 1000, 1400, 1800, 3800, 4200, 20000, 20400, 20800, 22800, 23200 }, 10000, 2500) == 1, "spoiled, then right later");
  printf("%d checks, %d failed\n", ran, failed);
  return failed ? 1 : 0;
}
