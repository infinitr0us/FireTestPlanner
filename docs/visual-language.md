# Visual language

Adopted scope, 2026-09-21: consistent device identity, interaction cues, playback
affordances and screen surfaces. Functional differences between planning and
simulation inspection remain deliberate. This replaces the earlier discussion
draft; its proposed camera restrictions and plot rewrite were not adopted. The
follow-up review aligns the gas-temperature display family with the input importer
while retaining the original simulation quantity.

## Developing a new feature

This agreement applies to new and changed UI from the start of implementation,
including new workspaces, scenes, dialogs, plots and exported figures. A feature
that uses the existing rules needs no separate visual-design instruction from the
user and no new design document.

Before implementing, identify the existing components and shared definitions for
the feature:

| Need | Shared source (paths relative to `web/src/`) |
|---|---|
| Screen surfaces, typography, selection, focus and status | `styles.css :root` and existing component styles |
| Canvas/WebGL interface colors and fonts | `ui/theme.ts`, reading the root CSS palette |
| Instrument/measurement colors | `core/visual.ts`, consumed by plan and results |
| Plan object colors and camera modalities | `core/plan.ts`: `TYPE_COLORS`, `MODALITY_COLORS`, `objectColor` |
| Results quantity families and symbols | `core/fds-devices.ts`, preserving the recorded quantity |
| Results scalar colour scale | `scene/fds-results.ts`: the shader's `ramp`, and `resultRampRgb` for anything drawn outside it (the PNG colour bar, radiometric camera tiles and their export); `.fds-results__ramp` shows the same five stops |
| Playback controls and shortcuts | `ui/transport.ts`; speeds from `state/playhead.ts` |
| HRR curve readout in inspector, drawing and import preview | `core/hrr.ts`: `curveSummary` |
| Making a curve in the inspector, and its sparkline | `ui/hrr-curve-editor.ts`, with `ui/hrr-curve-model.ts` |
| Fire clock marks, the cone's time and the Q readout | `state/fire-clock.ts` |
| As-built ghost opacity and connection opacity | `core/visual.ts`: `AS_BUILT_STYLE`, with `core/plan.ts` object identity colors |
| Plot series, grid and cursor | `--plot-*` tokens in `styles.css` |
| Viewport plot frame, collapse and view selector | `ui/plot-panel.ts` |
| Plot dashes, bead ramp, ticks and time axis | `ui/plot-svg.ts` |
| Flame outline over a camera picture | `--flame-outline` in `styles.css`, drawn by `drawOutline` in `ui/flame-analysis-cameras.ts` |
| Hull check over a camera picture, and its coverage | `--hull-check` in `styles.css`, drawn by `drawHull` and measured by `coverage` in `ui/flame-analysis-cameras.ts` |
| IR picture close-up and its height in the camera row | `thermalCloseup` in `ui/flame-analysis-thermal.ts`; `rowHeights` in `ui/flame-analysis-cameras.ts`, shared by the board and its export |
| Flame analysis line roles (measured, reference, estimated, reconstructed, predicted) | `colourOf` and `dashOf` in `ui/flame-analysis-plots.ts`, shared by the board and its video |
| Flame analysis board speeds | `ANALYSIS_SPEEDS` in `state/playhead.ts` |

Reuse those definitions rather than copying their current values into a new
component. When an existing definition cannot express a new meaning,
extend the appropriate shared source and update this reference in the same change.
Check all consumers if an existing token's meaning changes. A scientific scale
must retain its quantity, unit and legend; its colors do not become UI status
colors.

A task-specific difference is allowed when it helps the workflow. Add its scope,
reason and keep/fix decision to **Kept exceptions** in the same change. An exception
for one renderer or export path does not establish a new default for other views.

Before completing the feature, apply **Checklist for a new scene or panel** to
every affected surface. Run `npm test` and `npm run build` from `web/` for web code
changes; run `npm run test:browser` for changes to visual or interaction behavior
(it includes the build). Extend the existing browser fixture or add a focused
fixture when it does not cover the new path. Inspect the relevant normal,
selected/focused, disabled, error and narrow-layout states; check PNG or print
output when those paths change. Report which states were applicable and verified.

Extend identity parity tests when adding an instrument family or quantity mapping.
New presentation consumers that should use only shared colors belong in the
color-literal guard in `core/visual.test.ts`; its file list does not expand
automatically. Keep scientific ramps, print ink and documented scene-material
exceptions out of that guard. Use behavior tests for new keyboard or playback
rules. Documentation-only changes need a link and consistency check, not a fresh
application build.

Visual consistency is part of completing each feature. These checks reduce drift;
the current regression suite does not automatically validate a new feature's
layout or scientific meaning.

## Device identity

Default colors identify a class of instrument or measurement. They do not prove
that a simulated probe is the same physical device as a plan object, or that the
plan and simulation coordinates have been aligned.

