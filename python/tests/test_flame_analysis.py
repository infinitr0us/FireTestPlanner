"""Flame analysis folders (format 1.0): the reader, its checks and the synthetic test."""
import importlib.util
import json
import shutil
import struct
import zipfile
import zlib
from pathlib import Path

import numpy as np
import pytest

from fireplan.flame_analysis import (
    FlameAnalysis, FlameAnalysisError, fill_template, read_mesh, read_series_csv, trace_outlines, write_mesh)

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = ROOT / "fixtures" / "flame-analysis"

spec = importlib.util.spec_from_file_location(
    "synthetic_flame_event", ROOT / "tools/build_synthetic_flame_event.py")
generator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(generator)


@pytest.fixture
def copy(tmp_path):
    """A writable copy of the synthetic test."""
    target = tmp_path / "analysis"
    shutil.copytree(FIXTURE, target)
    return target


def edit_json(path, change):
    data = json.loads(path.read_text(encoding="utf-8"))
    change(data)
    path.write_text(json.dumps(data), encoding="utf-8")


# -- the synthetic test ------------------------------------------------------

def test_the_synthetic_test_passes_every_check():
    analysis = FlameAnalysis.load(str(FIXTURE))
    assert analysis.event_ids == ["E1", "E2"]
    assert analysis.check(deep=True) == []
    e1, e2 = analysis.event("E1"), analysis.event("E2")
    assert e1.cameras == ["camA", "camB", "camC"] and e2.cameras == ["camA", "camB"]
    assert len(e1.times) == len(e1.stems) == 36
    # One portrait camera, so the board meets mixed orientations.
    sizes = {c: tuple(e1.data["images"][c]["size_px"]) for c in e1.cameras}
    assert sizes["camC"][0] < sizes["camC"][1] and sizes["camA"][0] > sizes["camA"][1]


@pytest.mark.parametrize("event_id", ["E1", "E2"])
def test_each_event_regenerates_exactly(tmp_path, event_id):
    generator.build(tmp_path, events=[event_id])
    fresh = sorted(p for p in (tmp_path / event_id).rglob("*") if p.is_file())
    kept = sorted(p for p in (FIXTURE / event_id).rglob("*") if p.is_file())
    assert [p.relative_to(tmp_path) for p in fresh] == [p.relative_to(FIXTURE) for p in kept]
    for path in fresh + [tmp_path / "site.ftp.json", tmp_path / "analysis.json"]:
        committed = FIXTURE / path.relative_to(tmp_path)
        if path.suffix == ".png":
            # zlib builds compress differently (CPython 3.14's Windows build uses
            # zlib-ng), so compare the header and the decompressed pixel rows.
            assert png_content(path.read_bytes()) == png_content(committed.read_bytes()), path.name
            continue
        if path.suffix != ".npz":
            assert path.read_bytes() == committed.read_bytes(), path.name
            continue
        # As in test_synthetic_flame: compare the decoded .npy members, not the ZIP.
        with zipfile.ZipFile(path) as a, zipfile.ZipFile(committed) as b:
            assert a.namelist() == b.namelist()
            for member in b.namelist():
                assert a.read(member) == b.read(member), (path.name, member)


def png_content(data):
    """A PNG's IHDR and its decompressed image data: what any decoder reads."""
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    pos, header, idat = 8, None, b""
    while pos < len(data):
        (length,) = struct.unpack(">I", data[pos:pos + 4])
        kind, body = data[pos + 4:pos + 8], data[pos + 8:pos + 8 + length]
        if kind == b"IHDR":
            header = body
        elif kind == b"IDAT":
            idat += body
        pos += 12 + length
    return header, zlib.decompress(idat)


