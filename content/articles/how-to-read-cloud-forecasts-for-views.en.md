---
title: Will the view be clear? How to read a cloud forecast for mountains, skylines and the aurora
desc: A sunny weather icon doesn't mean you'll see Mt Fuji. How low, mid and high cloud affect different kinds of views, why mornings matter, and exactly how ViewMundo's Visibility score is calculated, with its limits.
date: 2027-01-01
---
A common travel disappointment goes like this. The weather app shows a sun icon for Kawaguchiko, you take the early train from Tokyo, and when you arrive Mt Fuji is a grey wall of cloud. The forecast wasn't exactly wrong. It just answered a different question: "will it rain here?" rather than "will I be able to see that summit 20 kilometres away?"

Those are separate questions, and the second one can be answered surprisingly well if you look at the right numbers. When we built the Visibility score on ViewMundo, we had to decide which numbers matter for which kind of view. This article explains that reasoning, so you can read a cloud forecast yourself, and shows exactly how our score works and where it falls short.

## Not all cloud is the same

Weather models divide the cloud cover above a place into three layers. The heights below are the usual convention used by meteorologists, and the ones in the MET Norway forecast data we use:

| Layer | Roughly | Typical clouds | What it does to a view |
|---|---|---|---|
| Low | ground to about 2,000 m | stratus, stratocumulus, fog | Hides tall buildings, mountain flanks and anything near the horizon |
| Mid | about 2,000–6,000 m | altostratus, altocumulus | Hides high summits; turns the sky flat and grey |
| High | above about 6,000 m | cirrus, cirrostratus | Thin and icy; you can usually see through it |

Each layer is given as a percentage of the sky covered. A forecast of "70% cloud" in a weather app is usually the total, which mixes all three together. That single number is what fools people. A sky that is 90% covered by thin cirrus can be bright and give a perfectly good view of Mt Fuji, while 40% low cloud sitting on the right side of the mountain can hide it completely.

**Fog** is reported separately as its own fraction. For practical purposes it is cloud at ground level, and it ruins every type of view.

## Why the height of the thing you want to see matters

The key question is: **which layer is your view sitting in?**

- **Mt Fuji is 3,776 m tall.** Its summit sits in the mid-cloud layer, and its lower slopes in the low layer. Both matter. High cloud barely does.
- **Taipei 101 is 508 m tall.** Only low cloud reaches it. On a grey winter day with a low cloud base, the top of the tower simply vanishes while the lower floors stay visible. Mid cloud makes the photo dull but doesn't hide the building.
- **A city skyline at night**, like Victoria Harbour from The Peak, mostly cares about low cloud, fog and rain on the lens or in the air.
- **The aurora** happens about 100 km up, far above all weather. Any cloud between you and the sky blocks it, so for the aurora the *total* cloud is the right number, and the darkness of the sky matters as much as the weather.

This is why a single "sunny/cloudy" icon can't serve all three. The same forecast hour can be poor for Mt Fuji, fine for a skyline and irrelevant for the aurora because it's daytime.

## Time of day is half the answer

For mountains, there is a strong daily rhythm. Overnight the air cools, and on clear calm nights mountains often stand completely free of cloud at dawn. As the sun heats the slopes, moist air rises along them and condenses, so cumulus cloud builds around the peak from late morning. By early afternoon a mountain that was crystal clear at 7:00 may be wrapped in cloud, even though the sky over the town below stays blue.

This is why the long-standing advice for Mt Fuji is to go early, and why winter (cold, dry air from the continent) is its best season. The same pattern applies to many mountain views: Table Mountain's "tablecloth", the peaks around Banff, the fjord walls at Geiranger.

For skylines the rhythm is weaker, but morning low cloud and fog are common in coastal cities. San Francisco is the classic case. Summer fog often covers the Golden Gate Bridge in the morning and evening and pulls back in the middle of the day.

## How ViewMundo's Visibility score works

We take the hourly forecast for the next 48 hours from MET Norway (the Norwegian Meteorological Institute) for each landmark's coordinates, and turn the cloud layers into a score from 0 to 100. The formula depends on the type of view.

**Mountains** (Mt Fuji, Popocatépetl and the Geirangerfjord walls):

`score = (1 − low) × (1 − 0.85 × mid) × (1 − 0.15 × high) × (1 − fog)`, reduced by a further 15% when relative humidity is 95% or more (haze). Night hours, when the sun is more than 3° below the horizon, are shown as dark rather than scored.

