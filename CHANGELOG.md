# Changelog

All notable changes to FireTestPlanner. Versions follow [Semantic Versioning](https://semver.org/);
while the version is 0.x, a minor release may change behaviour. The plan file format
has its own version (`fire-test-plan` 1.0.0 to 1.7.0, one JSON Schema each in `schema/`),
and a plan written by any release opens in every later one.

## [0.10.1] - 2026-12-29

Three fixes. No format change: plans (1.7.0 at most) and flame analysis folders are as in
0.10.0, and a plan written by 0.10.1 opens in 0.10.0.

### Fixed
- **Duplicate no longer copies a survey.** The copy of an object with an as-built record
  had the original's measured position and date, in the drawing, the instrument CSV and
  `fireplan`. The record now stays with the original. A plan saved earlier keeps such a
  copied record: remove it with **Clear** under **As built** in the copy's inspector.
- **Names in the flame analysis board's 3-D view are no longer cut at its edge.** The name
  of a camera, the fire or a heat flux gauge near the edge moves in until it is whole. In
  the video and PNG export such a name no longer runs over the panel beside the view.
- **English words left in the French interface.** The as-built offset ("high", "low" and the
  compass directions), the yes/no readings of the camera, hood and ceiling inspectors, the
  gas species soot and other, and a few words in the test data dialog and in messages.

### Changed
- **For developers:** Vite 8.2.6 (CVE-2026-140097, a fault in its development server) and
  ad-hoc browser probes in `web/browser-tests/probe/`. Neither is part of the app, the page or the wheel.

## [0.10.0] - 2026-12-18

The flame analysis board. No plan format change (still 1.7.0 at most): the board reads
its own folder format (flame analysis 1.0.0, events 1.0.0 to 1.4.0, outlines 1.0.0;
CONVENTIONS section 13), and a plan written by 0.10.0 opens in 0.9.0.

### Added
- **Reference heat release rate series on the flame analysis board (event 1.4).**
  Event format 1.4 (`schema/flame-event-1.4.0.schema.json`, CONVENTIONS section 13)
  adds the `reference` series role for heat release rate (`hrr`) only, so an
  independent reference sits beside the hood measurement without being counted as an
  estimate or taken for the hood. The board and its video and PNG export draw
  references after measured lines and before estimates in `--plot-primary` with
  measured stroke width and the next measured-family dash, apply **As the hood sees
  it** to them, and show a reference card between the hood and the estimates. The
  synthetic E1 is now 1.4 with an illustrative convective reference; E2 stays 1.0.
- **Radiometric IR cameras and radiant power on the flame analysis board.** Event
  1.3 supports independently timed temperature pictures, calibrated-range readouts,
  exposure-matched outlines and hulls, and a radiant-power plot in kW. Video and
  PNG include the scale and exposure time. Python validates thermal deliveries and
  provides `write_thermal_npz` for converters. An IR tile's close-up is the event's
  hot region with a margin, and in the camera row an upright IR picture may stand
  up to a quarter taller than the camera pictures, so it is not drawn smaller than
  they are.
- **Flame analysis folders, format 1.0** (the data side of the flame analysis board,
  [design](docs/flame-analysis-board-design.md)): a test filmed by calibrated cameras,
  with per-event pictures, flame outlines, the 3-D flame per instant and the series to
  plot, described by two JSON manifests with their own schemas
  (`schema/flame-*-1.0.0.schema.json`, CONVENTIONS section 13). In Python,
  `fireplan.flame_analysis.FlameAnalysis` reads and checks a folder. A synthetic test
  with two events (`fixtures/flame-analysis/`, from
  `tools/build_synthetic_flame_event.py`) regenerates exactly. No plan format
  change.
- **Flame analysis board.** **Flame analysis…** in the toolbar opens a read-only
  workspace for such a folder: each camera's synchronised picture (close-up or whole,
  flame outline on request, full resolution on a click), the 3-D flame inside the site
  plan with the cameras' view cones, plots of heat release rate (measured and estimated),
  flame volume, surface area and height with key moments and quality flags, key
  numbers (peaks, heat released, each estimate against the measurement), and six step
  buttons that open the folder's own explanation of each step. One clock, the shared
  transport, speeds ×0.25 to ×5, English and French. The desktop app reads the folder
  through three new bridge routes confined to it.