def test_hull_regeneration_preserves_equivalent_archives_and_replaces_changed_data(tmp_path):
    source = FIXTURE / "E1/hull/t_0101.50.npz"
    target = tmp_path / "hull.npz"
    # Model another Python/zlib build with a valid but differently encoded archive.
    with zipfile.ZipFile(source) as original, zipfile.ZipFile(target, "w", compression=zipfile.ZIP_STORED) as kept:
        for name in original.namelist():
            kept.writestr(name, original.read(name))
    before = target.read_bytes()
    with np.load(source) as data:
        voxels, size = data["voxels"], float(data["voxel_size"])
    generator.write_npz(target, voxels, size)
    assert target.read_bytes() == before
    changed = voxels.copy()
    changed[0, 0] += size
    generator.write_npz(target, changed, size * 2)
    assert target.read_bytes() != before
    with np.load(target) as data:
        assert np.array_equal(data["voxels"], changed)
        assert float(data["voxel_size"]) == size * 2
    target.write_bytes(b"damaged archive")
    generator.write_npz(target, voxels, size)
    with np.load(target) as data:
        assert np.array_equal(data["voxels"], voxels)
        assert float(data["voxel_size"]) == size


def _inside_or_near(points, rings, tolerance):
    """Even-odd inside any ring set, or within `tolerance` px of a ring edge."""
    inside = np.zeros(len(points), dtype=bool)
    near = np.zeros(len(points), dtype=bool)
    x, y = points[:, 0], points[:, 1]
    for ring in rings:
        a, b = ring, np.roll(ring, -1, axis=0)
        for (x0, y0), (x1, y1) in zip(a, b):
            crosses = ((y0 > y) != (y1 > y)) & (x < x0 + (y - y0) * (x1 - x0) / ((y1 - y0) or 1e-12))
            inside ^= crosses
            dx, dy = x1 - x0, y1 - y0
            length2 = dx * dx + dy * dy or 1e-12
            s = np.clip(((x - x0) * dx + (y - y0) * dy) / length2, 0, 1)
            near |= np.hypot(x - (x0 + s * dx), y - (y0 + s * dy)) <= tolerance
    return inside | near


@pytest.mark.parametrize("event_id", ["E1", "E2"])
def test_the_hull_projects_inside_every_cameras_outline(event_id):
    """What the board's hull check draws: the 3-D flame through each site-plan
    camera lands on that camera's outline (to the pixel rounding of the carving)."""
    analysis = FlameAnalysis.load(str(FIXTURE))
    event = analysis.event(event_id)
    plan = analysis.site_plan()
    plan_id = {c["id"]: c["planCameraId"] for c in analysis.data["cameras"]}
    outlines = {cam: event.outlines(cam) for cam in event.cameras}
    checked = 0
    for i in range(0, len(event.stems), 2):
        voxels = event.hull(i)
        if not len(voxels):
            continue
        for cam in event.cameras:
            uv, visible = plan.cameras[plan_id[cam]].project(voxels)
            assert visible.all()
            assert _inside_or_near(uv, outlines[cam][i], tolerance=1.0).all(), (cam, i)
            checked += 1
    assert checked >= 10


def test_fewer_cameras_give_a_larger_hull_for_a_similar_flame():
    analysis = FlameAnalysis.load(str(FIXTURE))
    _, v1 = analysis.event("E1").read_series("volume")
    _, v2 = analysis.event("E2").read_series("volume")
    assert v1.max() > 0 and v2.max() > 0
    # E2's flame is 0.7 times E1's in every dimension, yet only two cameras carve it.
    assert v2.max() / v1.max() > 0.7 ** 3


def test_format_1_1_meshes_and_the_hood_response_time():
    analysis = FlameAnalysis.load(str(FIXTURE))
    e1, e2 = analysis.event("E1"), analysis.event("E2")
    assert (e1.data["version"], e2.data["version"]) == ("1.4.0", "1.0.0")
    hood = next(s for s in e1.series if s.id == "hood")
    assert hood.responseTime_s == pytest.approx(2.3)
    ref = next(s for s in e1.series if s.id == "reference")
    assert (ref.role, ref.quantity, ref.unit, ref.basis) == ("reference", "hrr", "kW", "convective")
    t_ref, v_ref = e1.read_series("reference")
    assert t_ref.tolist() == list(range(95, 109)) and v_ref.max() == pytest.approx(199.47)
    assert all(s.role != "reference" for s in e2.series)
    i = e1.stems.index("t_0101.50")
    vertices, faces = e1.mesh(i)
    hull = e1.hull(i)
    assert len(faces) > 1000 and faces.max() < len(vertices)
    # The surface wraps the hull: the same height, within a cell.
    assert abs(vertices[:, 2].max() - hull[:, 2].max()) < 0.06
    assert abs(vertices[:, 2].min() - hull[:, 2].min()) < 0.06
    assert e1.mesh(0)[0].shape == (0, 3)  # before the onset: an empty mesh