**Skylines, bridges and city views** (Taipei 101, Victoria Harbour, the Golden Gate, Willis Tower, and city views from Mt Moiwa, Grouse Mountain and Lion's Head):

`score = (1 − 0.9 × low) × (1 − 0.25 × mid) × (1 − fog)`, reduced by 30% in an hour with 1 mm of rain or more.

**Aurora** (Reykjavík):

`score = (1 − total cloud) × activity factor`, scored only when the sun is at least 12° below the horizon, the point at which the sky is dark enough. The activity factor comes from NOAA's three-hourly Kp forecast of geomagnetic activity:

| Kp | Factor |
|---|---|
| 4 or more | 1.0 |
| 3 | 0.85 |
| 2 | 0.6 |
| 1 | 0.35 |
| 0 | 0.15 |

At Reykjavík's latitude, about 64°N, the auroral oval is often close overhead even at modest activity, so a clear dark sky at Kp 2–3 already gives a fair chance. That's why the factor doesn't drop to zero at low Kp. For more on Kp, see [how to read the aurora Kp forecast](article:how-to-read-aurora-kp-forecast).

We label the result **Good** at 65 or more, **Fair** from 35 to 64 and **Poor** below 35.

### A worked example

Suppose the 7:00 forecast for Mt Fuji says 20% low cloud, 40% mid cloud, 80% high cloud, no fog, humidity 70%.

- Low: 1 − 0.20 = 0.80
- Mid: 1 − 0.85 × 0.40 = 0.66
- High: 1 − 0.15 × 0.80 = 0.88
- Score: 0.80 × 0.66 × 0.88 ≈ 0.46, so **46, Fair**

Notice that the 80% high cloud, which would push a total-cloud figure up and probably earn a "mostly cloudy" icon, only costs about 12%. The 40% mid cloud costs a third. That matches what you see in practice: a milky sky with Fuji clearly outlined is common in winter, while a mid-level grey layer at the summit's height usually means you won't see the top.

## Where the score falls short

We'd rather you know the limits than trust a number blindly.

1. **A forecast grid is coarse.** The model describes an area several kilometres across, not the exact patch of sky between your viewpoint and the summit. Cloud clinging to one side of a mountain can be smaller than a grid cell.
2. **Being above the cloud isn't handled.** If you're on a high viewpoint looking over a sea of cloud, low cloud below you doesn't block anything, but the formula still counts it. In those situations the score is pessimistic.
3. **Air pollution isn't in the data.** Haze from pollution or dust, which can matter in Hong Kong or Mexico City, isn't part of the cloud forecast. High humidity is the only haze signal we use.
4. **Forecasts get worse with time.** The next 12–24 hours are usually much more reliable than hours 36–48. Use the far end of the bar for planning, and the near end for decisions.

## The best method: forecast plus camera

The score is designed to be checked against reality. Every landmark on the [Visibility page](guide:visibility) is linked to live cams, often from several directions, so you can compare the forecast with what's actually in front of the lens.

For Mt Fuji, it's worth opening more than one view, because cloud often sits on one side:

- [Mt Fuji from Kawaguchiko](app:#japan/fuji/0), the classic northern view across the lake
- [Mt Fuji from Fuji City, Shizuoka](app:#japan/fuji/2), the southern side
- [Jukkoku Pass, Hakone](app:#japan/hakone/1), from the east
- [Enoshima and Mt Fuji from Hayama](app:#japan/shonan/0), about 80 km away over the sea, where any haze shows clearly

For Taipei, compare [Taipei 101 from Elephant Mountain](app:#taiwan/taipei/0) with [the view from Bishanyan](app:#taiwan/taipei/4). For San Francisco, the [Golden Gate and city view](app:#usa/san-francisco/1) shows fog coming and going.

Our own routine, and the one we'd suggest:

1. **The evening before**, look at the 48-hour bar for your landmark and find the run of Good hours. Mornings usually win for mountains.
2. **At dawn**, open two cams from different sides. If the summit is out and the score is Good for the next few hours, go.
3. **If the score is Fair**, look at which layer is causing it. High cloud with low mid cloud: probably fine. Mid cloud around the summit's height: probably not.
4. **If it's Poor all day**, use the day for something else and check again tomorrow. The [complete guide to when Mt Fuji is visible](article:when-to-see-mt-fuji) covers the seasonal odds.

A good forecast tells you when to look. A live camera tells you whether it was right. Used together, they save a lot of early trains to grey walls.

For all of the landmarks we score, see the [Visibility page](guide:visibility).
