# Points balance — what every source pays, per minute

> Update this table when you add or reprice a point source. An economy only means
> something if the exchange rate is roughly consistent; one generous module quietly
> devalues every other way of earning.

## The base rate
**~1 point per minute of real effort.** That comes from the household tracker, not from
nowhere: a school hour is 60 points, mowing the lawn is 60, a bike ride is 30 for ~30
minutes. Anything that pays far above that needs a reason, and anything unbounded needs
a cap.

## The table

| Source | Pays | Realiztic rate | Notes |
| --- | --- | --- | --- |
| `sprint` (focus timer) | `workMin × 1` | **1.0 / min** | The reference. A 25-min sprint = 25 points. Paid once, on completion. |
| Task Menu — mow the lawn | 60 | **1.0 / min** | ~1 hour |
| Task Menu — bike ride | 30 | **1.0 / min** | ~30 min |
| Task Menu — dishes | 15 | **~1.5 / min** | ~10 min |
| Task Menu — look up a word | 2 | **~2.0 / min** | The anchor for vocabulary work |
| Task Menu — scan & tag a photo | 1 (×2 for Mom) | **1–2 / min** | ~1 min each |
| Task Menu — Guild Game session | 60 | **~0.7 / min** | ~90 min; a commitment, not an earner |
| `wordforge` | 2 right / 1 try, +3 streak per 5 | **~5 / min**, **capped 40/day** | See below |
| Weekly stretch/overtime top-up | +0.5× / +1.0× on banded hours | tops the base up to 1.5–2.0 / min | Not built yet |

## Why `wordforge` is allowed to pay ~5×
Concentrated recall is worth more per minute than washing dishes, and the Task Menu already
prices "look up a word's meaning" at 2 points — a correct answer is that same act. At ~3
questions a minute that lands near 5 points/minute.

**That rate is the ceiling, and it only works because of the cap.** It is designed to be
parked on a second monitor and dipped into between other things — which is a good way to
learn and a terrible way to price an economy, because left open for six hours it would
out-earn a full day of real work. So:

- **`dailyCap: 40`** — about 20 correct answers, ~8 minutes of play. Roughly 1.5 sprints.
- Past the cap **the game keeps playing and keeps recording trials.** Only the currency
  stops; the learning still counts and `progress` still measures it. The header says
  "daily points reached — still counts for practice."

Capping the currency must never cap the measurement. Those are different questions.

## The rule for a new source
1. Estimate how long the activity really takes, in minutes.
2. Divide the payout by it. If the answer is far above ~2/min, either lower the payout or
   justify it here.
3. If the activity can be repeated indefinitely without effort, **it needs a daily cap**.
   `ledger.todayFrom(source)` gives you what it has already paid today.
4. Add a row to this table.

## Open question: the sprint/hours top-up
`sprint` pays the base rate once per sprint and records its minutes. The weekly banding
(stretch ×1.5 past `X*Y` hours, overtime ×2 past the target) is **displayed as unpaid** in
`quests` and has no job paying it yet. When that lands, school time rises to ~1.5–2.0/min
in the upper bands — still the intended shape, since the whole point of the bands is to
reward pushing past the target.

## Since 2026-12-31 the code follows this (`web/client/point_rates.js`)
Mike: the games should have "some sort of translation ... so that you're not just farming points off of one game that just gives out
points easy". When a learning game pays, how well it went decides what lands, and the
minutes really played are the ceiling: up to a quarter more than the time, math up to twice. A module somebody made lands at most a point a minute. The game's own score is kept beside it.
Chores pay into the same School points. Add a new source to that table; the older table above says what each paid before.

Since 2027-01-02 each kind of learning counts for at most an hour of the school day (`web/client/school_day.js` `KINDS`), and each limit is a
setting. Points past it can still be spent. A card counts when somebody opens it or moves to it, at any speed. One that comes by itself does not (`web/client/fact_points.js`).

## Points to spend, since 2027-01-02
Mike: "a little more than what you would get in a minute, you know, if you're doing good at it", no hard cap but tapering "like how a compressor works on audio",
and more of a difference "between doing good and doing great". School minutes are not changed by any of this. The code is `web/client/point_rates.js`.

| Number | Is | Why |
| --- | --- | --- |
| `GREAT_FROM`, `GREAT_OVER` | 7 in 10, over the last 10 answers | Guessing among four answers does not reach it, and ten answers are a few minutes. |
| `GREAT_EXTRA` | up to 0.6 more | On top of the quarter more, the best play is 2 points a minute: twice the time. |
| `BEST` | 2 a minute, in any game | Math already counts for up to twice the time; this keeps it level with the others. |
| `TAPER_FROM` | 60 points of one game in a day | About an hour played averagely. Until then points land whole. |
| `TAPER_ROOM` | 120 more, never quite reached | One game's day ends near 180: three hours of screen time at the store's price, from one game. |

An arcade game does not say how well it went. Half of what somebody earns over a point a minute lands, up to 1.5 a minute.

What lands in one day of one game, played by three made-up players (careless: presses any of four answers; good: 16 of 20 right the first time; great: all 20):

| Game | Player | 20 min | 60 min | 120 min |
| --- | --- | --- | --- | --- |
| Trivia | careless | 14 | 42 | 79 |
| Trivia | good | 28 | 82 | 130 |
| Trivia | great | 39 | 106 | 151 |
| Word Hands | careless | 10 | 33 | 67 |
| Word Hands | good | 26 | 84 | 134 |
| Word Hands | great | 32 | 98 | 148 |
| Math | careless | 23 | 69 | 116 |
| Math | good | 37 | 100 | 148 |
| Math | great | 40 | 106 | 152 |
| Arcade (inside points) | slow | 18 | 58 | 106 |
| Arcade (inside points) | usual | 20 | 60 | 107 |
| Arcade (inside points) | quick | 25 | 73 | 121 |

Two kinds since the same day. **Outside** points (chores, learning, reading) buy real things. **Inside** points (every game, and as many again beside a learning
game's outside ones) are for what the site unlocks. Each has an all-time total that spending, trading and penalties do not lower (`points.js`).
