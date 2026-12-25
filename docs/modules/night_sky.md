# Module: night_sky (Tonight's sky)

> The real sky over this place: the moon, the planets that are up and the best known shapes in the stars, one at a time, with which
> way to look and a short story. For anybody with a window, and for a wall with nobody pressing. Beta, 2026-12-25.

## Purpose
Something true and different each night, that takes nothing to set up. It answers "what is that bright one?", and gives somebody a
reason to look out, or something to look at when they cannot.

## How it looks / behaves
- A picture of the sky, a name, where to look ("Look southeast, about halfway up."), a story, and three buttons: Next, Read it, Back.
- The first card is tonight: the sun's times, the moon, the next full or new moon, and any shooting stars due in the next ten days.
- After dark it shows now. By day it shows tonight, once it is dark, and says the time.
- It goes to the next thing by itself every minute (a setting, and it can be off). It does not talk unless asked, or set to.
- One switch: the first press lights Next, each one after goes on. A second switch walks to Read it. Left and right go straight back
  and on. Voice: "next", "back", "read it". With less motion asked for, the picture changes at once instead of swinging.
- The moon and planets are drawn bigger than life. Where they are, and the shape of the lit part of the moon, are real.

## Inputs → outputs (on the bus)
- **Sources:** `night_sky/next|prev|select` (the walk), `night_sky/onward|backward|read`, `weather/now` (for `lat`, `lon`).
- **Sinks:** `weather/ask` once, when it opens; `ctx.output.say` for reading aloud.

## State & storage
Its settings only: `everyMs`, `readAloud`, `lines`, `place`.

## Privacy notes
Nothing is sent anywhere: every position is worked out on the device. The place is, in order, the one typed in its settings, the
Weather panel's when one is on the same screen, or the city the device's time zone is named for. When it is the last, the first card
says so.

## How to extend
- `client/night_sky.js` works it all out (no page): another shape is a line in `night_sky_stars.js` LINES and a story in `SIGHTS`.
- `client/night_sky_draw.js` is the picture.
- `client/zone_places.js` (`placeOfDevice()`) is for anything that needs roughly where a screen is without asking or looking it up.
- How close it is: the planets within a tenth of a degree of NASA JPL's Horizons on six dates from 2026 to 2034, the moon within
  three tenths, new and full moons within five minutes of two eclipses. `client/dev/night_sky_test.html` holds it to that.

## Status
Beta. Tested in a browser from 300 by 300 to 1280 by 720. Not tried yet on a real phone, or with a real switch.
