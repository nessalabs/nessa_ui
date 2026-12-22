# Chart series ramp

This document describes the categorical colour ramp the Nessa charts draw
from, why its slot order is load-bearing, and the one limit that governs how
many series a chart may show at once.

## Colour is a token, treatment is a component

Chart colour is a system decision, not a per-component one. Three charts each
inventing a palette is the failure mode the ramp exists to prevent, so the
hues live once, as tokens, in `packages/react/src/theme.css` (`:root` and
`.dark`) and are mirrored in the `nessa-base` registry item's
`cssVars.light` / `cssVars.dark`. `TOKEN-003` checks that the package and the
registry artifacts stay in step.

The ramp has **two steps per slot**:

| Token | Role |
| --- | --- |
| `--nessa-chart-series-N` | the pale **fill** step, for large filled areas |
| `--nessa-chart-series-N-strong` | the solid step, for lines and edges |

A component takes the step its mark calls for, and that is the whole of the
per-component decision:

- **PieChart** — a wedge is a large filled area, so `pieChartPalette` takes
  the fill step and the gap between wedges does the separating.
- **FlowChart** — a ribbon is a large translucent area, so `flowChartPalette`
  takes the fill step.
- **RadarChart** — an outline is a two-pixel line, so `radarChartPalette`
  takes the **strong** step and dilutes that same colour for its area wash.
- **ActivityRings** — the first three rings are not categories at all; they
  take the closing-ring trio's own tokens, and only the fourth ring onward
  reaches into this ramp, at its **strong** step. See the trio's section
  below.
- **ProportionBar** — a segment is a band a few pixels tall, which reads as a
  mark rather than a wash, so `proportionBarTones` takes the **strong** step;
  the pale fill is too close to the surface at that size to separate a segment
  from the track. Its two neutrals (`neutral`, `muted`) are foreground mixes
  for parts that are context rather than a category, not ramp slots.
- **Sparkline** — one series, so it names no slot: the line takes the current
  text colour, and a host that wants a ramp hue sets a text utility to a
  `-strong` step.
- **BarChart** — one series, so it names no slot: bars are a foreground mix,
  and the bar being read takes the full foreground ink.

Both steps are tokens, so each theme carries its own pair. **The ramp is pastel
in both themes**: soft, low-chroma tints, stepped in lightness, on the light
surface and on the dark one. The dark theme used to invert instead — deep,
near-surface fills — which read as a different palette rather than the same one
seen at night, so a chart changed identity with the theme toggle. The dark fills
now sit at L 0.63–0.78 against the 0.145 ground (5.7:1 to 10.1:1), and each
`-strong` step is its own fill's lighter, more chromatic sibling, because a
two-pixel line on a dark ground has to carry over its own wash.

Nothing in a component corrects a colour at the point of use — an earlier
revision mixed the line colour toward `--foreground` to rescue a too-pale
palette, and that workaround is exactly what per-theme steps remove.

One thing does follow the fill rather than the surface. Text written **on** a
fill — `PieChart`'s `labels="inside"` — takes `--nessa-chart-label-ink`, a
near-black that reads on every slot of a pastel ramp in either theme (5.2:1 on
the darkest fill, 15:1 on the palest). A dark theme's own near-white
`--foreground` would sit at 1.9:1 there. Labels written on the page, outside the
marks, stay on the surface's foreground as before.

`N` runs 1..8: blue, orange, aqua, sand, rose, moss, violet, sky.

## The direction axis is not part of the ramp

Not every chart colours by category. A price series carries a **direction** —
up or down against a reference — which is one semantic pair, not two slots
drawn from a list. Assigning it ramp slots would say the wrong thing twice:
that the two readings are unrelated categories, and that a different chart
using slots 1 and 2 means the same thing by them.

That pair has its own tokens:

| Token | Role |
| --- | --- |
| `--nessa-market-gain` | a price above its reference |
| `--nessa-market-loss` | a price below it |

`PriceChart` takes them through `priceChartToneVariants`, the same
export-the-mapping move `pieChartPalette` and `radarChartPalette` make, so a
panel showing the same reading beside the chart (`StockQuote`'s headline
change) matches it without naming a token twice.

The pair is a **single step**, not a fill/strong pair, because a direction is
read as foreground wherever it appears: a hairline stroke, a change line, a
candle body, the percentage on a selection summary. `PriceChart` dilutes that
one colour for its area wash the way `RadarChart` dilutes its strong step,
rather than carrying a second token for it.

Both are therefore held to text contrast on the `A11Y-001` matrix against
`--card`, `--background`, and `--popover` — every surface they are painted on
as text — rather than to the categorical separation gates, which govern
*telling slots apart* and have nothing to say about a two-value semantic pair.

Direction is never carried by colour alone: every change line `StockQuote`
renders — the session's and the extended-hours one — ships an arrow glyph and
an off-screen "Up"/"Down", and a host embedding a bare `PriceChart` owes the
same relief the ramp's contrast rule asks for.

A future chart with its own semantic axis (pass/fail, over/under budget)
should follow this shape — a named pair of tokens and an exported mapping —
rather than borrowing ramp slots.

The metric primitives borrow this pair for now. `Delta`, `Meter`, and
`StatusLabel` paint their `good` and `bad` tones in `--nessa-market-gain` and
`--nessa-market-loss`, because it is the only favourable/unfavourable pair the
matrix already holds to text contrast on every surface. That makes a retune of
the market pair a retune of those tones too — a theme that shows a rising price
in red also shows a `good` change in red. The borrowing ends when a status
colour role (good, bad, warning) exists in the token chain; those three
components then name it instead, and `warning`, which has no hue until then,
takes its own.

## The closing-ring trio is a named set, not three ramp slots

