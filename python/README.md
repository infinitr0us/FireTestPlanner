# fireplan

Reader for `.ftp.json` fire test plans (formats 1.0.0 through 1.7.0) and flame analysis
folders (format 1.0.0, events 1.0.0 through 1.4.0). A fire safety engineer authors a
plan in the 3D editor; a data scientist reads the same file here. The wheel bundles its
own copy of the JSON Schemas, so validation and FDS conversion work without a
repository checkout.

```bash
python -m pip install -e "./python[dev]"   # from a repo checkout, including pytest
```

## Loading, checks and format versions

The version a plan declares is derived, never chosen: the writer emits the higher of the
file's current declaration and the lowest version its contents require, except that a
1.7.0 declaration falls back once no 1.7 feature remains ([CONVENTIONS.md](../CONVENTIONS.md)
section 8). A new plan that uses no post-1.0 features declares `"1.0.0"`.

```python
from fireplan import Plan

p = Plan.load("fixtures/pool-fire-camera-row.ftp.json")
p.format_version                  # version declared in the file
p.effective_version               # version the writer will emit
p.validate_schema()               # validates against effective_version
p.check()                         # hood capture, framing, instruments, plan hygiene
```

Pass an explicit version to check the plan against that schema, as an older reader
would. For this fixture, `p.validate_schema("1.0.0")` raises `PlanError` because the 1.0
burner schema rejects `radiativeFraction`. This is not a feature detector: an older
schema still accepts a newer object type through its unknown-object rule (CONVENTIONS
section 6).

## Cameras, frames and projection

The file stores OpenGL-style poses (matching Three.js); `fireplan` returns
**OpenCV/COLMAP poses by default** (X right, Y down, Z forward, camera-to-world).
`cam.extrinsics()` defaults to `pose="best"`, which uses the surveyed as-built pose
when present and falls back to the planned pose. `cam.project()` and all planning
checks always use the planned pose, so pass `pose="planned"` when you want extrinsics
that match `cam.project()`. `cam.pose_used()` tells you which pose was returned.

```python
import numpy as np
from fireplan import Plan

p = Plan.load("fixtures/pool-fire-camera-row.ftp.json")
cam = p.cameras["cam-lwir-t650"]

cam.K                                       # (3, 3) intrinsics in pixels
cam.extrinsics()                            # (4, 4) OpenCV c2w, best available pose
cam.extrinsics(world_to_camera=True)        # (4, 4) OpenCV w2c
cam.extrinsics("opengl", pose="planned")    # as stored, planned pose
cam.pose_used()                             # 'as-built' or 'planned'
cam.hfov_deg                                # derived from sensor + focal length
cam.zoom_factor                             # 1.0 unless zoomed
cam.standoff_m                              # slant range to the burner origin

uv, visible = cam.project(np.array([[0.0, 0.0, 0.5]]))
p.framing(cam)                              # does this lens frame the flame?
ns = p.to_nerfstudio()                      # OpenGL poses (pass a path to write JSON)
```

Before reconstructing from a plan, check `cam.is_reconstruction_ready`. It is `True`
only when `cam.intrinsics_source == "calibrated"`. Both `nominal` placeholders and
`datasheet` optics are fine for checking framing but are not calibrated to one physical
unit, whereas `p.check()` only raises `nominal-intrinsics` on `nominal` cameras.
Wide-angle lenses also need `cam.distortion` populated: `cam.project()` uses an ideal
pinhole model.

## Burner flame height and instruments

The origin is the centre of the primary burner at floor level (`+Z` up, right-handed,
SI units). Plans can hold heat flux gauges (`p.heat_flux_sensors`), thermocouples and
rakes (`p.thermocouples`), velocity probes (`p.velocity_probes`), gas sampling points
(`p.gas_sampling`) and load cells (`p.load_cells`).

```python
from fireplan import Plan

p = Plan.load("fixtures/pool-fire-camera-row.ftp.json")
p.burner.flame_height_m()          # Heskestad mean flame height above fuel surface (m)

gauge = p.heat_flux_sensors[0]
gauge.normal                       # outward normal of the sensing face
est = p.heat_flux_estimate(gauge)
est["incident_kw_m2"]              # point source at mid-flame, scaled by line of sight
est["visible_fraction"]            # share of flame samples visible past obstructions
est["fraction_of_range"]           # None when no gauge range is recorded
est["near_field"]                  # True inside 2 effective diameters

rake = p.thermocouples[0]
rake.bead_positions                # (n, 3) world coordinates
for bead in p.thermocouple_beads(rake):
    bead["region"]                 # 'flame' | 'plume' | 'outside'
    bead["gas_temperature_c"]      # plume centreline, or None outside the plume
```

Both are first-order planning estimates, not measurements. The heat flux estimate
scales direct radiation by line of sight (`est["visible_fraction"]`) and omits indirect
radiation; plume temperature is a centreline value quoted only above the mean flame
tip. Full equations are in [`../CONVENTIONS.md`](../CONVENTIONS.md) section 5b.

