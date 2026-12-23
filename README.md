[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/3562027578w-debug/sunset-kart-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/3562027578w-debug/sunset-kart-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

Entered in the [make.fun kart racer game bounty](https://make.fun/bounty/best-kart-racer-game-20261222-1600).

# Sunset Kart GP — Coral Bay Circuit

A browser kart racer for the make.fun "best kart racer game" bounty
(`best-kart-racer-game-20261222-1600`, $100 / 50 places, free entry,
deadline 2026-12-24 00:00 CST).

Eight karts on a staggered grid, three laps of a sunset spline circuit
with elevation, grandstands, hot-air balloons and a start gantry.
Pick up item crates (Turbo Berry, Bubble Shield, Soap Slick, Coin
Magnet), collect star coins, drift corners for a mini-boost, and cross
the chequered line first. Full HUD: lap counter, position, race clock,
item slot, minimap with live kart dots and a speedometer. Engine,
countdown, pickup and finish sounds are synthesised — no audio files,
no libraries, no network: plain static files.

Controls: WASD / arrows drive · Shift drift · Space use item ·
R back to track · touch left/right halves steer.

Run locally: `node serve.ts` then open http://localhost:8080
Hand in: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
Smoke test: open `/?autotest` — it fast-forwards two simulated minutes
and reports race progress in the page title.
Screenshot staging: `/?shot=grid|race|item|finish`.