def test_synthetic_heat_flux_gauges_and_records():
    analysis = FlameAnalysis.load(str(FIXTURE))
    plan, event = analysis.site_plan(), analysis.event("E1")
    plan.validate_schema()  # sensors and the existing obstruction fit plan 1.2
    assert plan.format_version == "1.2.0"
    gauges = {o.id: o for o in plan.objects if o.type == "heatFluxSensor"}
    assert set(gauges) == {"gauge-near", "gauge-far"}
    for gid, _, pos in generator.GAUGES:
        gauge = gauges[gid]
        assert gauge.position == pytest.approx(pos)
        delta = generator.FIRE_CENTRE - gauge.position
        assert gauge.forward == pytest.approx(delta / np.linalg.norm(delta), abs=2e-6)
        assert gauge.water_cooled is True
    assert 2 <= np.linalg.norm(gauges["gauge-far"].position - generator.FIRE_CENTRE) <= 3
    flux = [s for s in event.series if s.quantity == "heatFlux"]
    assert [(s.id, s.object, s.value) for s in flux] == [
        ("near", "gauge-near", "near_kW_m2"), ("near2", "gauge-near", "near2_kW_m2"),
        ("far", "gauge-far", "far_kW_m2"),
    ]
    assert all(s.file == "series/heat_flux.csv" and s.time == "t_s" and s.unit == "kW/m2"
               and s.role == "measured" and "Synthetic" in s.note["en"] for s in flux)
    t, near = event.read_series("near")
    _, near2 = event.read_series("near2")
    _, far = event.read_series("far")
    assert t.tolist() == list(range(95, 109))
    assert t[0] < event.times[0] and t[-1] > event.times[-1]
    assert np.all(np.diff(t) == 1) and np.all(np.isfinite(near)) and np.all(np.isfinite(near2))
    assert np.any(near2[t < event.onset_s] < 0)
    assert t[np.isnan(far)].tolist() == [101]
    assert near.max() > near2.max() > np.nanmax(far) > 0
    assert all(s.quantity != "heatFlux" and s.object is None for s in analysis.event("E2").series)


def test_ir_fixture_radiant_power_and_edge_flag():
    analysis = FlameAnalysis.load(str(FIXTURE))
    event = analysis.event("E1")
    thermal = event.data["thermal"][0]
    assert thermal["camera"] == "ir" and analysis.site_plan().cameras["ir"].resolution == (240, 320)
    times = thermal["instants"]["t_s"]
    assert times == [99.5, 100, 100.5, 101, 102, 102.5, 103] and thermal["hold_s"] == 0.5
    outlines = event.outlines("ir")
    edge = [i for i, rings in enumerate(outlines) if any(np.any(r[:, 1] == 0) for r in rings)]
    assert edge == thermal["quality"]["outsideFrame"] == [3]
    t, power = event.read_series("radiant")
    assert np.isnan(power[t == 101.5]).all() and power[t == 101].item() > 0
    assert "thermal" not in analysis.event("E2").data


def test_mesh_files_round_trip_and_refuse_a_wrong_size(tmp_path):
    path = str(tmp_path / "m.ply")
    v = np.array([[0, 0, 0], [1, 0, 0], [0, 1, 0.5]], dtype=float)
    f = np.array([[0, 1, 2]])
    write_mesh(path, v, f)
    rv, rf = read_mesh(path)
    assert np.allclose(rv, v) and rf.tolist() == [[0, 1, 2]]
    with open(path, "ab") as fh:
        fh.write(b"\x00")
    with pytest.raises(FlameAnalysisError, match="bytes after the header"):
        read_mesh(path)


@pytest.mark.parametrize("change, message", [
    (lambda d: d["series"][1].update(responseTime_s=2.0), "series/1"),
    (lambda d: d["files"].update(mesh="mesh/{cam}/{stem}.ply"), "mesh"),
])
def test_the_1_1_schema_refuses(copy, change, message):
    edit_json(copy / "E1" / "event.json", change)
    with pytest.raises(FlameAnalysisError, match="schema validation") as caught:
        FlameAnalysis.load(str(copy)).event("E1")
    assert message in str(caught.value)


