# Module: beanstalk

> One line: a vine grows up the sky by itself, and one press curls it the other way. For anybody with one button.

## Purpose
A small game for the game jam of 2026-12-25. It is a climb with something new to see every hundred feet or so, not a test.

## How it looks / behaves
- It waits for Start, which asks how hard: Easy, Medium or Hard. A vine is already growing in the picture behind.
- The vine grows by itself. **One press** (a switch, a touch, Enter, "turn" by voice) curls it the other way. Two buttons or the
  arrows steer it left and right.
- Raindrops water it, buds it passes open, and pots, kites, owls, clouds, balloons, rocks and comets push it aside.
- **The vine can go as far as the picture does**, on a phone or a TV, and a garden post stands at each edge. A post turns the vine
  round, and leaves a bit of twine there.
- It goes from a garden to a giant's house, 1,000 feet up. At the end the picture draws back to show the whole plant.
- **Easy has no water to run out of**, and gets to the top with nobody pressing. On Medium and Hard the vine blooms where it is
  when the water runs out; "Never" in the settings takes that away on any level.
- Nobody pressing for a while (45 seconds, a setting) and it rests. The next press only wakes it.
- Less motion: the picture stands still and turns like a page, and the end picture is shown at once.

Measured with a made-up player, 40 climbs each, pressing at most every 0.4 seconds: Easy reaches the top 40 of 40, Medium 29 of
40, Hard 1 of 40 with a middle climb of about 380 feet.

A wider screen has more to see and is not a harder game: the world is filled like phones side by side. Measured again on 2026-12-25,
60 climbs each, from a phone's width to eight times that: the same player reached the top on Medium 45 to 55 times, and the middle
climb on Hard was 370 to 490 feet, with the phone at the low end.

## Inputs → outputs (on the bus)
- **Sources:** `beanstalk/press`, `beanstalk/left`, `beanstalk/right`, pause, resume, back and the rest of `VERBS`; touch and keys.
- **Bindings:** `beanstalk.js` (rules, no screen) decides; `beanstalk_draw.js` draws; `modules/beanstalk.js` is the panel.
- **Sinks:** the screen, soft notes, `score/update` (feet), `shell/play-state`, and one Play point for a vine somebody steered.

## State & storage
The settings, and the best climb for each level (`stats`), in the panel's own state on the server.

## Privacy notes
None. It keeps a height and a count of flowers.

## How to extend
- A new place: a line in `PLACES` (`beanstalk.js`), its scenery and its thing in the way in `beanstalk_draw.js`.
- Levels are the `LEVELS` table. Measure again after changing one; the test page holds them to what they should be.
- The sky is painted in flat bands, not a gradient, because a gradient that size took most of the time on a computer with no
  graphics card.

## Status
Beta. Tested by `dev/beanstalk_test.html`. Not yet tried on a real phone or with a real switch.