- **Video and PNG export of the flame analysis board.** **Export video…** makes an H.264
  MP4 for slides: a fixed 16:9 composition (full board, cameras and 3-D, or 3-D and
  plots) at 1920 × 1080 or 1280 × 720, over the event or between two key moments, at
  ×1, ×0.5 or ×0.25, each instant held. The browser engine's own encoder (WebCodecs)
  does the work and a small MP4 writer in the app packages it, so nothing is bundled or
  installed; the desktop app saves through a native dialog. **PNG** saves the current
  instant.
- **Flame event format 1.1** (`schema/flame-event-1.1.0.schema.json`): two optional
  fields, `files.mesh` (a smoothed surface of the 3-D flame per instant, a small binary
  PLY in the plan frame, CONVENTIONS section 13) and `responseTime_s` on the measured
  heat release rate. A 1.0 event still opens; `fireplan.flame_analysis` gains
  `write_mesh` and `read_mesh`. Event 1.1 introduced meshes, which the synthetic
  test's E1 includes.
- **On the flame analysis board:** **Hull check** draws the 3-D flame through each
  camera over its picture, with how much of the flame outline it covers; **Heat
  released** shows the running total in MJ; **As the hood sees it** passes the
  estimates through the hood's response time; **Heskestad height** adds the pool-fire
  correlation's mean flame height from the hood record, in the plan's Planned style with
  a note on what it assumed; **Cubes | Surface** draws the 3-D flame as its smoothed
  surface. The video and PNG export draw the same.
- **The flame analysis board after its first users' feedback:**
  - **Draw as it plays** (on the plot bar, on by default): each plot line ends at the
    playback time, so the plots draw as the event plays; the axes keep the whole
    event. The exported video draws them the same way.
  - **Plots** (in the header) hides the plots: the pictures then stand beside the 3-D
    view, in rows as large as the board's height allows (two by two for four portrait
    close-ups on a 1080p screen, one row on a laptop), and the 3-D view takes the
    rest of the width. **Export video** and **PNG** start from the layout on screen;
    the export's **Cameras and 3-D** is now side by side too. The board remembers both
    choices on this computer.
  - The fire's label in the 3-D view hangs below its rim instead of over the base of
    the flame, on the board and in the export.
  - **Heat flux.** Flame analysis event format 1.2 (`schema/flame-event-1.2.0.schema.json`,
    CONVENTIONS section 13) adds heat flux series, each optionally naming the site
    plan's heat flux gauge that recorded it; both readers check that it names a gauge.
    The board labels each gauge with records in the 3-D view with its reading, and a
    click on it, or its toggle under the plots, plots its records on one heat flux
    plot. The synthetic test's E1 includes two gauges.
- **An application icon** (a fire on a test plan) for the desktop exe, its window and the
  taskbar, and for the page in a browser tab. `tools/build_app_icon.py` makes
  `python/shell/FireTestPlanner.ico` from the SVG masters in `web/src/assets/`.

### Changed
- **Documentation reorganised.** `PLAN.md` is now a short living roadmap (status,
  decisions that bind new work, open questions, known limitations); the earlier plan,
  the original brief and finished design documents moved to `docs/history/`.
  `CONVENTIONS.md` opens with the format versions, a map of which sections to read for
  each kind of change, and the minimal plan example, which a test keeps valid. The
  format rules, feature guides, READMEs and a new `fixtures/README.md` were checked
  against the code and corrected.
- The flame analysis board shows flame volume in m³ (ft³ in imperial), as the cards and
  readings of its other quantities already were in SI. Plot readings keep one number of
  decimals per plot, so a reading does not change width as the cursor moves.
