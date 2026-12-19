# Flame analysis board: design

Status: **complete through event format 1.4.0** (released in v0.10.0). The normative
format specification is [CONVENTIONS.md](../CONVENTIONS.md) section 13. The
phase-by-phase build diary, review rounds and user feedback that shaped this design are
archived in [docs/history/flame-analysis-board-history.md](history/flame-analysis-board-history.md).

A read-only workspace that walks a fire safety engineer through one processed fire
event recorded by calibrated cameras (1 to 8 in total: ordinary cameras, typically 2
to 4, and since event format 1.3 up to 4 radiometric IR cameras from the same list):
the synchronised camera frames
and temperature pictures, the flame outline in each view, the 3-D flame rebuilt inside
the test site, the flame volume, surface area and height over time, heat flux gauges
(event 1.2), radiant power (event 1.3), and heat release rate estimates and reference
lines (event 1.4) beside the hood measurement. Heat release rate estimates come from
linear regression with parameters fitted on earlier fire tests (mostly pool fires over
a range of heat release rates), and the hood reference is the convective heat release
rate. The engineer needs no background in image processing or in the pipeline that
produced the data.

## 1. Decisions

| Question | Answer |
|---|---|
| Live or after the test? | After the test: a review of a processed event, from files delivered by the analysis pipeline |
| How is it opened? | Mainly the desktop exe, reading the data from disk. A browser tab with a folder picker works too (it is how the browser regressions run) |
| Slides? | **Export video…** writes an H.264 MP4 via WebCodecs (starting from the layout on screen, 1920 × 1080 or 1280 × 720, 30 frames per second, real time, ×0.5 or ×0.25); **PNG** saves the current instant |
| HRR estimates | Delivered as series; the board plots them and never computes them. How they are made is the team's own work: the board says only what the analysis folder says about them |
| Hood | The reference is the hood's **convective** heat release rate (the event's first `measured` heat release rate series); independent `reference` heat release rate series sit beside it in event 1.4 |
| Basis for comparison | A delivery must state the basis (`convective` or `total`) of each heat release rate to be compared with the hood in percent. The board does not infer or convert an unstated basis; it names mixed bases and explains why no percentage is shown |
| Cameras and events | 1 to 8 cameras in total. Each event shows at least one ordinary camera (2 to 4 in practice) and, from event 1.3, up to 4 others from the same list as radiometric IR cameras. A selector switches between the events of a test |
| Data preparation | Outside this repository: an internal tool turns a delivery into an analysis folder (section 4), which the board opens as it is. The format is the only interface between them |
| Publication | Code and synthetic data on `main` (public). Deliveries and the explanatory text stay out of it; development copies sit in the ignored `local/` |
| Test data | The synthetic test in `fixtures/flame-analysis/` (two events: `E1` at event 1.4.0 and `E2` at 1.0.0) and the shared validation corpus in `fixtures/flame-analysis-validation/`. Internal deliveries stay in `local/` |

## 2. Where it lives

A **workspace in the same app**, like the FDS results viewer: opened from the toolbar
(**Flame analysis…**), it fills the window, owns its scene, clock and file session,
switches folders with **Open another analysis…**, and returns to the plan on **Back to
plan**. It never changes, dirties or saves the plan that is open in the editor.

Why not a separate tool: the board's 3-D view is the planner's site scene (objects,
calibrated cameras and their frustums, the camera projection, the voxel flame
renderer), and its playback, plots, units, French and accessibility rules already
exist here. A second codebase would copy them and drift. Why not inside the editor:
the palette, inspector and checks are for planning, and this audience needs a fixed
layout with nothing to edit.

## 3. What is public and what is not

The repository is public, and the analysis pipeline's methods stay within the team
until the team decides otherwise. So the board is a viewer of a documented format and
knows nothing about how the data were made:

| Public (this repository) | Internal (never committed) |
|---|---|
| The board, the format (section 5 and CONVENTIONS section 13), its schemas and readers | Deliveries: frames, masks, hulls, series, workbooks (development copies in the ignored `local/`) |
| A synthetic test (section 8) with its own illustrative text | The tool that turns the pipeline's own output into analysis folders, kept outside this repository |
| One-line generic step titles, used when a folder has no text | The explanatory text and method descriptions, held in each test's `analysis.json` |