| Meaning | Default color | Results symbol |
|---|---|---|
| Gas temperature / thermocouple | green `#10b981` | filled circle |
| Surface temperature | the same temperature green | hollow diamond |
| Heat-flux measurement | red `#ef4444` | filled square |
| Velocity / bi-directional probe | cyan `#06b6d4` | fixed horizontal bar for U, V, W and magnitude. The 3D plan draws a tube along the recorded axis or a sphere when the axis is unstated. |
| Gas sampling / species fraction | violet `#c084fc` | open ring |
| Load / mass measurement | amber `#f59e0b` | flat square platform; no FDS results counterpart |
| Other numerical probe | light neutral `#e2e8f0` | hollow circle with dark halo |

`core/visual.ts` owns the instrument defaults. The editor's `TYPE_COLORS`, 3D
builders, outliner, drawing and results overlay consume those defaults. Surface and
other-probe symbols are specific to results. Camera modality colors live in
`core/plan.ts` (`MODALITY_COLORS`), including the palette swatches. User-defined plan
object colors still override defaults through
`objectColor`; no matching override is inferred for an external simulation.

Result kinds remain in `core/fds-devices.ts`. `TEMPERATURE` and `THERMOCOUPLE` share
the green, filled-circle display family, matching the importer's default planning
proxy. The filter is named **Gas temperatures / thermocouples** and device details
retain the exact recorded quantity: a numerical gas temperature is not evidence of
a physical thermocouple. Surface quantities remain hollow diamonds in the same
temperature color. Unknown quantities stay visible as other probes, while the
planning importer may skip quantities with no supported instrument. Import overrides
and user colors do not change external results. `core/visual.test.ts` checks color
parity for every default imported quantity.

The new colors distinguish flow, composition and mass from the existing heat-flux
red and temperature green. Labels and the tube, ring and platform shapes provide
identity without depending on color. Explicit object colors still take precedence.
Velocity and fraction result families use the same colors, retaining exact recorded
quantity labels; a fraction without a supported species can remain a result even
when the planning importer cannot make a gas object from it.

Other probes use a lighter neutral than the context walls; the dark halo remains
necessary when a field is bright. Color and shape complement the quantity label.

Results retain screen-sized markers, exact source coordinates, visibility through
fields, coincident-count badges and the overlap chooser. Surface-temperature
sectors in a shared badge are dashed so the two green classes do not rely on color
alone. Individual shape, name and quantity remain available through the filters
and device details. Markers never acquire invented hardware dimensions.

## Screen palette and interaction

`styles.css :root` owns the screen palette. `ui/theme.ts` reads its computed values
from `document.documentElement` for canvas and WebGL consumers, even before a host
is attached. Results scenes, probe layers and dialogs keep a construction-time
snapshot; dialog histories and PNG captions reuse it. The editor also reads the
root palette when creating its selection box. There is currently one static theme;
changing themes at runtime would require refreshing existing snapshots.

| Token | Purpose |
|---|---|
| `--bg` | scene and page background |
| `--bg-panel`, `--bg-overlay` | panels and translucent floating panels |
| `--bg-raised`, `--bg-input`, `--bg-hover` | controls and hover surfaces |
| `--border` | panel and control boundaries |
| `--text`, `--text-dim`, `--text-faint` | primary, secondary and tertiary text |
| `--accent` | selection, focus, active controls, sliders and checkboxes |
| `--good`, `--warn`, `--bad` | success, caveat and error |
| `--bg-label`, `--font` | scene-label surface and typography |
| `--bg-backdrop` | modal backdrop |
| `--plot-primary`, `--plot-secondary`, `--plot-grid`, `--plot-cursor` | plot series, grid and time cursor |
| `--plot-planned`, `--plot-limit` | a plot's planned-value line and a gauge's full-scale range |
| `--plot-ramp-low`, `--plot-ramp-high` | ends of the ordinal ramp a rake's beads take by height |
| `--flame-outline` | the recorded flame outline drawn over camera pictures (a data colour) |
| `--hull-check` | the 3-D flame projected over camera pictures by the hull check (a data colour) |

Current screen values (the CSS definitions remain authoritative):

| Tokens | Values |
|---|---|
| bg, panel, raised, input, hover | `#0f172a`, `#131c31`, `#1c2740`, `#0b1220`, `#253352` |
| overlay, label, backdrop | `rgba(19,28,49,.97)`, `rgba(9,14,28,.82)`, `rgb(2 6 23 / 72%)` |
| border, text, dim, faint | `#263251`, `#e2e8f0`, `#94a3b8`, `#8190a6` |
| accent, good, warn, bad | `#38bdf8`, `#34d399`, `#fbbf24`, `#f87171` |
| plot primary, secondary, grid, cursor | `#65caff`, `#ffbe66`, `#405066`, `#cbd5e1` |
| plot planned, limit, ramp low, ramp high | `#e2e8f0`, `#7b8aa1`, `#7a68e0`, `#e6e0fd` |
| flame outline, hull check | `#a3e635`, `#e879f9` |

The accent is the editor's sky blue, `#38bdf8`. Results selection uses that color
for the ring, selected label border and direction arrow, with a dark ring halo to
remain visible over fields. Unselected labels use the device color. Canvas labels
follow the editor's 11 px pill style and remain composited into results PNGs.

Playback, viewport plots, linked-file panels, dialogs and results reuse these tokens.
A dialog's primary action (`btn--primary`) carries an accent border.
Warnings keep explanatory text; color is supplementary. Results failures have an
error status, loading messages use neutral text, invalid scale inputs receive an
error border and `aria-invalid`, and disabled controls share a subdued appearance.
Native controls and scrollbars use the dark color scheme.

