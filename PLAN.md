# FireTestPlanner: plan and roadmap

Status: **v0.9.0** is the latest release (2026-11-02, plan format 1.7.0). Since then the flame analysis
board has been built (flame analysis folder format 1.0.0, event formats 1.0.0 to 1.4.0); it is listed
under Unreleased in [CHANGELOG.md](CHANGELOG.md) and is due in **v0.10.0**. The French interface ships
as a draft.

This file is the living roadmap: what the tool covers, the decisions that bind new work, what is still
open and what is known not to work. The format rules are in [CONVENTIONS.md](CONVENTIONS.md) and the
rules for the screen and printouts in [docs/visual-language.md](docs/visual-language.md). How the
project got here (milestones M0 to M20, the original brief, finished designs) is in
[docs/history/](docs/history/README.md) and the changelog.

## 1. What the tool covers

| Area | Rules | Guide |
|---|---|---|
| Plan editor: cameras with lenses, zoom and roll; burners with a constant or time-varying heat release rate; hood, walls with openings, ceilings, obstructions | CONVENTIONS §§1 to 5a | [README](README.md#using-it) |
| Instruments and predictions: heat flux gauges, thermocouples (single beads and rakes), velocity probes, gas sampling points and load cells; incident flux, plume temperature, line of sight, beads in a camera's image | CONVENTIONS §5b | [README](README.md#using-it) |
| Drawings: dimensioned plan and elevations, equipment list, set-out table, printout | [visual language](docs/visual-language.md) | [README](README.md#drawing-and-share) |
| FDS: import of an input file, export of the instruments as `&DEVC` lines, a separate results workspace | CONVENTIONS §9 | [docs/fds-results.md](docs/fds-results.md) |
| Linked test files (videos, spreadsheets) | CONVENTIONS §10 | [docs/linked-files.md](docs/linked-files.md) |
| Reconstructed flame playback | CONVENTIONS §11 | [docs/flame-playback.md](docs/flame-playback.md) |
| Measured test data on the instruments | CONVENTIONS §12 | [docs/test-data-design.md](docs/test-data-design.md), [docs/test-data-readers.md](docs/test-data-readers.md) |
| As built and test series | CONVENTIONS §§5a and 7 | [README](README.md#after-setup-as-built-and-the-next-test) |
| Flame analysis board (unreleased, v0.10.0) | CONVENTIONS §13 | [docs/flame-analysis-board-design.md](docs/flame-analysis-board-design.md) |
| Python reader `fireplan` | CONVENTIONS | [python/README.md](python/README.md) |

## 2. Decisions that bind new work

| Decision | Choice |
|---|---|
| Architecture | One TypeScript/Three.js core (`web/src`) and two shells: the single-file HTML page and the desktop exe (`python/shell`: pywebview on the WebView2 runtime, packaged with PyInstaller). The shell supplies only what a page cannot: native dialogs, recent files, settings, and local files served over a loopback HTTP bridge (not pywebview's `js_api`; see `python/shell/README.md`). File readers and video encoding run in the page, so the exe carries no numpy and no ffmpeg. The editor draws one Three.js scene graph: the plan and elevation views use an orthographic camera and the free 3-D orbit a perspective camera on that same scene, so there is nothing to keep in sync |
| Two engines, one file | The TypeScript editor and the Python reader (`python/fireplan`, numpy and jsonschema only) write byte-identical files and agree on every check and model; the tests pin both against shared fixtures |
| Visual language | New UI, scenes and exports follow [docs/visual-language.md](docs/visual-language.md): extend shared definitions, document intentional exceptions, verify affected states in the same change |
| Units | SI inside the file (metres, kW, °C, radians); degrees and imperial lengths (feet and inches to 1/16") for display only |
| Origin | Burner centre at floor level is `(0, 0, 0)`, +Z up, right-handed |
| Reader default convention | OpenCV / COLMAP (X right, Y down, Z forward); others opt in |
| Format versioning | One schema per version. The version a file declares is derived from its contents, never chosen; CONVENTIONS §8 owns the rule. Readers keep unknown object types and keys (§6) |
| Planned and as built | The planned transform is what a plan is designed around. An optional surveyed pose records where an object actually stood (format 1.7, §5a). One file is one test; **Next test…** copies a plan into the next file of its series (§7) |
| Building geometry | Simple composable components (walls, ceilings, boxes). Open bays and simple enclosures, not detailed room layouts |
| Camera presets | Seeded from `presets/cameras.json` with every value traced in [docs/datasheets/README.md](docs/datasheets/README.md); user additions live in the desktop shell's settings file (browser storage in a plain tab), never a sidecar file. A plan stores every intrinsic inline, so `presetId` is only a hint. Zoom is stored beside the lens, not folded into it |
| FDS | Input import, export of the instruments as `&DEVC` lines, and a separate results workspace for `.smv` output. An imported plan is re-origined onto the burner and the shift is kept in `meta.source.originOffset_m`. Geometry is not exported: a model needs mesh and surface decisions this format does not hold. Simulation output stays outside plans |
| Recorded data | Referenced, not embedded: `linkedFiles` (§10) and test data sources (§12), with explicit snapshots only. `camera.recording` is reserved and must be null |
| Reconstructed flame | A `reconstructedFlame` object whose data, when linked, is one `voxelSequence` link; the NPZ folder is read in the page one frame at a time, yielding between frames; surface voxels drawn as instanced cubes that neither cast nor receive shadows; one session clock for flame, plots and the playback bar. The playhead is session state outside the document store: seeking and playing never enter undo history or the saved plan |
| Flame analysis board | A read-only workspace over a prepared folder whose format is public (§13). The tool that prepares the folders and the analysis methods are outside this repository and not published |
| Deliverables | The plan file itself, as the interchange between fire safety engineers and data scientists; then the dimensioned drawings and equipment list |
| Target machines | Engineers run the exe on Windows laptops of differing security levels. The exe is not code-signed, so the HTML file stays a first-class way in |

## 3. Repository map

```
web/src/core        the format model, readers, writers, checks and models (no DOM)
web/src/io          files, links, path mapping and embedding
web/src/scene       Three.js scene builders
web/src/state       stores and clocks (playback, flame, test data)
web/src/ui          panels, dialogs, the FDS results workspace and the flame analysis board
web/src/export      drawings and reports
web/browser-tests   browser checks (npm run test:browser)
python/fireplan     the Python reader (wheel), with a mirror of schema/
python/shell        the desktop shell and the exe build
schema/             one JSON Schema per format version
presets/            seeded camera presets
fixtures/           synthetic and public test data; inventory in fixtures/README.md
tools/              fixture builders and interoperability checks
docs/               feature guides, visual language, datasheet register, docs/history/
```

## 4. Open questions

1. **What a heat flux gauge records: aim or mounting.** A gauge records an aim target like a camera.
   A gauge flush in a wall is really "normal to this surface", and re-aiming it when the burner moves
   is wrong for that case in a way it is not for a tripod.
2. **An off-axis correction for plume temperatures.** The 15° envelope already implies a Gaussian
   half-width; scaling the centreline value with it would give a wall-adjacent rake a meaningful
   prediction rather than none.
3. **A field for burning surfaces.** `HRRPUA` on a wall lining is a real planning fact (it decides
   where a gauge survives), and an FDS import can only record it in `notes`, where nothing checks it.
   A `combustible` block on walls, ceilings and obstructions would be the next format's shape.
4. **`&MESH` resolution in the plan.** Cell size decides what a simulation can resolve, and a plan
   built to compare against one might want to say so. Against: it describes the simulation, not the
   test.
5. **French terms.** The French interface is a draft. Its review ([docs/french-review.md](docs/french-review.md))
   waits for a French-speaking user of the tool (decided 2026-11-02).

## 5. Known limitations

Each feature guide lists its own deliberate limits ([FDS results](docs/fds-results.md),
[linked files](docs/linked-files.md), [flame playback](docs/flame-playback.md#deliberate-limits), the
[flame analysis board](docs/flame-analysis-board-design.md)). These apply across the editor:

- **The browser's load-time validation is a subset of the schema.** It catches the structural damage
  that would reach the renderer as NaN geometry and names the offending object; `Plan.validate_schema()`
  in Python remains the authoritative check. The two are kept aligned by mirrored test cases.
- **Camera distortion is stored but never applied.** A wide-angle camera's frustum and framing verdict
  assume an ideal pinhole, which overstates coverage at the edges. Fine for planning; calibrate before
  reconstructing.
- **The plume cone is a 15° rule of thumb**, not a Gaussian plume half-width, and the flame height is
  the mean: the intermittent tip goes higher than anything drawn.
- **Plume temperatures are centreline values**, quoted only above the mean flame tip. A bead off the
  axis reads lower than the figure shown, and nothing corrects a bare bead for radiation error or
  thermal lag.
- **Shadowing is by line of sight, not by view factor.** A gauge's flux is scaled by the share of
  nine flame centreline samples it can see past walls, ceilings, obstructions and hood skirts. Nothing
  estimates radiation that arrives indirectly, and inside two effective diameters the far-field flux
  model is an order of magnitude.
- **Camera framing is judged against the primary burner only.** Hood, ceiling and instrument verdicts
  take every fire into account (CONVENTIONS §5b), but "does this lens frame the fire" means the burner
  at the origin; a plan with a second lit burner carries a `secondary-burner` warning.
- **Digital zoom flatters the resolution readout.** The field of view is right at any zoom, but mm/px
  then describes output pixels rather than detail the detector resolved. The inspector and the
  printed coverage table say so above 1×.
- **Pitch and roll of a wall, hood or ceiling are honoured in the 3D view only**; checks, plan view
  and elevations read a tilted one as upright. Cameras and instruments use their full orientation
  everywhere (CONVENTIONS §5a).
- **An opening is dimensioned only where its wall faces the view.** A wall seen edge-on keeps its
  openings' outlines but not their dimensions, which the facing elevation and the plan give.
- **Measurements are not saved.** The measure tool is a ruler, not an annotation.
- **Custom camera presets follow the machine, not the plan.** The desktop app keeps them in its
  settings file and a browser tab in site data. Plans are unaffected: every intrinsic is written into
  the camera. A preset is at most datasheet-grade, because a calibration belongs to one physical unit.
- **The FDS import classifies boxes by shape, not by intent** (CONVENTIONS §9): a 0.4 m kerb reads
  as a low wall and a deep beam as a slab. The import preview lists what it made. Zero-thickness
  obstructions are drawn 10 mm thick, only vertical device runs group into rakes, an imported gauge has
  no range until one is set, and a burning lining stays a note (open question 3).
- **Only instruments go back to FDS.** Gauges, thermocouple beads, velocity probes and gas sampling
  points are written as `&DEVC` lines and load cells as a comment; walls, obstructions and burners are
  not written (CONVENTIONS §9).

## 6. Next

- **v0.10.0**: release the flame analysis board.
- Candidates, none scheduled:
  - Flame playback: the flame's envelope in the drawing export, linked video as a clock follower
    through the reserved `timeOffset_s`, a packed-file source for very large runs.
  - Flame analysis board: whatever the engineers' next round of feedback asks for; the design doc
    keeps the ideas raised so far.
  - FDS: geometry export, once mesh and surface choices have a place in the format.
  - The questions in section 4.
