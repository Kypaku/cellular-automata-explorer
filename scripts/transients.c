// Mean transient length of a one-dimensional cellular automaton on rings of growing size: the
// number of steps from a uniform random start until the row enters the cycle it then repeats for ever
// (the measurement of Hudcova and Mikolov, arXiv:2108.01573). Run by scripts/transients.mjs.
//
//   cc -O3 -march=native -ffp-contract=off -o transients scripts/transients.c -lm
//   cl /O2 /arch:AVX2 scripts\transients.c                        (Windows, Developer Command Prompt)
//
//   transients <e|t> <code> <max steps> <run|check> <cells> <cells> ...
//
// e: elementary rule, t: 3-colour totalistic rule with 3 cells. One JSON line per ring size:
// n = cells, m = starts, unfinished = starts without a repeat within <max steps>, mean and se =
// mean transient of the others and its standard error, walls = starts solved through walls (below).
// "check" solves every start both ways and reports in diff how many of the compared results differ.
//
// A start is first followed as a whole row with Brent's cycle search. When walls (cells that stay
// constant for ever) cut the ring into regions, the whole row repeats only after the least common
// multiple of the periods of its regions, which can be astronomically long although every region
// repeats soon. Then each region is solved on its own; the transient of the row is the longest one.
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#ifdef _MSC_VER
#define INLINE static __forceinline
#else
#define INLINE static inline __attribute__((always_inline))
#endif

typedef uint64_t u64;
typedef long long ll;

#define WORDS 8          // up to 512 cells
#define MAX_CELLS 512
#define HISTORY (1 << 17) // rows kept for the search for walls
#define MAX_STARTS 4000
#define PRECISION 0.05    // stop when the 95 % interval of the mean is within 5 % of it
#define SHORT_SEARCH 2000 // steps of the whole-row search before walls are tried

// Cell x of a row is the bit x of p[0] plus twice the bit x of p[1].
typedef struct {
  u64 p[2][WORDS];
} Row;

static int states, cells, words;
static u64 last_mask;
static int table[8]; // elementary: by neighbourhood 4l + 2m + r; totalistic: by sum l + m + r
static Row *history;

// --- random numbers (splitmix64) ----------------------------------------------------------

static u64 rng;

static u64 next_random(void) {
  u64 z = (rng += 0x9E3779B97F4A7C15ULL);
  z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
  z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
  return z ^ (z >> 31);
}

static void random_row(Row *r) {
  u64 k = (u64)states, limit = (~0ULL / k) * k;
  memset(r, 0, sizeof *r);
  for (int x = 0; x < cells; x++) {
    u64 v;
    do v = next_random();
    while (v >= limit);
    int s = (int)(v % k);
    if (s & 1) r->p[0][x >> 6] |= 1ULL << (x & 63);
    if (s & 2) r->p[1][x >> 6] |= 1ULL << (x & 63);
  }
}

// --- whole rows, 64 cells at a time -------------------------------------------------------

static void set_cells(int n) {
  cells = n;
  words = (n + 63) / 64;
  last_mask = (n % 64) ? ((1ULL << (n % 64)) - 1) : ~0ULL;
}

INLINE void left_of(const u64 *a, u64 *o) { // o[x] = a[x - 1]
  u64 carry = (a[words - 1] >> ((cells - 1) & 63)) & 1;
  for (int i = 0; i < words; i++) {
    u64 v = a[i];
    o[i] = (v << 1) | carry;
    carry = v >> 63;
  }
  o[words - 1] &= last_mask;
}

INLINE void right_of(const u64 *a, u64 *o) { // o[x] = a[x + 1]
  for (int i = 0; i < words; i++) o[i] = (a[i] >> 1) | (i + 1 < words ? a[i + 1] << 63 : 0);
  o[words - 1] = (o[words - 1] & (last_mask >> 1)) | ((a[0] & 1) << ((cells - 1) & 63));
}