The camera inspector and lens table report thermocouple visibility and pixel separation; the TC column keeps counts and pixels visible, with `lens-table__warn` using `--warn` for touching measurement spots.

A red device is a measurement class; red error text is a status. These meanings are
kept apart by placement, shape and explicit text. Data ramps and plot series are
also distinct from interaction colors.

The editor's left rail is laid out so that Checks is on screen at laptop size (a
1280 × 720 window): its sections share the height, each scrolling its own contents,
with floors for the Add tiles, five object rows and two check cards. Help that is
read once, and tools most plans never use, fold behind a native `<details>`
(`.palette__fold`): a section-style summary for a tool (**From FDS**), a hint-style
one for help (**Camera not listed?**). A fold stays open across repaints, and opens
by itself while it holds a draft or an error. A new rail section follows the same
rule rather than adding to the rail's natural height. Heat flux, thermocouple,
velocity, gas and load tiles share the Instruments disclosure. It starts open
(gauges and thermocouples are core tools) and keeps whatever state the user leaves it
in across repaints. Checks remains visible at 1280 x 720 with it open.

The FDS device export preview uses a native modal dialog with the existing
`modal__panel`, `field__input` and shared buttons. Its read-only text uses `--mono`;
the summary names exported quantities and omissions. Copy and Download report
success, cancellation or failure in a status line using the shared text/error
tokens. Focus starts in the text, Escape closes the dialog and restores the
toolbar focus, and the plan's playback and keyboard commands pause while it is
open. Desktop Download uses the native save bridge; browsers download the same
UTF-8 text. Browser regressions cover the preview separately from native dialogs.

The burner curve readout uses the existing note/readout styles and shared buttons.
The peak replaces the editable steady HRR field while a curve is present. Remove
curve keeps the peak as the steady rate (a zero peak becomes an unset steady rate)
and is undoable. The full point count, peak, first peak time and source also appear
in the drawing's equipment row. Source text wraps at narrow inspector widths.

The burner's **Curve** select names the ways to make a curve: Steady, t² growth,
Table and From test data, plus the source of a curve made elsewhere (**From FDS:
FIRE_RAMP**, **Imported: …**), which is kept as it is until replaced or removed.
Picking a way only opens its form, grouped by a left rule; the form's primary
button (`btn--primary`: Make t² curve, Use table, Use series) commits one undoable
edit. A named growth rate shows its α as static text; Custom α makes it a field.
Each form previews its result in the note voice as it is typed (time to peak, the
table's points and peak, the series' samples), keeping a number and its unit on one
line. An invalid t² field or table keeps its text, takes the error border and
`aria-invalid`, says why in `panel__error` text (by row for a table) and turns the
button off. Drafts survive repaints, Escape restores a field's text as elsewhere,
and focus returns to the same control after an apply even when the HRR field above
it becomes a readout. The readout sits beside a 96 × 34 px sparkline: the curve in
solid `--plot-planned` on a `--plot-grid` baseline, the first peak marked with a dot,
and its peak and time as the accessible name.
The **As built** inspector section uses the existing unit-aware fields, buttons
and hint text. Survey vectors use the full inspector width so XYZ and quaternion
values stay legible. Record copies the planned pose as one edit; position, aim,
rotation, date, note and Clear are undoable. World-axis offsets are named unless
the plan records a north bearing, when compass directions are meaningful.

Survey ghosts use `objectColor`, preserving camera modality, device identity and
explicit user colors. `AS_BUILT_STYLE` gives geometry 0.25 opacity and outlines
and the thin planned-to-measured connection 0.55 opacity. Camera ghosts contain
only the frustum outline. Ghosts are editor annotations: they are not pickable,
do not enter camera previews or planning checks, and follow object visibility.
**As built** in the toolbar view group shows or hides them, initially shown.
The next-test action lives beside Save as in the file group, and its completion
message names the previous test's data that was left behind.

## Accessibility

The browser accessibility phase injects the installed axe-core and runs WCAG 2.1
A/AA rules on the English and French Example, selected inspectors, test-data
sources and mapping, FDS import/export and results, curve editing and the drawing.
Every violation and incomplete check is retained in the JSON report. Serious and
critical violations fail the run. There are no rule or canvas exclusions. Axe does
not establish screen-reader, native dialog or WebView2 interoperability.

Tab follows the toolbar, palette, object rows, Checks and inspector controls.
Outliner Up/Down moves focus; Enter/Space selects and retains row focus. Checks
uses native buttons. FDS is an APG menu button: Enter/Space or Down opens at the
first item, Up at the last; Up/Down, Home/End move within it. Escape returns focus,
Tab continues outside and closes it, and clicking outside closes it. Menu keys do
not reach the playback clock. Dialogs use native modal focus containment, take
focus on open and return it on Escape or Close. Drawing and import scroll regions
are Tab stops. Playback shortcuts retain the rules below.

Use the shared focus outline and translated names, including visible label text.
Vector fields include both the row label and axis in their names. File completion
uses the persistent `#file-status` polite region; Checks keeps a persistent count
region. Test data keeps one message region through repaints and reading progress;
FDS export and results use their existing status lines. Do not make a frame readout
live. Native file errors retain the browser or desktop alert announcement.