- A failed call to the desktop app's shell says why (the shell's own message after the
  status code), not only the status.
- **The flame analysis board after an independent review.**
  - **Numbers:** the Heat released curve starts at the event's first instant, so it
    ends on the key number; with As the hood sees it on, it totals the lagged estimates.
    An estimate is compared with the hood in percent only when both state the same
    basis and both cover the event; a total with missing samples says it is partial.
    Delivered series notes appear as tooltips.
  - **Hull check:** the percentage is measured from each cube's projected extent at
    full resolution, apart from the overlay's drawn squares.
  - **Pictures and the clock:** a tile that still holds an older picture says so, and
    a picture, mesh or close-up read for an earlier choice never replaces the current
    one. A mesh that cannot be read is reported instead of leaving an older surface.
  - **Export:** while the panel is open the rest of the board is out of reach, so an
    export cannot mix events or run twice. Cancel is final, the last frame lands
    exactly on the range's end, a missing picture is marked in the frame, the quality
    keys and the hull check's captions are drawn, and an encoder that reorders frames
    stops the export rather than writing a file that may not play.
- **Flame analysis folders are checked alike by Python and the board:** duplicate
  series ids, unordered instants, an outline size or hull voxel size that disagrees with
  the event, and the close-up, quality and event-id rules the board did not check
  before. One series CSV dialect, one path rule, exactly one PLY header layout, and
  JSON with an optional BOM and no NaN are documented in CONVENTIONS section 13 and
  shared as a test corpus (`fixtures/flame-analysis-validation/`). The synthetic
  test's hulls now store their real voxel size.
- **The flame analysis board at laptop size:** at 1280 x 720 with four cameras and four
  key moments, a plot takes the height its legend needs rather than a fixed minimum
  (keeping that height as cursor values change during playback), the playback bar stays
  on one row, and a key moment's label near the plot's right edge goes to the left of
  its line instead of being cut off, on screen and in the export. At 1280 x 720 the
  plot column fits without scrolling apart from extra height for a wrapped second row
  of plot-bar toggles (**Draw as it plays**), the heat flux gauge toggles (event 1.2)
  and a wrapped reference legend row (event 1.4); on 1920 x 1080 or larger screens,
  every plot fits without scrolling. The synthetic test gains a fourth key moment
  (Hood peak) so the browser checks cover this case.
- **Desktop app:** adding the file extension after a save dialog never overwrites
  another file (MP4, PNG, FDS and CSV), the analysis folder reader checks the file it
  actually opened, and request bodies that are oversized or not JSON objects are refused.
- **The flame analysis board after a second review.**
  - **Estimates against the hood:** a hood averages over its response time, so at a
    peak it reads lower than the flame. Where a folder gives the hood's response
    time, an estimate's percentages now compare the estimate as the hood would record
    it with the hood, and the card says so ("as the hood sees it: peak …, heat …");
    the raw peak and heat stay the card's numbers. Folders without a response time
    keep the raw percentages, with a tooltip saying a higher peak is expected. The
    hood is the event's first measured heat release rate, for the cards and the plot
    alike, and the response is worked out from the estimate's unbroken samples up to
    the event, never across a gap before it.
  - **Another folder:** **Open another analysis…** in the board's header. The 3-D view
    shows the site and camera names of the folder that is open; it used to keep those
    of the first folder.
  - **More cameras:** with six to eight cameras the pictures fell a second behind the
    clock during playback and stayed on a wrong instant; the pictures on screen are
    now kept whatever is read ahead.
  - **A second measured line** on the heat release rate plot (a total beside a
    convective record) is drawn with its own dash, and plot lines stop at the plot's
    edge when a series is longer than the event.
  - The cards and plots follow the editor's unit system (metric or imperial) when
    the board is reopened.