Anything an engineer reads about the method on the board comes from the analysis
folder, so it travels with the data to the people the data are shared with and nowhere
else. The board needs no coefficient, threshold or recipe of the pipeline.

## 4. The analysis folder

```
<test>/
  analysis.json        test manifest: title, site plan, cameras, time base, step texts, events
  site.ftp.json        the site as a FireTestPlanner plan: geometry, gauges and calibrated cameras
  test-data/           whole-test records (the hood and other sensors), for reference
  <event>/             one folder per event, as delivered, plus:
    event.json         event manifest
    board/             derived from the delivery by the preparation tool
      frames/<cam>/    display copies of the frames, 960 px on the long side
      closeup/<cam>/   the region around the flame, cut from the full-resolution frames
      outlines/<cam>.json   the flame masks as outlines, every instant
      hull/            the 3-D flame per instant in the tool's voxel format, plan frame
      mesh/            its smoothed surface per instant (event format 1.1+), plan frame
      thermal/         radiometric temperature NPZ frames and outlines (event format 1.3+)
      series/          series in the format's CSV shape (hood, estimates, reference, metrics, heat flux, radiant power)
```

A delivery keeps its own layout: `event.json` names the files the board reads, wherever
they are. Large leftovers the board does not need (overlay pictures, clips, renders)
can be deleted once the board shows the same thing.

## 5. Format overview

[CONVENTIONS.md](../CONVENTIONS.md) section 13 is the normative owner of the folder
format, JSON Schemas (`schema/flame-analysis-1.0.0.schema.json`,
`schema/flame-event-1.0.0.schema.json` through `1.4.0`, and
`schema/flame-outlines-1.0.0.schema.json`), path security rules, CSV grammar, PLY
header rules, NPZ thermal array layout and cross-engine validation rules. Both
`fireplan.flame_analysis` and the TypeScript board reader are held to the shared
validation corpus in `fixtures/flame-analysis-validation/`.

An analysis folder contains one `analysis.json` (`fireplan-flame-analysis` 1.0.0)
naming the site plan, cameras, test time base, optional localised step texts and
events, and one `event.json` per event declaring the lowest event version its contents
need. Text shown to people is a *localised text*: a string, or `{"en": "...", "fr":
"..."}` with English required. The fields of version 1.0.0, as a guide for whoever
prepares a folder (the schemas are normative):

**`analysis.json`** (`"format": "fireplan-flame-analysis"`, `"version": "1.0.0"`)