def test_a_1_0_event_cannot_carry_1_1_fields(copy):
    edit_json(copy / "E2" / "event.json", lambda d: d["files"].update(mesh="mesh/{stem}.ply"))
    with pytest.raises(FlameAnalysisError, match="schema validation"):
        FlameAnalysis.load(str(copy)).event("E2")


def test_check_counts_missing_meshes(copy):
    (copy / "E1" / "mesh" / "t_0101.50.ply").unlink()
    issues = [i for i in FlameAnalysis.load(str(copy)).check(deep=False) if i.code == "file"]
    assert any("mesh: 1 of 36 files missing" in i.message for i in issues)


# -- reader details ------------------------------------------------------------

def test_a_frame_holds_until_the_next_instant():
    event = FlameAnalysis.load(str(FIXTURE)).event("E1")
    first = event.times[0]
    assert event.index_at(first - 0.01) is None
    assert event.index_at(first) == 0
    assert event.index_at(first + 0.05) == 0
    assert event.index_at(event.times[-1] + 100) == len(event.times) - 1


def test_series_csv_rules(tmp_path):
    path = tmp_path / "s.csv"
    path.write_text("\ufefft,v\n0,1\n1,\n2,3.5\n", encoding="utf-8")
    t, v = read_series_csv(str(path), "t", "v")
    assert t.tolist() == [0, 1, 2] and v[0] == 1 and np.isnan(v[1]) and v[2] == 3.5
    path.write_text("t,v\ns,kW\n0,1\n", encoding="utf-8")
    with pytest.raises(FlameAnalysisError, match="row 2"):
        read_series_csv(str(path), "t", "v")
    path.write_text("t,v\n0,inf\n", encoding="utf-8")
    with pytest.raises(FlameAnalysisError, match="not finite"):
        read_series_csv(str(path), "t", "v")
    with pytest.raises(FlameAnalysisError, match="no column"):
        read_series_csv(str(path), "t", "w")


def test_templates_take_cam_and_stem_only():
    assert fill_template("frames/{cam}/{stem}.png", "a", "t_1") == "frames/a/t_1.png"
    with pytest.raises(FlameAnalysisError):
        fill_template("frames/{camera}/{stem}.png", "a", "t_1")
    with pytest.raises(FlameAnalysisError):
        fill_template("frames/{cam}/{stem}.png", "a", None)


# -- the schemas ---------------------------------------------------------------

@pytest.mark.parametrize("change, message", [
    (lambda d: d["files"].update(display="frames/{stem}.png"), "display"),
    (lambda d: d["series"][3].update(unit="kW"), "series/3"),
    (lambda d: d["series"][3].update(basis="convective"), "series/3"),
    (lambda d: d["series"][0].update(file="../outside.csv"), "series/0/file"),
    (lambda d: d["files"].update(hull="C:/hull/{stem}.npz"), "hull"),
    (lambda d: d.update(surprise=1), "surprise"),
    (lambda d: d.update(version="1.9.0"), "version"),
])
def test_the_event_schema_refuses(copy, change, message):
    edit_json(copy / "E1" / "event.json", change)
    with pytest.raises(FlameAnalysisError, match="schema validation") as caught:
        FlameAnalysis.load(str(copy)).event("E1")
    assert message in str(caught.value)


def test_the_analysis_schema_refuses_an_unknown_step(copy):
    edit_json(copy / "analysis.json", lambda d: d["steps"].update(tuning={"text": "x"}))
    with pytest.raises(FlameAnalysisError, match="schema validation"):
        FlameAnalysis.load(str(copy))


def test_the_schemas_are_mirrored_in_the_package_byte_for_byte():
    for name in ("flame-analysis-1.0.0", "flame-event-1.0.0", "flame-event-1.1.0", "flame-event-1.2.0", "flame-event-1.3.0", "flame-event-1.4.0", "flame-outlines-1.0.0"):
        normative = (ROOT / "schema" / (name + ".schema.json")).read_bytes()
        shipped = (ROOT / "python/fireplan/schemas" / (name + ".schema.json")).read_bytes()
        assert normative == shipped, name


# -- the checks ----------------------------------------------------------------

def codes(analysis, **kwargs):
    return sorted({i.code for i in analysis.check(**kwargs)})