In Windows contrast themes, selected and pressed controls have an inset outline
and underline; check severity retains distinct border styles and accessible text.
Borders and focus use system colors. Reduced motion disables CSS animation,
transitions and smooth scrolling, leaving user-started playback available.

The FDS menu groups the three simulation commands. Toolbar gaps and horizontal
padding are tighter so both languages fit two rows at 1280 x 720, without changing
font sizes or removing commands. The plan's title and file name take one line each in
at most 170 px, cut off with an ellipsis and whole in their tooltips, so a long title
cannot push the toolbar to a third row; the French **Flame analysis…** command is
**Flamme…** for the same reason (french-review.md). The drawing reserves a separate 66 px band for
its orientation mark; plan content has its own viewport below the band.

## Playback

`ui/transport.ts` supplies the shared five button glyphs, accessible names and
keyboard dispatch. Each workspace owns its clock, data loading and playback state.

- Order: first, previous, play/pause, next, last, scrubber, time, speed, Loop.
- Readout: `t = … s · frame …/…`. Results retain up to three decimals so nearby
  output timestamps remain distinguishable; the flame clock retains one decimal.
- Speeds use the existing `SPEEDS` values and the same `×10` notation (the flame
  analysis board's slower list is a kept exception).
- Space toggles, comma/period step, Home/End jump to the first/last frame.
- Editable controls retain their keys. Buttons, disclosure summaries, links and
  custom focus controls retain Space activation; comma/period and Home/End still
  step/jump from a focused transport button. Only the frame scrubber borrows Space
  and comma/period; its arrows and Home/End remain native slider actions.
- First/last glyphs request Unicode text presentation, and both bars use `--font`.
- Holding Space does not repeatedly toggle. Modified shortcuts are left alone.
- Results keys stay inside the results dialog. Opening it suspends the plan
  renderer, and closing it restores the plan's keyboard context.
- Results Loop defaults off, preserving stop-at-end behavior. Flame Loop retains
  its existing default. When looping, the last frame is held for the preceding
  sample interval before returning to the first.
- A single-frame result remains inspectable but cannot play.

The flame bar retains its cube count and height legend; results retain Fit, field
coverage and their own scientific scale. Sharing a small set of controls does not
require merging the two playback systems.

The **fire clock** shares the editor playback bar. Any reconstructed flame
object, even unlinked or unloaded, gives the bar the `aria-label` "Flame playback"
and a height legend. With a burner curve and no flame object, the bar is labelled
"Fire clock" and has no height legend. The scrubber follows the active clock.
With a curve and no loaded frames it is labelled "Fire clock time" and uses a
round step of about 1 % over the curves' span. The readout is
`Q = 168.8 kW at t = 60.0 s · flame 1.23 m`
(the total over burners, and the tallest flame, when there are several). When a
flame is loaded, the scrubber is labelled "Frame" and the flame readout gains the
same `Q = … · flame …` part. The predicted cone and plume take each burner's Q(t)
once the clock is played or moved; paused at the first mark, where a plan opens and
where Home returns, the clock is at rest and the cone shows the peak the checks and
the drawing use, and the readout says so (`Cone at peak, Q = 1000 kW · …`). The
readout's tooltip explains the rule. Keys, speeds, Loop and focus follow the rules
above.

## Plots, geometry and scientific color

Plot series use `--plot-primary` and `--plot-secondary`; the grid and dashed time
cursor have separate tokens. The reconstruction plots remain SVG and result
histories remain canvas. A renderer rewrite is not needed for shared styling.

The viewport's upper right holds one plot panel for the selected object
(`ui/plot-panel.ts`): a burner's reconstruction CSV and an instrument's test data
share its frame, header, Collapse/Expand and cursor slider, and a burner with both
shows a segmented Reconstruction / Test data selector rather than two panels. Scene
labels sit in their own stacking context below it and below the playback bar.

Instrument plots (test data, `ui/instrument-plot.ts`) encode the source by line
style first: measured solid, simulated dashed, a second source of the same role the
next pattern of its family (`seriesDash`). On a gauge or burner, measured is
`--plot-primary` and simulated `--plot-secondary`. On a rake, colour is the bead's
height rank on an ordinal one-hue ramp between `--plot-ramp-low` and
`--plot-ramp-high` (mixed in OKLab; lowest darkest; low end 3.9:1 on the overlay)
and the dash still names the source, so neither is read from hue alone. Planned
values are long dashes labelled Planned, neutral `--plot-planned` on one instrument
and the bead's colour on a rake (only the highest labelled); a gauge's range is a
dotted `--plot-limit` line labelled Range, or an off-scale label when drawing it
would flatten the data. Line labels, the axis title and the legend use text
tokens; colour sits in the line keys. The legend is a table that doubles as the
readout at the cursor, and no value is shown outside a series' own span. Missing
samples break the line and are counted in a note; nothing is interpolated.

When a burner's heat release rate has a curve, Planned is that same long-dash line
drawn as a path over time (`plannedSeries`), labelled over its highest point and
broken where no correlation applies; on a burner's own plot it is the burner's
curve. Its span joins the time axis, and its legend cell reads the prediction at
the cursor (`plannedValue` at t), '–' outside the curve's span. Without a curve it
stays the horizontal line. The cursor follows whichever clock runs, and the note
names it (flame playback or fire clock).

The Test data dialog is a native modal like the FDS export preview, with
`modal__panel`, `field__input`, the shared buttons and a status line in the shared
text, warning and error tokens. Its sheet preview marks the names, units and first
data rows and the time columns with text tags as well as a raised surface. Invalid
scale, offset, row and time inputs keep the typed text with an error border and
`aria-invalid`. Focus survives its repaints; Escape closes it and returns focus to
the toolbar, and playback and plan keys pause while it is open. Browser
regressions cover it separately from native dialogs.

**The flame analysis board** (`ui/flame-analysis*.ts`) is a full-window workspace
like the results: its own scene, clock and file session, the shared transport and
buttons, and the editor's builders for the site. Its plots follow the instrument
plots: measured solid in `--plot-primary`; a *reference* heat release rate (event 1.4)
takes `--plot-primary` at the measured stroke width, continues the measured dash
family after the plot's measured lines (never solid), sits between measured and
estimated lines, follows "As the hood sees it", and gets its own key-number card
between the hood and the estimates; an *estimated* series (a heat release rate
the analysis derived from the flame) takes the simulated family, `--plot-secondary`
dashed, because it is a model's output rather than a measurement; the 10 Hz samples
of a reconstructed quantity are a thin line under their one-second mean. Instants a
quality flag marks are shaded behind the lines (`--warn` for no 3-D flame although a
camera sees flame, `--text-dim` for flame at a picture's edge), each with a text key
under the plots. Key moments are dotted `--text-faint` lines labelled on the first
plot, to the right of the line or, where the label would run past the plot's edge, to
its left; overlapping labels take the next row. At laptop size (1280 x 720, four
cameras, four key moments, EN and FR) every plot stays on screen without scrolling but
for a second row of the plot bar, which its toggles need there, the heat flux
gauges' row under the plots and a reference line's legend row (event 1.4): a plot is as tall as
its legend and a minimum drawing area, and the playback bar keeps one row because the
board's readout and slider may narrow (the step row may wrap). The team's screens are
1920 x 1080 or larger, where the plot bar keeps one row.

**Draw as it plays** (a pressed toggle on the plot bar, on by default) ends each
plot's lines and quality bands at the cursor; the axes, grid, key moments and legend
readings keep the whole event, so nothing rescales or moves as the event plays, and
the export clips its plots at the frame's time the same way. A plot's readings keep
one number of decimals, four significant digits at its largest value, so the value
column does not change width under the cursor. **Plots** (a pressed toggle in the
header, beside the other board-wide commands) hides the plots: the camera panel and
the 3-D view then stand side by side, the pictures in rows of one height as large as
the board's height allows (`packTiles` in `ui/flame-analysis-cameras.ts`, shared with
the export's **Cameras and 3-D**), their column as wide as the rows need and the 3-D
view taking the rest. A step about a plot shows the plots again. Both choices are kept
for the computer, like the interface language.

**Heat flux** (event format 1.2): a heat flux gauge of the site plan that has records
is labelled in the 3-D view with its name and its reading at the playback time (the
last sample at or before it), in the editor's gauge glyph and identity red. A click on
its label, or within a few pixels of the gauge, plots its records; so does its toggle
in the row under the plots, which is the keyboard's way and the way to a gauge outside
the view (the labels are not in the tab order). A plotted gauge's label and toggle are
pressed, the label with the accent ring. The records share one plot in kW/m², on one
scale so the gauges compare: measured solid in `--plot-primary`, each further record
the measured family's next dash, labelled per record. No gauge is plotted at first;
plotting one while the plots are hidden shows them. The export draws each gauge's
reading at its frame's instant.
**Thermal pictures** use the results scalar ramp for apparent temperature, with
the delivered limits and a Celsius scale on the tile and in the export. Its close-up
is the event's hot region plus a margin (`thermalCloseup`), and in the shared camera row
an upright IR picture may stand up to a quarter taller than the camera pictures
(`rowHeights`), so a portrait picture is not drawn smaller than its neighbours. Below the
lower limit a neutral grey scale retains the cold scene. A missing pixel reveals
the tile background. The caption gives the actual exposure time and peak, and a
pointer reads the underlying pixel in either view. The thermal outline, projected
hull, coverage caption and edge flag follow the exposure across a hold. A shutter
gap has a text placeholder. Radiant power has its own kW axis with the board's
measured and estimated line styles.

The flame outline over a camera picture is `--flame-outline`, stroked with a
light even-odd fill, kept apart from the accent and every instrument colour. The hull
check draws the 3-D flame through the camera as `--hull-check` squares, a second data
colour beside the lime outline, and states its agreement in words under the tile ("3-D
flame covers 92 % of the outline"), so the overlay is never the only carrier.
Coverage has its own mask in full-resolution pixel coordinates over the outline's
bounding box plus a two-pixel margin. It scales down only above about one million
pixels. Each cube fills the axis-aligned rectangle enclosing its eight projected
corners, using both focal lengths and each corner's depth; a cube crossing the
camera plane is skipped. The outline is filled even-odd on the same mask, including
holes. Coverage divides covered outline pixels by all outline pixels, with
antialiased edge pixels weighted by their area. There is no marker enlargement or
minimum footprint, and picture cropping and display-copy size do not affect it.
The rectangle approximates the cube's true, generally hexagonal silhouette and
can overestimate it. The visible squares keep their existing enlargement for
legibility; they are not the quantitative mask. The percentage appears once the
clock has rested on an instant for a moment and is kept; while playing, the caption
keeps its place with an ellipsis for the number, so the tiles do not jump. It belongs
to the picture on the tile, also when a newer picture failed to arrive.

A tile's accessible picture label names the instant actually drawn, and its caption
names the camera. While a newer picture is decoding, the caption also gives the held
instant's time with a neutral **loading** marker, cleared on draw. The edge flag also belongs to
the drawn picture. Captions wrap so the loading marker stays visible at laptop
size. A full-size picture is a dialog over the board, like the export panel: the
rest of the board is inert, focus stays on it, only one is open at a time and never
together with the export panel, and it returns focus to the tile that opened it. Surface read
failures hide the surface and name the instant and file in the board's load status.
The pictures of the instant on screen are never evicted by the pictures read ahead
of the clock, and the more cameras an event has, the fewer instants are read ahead,
so one to eight cameras stay on the clock's instant.

A value
predicted by a correlation (the Heskestad height from the hood) is the plan's Planned
style, `--plot-planned` in the long dash, labelled with the correlation's name, and a
note under the plots says what it assumed. "As the hood sees it" changes the
estimates' values and labels, never their dash, and Heat released changes the first
plot's title and unit (kW to MJ); both are pressed toggles on the plot bar. Together
they apply the response first and then integrate, retaining the response label.
Heat curves start at zero at the event's first instant, use clipped trapezoids with
interpolated boundaries, and break across missing intervals before resuming the
known total. A line stops at the plot's edge when its series runs past the event's
instants (a hood record of the whole test), on screen as in the export. A second
measured line on one plot takes the measured family's next dash. Key numbers show
the raw peak and heat of each series; the hood is the event's first measured heat
release rate, for the cards, the response time and the Heskestad height alike. An
estimate's percentages against the hood are
like for like where the folder gives the hood's response time: the estimate as the
hood would record it, named **as the hood sees it** on the card, with the raw heat
beside the raw peak and the filtered values in the tooltip. A hood averages over its
response time, so the raw peak of an estimate sampled ten times a second says little
against it. Without a response time the percentages are the raw ones, and the
tooltip says a higher estimate at the peak is expected. Heat with no covered interval is
shown as **–**; below 99.5 % coverage it is marked **partial** with its covered
share. Percentages require both series to cover at least 99.5 % and to declare the
same basis. Otherwise cards explain the missing comparison. Mixed or unstated
bases appear on each heat-series legend label, and delivered notes are tooltips
on legend labels and cards.

Once a folder is open the header offers **Open another analysis…** beside **Back to
plan** (the results workspace's **Open another simulation…**); the 3-D view takes the
new folder's site and camera names. An event that cannot be read leaves its folder
open, with the message, the event selector and that command, and a file that cannot
be read keeps its name on screen: no progress message replaces an error.

The 3-D
flame's smoothed surface takes the cubes' height ramp on the sequence's fixed scale,
so switching **Cubes | Surface** changes only the shape. A step
button outlines the panel it explains with the accent. Escape closes the innermost
layer first (full-size picture, then step text, then the board), handled on the key
itself so Chromium's close-request rules cannot close the board early.

The export panel makes the rest of the board inert, takes and contains focus, and
returns it to Export on close. During encoding only Cancel remains enabled;
Escape cancels. Event changes, board closure and language changes abort and await
the running composition before replacing its resources. PNG and video restore
the live scene to the board's current instant on completion, cancellation or error.
The composition lays each plot's legend out once for the event, every entry as wide as
its widest reading, so neither legends nor curves move during a video; each plot is as
tall as its legend plus one drawing height shared by all, and a legend too long for its
plot says how many entries it leaves out. The composition reserves camera-caption rows and space below plots at both export
sizes: quality bands carry the board's text keys and tokens from `qualityKey` in
`ui/flame-analysis-plots.ts`, and hull check carries each camera's coverage caption
from `coverageCaption` in `ui/flame-analysis-cameras.ts`, even when the visible
outline is off. Unreadable pictures have visible **Picture missing** text and keep
their camera caption. A video has the colours of the board and of the PNG: its frames
are encoded as limited-range BT.709 (`core/yuv.ts`), what a player assumes for HD
video, and the file states its colour. Where the engine draws without a graphics
processor, a frame taken straight from the canvas is encoded full range with nothing
in the stream to say so, and plays darker; converting first makes every engine
give the same video.

The result scene keeps its unlit fields, translucent context geometry, free orbit
and existing camera fit. FDS coordinates can be negative and are not constrained
by the editor's planning floor. The editor keeps its hardware models, lighting,
gizmo and floor-aware orbit.

Scientific ramps are unchanged. Scalar fields show the range and unit of the
selected field; the user can rescale them explicitly. Encoded smoke/fire previews
and reconstructed height ramps retain their descriptive legends rather than
claiming a physical min/max scale they do not represent.

Results PNGs retain captions, probe labels and the current renderer pixel ratio
(capped at 2). Editor PNGs retain their existing 3× export path. Unifying export
resolution or adding editor DOM labels to PNGs would be separate work.

## Print and future changes

Print retains dark ink on paper, with its own text, rule and verdict colors.
Instrument defaults still come from the shared identity map.

The plan view's camera frustum projects the real image corners through the stored
quaternion, so a rolled camera's wedge narrows to its short sensor axis. Elevations
draw no frustum. The equipment detail tells the crew how to mount a rolled camera:
"on its side (roll 90°)" within half a degree of a quarter turn, "rolled 30°" for any
other roll of at least half a degree, and nothing for a level one.

The drawing uses heavy wall strokes in plan. Doors leave gaps; windows replace
the heavy span with two thin (0.8 px) parallel lines inside the recorded wall
thickness. Both use cumulative distance along the wall polyline. Elevations cut
opening outlines out of the wall fill, with 1 px outlines; angled and edge-on
openings retain their projected corners (no invented minimum width). An edge-on
opening is not dimensioned: the elevation its wall faces and the plan give its
width and sill, and an edge-on callout printed over the facing walls' own
dimensions. Widths are true lengths, not foreshortened
distances; a corner-crossing opening dimensions each part and states its total.
Window sill dimensions are above the wall base, including on raised walls.
Structural pitch/roll remain unsupported as described in CONVENTIONS section 5a.

Dimension and set-out decimal labels retain the unit's fixed precision; inspector
fields may trim. `ft-in` uses reduced sixteenths and its own foot/inch marks,
without a redundant suffix. The Set-out table follows Equipment, with one row per
physical object, world coordinates, and repeated column headings on print pages.
Rows stay together; wall vertices and rake beads stay in their object's row.
Camera standoffs are the same origin-based plan/slant distances as Coverage.
Gauge facing is the quaternion's dimensionless world unit normal; an absent
advisory aim target is shown as unstated. These are setup values, not exposure
predictions or reconstructed-flame positions.

The Drawing toolbar's schedule CSV uses the same fixed length formatting and
world coordinates as set-out, with one row per thermocouple bead. Facing words
come from `core/facing.ts` for both exports. The toolbar wraps on narrow screens
and the schedule action reuses its existing native button and focus styling.

**Set-out check** follows Set-out when surveys exist. It uses the same print ink,
fixed display-unit precision, repeated table headings and unbroken object rows.
The table compares object origins, gives signed height and facing-angle changes,
and includes survey dates and a sign-off line. Measured schedule columns transform
each rake bead through its surveyed pose.

For future changes, reuse existing identity and interface tokens, preserve the
meaning of data colors, and document a difference when it helps the task. Verify
real focus, selection, playback and export behavior when touching those paths.
Do not enforce arbitrary equality of all shapes, clocks, precision or renderers.
Token reuse alone is not an accessibility or scientific-validation claim.

## Kept exceptions

| Where | Difference | Reason | Decision |
|---|---|---|---|
| Interface language | French display numbers use a decimal comma and narrow no-break space; machine-readable exports and recorded strings retain their original form | Crew-facing text follows the selected language without changing engineering data or interchange formats | Keep; display helpers live in `ui/i18n.ts` and `ui/display-units.ts` |
| Results device classification | Surface and unknown probe classes; no user-color inference | Recorded quantities and planning hardware have different capabilities; original quantities remain visible | Keep; gas-temperature identity aligned |
| Results camera | FOV 45, near/far 0.01/10000, free orbit; editor FOV 50, 0.05/500, polar limit 0.495π | Simulation coordinates may be below the planning floor; preserve inspection and existing fit | Keep |
| Results geometry | Fill #8a9bac at 0.1 opacity, edges #8091a2 at 0.55, bounds #31475e | Subdued context behind scientific fields, rather than editor hardware materials | Keep |
| Results lighting | Unlit fields and context; editor has lit hardware and a floor | Lighting must not recolor a measured scalar | Keep |
| History renderers | Results canvas; reconstruction SVG | Different interaction/export paths already work | Keep |
| PNG export | Results use current pixel ratio capped at 2 with labels/caption; editor uses 3× without DOM labels | Preserve current export semantics; resolution parity is separate work | Keep |
| Scientific ramps | Slice, smoke/fire and reconstructed-height palettes retain their own meanings | A data scale is not an interaction accent | Keep |
| HRR curve cone | The predicted cone follows Q(t) only once the clock is played or moved; at rest, in checks, coverage and the drawing it is the peak | The 3D view opens on the worst case every verdict uses; the curve is scrubbed on demand | Keep |
| HRR curve sparkline | Solid `--plot-planned` line, not Planned's long dash | At 96 px a 10 4 dash breaks the curve into a few marks; the sparkline stands alone beside its readout, not among measured and simulated lines | Keep |
| New planning instrument glyphs | Tube 0.24 m, ring radius 0.06 m, unstated load platform 0.18 m square are symbolic; a recorded platform uses its actual dimensions | Visible, pickable hardware proxies; these display sizes never enter checks, stored fields or results coordinates | Keep; magnitude probes have no directional tube |
| Print | Paper background and dark ink; instrument defaults still shared | Screen surfaces are unsuitable for paper | Keep |
| As-built camera ghosts | Frustum outline only; other objects use translucent geometry | The survey overlay shows camera pose without duplicating hardware or obscuring the planned view | Keep |
| Length precision | Fixed decimals on dimensions and set-out coordinates; trimmed decimals in inspector fields | Adjacent construction labels need consistent precision; fields stay compact and editable | Keep; fractional ft-in uses the same reduced sixteenths everywhere |
| Rake plots | Bead lines take the ordinal `--plot-ramp-*` colours instead of `--plot-primary`/`--plot-secondary` | Colour encodes bead height; the measured/simulated distinction is carried by dash, as on every instrument plot | Keep |
| Gauge range on plots | Drawn only while within twice the plotted maximum; otherwise an off-scale label | A 50 kW/m² range on a 5 kW/m² reading would flatten the data the plot is for | Keep |
| Flame analysis speeds | ×0.25 to ×5 (`ANALYSIS_SPEEDS`), default ×1, Loop off, instead of `SPEEDS` | Camera pictures come ten a second over about a minute: ×10 and up skip most of them, slow motion shows the flicker | Keep; same transport, keys and `×` notation |
| Flame analysis 3-D labels | Only the cameras (by the folder's short names), the fire and the heat flux gauges that have records are labelled; the fire's label hangs below its rim rather than over the flame's base; a gauge's label carries its reading and toggles its plot; a label the view's edge would cut moves in until it is whole, for as long as its point or any of it is in view (`keepWhole`, also in the export), while the editor's labels stay on their objects | A label on every plate and pole of a real site hides the flame the view is for, and the flame rises from the rim the editor labels just above; the view is a small panel, and half a camera's name or reading is no use | Keep |
| Flame analysis plots | Drawn in screen pixels at their laid-out size and redrawn on resize, not a fixed `viewBox` scaled to fit | Each plot gets a share of the column whose shape changes with the window; a fixed aspect left the text a few pixels high | Keep |
| Flame analysis video and PNG | A fixed 16:9 composition (1920 x 1080 or 1280 x 720) drawn on canvas for slides, with larger type (30 px title, 14 to 18 px labels at 1080p), not a capture of the window; plots redrawn on canvas from the same data, tokens, dashes and bands | A slide needs one layout at one size whatever the window was, and text legible from the back of a room | Keep |
| Flame analysis hull coverage | Physical cube rectangles on a separate mask; the overlay retains enlarged squares | Visibility marks must remain legible without inflating the quantitative coverage. A rectangle can exceed the cube's true hexagonal silhouette | Keep |

The editor's scene materials and furniture remain in `scene/builders.ts` and
`scene/viewport.ts`; object defaults and camera modality colors are in
`core/plan.ts`. Screen typography is 13 px/1.45 using `--font`, transport controls
12 px/1.2, and scene-label text 11 px. Print layout and ink live in `export/` and
the print block in `styles.css`; the page is A4 portrait with 14 mm margins.

## Checklist for a new scene or panel

- Reuse instrument identity and modality maps; preserve explicit user colors.
- Keep quantity, unit, scale and original coordinates visible where relevant.
- Use root palette tokens for controls, labels, selection and status.
- Read canvas/WebGL theme values from the root, independently of host attachment.
- Give device classes shape or text cues in addition to color.
- Preserve native editing, disclosure, button and slider keyboard behavior.
- Run axe and keyboard/focus, live-region, contrast-theme and reduced-motion checks;
  verify both languages at laptop size and report native accessibility separately.
- Use the shared transport and `SPEEDS`; retain each clock's loading/cancellation rules.
- Verify selection, playback and export in a browser with actual input events.
- Keep scientific ramps and print ink separate from interface status colors.
- Record deliberate differences above and update executable regressions.
- Wrap visible prose, titles and accessible labels in `ui/i18n.ts` literal keys;
  add Canadian French entries in `ui/i18n-fr.ts`, using `plural()` for count forms.
- Preserve user text, names, FDS quantities, codes and unit symbols. Format display
  numbers with the shared helpers; keep machine-readable exports locale independent.
- Verify EN and FR at 1280 × 720, including word wrapping, focus, language repaint
  and print headings. Domain terminology awaiting review is in `french-review.md`.

## Regression checks and color-literal guard

`npm test` includes imported-device color parity across plan, builders and results,
transport key policy and a guard against private color literals. The list in
[`core/visual.test.ts`](../web/src/core/visual.test.ts) defines which files the
guard checks. It does not cover shader data colors, print ink or all legacy
geometry literals. New screen colors belong in `styles.css :root`, and new
instrument defaults in `core/visual.ts`.

See `web/browser-tests/README.md` for the repeatable DOM/WebGL and native-key checks,
and for the ad-hoc probes that inspect one state in headless Chromium or in WebView2
(the desktop engine, for rendering and colour on a real GPU).
Screenshots and run logs can stay local in the ignored `review/` directory; reusable
fixtures and runners belong under `web/browser-tests/` so checks can be rerun.
