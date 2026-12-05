# Ballistics

Point-mass model (`js/ballistics.js`): gravity, the standard **G1** drag curve (drag coefficient by Mach number), and a simple standard atmosphere (density falls off with height, speed of sound drops 4.1 m/s per km). Each round has one fitted number, its G1 ballistic coefficient. Shots are stepped at 1/200 s with a midpoint method and stop at the ground plane (y = 0).

In game, each round precomputes a drag table by speed (1 m/s steps), so a step costs one lookup. A 75 mm shot to 1 km is about 400 steps.

## Data and fits

| Round | Mass | Muzzle velocity | Fitted to | G1 BC | Cross-check |
|---|---|---|---|---|---|
| APC M61 | 6.79 kg | 619 m/s | 2,050 → 1,780 ft/s at ~850 yd (1944 Ordnance Board report) | 2.38 | max range 12,700 yd vs 14,000 on the data sheet (about 9% short) |
| HE M48, supercharge | 6.67 kg | 604 m/s | max range 14,000 yd (M3 gun data sheet) | 2.98 | normal charge (463 m/s) gives 11,450 yd vs 11,400 on the data sheet |

Muzzle velocities and weights: theshermantank.com M3 gun data sheet and Wikipedia (75 mm gun M2–M6). No original firing tables were found online, so these are fits, not copies. The direct-fire band (out to ~2 km) is what matters in game, and the AP fit comes from a direct-fire data point.

Rerun `node tools/fit-ballistics.mjs` to refit and print the tables.

## Range table (flat ground, shot returns to muzzle height)

```

APC M61, 619 m/s, bc 2.382
range m | elev mils | flight s | impact m/s
    100 |       1.3 |     0.16 |        608
    200 |       2.7 |     0.33 |        597
    300 |       4.1 |     0.50 |        587
    400 |       5.5 |     0.67 |        576
    500 |       6.9 |     0.85 |        566
    600 |       8.4 |     1.02 |        555
    800 |      11.5 |     1.39 |        535
   1000 |      14.8 |     1.77 |        515
   1200 |      18.2 |     2.17 |        496
   1500 |      23.7 |     2.79 |        469
   2000 |      33.8 |     3.91 |        427
   2500 |      45.5 |     5.14 |        390
   3000 |      58.8 |     6.48 |        359

HE M48, 604 m/s, bc 2.979
range m | elev mils | flight s | impact m/s
    100 |       1.4 |     0.17 |        595
    200 |       2.8 |     0.34 |        587
    300 |       4.2 |     0.51 |        578
    400 |       5.7 |     0.68 |        570
    500 |       7.2 |     0.86 |        562
    600 |       8.7 |     1.04 |        553
    800 |      11.9 |     1.40 |        537
   1000 |      15.1 |     1.78 |        521
   1200 |      18.5 |     2.17 |        506
   1500 |      23.9 |     2.78 |        483
   2000 |      33.7 |     3.85 |        448
   2500 |      44.5 |     5.02 |        416
   3000 |      56.6 |     6.27 |        388
```
