# Flame analysis board: build history

> **Archived 2026-12-18.** Build diary (phases 0 to 3, review rounds, user feedback, and event formats 1.2 through 1.4) and initial conventions notes moved out of docs/flame-analysis-board-design.md. The living document is [flame-analysis-board-design.md](../flame-analysis-board-design.md) and the binding format rules are [CONVENTIONS.md](../../CONVENTIONS.md) section 13.

## 9. Phases

| Phase | Contents |
|---|---|
| 0 | Format 1.0, schemas and `fireplan.flame_analysis`; the converter and the first delivery prepared; the synthetic test |
| 1 | The board: event selector, camera tiles (Photo, Flame outline), 3-D site and hull, plots and quality strip, key numbers, step bar and drawer, playback with the slow speeds, EN and FR |
| 2 | Export video and PNG, after the encoder spike |
| 3 | Hull check, "as the hood sees it" (estimates through the hood's response time), the Heskestad height beside the hull's, cumulative heat released, smooth meshes in the close-up |

Each phase follows the visual-language checklist and ends with the browser checks on
the synthetic test and a desktop check on the first delivery.

**Phase 1 as built.** The layout is section 6's, with four plots rather than three
(heat release rate, volume, surface area, flame height: one quantity per axis reads
better than two axes on one plot). The board opens on the instant of the largest
one-second-mean flame, so the first view shows a flame; Home goes to the first
instant. Pictures open as close-ups when the folder has them. Only the cameras and the
fire are labelled in 3-D, and the flame close-up frames the flame's usual extent (the
10th to 90th percentile of each instant's box), so a brief fireball does not shrink
it. The browser regressions run on the synthetic test (`browser-tests/flame-analysis.*`
and two phases of `run.mjs`, one in French at 1280 x 720, plus two axe scans); the
first delivery was checked by eye in a browser tab, with every instant's 3-D flame
read in under two seconds from a local disk.

**Phase 2 as built.** The spike ran the same probe in WebView2 155 (the desktop app's
runtime), Chrome and Edge: each encodes 1920 x 1080 H.264 High profile, 30 frames in
about 250 ms, with byte-identical output, so the encoder is the engine's own software
one and needs nothing on the laptop. The export draws a fixed 16:9 composition on a
canvas (header with the time from the onset and the key moment just passed; the
cameras as the board shows them; the 3-D view rendered by a second renderer at the
output size from the board's camera; the plots redrawn on canvas), hands each frame to
`VideoEncoder`, and `core/mp4.ts` writes the MP4 with its index first. On the first
delivery a 9.5 s 1080p clip took about 20 s to make; the desktop app saves through a
native dialog (`/api/save-media`, the raw bytes rather than base64), a browser downloads.
The planned PNG-sequence fallback was not needed and is not built: an engine without
H.264 encoding says so.

**Phase 3 as built.** Two of the five items needed data the format did not carry, so
event format 1.1 adds two optional fields (CONVENTIONS section 13): `files.mesh`, a
smoothed surface of the 3-D flame per instant as a small binary PLY in the plan frame,
and `responseTime_s` on the measured heat release rate. A 1.0 event still opens, and
the board leaves out what it cannot show for it.

- **Hull check** (camera bar) draws the 3-D flame at the instant through each camera's
  calibrated projection over its picture, one square per cube, and says under each
  tile how much of the flame outline the projection covers. The percentage is
  measured separately from those enlarged display squares, in a mask over the
  outline's bounding box plus a two-pixel margin in full-resolution coordinates.
  Only boxes exceeding about one million pixels are scaled down. Each cube fills
  the axis-aligned rectangle enclosing its eight projected corners, using both
  focal lengths and each corner's own depth; a cube with a corner behind the camera
  is skipped. The outline uses even-odd fill on the same mask. Covered outline
  pixels divided by outline pixels gives the share; antialiased edge pixels carry
  fractional area. There is no enlargement or minimum cube size in this mask.
  Rectangles approximate true, generally hexagonal cube silhouettes and can
  overestimate coverage. The synthetic E1 still reads 100 % in each camera at its
  largest flame; a test camera in which a small cube spans a few pixels tells the two
  methods apart (about 35 % against the former 100 %). The browser regression checks
  both with the real canvas rasterizer. The overlay
  look is unchanged, and both board and export use the same coverage caption.
- **As the hood sees it** (plot bar, 1.1 with a response time) passes the estimates
  through the hood's first-order lag, stepped exactly between samples, and relabels
  them, so the timing of an estimate compares with the hood's rather than with the
  flame's. With Heat released selected, response is applied before integration and
  the response label remains. The hood's own line remains raw. (The key numbers were
  all raw at first; see the second review below for what an estimate's card compares.)
- **Heat released** switches the heat release rate plot between the rate (kW) and its
  running integral (MJ, zero at the first instant, missing before it). The same
  clipped trapezoids and interpolated boundaries as the key numbers make the final
  raw heat equal its key number. Missing intervals break the curve; accumulation
  resumes after them without adding unknown heat.
- **Heskestad height** adds L = 0.235 Q^0.4 - 1.02 D to the flame height plot, from
  the hood's record and the site plan's fire: D its effective diameter, and a
  convective hood rate divided by 1 minus the fire's radiative fraction to give the
  total Q the correlation is for. It is drawn as a predicted value (the planned-value
  colour and long dash), and a note under the plots says what it assumed and that it
  is a pool-fire correlation of the mean height, beside the 3-D flame's highest point.
  The 3-D view keeps no predicted flame: one comparison, on the plot, reads better.
- **Cubes | Surface** (3-D bar, 1.1 with meshes) draws the flame as its smoothed
  surface, coloured by height like the cubes. An instant's mesh is read when it is
  first shown and the last 40 are kept; playback shows the latest one read, and the
  export waits for each through one load path. Replacing the surface loader clears
  the shown surface and advances its generation; obsolete completions are disposed
  and cannot replace the current event's geometry. Failed entries leave the cache,
  hide the old surface and name the instant and file in the board's load status;
  export propagates that failure once. The synthetic
  generator makes its meshes from the hull itself (surface nets on a coarsened grid);
  the internal converter takes the pipeline's own meshes, which line up with its hull.

**After the review of 2026-11-09.** A heat total carries the share of the window
its samples cover: none is a dash, and less than 99.5 % is marked partial with the
covered share. Both peak and heat percentages require at least 99.5 % coverage on both series and the same
explicit basis. A different or unstated basis instead gets a short explanation on
the estimate's card. Mixed bases are named per legend label; delivered series notes
are tooltips on the labels and cards. Held camera pictures retain their drawn time
and edge flag, with a visible loading marker until the requested picture is drawn.
Changing picture mode invalidates pending pictures from the old mode. Full-size
pictures return focus to their opening tile. View and look buttons have independent
pressed states, and full workspace disposal also disconnects the plots.

The export panel makes the board inert and contains focus. During encoding
only Cancel is enabled, including Escape. A single operation owns the composition;
changing events, closing the board or changing language aborts it and awaits its
completion. Cancellation is checked after drawing, after flush and before returning
bytes, and an obsolete operation cannot start a save. PNG and video restore the
live scene to the board's current instant in their completion path. A missing
picture is explicitly labelled in its tile, and decoded export pictures remain
owned by the composer until the whole draw finishes. Quality bands retain the
board's text keys and tokens, and hull check retains each camera's coverage caption
with space reserved at 720p and 1080p. The header selects the greatest key-moment
time at or before the frame, inside the event and the existing 1.5 s label window,
irrespective of file order.

Output frame k has timestamp k/30 s. The count is
`round((to - from) / speed * 30) + 1`; its source time is
`from + k / 30 * speed`, with the last frame exactly at `to`. Instant lookup allows
1e-6 s floating-point error. Encoded chunks must arrive in presentation order;
reordered output fails with an explanation instead of being sorted into an invalid
MP4. The inclusive endpoint frame remains part of the video duration.

**After the second review of 2026-11-09.**

- **What an estimate's card compares.** A hood averages over its response time, so
  at a peak it reads lower than the flame; the raw peak of an estimate sampled ten
  times a second is expected to be higher and says little about the estimate. Where
  the folder gives the hood's response time, the card's percentages therefore
  compare the estimate as the hood would record it (the same first-order response
  as **As the hood sees it**) with the hood, and say so; the raw peak and heat stay
  the card's numbers, and the filtered values are in the tooltip. The two
  comparisons can differ in sign. On the synthetic E1 the raw peak is level with
  the hood (2 % above) and the like-for-like one half of it; the hood is still
  rising at the event's last instant there, so the heat percentage changes too
  (39 % above raw, 36 % below like for like). When an event's window holds the
  whole decay, the lag moves heat in time without changing its total, and the two
  heat percentages agree closely.
  A folder without a response time keeps the raw percentages, and the tooltip says
  a higher estimate at the peak is expected. The format has one time constant and
  no transport delay, so timing is compared only as far as the lag goes.
- **Video colour.** How the engine encodes a frame taken from the canvas depends on
  how it draws. Without a graphics processor (headless Chrome with a software GPU
  or with the GPU disabled, as the browser regressions and CI run) the frame is
  encoded as full-range BT.709, and the engine says so only beside the stream
  (`decoderConfig.colorSpace`), not in it. A player takes such a stream as limited
  range and shows it darker and harsher: the panel background went from 19, 28, 49
  to 3, 15, 36. With a graphics processor (WebView2 155 and Chrome on the
  development machine) the same call encodes limited range, and the video matched
  the PNG all along, so the desktop app on an ordinary machine was not affected; a
  machine or session without graphics acceleration was not tried. Frames are now
  converted to limited-range BT.709 before encoding (`core/yuv.ts`), the colour
  every player assumes for HD, so the result no longer depends on the engine's
  path, and the MP4 states the colour the encoder reports in a `colr` box. The
  browser regression plays the export and compares it with the PNG. In WebView2 the
  conversion adds about 8 ms an instant at 1920 x 1080.
- **Errors while reading.** One 3-D flame file that cannot be read stops the other
  readers, and nothing is written over the message that names it. An event that
  cannot be read leaves its folder open: the message, the event selector and the
  way to another folder stay.
- **Another folder.** **Open another analysis…** in the header, once a folder is
  open. The 3-D view takes the site plan and camera names of the folder it shows;
  before, it kept those of the first folder opened.
- **More cameras.** The pictures of the instant on screen are never evicted by the
  pictures read ahead, and the read-ahead shrinks with the number of cameras (eight
  instants up to five cameras, five instants at eight), so the cache of 48 pictures
  holds what is shown and what comes next. With six cameras or more the tiles used
  to fall a second behind and stay on a wrong instant.
- **Full-size picture.** A dialog over the board like the export panel: the board
  behind is inert, one picture at a time, closed with the board.
- **Plots.** Lines are clipped to the plot rectangle on screen as in the export, so
  a series longer than the event stops at the axis. A second measured line takes
  the measured family's next dash. The Heskestad note appears only with its line.
- **Hull check.** The coverage percentage is worked out once a picture has stayed
  on screen for a moment (longer than an instant at real time) and kept per camera
  and instant; the caption holds its place meanwhile. Playback therefore draws the
  overlay at every instant without measuring it, and the export, which is not in
  real time, asks the board for every frame's percentage.
- **Smaller.** The cards and plots follow the editor's unit system (metric or
  imperial) when the board is reopened; the 3-D view's render loop stops while the
  board is closed; the MP4 writer no longer holds a second copy of the samples.
- **Readers.** Both refuse a whole number too large for a float and an id, stem or
  date followed by a line break; the time base label's limit counts characters in
  both. The shared corpus has the eight cases.

**After a cross-review of those fixes** (a second reviewer, the same day).

- **History the response may use.** The first-order response holds its last input
  through a missing sample. Carried across a gap before the event (a series of the
  whole test, empty between two events), that started the event from an invented
  state: an estimate of zero throughout an event could read as a peak far above the
  hood, with full coverage. The response at an event is now worked out from the
  unbroken run of samples that reaches the event's first instant (`asHoodSees`), on
  the cards and on the plot alike; a series with a gap before the event starts
  again after it, as a series that begins at the event does.
- **One hood.** The cards took the response time of the first measured heat release
  rate, the plot that of the first one that had any. Both, and the Heskestad
  height, now refer to the event's first measured heat release rate (`hoodOf`).
- **Panels over the board.** The export panel and a full-size picture each made
  the board inert and restored what they had found, so closing them out of order
  left it inert. The board's state now follows the panels that hold it, and only
  one is open at a time: no picture opens behind the export panel, and opening the
  export closes a picture.
- **A held picture's coverage.** When the next picture failed to arrive, the
  caption of the picture still on the tile stayed on its placeholder. It is
  measured for the picture on the tile.
- **Regressions.** Each fix was broken on purpose (17 mutations) to see its test
  fail; the tests that passed with their fix removed were replaced.

Left as they are: overlays use one scale for both axes, which assumes a display copy
keeps the aspect ratio of what it copies (the format does not say so; the first
delivery does to 0.03 %); key-moment labels can sit on the peak of the curve they
name; a full event exported at ×0.25 and 1080p still needs a few hundred megabytes
of memory.

**After the users' first feedback (2026-11-13).** The fire safety engineers liked the
board and asked for six changes, all made here: five on the board, and heat flux
records with their gauges in the 3-D view, which needed event format 1.2.

- **Volume in m³** on the card and the plot, as the estimates' coefficients are per
  m³. A plot's readings keep one number of decimals, four significant digits at its
  largest value (`readoutDecimals`), so a reading of a few hundredths of a m³ does not
  change width as the cursor moves; the export's legends use the same.
- **The fire's label** hung over the base of the flame, which rises from the vent it
  was anchored 0.15 m above. On the board its anchor is the rim and the label hangs
  below it (`CSS2DObject.center`), and `labelsAt` says so to the export, which draws
  it below its point too. The editor keeps its own placement.
- **Draw as it plays**, a pressed toggle on the plot bar and on by default, as the
  users expect of a plot in a playback: each plot's clip ends at the cursor, for the
  lines and the quality bands, while the axes, grid and key moments keep the whole
  event, so nothing rescales as a peak arrives. Between two samples of a 1 Hz record
  the line is drawn up to the cursor, and a one-second mean is centred, so a reading
  can lead the cursor by half a second: a presentation of the record, not a claim
  about what was known at that time. The cards keep their whole-event numbers. The
  export clips its redrawn plots at the frame's time the same way.
- **Plots**, a pressed toggle in the header, hides the plots. The pictures and the
  3-D view then share the board side by side: `packTiles` tries every number of rows
  and keeps the one with the tallest pictures inside 55 % of the width, the picture
  column takes only the width its rows need (at least that of its buttons on one
  line), and the 3-D view the rest. With the four portrait close-ups of the first
  delivery at 1920 x 1080 the pictures go two by two at about 270 x 360 (224 x 298
  with the plots) and the 3-D view grows from about 984 x 362 to 1202 x 778. On a
  1280 x 720 screen one row gives larger pictures than two, and the packing takes it.
  The users' first idea, halves, gave the same pictures with bars beside them and a
  narrower 3-D view. Steps 5 and 6 bring the plots back to explain them; without
  plots, a step's text opens over the panel it is not about. **Export video** starts
  from the layout on screen, and its **Cameras and 3-D** composition is side by side
  with the same packing (it was a picture row above a 3-D strip); **PNG** saves the
  layout on screen. The board keeps both choices on this computer, as it does the
  interface language. The 3-D view now frames by the narrower of its two fields of
  view, so a panel taller than wide does not crop the site.
- **Laptop size.** Draw as it plays does not fit beside the plot bar's other toggles
  at 1280 x 720, so the bar takes a second row there and the plots list may scroll
  by that row; the team's screens are 1920 x 1080 or larger (2026-11-13), where
  everything fits.
- **Heat flux** (event format 1.2, CONVENTIONS section 13). A heat flux series may
  name the site plan's gauge that recorded it (`object`, a `heatFluxSensor`); the
  gauge's position, facing and type stay in the site plan, where the editor can
  place and edit them, and the records come as series like the hood's, prepared on
  the test's time base by the folder's converter (for a logger workbook: from the
  gauge's volts and its calibration, not from a workbook's processed columns, which
  can carry a wrong factor). The board does not read workbooks. It refuses an event
  whose series names a missing object or one that is not a gauge
  (`seriesObjectProblems`). Records are grouped by gauge, so two sensors on one
  mount are shown and hidden together. A gauge with records is labelled in the 3-D
  view with its name and reading; a click on the label or near the gauge plots its
  records, as does its toggle in the row under the plots, the keyboard's way and
  the way to a gauge outside the view. No gauge is plotted at first; plotting one
  while the plots are hidden shows them. The records share one plot on one scale,
  so gauges compare, measured solid then the measured family's next dashes. The
  export draws the plot and each gauge's reading at its frame. The synthetic test's
  E1 is now 1.2, with a near gauge (two records, inside the close-up) and a far one.
  Left for later: a point-source estimate beside the record (as Heskestad is beside
  the flame height), a card for the peak heat flux, and labels that avoid each
  other where gauges stand close in the whole-site view. Thermocouples could follow
  the same way, with `object` allowed on temperatures.
- **An application icon**, a fire on a test plan in the app's colours: one SVG
  master for the page and, through `tools/build_app_icon.py` (headless Chrome renders
  each size; PNG entries in the `.ico`), the exe, with a plainer master below 32 px.
  pywebview's window takes the exe's icon.

### IR camera and radiant power (event 1.3)

A radiometric camera sees the same event on its own exposure clock. It follows
the RGB cameras in the row and shares their outline, hull check and full-size
dialog. The site plan supplies its pose, intrinsics and camera identity. The tile
and scene use its event label when supplied. With **Close-up** selected, the IR tile
shows the region its hot-region outlines cover over the whole event, widened by an
eighth of the picture’s longer side so the source and the ground beside the flame stay
in view: one region per event, so the tile neither moves nor rescales while the event
plays (`thermalCloseup`). **Whole picture**, an IR camera without outlines, or a
region that would cover nearly the whole picture show the full field of view. An
upright IR picture would make a narrow tile, so in the board’s shared camera row it
may stand up to a quarter taller than the camera pictures where the row’s width limits
them, taking the height its longer caption leaves (`rowHeights`); the cameras share
the width that is left. Packed rows (plots hidden) keep one height, and the export’s
single row applies the same rule under its common caption band.

- The board decodes the delivered decikelvin array and colours valid pixels with
  the results scalar ramp over the delivered Celsius limits. Cooler pixels form
  a neutral grey image of the surroundings with a square-root stretch for cold detail. The bar labels the scale. Pointing
  at the picture reads a pixel in °C or identifies a missing or extrapolated
  reading. The caption gives the exposure time from onset and the hottest valid
  pixel, including any range qualification. The full-size view also shows the note.
- The picture expires at the earlier of the next exposure and its hold limit.
  During a shutter closure the board clears the picture, outline, coverage and
  readout together. Three decoded pictures per IR camera cover the current
  exposure and adjacent requests. The full-size view and export share these
  immutable pictures.
- The outline and edge flag follow the exposure. Its hull comes from the nearest
  RGB instant within half the median event interval. A singleton must coincide
  with the exposure. The existing projection and coverage mask use the plan
  camera’s full-resolution coordinates. The plots shade flagged IR exposures
  over their actual hold intervals.
- Delivered radiant power has a separate kW axis and the existing measured and
  estimated dash families. It shares the plot cursor, progressive reveal and key
  moments. A slower IR estimate of heat release uses the ordinary HRR cards and
  plot. An empty sample reduces its coverage and breaks the event 1.3 hood-response
  curve until the next recorded value.
- Camera compositions in PNG and video wait for the exposure, then draw its scale,
  caption and selected overlays. Video also updates when an IR exposure changes or
  expires between RGB instants. Compositions with plots include radiant power.
  The synthetic E1 contains a portrait MWIR view, a shutter closure and one hot
  region reaching its top edge. E2 still exercises event 1.0.

### Reference lines (event 1.4)

An event may include heat release rate series with `role: "reference"`: an
independent method treated as a reference beside the hood measurement, rather than an
instrument record or a flame estimate. It is valid only on `hrr` in event 1.4 (never
on heat flux, radiant power, volume, area or height, and never with `responseTime_s`),
and it is never taken for the hood, which remains the event's first `measured` heat
release rate.

- On the heat release rate plot and its legend, lines appear in the order measured,
  references, estimates. A reference uses the measured colour (`--plot-primary`) and
  measured stroke width, and continues the measured dash family after the plot's
  measured lines (so with one hood it takes the second measured pattern, `1.5 2.5`,
  and is never solid), on screen and in video and PNG export alike.
- **As the hood sees it** applies to references as well as estimates, with the same
  ", as the hood sees it" label suffix; **Heat released** integrates every line.
- Key numbers place one card per reference between the hood's heat released and the
  estimate cards, showing raw peak, raw heat and like-for-like or raw percentages
  against the hood, with reference-specific tooltips. The synthetic E1 is now 1.4
  with an illustrative convective reference (raw peak 199 kW and 0.398 MJ; as the
  hood sees it, −1 % peak and −5 % heat against the hood's 109 kW and 0.147 MJ); E2
  stays 1.0.

## 10. Conventions this will touch

- Shared sources it reuses: `ui/transport.ts` and `state/playhead.ts` (speeds),
  `ui/plot-svg.ts` and the `--plot-*` tokens, `core/plan.ts` modality colours,
  `scene/camera-model.ts` (calibrated projection, off-centre principal point),
  `scene/flame.ts`, `io/flame-sources.ts` (NPZ), `ui/i18n.ts`.
- New shared meanings, added at their source: an *estimated* series role beside
  measured and simulated (its dash family), the quality-strip shading, slower speeds.
- CONVENTIONS gains a section for format 1.0 when phase 0 lands (section 13), and
  event format 1.1 joins it in phase 3.
- A kept exception may be needed for the video composition's fixed layout.