## Thermocouple view in a camera

For a camera aimed past thermocouple beads (for example an IR camera read against a
rake), `thermocouple_view()` projects every bead into the image, checks occlusion and
reports the closest visible pair in pixels.

```python
from fireplan import Plan

p = Plan.load("fixtures/thermocouple-view.ftp.json")
view = p.thermocouple_view(p.cameras["camera"])
view["seen"], view["hidden"], view["outside"]   # bead counts
view["closest"]                                 # {'px': ..., 'a': ..., 'b': ...}
```

## As built and the next test (format 1.7)

An object's surveyed pose sits in `asBuilt` beside its planned `transform`.
`set_out_check()` compares planned and surveyed positions; `next_test()` returns a copy
for the next test in a series with the test ID incremented and per-test data cleared.

```python
from fireplan import Plan

p = Plan.load("fixtures/asbuilt-series.ftp.json")
cam = p.cameras["cam"]
cam.pose_used()                         # 'as-built'
cam.extrinsics()                        # surveyed pose (default pose='best')
cam.extrinsics(pose="planned")          # planned pose (matches cam.project())
p.set_out_check()                       # planned vs measured offsets per object
next_plan = p.next_test()               # e.g. testId 'T-007' -> 'T-008'
```

## FDS import and device export

`Plan.from_fds()` converts an FDS input file into a plan re-origined on the burner
(keeping the shift in `meta.source.originOffset_m`). Use `fds.load()` to also inspect
import issues. `to_fds_devices()` writes the plan's instruments back as `&DEVC` lines.

```python
from fireplan import Plan, fds

result = fds.load("fixtures/fds/room_corner.fds")
plan = result.plan                      # or Plan.from_fds("fixtures/fds/room_corner.fds")
result.issues                           # skipped groups, non-burner fires, notes
fds_text = plan.to_fds_devices()        # &DEVC lines in the source FDS frame
```

## Linked files

Plans store relative paths to external videos and spreadsheets in `linkedFiles`.
`linked_file_path()` resolves a link against the saved plan's directory.

```python
from fireplan import Plan

p = Plan.load("fixtures/linked-files/linked-test.ftp.json")
link = p.burner.raw["linkedFiles"][0]
p.linked_file_path(link)                # absolute path to volumes.csv
```

## Reconstructed flame sequences (format 1.4)

A `reconstructedFlame` object links a folder of voxel `.npz` frames.

```python
from fireplan import Plan

p = Plan.load("fixtures/flame/flame-test.ftp.json")
seq = p.flame_sequence(p.reconstructed_flames[0])
voxels = seq.voxels(55.0)               # (N, 3) occupied voxel centres at t = 55 s
```

## Measured and simulated test data (format 1.6)

`p.series(obj)` returns every measured and simulated series mapped to an instrument
(pass `bead=<index>` for a thermocouple). The underlying table and workbook readers are
also exposed in `fireplan.tables` and `fireplan.xlsx`.

```python
from fireplan import Plan, tables, xlsx

p = Plan.load("fixtures/test-data/test-data.ftp.json")
gauge_series = p.series(p.heat_flux_sensors[0])
bead0_series = p.series(p.thermocouples[0], bead=0)

with open("fixtures/test-data/plain.csv", encoding="utf-8") as fh:
    grid = tables.read_delimited(fh.read())
ext = tables.extract_series(grid, tables.detect_shape(grid))

with open("fixtures/test-data/logger-export.xlsx", "rb") as fh:
    raw = fh.read()
sheets = xlsx.list_sheets(raw)
units = xlsx.workbook_channel_units(raw)
log_grid = xlsx.read_sheet(raw, "Log")
log_ext = tables.extract_series(log_grid, tables.detect_shape(log_grid), units)
shift = xlsx.workbook_time_shift_hint(raw)
```

## Flame analysis folders

`fireplan.flame_analysis` reads and validates flame analysis folders (`analysis.json`
and per-event `event.json`, formats 1.0.0 through 1.4.0). `check()` returns a list of
`Issue` objects (errors and warnings); decoding camera images is separate.

```python
from fireplan.flame_analysis import FlameAnalysis

analysis = FlameAnalysis.load("fixtures/flame-analysis")
analysis.check()                        # [] when no errors or warnings
event = analysis.event("E1")
t, q = event.read_series("hood")        # time (s) and heat release rate (kW)
idx = event.index_at(101.0)             # last instant at or before 101.0 s (None before the first)
rings = event.outlines("camA")[idx]     # list of (K, 2) outline polygons
voxels = event.hull(idx)                # (M, 3) metres in the plan frame
verts, faces = event.mesh(idx)          # smoothed surface triangles (event 1.1+)
```

## Tests

```bash
python -m pytest python/tests -q        # from the repo root
python tools/build_fixtures.py          # regenerate reference fixtures
```