static void step(const Row *a, Row *b) {
  u64 l0[WORDS], r0[WORDS], l1[WORDS], r1[WORDS];
  left_of(a->p[0], l0);
  right_of(a->p[0], r0);
  if (states == 2) {
    for (int i = 0; i < words; i++) {
      u64 l = l0[i], m = a->p[0][i], r = r0[i], o = 0;
      for (int c = 0; c < 8; c++)
        if (table[c]) o |= ((c & 4) ? l : ~l) & ((c & 2) ? m : ~m) & ((c & 1) ? r : ~r);
      b->p[0][i] = o;
      b->p[1][i] = 0;
    }
  } else {
    left_of(a->p[1], l1);
    right_of(a->p[1], r1);
    for (int i = 0; i < words; i++) {
      u64 x = l0[i], y = a->p[0][i], z = r0[i], X = l1[i], Y = a->p[1][i], Z = r1[i];
      // s2 s1 s0: the sum of the three cells (0..6) in binary
      u64 s0 = x ^ y ^ z, c0 = (x & y) | (x & z) | (y & z);
      u64 t = X ^ Y ^ Z, c1 = (X & Y) | (X & Z) | (Y & Z);
      u64 s1 = c0 ^ t, s2 = (c0 & t) ^ c1, lo = 0, hi = 0;
      for (int s = 0; s < 7; s++)
        if (table[s]) {
          u64 is = ((s & 1) ? s0 : ~s0) & ((s & 2) ? s1 : ~s1) & ((s & 4) ? s2 : ~s2);
          if (table[s] == 1) lo |= is;
          else hi |= is;
        }
      b->p[0][i] = lo;
      b->p[1][i] = hi;
    }
    b->p[1][words - 1] &= last_mask;
  }
  b->p[0][words - 1] &= last_mask;
}

INLINE int same(const Row *a, const Row *b) {
  u64 d = 0;
  for (int i = 0; i < words; i++) d |= (a->p[0][i] ^ b->p[0][i]) | (a->p[1][i] ^ b->p[1][i]);
  return d == 0;
}

static int cell(const Row *r, int x) {
  return (int)((r->p[0][x >> 6] >> (x & 63)) & 1) + 2 * (int)((r->p[1][x >> 6] >> (x & 63)) & 1);
}

// Brent's cycle search: the transient of the whole row, -1 without a repeat within max_steps.
static ll whole_row(const Row *start, ll max_steps) {
  Row slow = *start, fast, u;
  ll power = 1, period = 1, n = 1;
  step(start, &fast);
  while (!same(&slow, &fast)) {
    if (power == period) {
      slow = fast;
      power *= 2;
      period = 0;
    }
    step(&fast, &u);
    fast = u;
    period++;
    if (++n > max_steps) return -1;
  }
  Row a = *start, b = *start;
  for (ll i = 0; i < period; i++) {
    step(&b, &u);
    b = u;
  }
  ll transient = 0;
  while (!same(&a, &b)) {
    step(&a, &u);
    a = u;
    step(&b, &u);
    b = u;
    transient++;
  }
  return transient;
}

// --- regions between walls ----------------------------------------------------------------

static int next_state(int l, int m, int r) { return states == 2 ? table[l * 4 + m * 2 + r] : table[l + m + r]; }

static void region_step(const uint8_t *a, uint8_t *b, int w, int left, int right) {
  for (int i = 0; i < w; i++) b[i] = (uint8_t)next_state(i ? a[i - 1] : left, a[i], i + 1 < w ? a[i + 1] : right);
}