### Fixed
- **The exported video could be darker and harsher than the board and the PNG** where
  the browser engine draws without a graphics processor (a headless browser, or a
  machine or session without graphics acceleration). The engine then encoded the
  canvas as full-range video and said so only beside the stream, so a player read it
  as limited range and stretched it. With a graphics processor the same engine
  encodes limited range, so the desktop app on an ordinary machine was not affected.
  Frames are now converted to limited-range BT.709 before encoding, whatever the
  engine would do, and the MP4 states its colour.
- **Flame analysis board:** a 3-D flame file that could not be read left "Reading the
  3-D flame…" on screen instead of the message naming the file; an event that cannot
  be read now leaves its folder, its other events and the way to another folder in
  place. A full-size picture is a proper dialog: the board behind it is out of reach,
  and a second one can no longer open behind the first and stay on screen. The
  Heskestad note no longer appears without its line. The hull check's percentage is
  worked out once the clock rests on an instant, and kept, so playing with the hull
  check on no longer pays for it at every instant.
- **Flame analysis folders:** both readers refuse a whole number too large for a
  float (`fireplan` raised an exception, or accepted it) and an id, stem or date
  followed by a line break (`fireplan` accepted it); a time base label is limited to
  40 characters in both. Eight cases join the shared corpus.

## [0.9.0] - 2026-11-02

No plan format change (still 1.7.0 at most): every addition is derived from what a plan
already stores, and a plan written by 0.9.0 opens in 0.8.0.

### Added
- **Every standoff lens FLIR lists for the three IR bodies.** The T650sc becomes a body
  with its five lenses (7°, 15°, 25°, 45° and 80°); the A8303sc gains the 200 mm lens its
  own datasheet lists; the A700 gains the second 24° lens, 17 mm f/1.3 (T300240), beside
  the 18 mm f/1.0 one. Each is cited in `docs/datasheets/README.md`, which also closes
  the gap the T650sc preset had there. Close-up and microscope lenses stay out.
- **Thermocouple beads in a camera's image.** Coverage reports how many beads a camera
  sees in frame and in line of sight, how far apart in pixels the two closest are, and
  the size of a 3 × 3 px measurement spot at the beads; the lens comparison and the
  printed coverage table add the same for every lens. Separation is good at 6 px or
  more, touching from 3 to 6 px and overlapping below 3 px. In Python,
  `Plan.thermocouple_view(camera)` gives every bead's pixel position.
- **Camera roll.** A camera's **Roll** field mounts it on its side (90°) without
  changing where it looks; re-aiming and moving keep the roll. When a level landscape
  camera clips the flame, Coverage suggests it. The equipment list tells the crew
  ("on its side (roll 90°)"). In Python, `Camera.roll_deg` and `set_roll_deg`.
- **A flame height field on the burner.** Typing a mean flame height back-solves the
  heat release rate through the Heskestad correlation, the way typing a field of view
  back-solves a focal length. In Python, `correlations.hrr_for_flame_height_kw`.

## [0.8.0] - 2026-11-02

Plan formats 1.5.0, 1.6.0 and 1.7.0.

### Added
- **Drawings a crew can build from.** The elevations cut doors and windows out of
  their walls and dimension their width and sill; the plan marks windows; a
  **Set-out** table gives every object's coordinates, aim point, standoff and facing
  in words.