| Field | Content |
|---|---|
| `title`, `date` | The test; the date is optional (`YYYY-MM-DD`) |
| `sitePlan` | The site plan file |
| `timeBase` | `label` (for example `t_clock`) and an optional `description`: the clock every file of the test uses |
| `cameras` | 1 to 8 of `{id, planCameraId, label?}`: an id used in file names, the camera object in the site plan, a display name (the plan's name when absent) |
| `steps` | Optional. Per step id (`cameras`, `frames`, `segmentation`, `reconstruction`, `size`, `hrr`, `limitations`): `{title?, text, watchFor?}`, all localised |
| `events` | 1 or more of `{id, label, path}`: the event's manifest |

**`event.json`** (`"format": "fireplan-flame-event"`, `"version": "1.0.0"`)

| Field | Content |
|---|---|
| `id`, `label` | As listed in `analysis.json` |
| `onset_s` | The onset on the time base. The board shows time from the onset first, negative before it |
| `cameras` | The event's camera ids, in display order (2 to 4 in practice) |
| `instants` | `{t_s: [...], stem: [...]}`: the instants with pictures and a hull, finite and strictly increasing, and a unique file stem for each |
| `files` | Path templates with `{cam}` and `{stem}`: `display` (required), `frame` (full resolution, optional), `closeup` (optional), `outlines` (per camera), `hull` (per instant) |
| `images` | Per camera `{size_px, display_px, closeup?}`: the full-resolution size, which must equal the plan camera's resolution for the hull to be drawn over the picture; the display size; and an optional close-up, a fixed rectangle of the full-resolution picture around the flame over the whole event, with the size of its copies. In a wide view the flame can be a few dozen pixels of a display copy, so the close-up is cut from the full-resolution frames |
| `hull` | `{voxelSize_m, frame: "plan"}` |
| `series` | `{id, label, role, quantity, unit, file, time, value, basis?, note?}`. `role`: `measured`, `reconstructed` or `estimated`. `quantity` and `unit`: `hrr` kW, `volume` m3, `area` m2, `height` m. `basis` (heat release rate only): `convective` or `total` |
| `quality` | Optional instant indices: `noHull` (a flame is seen but the hull is empty) and `outsideFrame` per camera (the flame reaches the picture's edge) |
| `keyMoments` | Optional `{t_s, label}` |
| `notes` | Optional localised text per step id, for this event only |

Each event version and what it adds:

| Event version | Additions |
|---|---|
| `1.0.0` | Ordinary camera list (1 to 8), instants (`t_s`, `stem`), display/frame/closeup picture templates, per-camera outlines (`fireplan-flame-outlines` 1.0.0), voxel hulls (`hull/` in plan frame, same NPZ layout as [flame playback](flame-playback.md)), `hrr` / `volume` / `area` / `height` CSV series (`measured`, `reconstructed`, `estimated`), `quality` flags (`noHull`, `outsideFrame`), `keyMoments` and event `notes`. |
| `1.1.0` | Optional smoothed surface meshes (`files.mesh`, binary little-endian PLY in plan frame) and optional `responseTime_s` on measured `hrr` series. |
| `1.2.0` | `heatFlux` series in kW/m² (`measured` or `estimated`) and optional `series[].object` linking a heat flux series to a `heatFluxSensor` in `sitePlan`. |
| `1.3.0` | Independently timed radiometric `thermal` cameras (1 to 4, decikelvin uint16 NPZ arrays, `display` limits, optional `range_C`, shutter `hold_s`, optional `outlines` and `outsideFrame`) and `radiantPower` series in kW (`measured` or `estimated`). |
| `1.4.0` | `reference` series role for `hrr` only, displayed beside the hood measurement without being counted as an estimate or taken for the hood. |

A folder that fails validation says what failed, and nothing is half shown.

## 6. The board

Target 1920 × 1080; stays usable at 1280 × 720 (see Known limits).

```
┌ ‹ Back to plan  Test title  [Open another analysis…]  Event: [Event ▾]  [Plots]  t = +1.5 s (t_clock 101.5 s) ┐
│ ① Cameras ─► ② Synchronised frames ─► ③ Flame in each view ─► ④ 3-D flame ─► ⑤ Size ─► ⑥ HRR              ⓘ │
├───────────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ Hood peak · kW at t │ Heat released · MJ │ Reference vs hood │ Estimate vs hood │ Flame: max m³, max m        │
├──────────────────────────────────────────────┬────────────────────────────────────────────────────────────────┤
│ [cam1] [cam2] [cam3] [IR]                    │ [Heat released] [As the hood sees it] [Heskestad] [Draw…]      │
│ Show: Photo | Flame outline | Hull check     │ Convective HRR (kW): hood, reference, estimates                │
│ View: Close-up | Whole picture               │ Radiant power (kW)  [event 1.3+]                               │
├──────────────────────────────────────────────┤ Flame volume (m³)                                              │
│ 3-D: [Whole site | Flame close-up]           │ Flame surface area (m²)                                        │
│      [Cubes | Surface]                       │ Flame height (m)  [+ Heskestad height]                         │
│ site objects, camera cones, hull/mesh at t,  │ Heat flux (kW/m²)  [when gauges selected, event 1.2+]          │
│ gauge readings, fire label below rim         │ Gauges: [Near gauge] [Far gauge]                               │
│                                              │ quality ▮▮ no hull ▮ flame at a picture's edge                 │
├──────────────────────────────────────────────┴────────────────────────────────────────────────────────────────┤
│ ⏮ ◀ ▶ ▶| ⏭ ───────────●──────────────── ×0.25…×5 Loop  Key moments: …               [Export video…] [PNG]    │
└───────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Step bar.** The six steps in order. Clicking one opens its text from
  `analysis.json` (with the event's `notes`) in a side drawer and outlines the panel it
  concerns. Steps 5 and 6 reopen the plot column if it was hidden. Without text, the
  drawer shows the generic title only. `ⓘ` opens the limitations.
- **Key numbers.** Computed by the board from the series, each defined in its tooltip:
  hood peak and its time; heat released (over the instants); one card per `reference`
  HRR series (event 1.4) between the hood and the estimates; each estimate's raw peak
  and heat released plus percentages against the hood (comparing as the hood would
  record them when the hood's `responseTime_s` is given, and only when both series
  share an explicit basis and cover at least 99.5 % of the event); and the largest
  one-second-mean volume (m³) and tallest flame (m).
- **Cameras.** One tile per camera, aspect preserved (portrait and landscape mixed),
  showing the close-up by default and the whole picture on request. **Photo**;
  **Flame outline** (outline and light tint); **Hull check** (the 3-D hull drawn
  through the camera's calibrated projection over the picture, with full-resolution
  outline coverage reported under each tile). Radiometric IR cameras (event 1.3)
  follow the ordinary cameras in the row with their colour scale, pointer °C readout,
  hottest-pixel caption, shutter-gap clearing and close-up around the hot-region
  outlines; an upright IR tile may stand up to 25 % taller than the ordinary camera
  tiles when row width limits them. Clicking any tile opens a full-size dialog.
- **3-D.** The site plan's objects, cameras with their frustums, and the 3-D flame at
  the playback time (**Cubes** or, with event 1.1+ meshes, smoothed **Surface**).
  **Whole site** and **Flame close-up** are two views of one scene; the fire's label
  hangs below the burner rim. In event 1.2+, heat flux gauges with records are labelled
  with live readings and can be clicked to toggle their traces.
- **Plots.** One quantity per plot on a shared time axis and cursor: convective (or
  total) HRR (measured, references in `--plot-primary` dashed, estimates in the
  estimated dash family), optional **Heat released** (MJ), radiant power (kW, 1.3+),
  flame volume (m³, 10 Hz thin with one-second mean thick), flame surface area (m²),
  flame height (m, with optional **Heskestad height** in the planned-value style), and
  a shared heat flux plot (kW/m², 1.2+) toggled by gauge. **As the hood sees it**
  passes both estimates and references through the first measured HRR's response time.
  **Draw as it plays** (on by default) clips plot lines and quality bands at the
  playback cursor while keeping fixed axes. The **Plots** toggle in the header hides
  the plot column so packed camera rows and the 3-D view sit side by side.
- **Playback.** The shared transport, keyboard shortcuts and Loop, with speeds from
  ×0.25 to ×5. The board opens on the instant of the largest one-second-mean flame;
  Home jumps to the first instant.
- **Units.** Follows the editor's unit system (metric or imperial): volume in m³
  (ft³), area in m² (ft²), heights in m (ft); heat release rate and radiant power in
  kW, heat in MJ, heat flux in kW/m², temperatures in °C. Plot readings keep a fixed
  number of decimal places per plot.

## 7. Export video and PNG

- **Composition.** A fixed 16:9 layout drawn for video, not a window capture: title
  and event, time from onset and active key moment, camera row (including IR scale,
  exposure caption and overlays), 3-D view from the current camera, and redrawn plots
  with moving cursor, in the interface language. Choices start from the layout on
  screen: **Full board**, **Cameras and 3-D** (side by side with the same tile
  packing), or **3-D and plots**; 1920 × 1080 or 1280 × 720; whole event or between
  two key moments; real time, ×0.5 or ×0.25 (each instant is held, never interpolated;
  IR frames update whenever an exposure changes or expires between RGB instants).
  Progressive plot reveal (**Draw as it plays**), **As the hood sees it**, **Heat
  released**, **Hull check** coverage captions and selected heat flux gauges match the
  board.
- **Video encoding (shipped path).** Frame by frame, off the clock: set the time, wait
  for pictures and meshes, render the 3-D view at output size, composite onto one
  canvas, convert to limited-range BT.709 (`core/yuv.ts`), encode with the browser
  engine's WebCodecs `VideoEncoder` (H.264), and write the MP4 with its index first
  and `colr` box (`core/mp4.ts`). WebView2 and current Chrome or Edge include H.264
  WebCodecs. There is **no numbered-PNG sequence or ffmpeg fallback**: an engine
  without WebCodecs H.264 reports that it cannot encode video. Desktop saves through
  `/api/save-media` (native dialog, 1 GiB cap); a browser downloads.
- **PNG.** Saves one frame of the current screen layout at the current instant
  separately, without requiring `VideoEncoder`.

## 8. Test data

- **Synthetic test** (`fixtures/flame-analysis/`, generated by
  `tools/build_synthetic_flame_event.py`, which needs the reader's dependencies, NumPy
  and jsonschema: `python -m pip install -e ./python`): a
  small site with a 0.4 m square pan, back wall, hood, two heat flux gauges and four
  calibrated cameras (`camA`, `camB`, portrait `camC`, and portrait MWIR `ir`). `E1`
  (event format 1.4.0) exercises three hull views, smoothed meshes, the IR camera with
  a shutter gap and edge flag, three heat flux records across the two gauges, radiant
  power, a lagged synthetic hood, synthetic estimates and a synthetic convective
  reference. `E2` (event format 1.0.0) exercises a minimal two-camera event with no
  meshes, gauges, IR or reference. Everything is synthetic and its text says so.
- **Validation corpus** (`fixtures/flame-analysis-validation/`): shared edge-case
  manifests, PLY meshes, path rules, thermal cases and NPZ thermal arrays run by both
  the Python and TypeScript test suites.
- **Internal deliveries:** real fire test deliveries stay outside this repository in
  the ignored `local/` directory.

## 9. Known limits

- **WebCodecs H.264 is required for video export.** There is no numbered-PNG or ffmpeg
  fallback; an engine without H.264 `VideoEncoder` support cannot export MP4 (PNG
  still works).
- **Export memory.** Exporting a full event at 1080p and ×0.25 buffers encoded frames
  in memory before writing the MP4 and can require a few hundred megabytes.
- **Hull check coverage uses bounding rectangles.** Each cube is rasterised as the
  axis-aligned rectangle of its eight projected corners in full-resolution coordinates,
  which approximates hexagonal cube silhouettes and can slightly overestimate coverage.
- **Display copies must preserve aspect ratio.** Overlays scale uniformly across both
  axes, assuming display copies keep the full-resolution image's aspect ratio.
- **First-order lag without transport delay.** **As the hood sees it** applies a
  single first-order time constant (`responseTime_s`) with no transport delay; timing
  comparisons go only as far as that lag.
- **Key-moment label overlap.** Key-moment labels near the right edge flip left to
  stay inside the plot, but a label can still sit over the peak of the curve it names.
- **Laptop screen height (1280 × 720).** The plot column is laid out for 1920 × 1080
  or larger; at 1280 × 720, a wrapped second row of plot-bar toggles, the heat flux
  gauge toggles or a wrapped reference legend row can cause the plots list to scroll
  by those extra rows.
- **Gauge label overlap in 3-D.** Closely spaced heat flux gauges in the whole-site
  3-D view do not reposition their labels to avoid overlap.
- **Desktop bridge caps.** The desktop shell caps individual files read through
  `/api/flame-analysis/file` at 64 MiB and media saves through `/api/save-media` at
  1 GiB.

## 10. Ideas raised, not built

- A point-source heat flux estimate drawn beside a gauge's measured record (analogous
  to Heskestad height beside flame height).
- A key-numbers card for peak heat flux.
- Automatic label collision avoidance for closely spaced heat flux gauges in the
  whole-site 3-D view.
- Extending `series[].object` to thermocouples so temperature records link to
  site-plan thermocouple beads and rakes the same way heat flux gauges do.

## 11. Open questions

None currently open. The heat release rate basis rule is settled and recorded in
section 1; further changes await the next round of engineer feedback (tracked in
[PLAN.md](../PLAN.md)).