`ActivityRings` is the other case that does not colour by category. A set of
closing rings is read as one familiar object — energy, effort, uprightness —
and the reading survives being seen out of context: people know what the three
rings mean before they read a legend. Handing those three roles ramp slots
would say the wrong thing twice, exactly as it would for a direction: that the
three are unrelated categories, and that another chart using slots 1 to 3
means the same thing by them.

The trio has its own tokens, and unlike the direction pair it carries **two
steps per role**, because a ring is both drawn and named:

| Token | Role |
| --- | --- |
| `--nessa-activity-ring-N` | the **band**, a graphical mark |
| `--nessa-activity-ring-N-ink` | the **ink** a legend writes that ring's name in |

The split exists because the two are held to different floors. A band is a
graphical object, read against its own dim track, and lives at the 3:1 non-text
threshold; the same colour set as text misses the 4.5:1 one — a lime band on a
white card is unreadable as a value. Each ink is therefore the deepest
hue-true version of its own band that clears text contrast, so a legend row
still reads as the ring it names. `ActivityRingsCard` writes every reading in
the ink and never in the band colour, and a host overriding `color` on a ring
owes an `ink` alongside it.

The trio carries a third token, `--nessa-activity-ring-cap-shadow`, because a
ring that laps its track has a genuine ambiguity the ramp never has: 100% and
200% are both a closed circle. The completed lap is drawn at full strength —
it was completed, and dimming it makes a closed ring read as an open one — so
the leading cap's shadow is the only thing that separates the two.

Three hues is inside the all-pairs budget, so the trio is validated on **all
three pairs** rather than the adjacent list. The worst pair is energy against
effort under deutan, at CIEDE2000 16.8 on the light surface and 21.9 on the
dark, against the same floor of 15 the ramp is held to; the remaining pairs
run from 34 to 55. Ring position carries identity as well, and a legend row
names each ring in words, so colour is not the only channel.

`activityRingsPalette` covers three roles and then **continues into the
categorical ramp's solid step**. That is deliberate: past the third ring a set
has stopped being the canonical trio and is back to being a list of
categories, which is what the ramp is for. The ramp has no ink step of its own
— it is a fill/edge pair, both marks — so legend rows for those slots fall
back to the surface's foreground and take their identity from a swatch.

## Slot order is the safety mechanism

A slot is assigned by **input order** and always means the same entity. A
filter that drops a series, a sort that reorders it, or a value that
overtakes its neighbour mid-stream must never repaint the survivors —
otherwise a colour means "third largest right now" rather than naming a
thing. `PieChart` assigns from the input array for this reason, never from
the laid-out order the wedges end up in.

The **order of the hues themselves** is not cosmetic either. Colour-vision
deficiency collapses hue, so separation has to come from lightness: an
equal-lightness palette cannot be made safe by any means, which is why the
original pastel set failed (every hue sat near L 0.86, giving adjacent pairs
a deutan ΔE of 5.1 and a normal-vision ΔE of 9.1 against a floor of 15). The
current ramp varies lightness across slots, and the specific ordering is the
one that clears the separation gates in both themes.

Reordering the slots, or generating a ninth hue at runtime, breaks that
guarantee. A ninth series belongs in a rolled-up bucket (`groupThreshold` on
`PieChart`), in a second chart, or in small multiples.

## The adjacent-pair limit

The ramp is validated on the **adjacent** pairlist: slot 1 against 2, 2
against 3, and so on. That is the correct test for the charts here, because
adjacency is what a reader actually compares — neighbouring wedges around a
ring, neighbouring ribbons in a column, series listed in order.

It is **not** the whole story. A chart where any two marks can be compared
directly — a scatter, a bubble chart, a choropleth, small multiples, or a pie
where a reader compares two distant wedges — is governed by the *all-pairs*
list instead, and eight hues cannot clear the floors with all 28 pairs in
play. No ordering can: once every pair is on the list, the pairlist no longer
depends on order.

**Practical consequence.** Treat three slots as the all-pairs-safe budget.
Past that, on a chart form where distant marks get compared:

- fold the tail into a bucket (`groupThreshold`), or
- facet into small multiples, or
- carry identity with something other than colour as well — the direct labels
  both `PieChart` and `RadarChart` ship, a legend, or a texture.

## The contrast relief rule

Three light-mode slots sit below 3:1 contrast against the light surface. That
is a documented conditional, not a failure: it obliges **relief** — visible
direct labels or a table view — rather than a different colour.

Both charts satisfy it by default. `PieChart` labels every wedge above
`labelMinShare` with its name and share; `RadarChart` labels every axis, and
every series is a focusable button carrying its name and coverage in its
accessible name. A host that turns labels off (`labels="none"`, or
`labelWidth={0}`) takes on the obligation itself — a legend beside the chart
is the usual answer, and is what the gauge story does with its centre
readout.

## Changing the ramp

The values are generated and checked, not chosen by eye. To change them:

1. Edit both `packages/react/src/theme.css` and the `nessa-base` entry in
   `registry.json`; `pnpm validate` fails on `TOKEN-003` if they drift.
2. Run `pnpm check:chart-ramp`. It reads the shipped values out of
   `theme.css`, simulates deutan and protan vision, and prints the adjacent
   CIEDE2000 separations for both surfaces — light `oklch(1 0 0)` and dark
   `oklch(0.145 0 0)` — beside each slot's contrast against its own ground. It
   fails when a dark pair separates worse than the light ramp's pair at the
   same position, since the light ramp's ordering is the one the gates were
   cleared against. A contrast reading below 3:1 is the relief rule above, not
   a blocker.
3. Re-run `pnpm build:registry`, then `pnpm validate`.

Never reorder slots to make a validation run pass — re-step the lightness
instead. The order is the guarantee.