- A **feet and inches** display unit (`ft-in`, to 1/16"), for inspector fields,
  dimensions, the drawing and the set-out table. Plan format 1.5.0 (only a plan shown
  in `ft-in` declares it).
- **Export to FDS…** writes the plan's gauges and thermocouple beads as `&DEVC` lines,
  in the source FDS file's frame and under its device IDs when the plan came from an
  import: wall-mounted gauges and surface thermocouples with their `IOR`. Checked
  against FDS 6.9.1.
- **Measured and simulated test data on the instruments.** **Test data…** links a
  logger workbook (`.xlsx`), a CSV or an FDS `_devc.csv` / `_hrr.csv`, shows how it was
  read, and maps its columns to gauges, thermocouple beads and burners, with a gauge's
  calibration constant taken from a channel name and the ignition time offered from
  the sheets. Selecting an instrument plots its measured and simulated series against
  the plan's prediction and the gauge's range. The plan records the mapping, never the
  samples (format 1.6.0); **Share…** embeds them; **Download schedule (CSV)** in the
  drawing lists every instrument with its channel. In Python, `Plan.series(obj)`
  returns an instrument's series in seconds from ignition.
- **A heat release rate curve on the burner** (format 1.7.0). The burner's **Curve**
  control makes one from t² growth (slow to ultra-fast, peak, hold, decay), a table
  pasted from a spreadsheet, or a measured HRR series; an FDS `RAMP_Q` or `TAU_Q` is
  kept on import. Checks still judge the peak. A **fire clock** plays the predicted
  cone through the curve even without a reconstructed flame, and the planned value in
  the instrument plots becomes a curve. In Python, `burner.hrr_at(t)` and
  `heat_flux_estimate(g, t=...)`.
- **Velocity probes, gas sampling points and load cells** (format 1.7.0), with gauge
  kinds for plate thermometers and thin-skin calorimeters: in the palette, the
  inspector, the drawings, the schedule and as test-data targets; checks for a probe
  that is not in an opening and a load cell with no fuel above it. FDS velocity and
  gas-fraction devices import as these and export back.
- **Line of sight.** Walls (with their doors and windows), ceilings, obstructions and
  hood skirts now block a view. A heat flux gauge's predicted flux is scaled by how
  much of the flame it can see, with a check when it sees none or only part; a
  camera's coverage shows how much of the flame it frames is unobstructed, and a
  check names what is in the way.
- Camera presets: the FLIR A700 gains a lens choice like the A8303sc's (6°, 14°, 24°,
  42° and 80°, at the focal lengths FLIR prints), and there are new presets for the
  FLIR K65, the FLIR ONE Pro, a Canon VIXIA HF R50 at its optical wide end and the
  iPhone X's rear wide camera in 1080p. `docs/datasheets/README.md` maps each to its source,
  including where a printed focal length and a printed field of view disagree.
- **As built and the next test** (format 1.7.0). **Record as built** stores where an
  object was actually set up beside its planned position and reports the offset; the
  **As built** toggle shows surveyed positions as ghosts; the drawing adds a
  planned-against-measured table for sign-off. **Next test…** saves a copy for the
  next test of a series with the same rig and none of the previous test's data. In
  Python, `cam.extrinsics(pose="best")` uses the surveyed pose and `cam.pose_used()`
  says which one it took.
- **A French interface** (draft Canadian French): **EN | FR** in the toolbar switches
  the editor, check messages and the printed drawing, with decimal commas in French.
  The choice is a per-user setting, never part of a plan, and every file the tool
  writes is unchanged. `docs/french-review.md` lists the terms for a francophone
  engineer to confirm; that review waits for feedback from French-speaking users.
- **Accessibility.** The editor and every dialog pass automated WCAG 2.1 AA checks
  (axe-core) in both languages. Dialogs take keyboard focus and give it back, the
  object list and the checks work from the keyboard, status messages are announced
  to screen readers, and Windows contrast themes keep selected and pressed states
  visible without relying on colour.

### Changed
- **Import FDS…**, **Export to FDS…** and **FDS results…** are now in an **FDS** menu
  in the toolbar, which fits in two rows on a laptop screen in English and French.
- The palette shows two columns of tiles with the icon beside the label, so no word
  is split and every instrument is in view without scrolling.