def test_check_names_an_event_camera_missing_from_analysis(copy):
    edit_json(copy / "analysis.json", lambda d: d.update(cameras=d["cameras"][:2]))
    assert "camera-unknown" in codes(FlameAnalysis.load(str(copy)))


def test_check_names_a_site_plan_camera_that_does_not_exist(copy):
    edit_json(copy / "analysis.json", lambda d: d["cameras"][0].update(planCameraId="nope"))
    assert "plan-camera" in codes(FlameAnalysis.load(str(copy)))


def test_check_counts_missing_pictures_and_hulls(copy):
    (copy / "E2" / "frames" / "camB" / "t_0161.00.png").unlink()
    (copy / "E2" / "hull" / "t_0161.00.npz").unlink()
    issues = [i for i in FlameAnalysis.load(str(copy)).check(deep=False) if i.code == "file"]
    text = " ".join(i.message for i in issues)
    assert "camB display: 1 of 36 files missing" in text and "hull t_0161.00: missing" in text


def test_check_refuses_outlines_of_the_wrong_length(copy):
    edit_json(copy / "E2" / "outlines" / "camA.json", lambda d: d["outlines"].pop())
    issues = FlameAnalysis.load(str(copy)).check(deep=True)
    assert any("35 instants, the event has 36" in i.message for i in issues)


def test_check_warns_when_pictures_do_not_match_the_plan_camera(copy):
    edit_json(copy / "E2" / "event.json", lambda d: d["images"]["camA"].update(size_px=[480, 360]))
    issues = FlameAnalysis.load(str(copy)).check(deep=False)
    assert [i.severity for i in issues if i.code == "image-size"] == ["warning"]


def test_check_refuses_series_times_out_of_order(copy):
    path = copy / "E1" / "series" / "hood.csv"
    lines = path.read_text(encoding="utf-8").splitlines()
    lines[2], lines[3] = lines[3], lines[2]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    assert "series-time" in codes(FlameAnalysis.load(str(copy)), deep=False)


def test_check_refuses_a_closeup_that_leaves_the_picture(copy):
    def add(d):
        d["files"]["closeup"] = "frames/{cam}/{stem}.png"
        for cam, image in d["images"].items():
            image["closeup"] = {"rect_px": [0, 0, 10, 10], "display_px": [10, 10]}
        d["images"]["camA"]["closeup"]["rect_px"] = [200, 0, 100, 10]
    edit_json(copy / "E1" / "event.json", add)
    issues = [i for i in FlameAnalysis.load(str(copy)).check(deep=False) if i.code == "closeup"]
    assert len(issues) == 1 and "leaves the 240 x 180 picture" in issues[0].message


def test_paths_may_not_leave_the_analysis_folder(copy):
    edit_json(copy / "analysis.json", lambda d: d["events"][0].update(path="E1/../../E1/event.json"))
    with pytest.raises(FlameAnalysisError):
        FlameAnalysis.load(str(copy))


# -- outlines --------------------------------------------------------------------

def test_outlines_of_a_rectangle_a_hole_and_specks():
    m = np.zeros((12, 12), dtype=bool)
    m[2:10, 2:10] = True
    m[4:7, 5:8] = False          # a 3 x 3 hole
    m[0, 11] = True              # a speck: no area, left out
    m[0:12, 0] = True            # a one-pixel line: no area, left out
    assert trace_outlines(m) == [[2, 2, 9, 2, 9, 9, 2, 9], [5, 4, 7, 4, 7, 6, 5, 6]]


def test_outlines_follow_8_connected_regions():
    m = np.zeros((8, 8), dtype=bool)
    m[1:3, 1:3] = True
    m[3:5, 3:5] = True           # touches the first square at a corner only
    rings = trace_outlines(m)
    assert len(rings) == 1
    xs, ys = rings[0][0::2], rings[0][1::2]
    assert (min(xs), max(xs), min(ys), max(ys)) == (1, 4, 1, 4)


def test_outlines_of_two_regions_come_in_raster_order():
    m = np.zeros((10, 10), dtype=bool)
    m[6:9, 1:4] = True
    m[1:4, 6:9] = True
    rings = trace_outlines(m)
    assert [r[:2] for r in rings] == [[6, 1], [1, 6]]