// Brent's search for w cells between two constant cells. first_seen and last_seen collect (as bit sets)
// the states of the outermost cells over the whole orbit. 0 without a repeat within max_steps.
static int region_cycle(const uint8_t *start, int w, int left, int right, ll max_steps, ll *transient, ll *period_out,
                        int *first_seen, int *last_seen) {
  static uint8_t slow[MAX_CELLS], fast[MAX_CELLS], u[MAX_CELLS], a[MAX_CELLS], b[MAX_CELLS];
  ll power = 1, period = 1, n = 1;
  memcpy(slow, start, w);
  region_step(start, fast, w, left, right);
  while (memcmp(slow, fast, w)) {
    if (power == period) {
      memcpy(slow, fast, w);
      power *= 2;
      period = 0;
    }
    region_step(fast, u, w, left, right);
    memcpy(fast, u, w);
    period++;
    if (++n > max_steps) return 0;
  }
  memcpy(a, start, w);
  memcpy(b, start, w);
  for (ll i = 0; i < period; i++) {
    region_step(b, u, w, left, right);
    memcpy(b, u, w);
  }
  ll mu = 0;
  while (memcmp(a, b, w)) {
    region_step(a, u, w, left, right);
    memcpy(a, u, w);
    region_step(b, u, w, left, right);
    memcpy(b, u, w);
    mu++;
  }
  *first_seen = *last_seen = 0;
  memcpy(a, start, w);
  for (ll i = 0; i < mu + period; i++) {
    *first_seen |= 1 << a[0];
    *last_seen |= 1 << a[w - 1];
    region_step(a, u, w, left, right);
    memcpy(a, u, w);
  }
  *transient = mu;
  *period_out = period;
  return 1;
}

// The transient of the row through its walls; negative when that does not work (no walls, or a region
// without a repeat in reach). Cells constant over the second half of 256, 512, ... rows are taken
// for walls; they are proven walls when no pair of neighbour states that occurs changes them.
static ll by_regions(const Row *start) {
  static int wall[MAX_CELLS], width[MAX_CELLS], first_seen[MAX_CELLS], last_seen[MAX_CELLS];
  static ll mu[MAX_CELLS], period[MAX_CELLS];
  int have = 1;
  history[0] = *start;
  for (int rows = 256; rows <= HISTORY; rows *= 2) {
    while (have <= rows) {
      step(&history[have - 1], &history[have]);
      have++;
    }
    int t0 = rows / 2, walls = 0;
    const Row *base = &history[t0];
    u64 changed[WORDS] = {0};
    for (int t = t0 + 1; t <= rows; t++)
      for (int i = 0; i < words; i++)
        changed[i] |= (history[t].p[0][i] ^ base->p[0][i]) | (history[t].p[1][i] ^ base->p[1][i]);
    for (int x = 0; x < cells; x++)
      if (!((changed[x >> 6] >> (x & 63)) & 1)) wall[walls++] = x;
    if (walls == 0) continue;

    // Region i lies between wall i and the next one.
    ll longest = 0;
    int ok = 1;
    for (int i = 0; i < walls && ok; i++) {
      int a = wall[i], b = wall[(i + 1) % walls];
      int w = walls == 1 ? cells - 1 : (b - a - 1 + cells) % cells;
      uint8_t s[MAX_CELLS];
      width[i] = w;
      if (w == 0) { // two walls side by side see each other
        first_seen[i] = 1 << cell(base, b);
        last_seen[i] = 1 << cell(base, a);
        mu[i] = 0;
        period[i] = 1;
        continue;
      }
      for (int j = 0; j < w; j++) s[j] = (uint8_t)cell(base, (a + 1 + j) % cells);
      ok = region_cycle(s, w, cell(base, a), cell(base, b), (ll)rows * 8, &mu[i], &period[i], &first_seen[i], &last_seen[i]);
      if (ok && mu[i] > longest) longest = mu[i];
    }
    for (int i = 0; i < walls && ok; i++) {
      int m = cell(base, wall[i]), left = last_seen[(i + walls - 1) % walls], right = first_seen[i];
      for (int l = 0; l < states; l++)
        for (int r = 0; r < states; r++)
          if ((left >> l & 1) && (right >> r & 1) && next_state(l, m, r) != m) ok = 0;
    }
    if (!ok) continue;
    if (longest > 0) return t0 + longest;

    // Every region is on its cycle at t0: go back to the last row in which one was not.
    ll transient = 0;
    for (int i = 0; i < walls; i++) {
      int a = wall[i], m = cell(base, a);
      for (int t = t0 - 1; t >= transient; t--)
        if (cell(&history[t], a) != m) {
          transient = t + 1;
          break;
        }
      if (width[i] == 0) continue;
      for (int t = t0 - 1; t >= transient; t--) {
        int same_phase = (int)(t0 + ((t - t0) % period[i] + period[i]) % period[i]), differs = 0;
        if (same_phase >= have) return -2; // the period is longer than the kept rows
        for (int j = 0; j < width[i] && !differs; j++) {
          int x = (a + 1 + j) % cells;
          differs = cell(&history[t], x) != cell(&history[same_phase], x);
        }
        if (differs) {
          transient = t + 1;
          break;
        }
      }
    }
    return transient;
  }
  return -1;
}