- Export to FDS treats a gauge on a wall, ceiling or obstruction as a surface gauge
  (`GAUGE HEAT FLUX` with the face's `IOR`) when it faces within 45° of the face's
  normal, and notes in the file when it is tilted more than 5°. Two wall gauges aimed
  a few degrees toward the fire used to export as different quantities.
- The editor's left rail keeps **Checks** on screen on a laptop (1280 × 720): the
  palette, the object list and the checks share the height and each scrolls its own
  contents. **From FDS** and the help for adding a camera preset fold away until
  needed.
- Hints, check codes and other faint text are lighter, and now meet the WCAG AA
  contrast ratio on every panel background.
- The FLIR A700 24° preset stores the 18 mm focal length FLIR prints for that lens
  instead of 18.07 mm back-solved from the angle, so it now frames 24.1° × 18.2°.
  Cameras already in a plan keep their own stored focal length.
- The desktop app is built with Python 3.14 instead of 3.9, which no longer gets
  security fixes, with pythonnet 3.2 for its window. `build.bat` makes its venv from
  Python 3.11 or later (`FIREPLAN_PYTHON`, else `py -3.14`, else `python`) and stops
  with a message when it finds an older one. The build now fails when the exe lacks a
  DLL that its own binaries load, and the exe no longer carries the packager's own
  modules (PyInstaller, setuptools). CI tests the Python package on 3.9 and 3.14.

### Fixed
- **Print / Save as PDF** in the drawing preview printed only the first page of the
  drawing. It now prints every page, on white margins.
- Optional numbers left unset (a load cell's capacity, a gauge's or probe's range)
  show an empty field instead of 0.
- The drawing's north arrow no longer overlaps objects placed at the plan's far
  top-right corner.
- `THIRD_PARTY_NOTICES.md` also covers the native libraries inside the exe (OpenSSL,
  libffi, zlib, bzip2, XZ, Zstandard, Expat, libmpdec and the Microsoft C runtime),
  which the 0.7.0 notices left out.

## [0.7.0] - 2026-10-18

The first public release.

### Added
- Lens choice for the FLIR A8303sc: the palette lists the camera once, and its **Lens**
  field switches between the four lenses on the datasheet (17, 25, 50 and 100 mm),
  keeping position, aim and zoom. A **Lens comparison** under Coverage shows each lens
  fitted where the camera stands: field of view, mm/px at the fire, and how much of the
  flame envelope stays in frame.
- The drawing prints the lens in the equipment list and beside the camera in every view.
  Labels that would collide move up their stack until they clear.

### Changed
- The bundled example data is now synthetic or written for this repository: a modelled
  80 kW flame for the Example's playback, a public ISO 9705 style room corner case for
  FDS import and results playback, and a synthetic example video. The test data the
  tool was developed against stays private.
- Manufacturer datasheets are referenced by link and checksum instead of being bundled.
- The schema `$id`s point at this repository.
- MIT license, continuous integration, and this changelog.

## [0.6.0] - 2026-09-22

### Added
- **FDS results**: a separate workspace that plays back the output of a completed FDS
  simulation from its `.smv` file, reading frames on demand so multi-gigabyte runs
  open. Temperature and velocity slices, wall temperature and heat flux maps, Smoke3D
  previews, device and HRR histories, with play, step, scrub, speed, mesh selection,
  fixed colour scales, a cutaway and a labelled PNG snapshot.
- Simulation probes as overlays: type filters, labels, recorded direction arrows, a
  chooser for overlapping positions, and the probe's history on selection.
- One visual language for the editor, results, plots and drawings (shared colours,
  device identities and transport controls), documented in `docs/visual-language.md`
  with a checklist for new features, and a browser regression runner.

### Fixed
- A whole-repository review and a cross-check fixed findings across both engines, the
  desktop shell and the docs, among them: a prompt before closing the window over
  unsaved changes, atomic settings writes, format parity of number rounding, `&MULT`
  and `&CATF` read as FDS reads them, and inspector focus handling.

## [0.5.0] - 2026-09-20

Plan format 1.4.0.

### Added
- **Reconstructed flame playback**: a `reconstructedFlame` object links a folder of
  visual-hull frames (one `t_<seconds>s.npz` per timestep) and plays it inside the
  layout, under the hood and inside the frustums of the cameras, with the predicted
  Heskestad cone for comparison. A playback bar, a shared clock for the flame, the
  burner's volume plot and the camera preview, and placement checks for a hull that
  sits below the floor or away from its burner.
- A packed, engine-identical frame codec; **Share…** embeds the frames in the exported
  page. The Example plays a flame out of the box.
- `Plan.flame_sequence()` in the Python reader.

### Fixed
- The findings of the flame playback review (17), among them stale playback after
  removing a link, Share mixing two plans, and keyboard shortcuts from the playback bar.

## [0.4.0] - 2026-09-05

Plan format 1.3.0.

### Added
- **Linked files**: cameras link videos; burners, heat flux gauges and thermocouple
  rakes link spreadsheets. The desktop app opens them, shows them in their folder and
  relinks them; Save As keeps relative links working.
- A burner CSV with volume and surface area columns gives two aligned plots in the
  viewport, with a sample slider; the snapshot travels inside the plan and shared pages.

### Fixed
- The 23 findings of the September review in both engines: document identity for Save,
  per-burner assessment, world-space heights, FDS floor and vent rules, and more.
- Linked-file review findings across save, import and plotting.

## [0.3.0] - 2026-08-29

Plan format 1.2.0.

### Added
- **Import FDS…**: builds a plan from a `.fds` input (walls, ceilings, boxes, the
  burner and its heat release, doorways from `&HOLE`, and the `&DEVC`s that are real
  instruments), with a preview of what it will make and skip. Split inputs joined by
  `&CATF` import whole in the desktop app.
- The `obstruction` object, an inspector **Fields / FDS** switch that shows and accepts
  geometry in the source file's coordinates, and **From FDS** for pasting one record.
- `Plan.from_fds()` and a Fortran namelist reader in Python.

### Fixed
- Both FDS review passes: Save could overwrite the open plan after an import, comment
  and record-boundary rules of the namelist reader, burner selection, and `&MULT`.

## [0.2.0] - 2026-08-22

Plan format 1.1.0.

### Added
- Camera zoom, stored beside the lens.
- **Heat flux gauges** and **thermocouples** (one bead or a rake), checked against the
  fire they face: predicted incident flux, plume centreline temperature per bead, and
  warnings for a gauge that over-ranges, one lost in its noise, one in the near field.
- FLIR A8303sc and A700 presets from their datasheets; user presets that persist.
- Format versioning: a writer declares the lowest version its contents need.

### Fixed
- The 23 findings of the 1.1 review, among them one placement verdict shared by checks,
  inspector and report.

## [0.1.0] - 2026-08-16

Plan format 1.0.0.

### Added
- The `.ftp.json` plan format: a versioned JSON Schema, frame and unit conventions, and
  a canonical writer that the Python reader and the editor reproduce byte for byte.
- `fireplan`, the Python reader: intrinsics and extrinsics in the OpenCV frame,
  Heskestad correlations, hood and framing checks, nerfstudio export.
- The 3D editor: plan and orbit views, cameras with real frustums and a
  picture-in-picture preview, coverage checks, ceilings, front and side elevations, a
  measure tool, Share as one self-contained HTML file, and a dimensioned drawing with
  an equipment list and coverage table.
- The desktop app: the same bundle in a native window (pywebview, WebView2), native
  file dialogs and recent files, packaged as one exe.

[0.10.1]: https://github.com/infinitr0us/FireTestPlanner/compare/v0.10.0...v0.10.1
[0.10.0]: https://github.com/infinitr0us/FireTestPlanner/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/infinitr0us/FireTestPlanner/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/infinitr0us/FireTestPlanner/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/infinitr0us/FireTestPlanner/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/infinitr0us/FireTestPlanner/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/infinitr0us/FireTestPlanner/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/infinitr0us/FireTestPlanner/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/infinitr0us/FireTestPlanner/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/infinitr0us/FireTestPlanner/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/infinitr0us/FireTestPlanner/releases/tag/v0.1.0