// ------------------------------------------------------------------------------------------

int main(int argc, char **argv) {
  if (argc < 6 || !strchr("et", argv[1][0]) || (strcmp(argv[4], "run") && strcmp(argv[4], "check"))) {
    fprintf(stderr, "usage: transients <e|t> <code> <max steps> <run|check> <cells> ...\n");
    return 2;
  }
  states = argv[1][0] == 'e' ? 2 : 3;
  int code = atoi(argv[2]), check = !strcmp(argv[4], "check");
  ll max_steps = atoll(argv[3]);
  int digits = states == 2 ? 8 : 7;
  for (int i = 0, x = code; i < digits; i++, x /= states) table[i] = x % states;
  history = malloc(sizeof(Row) * (HISTORY + 2));
  if (!history) return 1;

  for (int arg = 5; arg < argc; arg++) {
    int n = atoi(argv[arg]);
    if (n < 3 || n > MAX_CELLS) {
      fprintf(stderr, "cells must be 3..%d\n", MAX_CELLS);
      return 2;
    }
    set_cells(n);
    rng = ((u64)code * 1000003 + n) * (states == 2 ? 7 : 11);
    double sum = 0, squares = 0;
    int m = 0, unfinished = 0, through_walls = 0, compared = 0, diff = 0;
    while (m < MAX_STARTS) {
      Row start;
      random_row(&start);
      ll t = whole_row(&start, SHORT_SEARCH);
      if (t < 0 || check) {
        ll w = by_regions(&start);
        t = w < 0 || check ? whole_row(&start, max_steps) : w;
        if (w >= 0) through_walls++;
        if (check && w >= 0 && t >= 0) {
          compared++;
          if (w != t) diff++;
        }
      }
      m++;
      if (t < 0) {
        unfinished++;
        if (unfinished >= 5 && unfinished * 20 > m) break;
        continue;
      }
      sum += (double)t;
      squares += (double)t * (double)t;
      int k = m - unfinished;
      if (m >= 200 && m % 20 == 0) {
        double mean = sum / k, sd = sqrt((squares - sum * sum / k) / (k - 1));
        if (mean == 0 || 1.96 * sd / sqrt(k) < PRECISION * mean) break;
      }
    }
    int k = m - unfinished;
    double mean = k ? sum / k : -1, sd = k > 1 ? sqrt(fmax(0, (squares - sum * sum / k) / (k - 1))) : 0;
    printf("{\"n\":%d,\"mean\":%.4f,\"se\":%.4f,\"m\":%d,\"unfinished\":%d,\"walls\":%d,\"compared\":%d,\"diff\":%d}\n", n, mean,
           k ? sd / sqrt(k) : 0, m, unfinished, through_walls, compared, diff);
    fflush(stdout);
    if (unfinished * 20 > m) break; // too many starts without a repeat: larger rings would be worse
  }
  return 0;
}
