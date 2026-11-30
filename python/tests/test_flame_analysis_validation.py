"""Shared reviewer corpus and format-boundary regressions, independent of review/."""
import builtins
import copy
import json
from pathlib import Path
import shutil

import numpy as np
import pytest

from fireplan.flame import read_frame
from fireplan.flame_analysis import (
    FlameAnalysis, FlameAnalysisError, _inside, _validate, ANALYSIS_FORMAT, EVENT_FORMAT,
    event_version_at_least, fill_template, read_mesh, read_series_csv, write_mesh, write_thermal_npz,
)

ROOT = Path(__file__).resolve().parents[2]
CORPUS = ROOT / "fixtures/flame-analysis-validation"
CASES = json.loads((CORPUS / "cases.json").read_text(encoding="utf-8"))
MESHES = json.loads((CORPUS / "meshes.json").read_text(encoding="utf-8"))
PATHS = json.loads((CORPUS / "paths.json").read_text(encoding="utf-8"))


@pytest.fixture
def folder(tmp_path):
    target = tmp_path / "analysis"
    shutil.copytree(CORPUS / "baseline", target)
    return target


def edit(path, mutate):
    data = json.loads(path.read_text(encoding="utf-8"))
    mutate(data)
    path.write_bytes((json.dumps(data) + "\n").encode("utf-8"))


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_shared_folder_verdicts(folder, case):
    for name in case["files"]:
        target = folder / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(CORPUS / "cases" / case["name"] / name, target)
    try:
        issues = FlameAnalysis.load(str(folder)).check(deep=True)
        accepted = not any(i.severity == "error" for i in issues)
    except FlameAnalysisError as exc:
        accepted, issues = False, str(exc)
    assert accepted == case["accept"], issues


@pytest.mark.parametrize("case", MESHES, ids=lambda c: c["name"])
def test_shared_ply_verdicts(case):
    path = CORPUS / "meshes" / (case["name"] + ".ply")
    if case["accept"]:
        vertices, faces = read_mesh(str(path))
        assert vertices.tolist()[0] == ([0, 0, 0] if case["name"] == "writer_fractional_faces" else [1, 2, 3])
        assert faces.tolist() == [[0, 1, 2]]
    else:
        with pytest.raises(FlameAnalysisError):
            read_mesh(str(path))


@pytest.mark.parametrize("case", PATHS, ids=lambda c: repr(c["path"]))
def test_shared_paths_in_schemas_and_runtime(folder, case):
    a = json.loads((folder / "analysis.json").read_text(encoding="utf-8"))
    e = json.loads((folder / "event.json").read_text(encoding="utf-8"))
    a["sitePlan"] = e["series"][0]["file"] = case["path"]
    operations = [lambda: _inside(str(folder), str(folder), case["path"]),
                  lambda: _validate(ANALYSIS_FORMAT, a, "analysis.json")]
    for version in ("1.0.0", "1.1.0", "1.2.0", "1.3.0", "1.4.0"):
        data = copy.deepcopy(e)
        data["version"] = version
        operations.append(lambda data=data: _validate(EVENT_FORMAT, data, "event.json"))
    for operation in operations:
        if case["accept"]:
            operation()
        else:
            with pytest.raises(FlameAnalysisError):
                operation()


@pytest.mark.parametrize("template", ["a//{cam}/{stem}", "{cam}/../{stem}", "a\n/{cam}/{stem}",
                                     "a/{unknown}/{stem}", "a/{cam}/{stem}}", "/{cam}/{stem}"])
def test_templates_validate_before_substitution(template):
    with pytest.raises(FlameAnalysisError):
        fill_template(template, "camA", "0")


def heat_flux_event(folder):
    data = json.loads((CORPUS / "cases/v12_heat_flux/event.json").read_text(encoding="utf-8"))
    shutil.copyfile(CORPUS / "cases/v12_heat_flux/site.ftp.json", folder / "site.ftp.json")
    (folder / "event.json").write_bytes((json.dumps(data) + "\n").encode("utf-8"))
    return data


@pytest.mark.parametrize("role", ["measured", "estimated"])
def test_heat_flux_with_or_without_object(folder, role):
    heat_flux_event(folder)
    edit(folder / "event.json", lambda d: d["series"][-1].update(role=role))
    analysis = FlameAnalysis.load(str(folder))
    assert analysis.event("E").series[-1].object == "gauge"
    assert analysis.check() == []
    edit(folder / "event.json", lambda d: d["series"][-1].pop("object"))
    analysis = FlameAnalysis.load(str(folder))
    assert analysis.event("E").series[-1].object is None
    assert analysis.check() == []


@pytest.mark.parametrize("version", ["1.0.0", "1.1.0"])
def test_old_events_refuse_both_1_2_additions(folder, version):
    data = heat_flux_event(folder)
    data["version"] = version
    del data["series"][-1]["object"]
    with pytest.raises(FlameAnalysisError, match="series/2/quantity"):
        _validate(EVENT_FORMAT, data, "event.json")
    data["series"].pop()
    data["series"][0]["object"] = "gauge"
    with pytest.raises(FlameAnalysisError, match="object.*unexpected"):
        _validate(EVENT_FORMAT, data, "event.json")


@pytest.mark.parametrize("change", [
    {"unit": "W/m2"}, {"role": "reconstructed"}, {"basis": "total"}, {"responseTime_s": 2},
    {"quantity": "hrr", "unit": "kW"}, {"object": ""}, {"object": "-gauge"}, {"object": "gauge\n"},
    {"object": "gauge space"}, {"object": "é"}, {"object": "g" * 65}, {"object": None}, {"object": 1},
])
def test_invalid_heat_flux_descriptor(folder, change):
    data = heat_flux_event(folder)
    data["series"][-1].update(change)
    with pytest.raises(FlameAnalysisError, match="series/2"):
        _validate(EVENT_FORMAT, data, "event.json")


def test_heat_flux_object_id_grammar(folder):
    data = heat_flux_event(folder)
    for object_id in ("0", "Gauge_1.2-3", "g" * 64):
        data["series"][-1]["object"] = object_id
        _validate(EVENT_FORMAT, data, "event.json")


def test_1_1_fields_stay_valid_in_1_2(folder):
    data = json.loads((folder / "event.json").read_text(encoding="utf-8"))
    data["files"]["mesh"] = "mesh/{stem}.ply"
    data["series"][0]["responseTime_s"] = 2
    for version in ("1.1.0", "1.2.0"):
        data["version"] = version
        _validate(EVENT_FORMAT, data, "event.json")


@pytest.mark.parametrize("deep", [False, True])
def test_series_objects_checked_separately_once_per_series(folder, deep):
    heat_flux_event(folder)
    def shared(d):
        s = d["series"][-1]
        d["series"].extend([{**s, "id": "second"}, {k: v for k, v in {**s, "id": "unlinked"}.items() if k != "object"}])
    edit(folder / "event.json", shared)
    assert FlameAnalysis.load(str(folder)).check(deep=deep) == []
    def broken(d):
        d["series"][-3]["object"] = "missing"
        d["series"][-2]["object"] = "camA"
    edit(folder / "event.json", broken)
    analysis = FlameAnalysis.load(str(folder))
    assert analysis.event("E").series[-3].object == "missing"  # parsing does not resolve the plan
    issues = analysis.check(deep=deep)
    assert [(i.severity, i.code, i.message, i.object_id) for i in issues] == [
        ("error", "series-object-missing", "Event E: series 'flux' names missing site plan object 'missing'", "E"),
        ("error", "series-object-type", "Event E: series 'second' object 'camA' must be a heat flux sensor", "E"),
    ]


def test_duplicate_series_checks_each_descriptor(folder):
    edit(folder / "event.json", lambda d: d["series"][1].update(id="hood"))
    (folder / "volume.csv").write_bytes(b"t,v\n0,-1\n1,-2\n")
    issues = FlameAnalysis.load(str(folder)).check(deep=False)
    duplicate = next(i for i in issues if i.code == "series-duplicate")
    assert "E" in duplicate.message and "hood" in duplicate.message
    assert any(i.code == "series-negative" for i in issues)


@pytest.mark.parametrize("mutate, codes", [
    (lambda e: e.update(id="different"), {"event-id"}),
    (lambda e: e["images"].update(extra=e["images"]["camA"]), {"images-cameras"}),
    (lambda e: e["files"].update(closeup="frames/{cam}/{stem}.png"), {"closeup"}),
    (lambda e: e["images"]["camA"].update(closeup={"rect_px": [240, 180, 10, 10], "display_px": [10, 10]}), {"closeup"}),
    (lambda e: e.update(quality={"noHull": [3], "outsideFrame": {"camZ": [999]}}), {"quality-camera", "quality-index"}),
    (lambda e: e.update(quality={"noHull": [0, 2], "outsideFrame": {"camA": [0, 2]}}), set()),
])
def test_file_independent_semantics_match_the_board(folder, mutate, codes):
    edit(folder / "event.json", mutate)
    issues = FlameAnalysis.load(str(folder)).event("E").check(deep=False)
    assert {i.code for i in issues if i.severity == "error"} == codes


def test_closeup_touching_the_picture_boundary_is_valid(folder):
    def mutate(e):
        e["files"]["closeup"] = "frames/{cam}/{stem}.png"
        e["images"]["camA"]["closeup"] = {"rect_px": [0, 0, 240, 180], "display_px": [240, 180]}
    edit(folder / "event.json", mutate)
    assert FlameAnalysis.load(str(folder)).check() == []


@pytest.mark.parametrize("quantity, unit", [("volume", "m3"), ("area", "m2")])
def test_negative_volume_and_area_but_signed_hrr_and_missing_values(folder, quantity, unit):
    edit(folder / "event.json", lambda e: e["series"][1].update(quantity=quantity, unit=unit))
    (folder / "series.csv").write_bytes(b"t,v\n0,-1\n1,\n")
    (folder / "volume.csv").write_bytes(b"t,v\n0,\n1,-1\n")
    assert [i.code for i in FlameAnalysis.load(str(folder)).check() if i.severity == "error"] == ["series-negative"]
    (folder / "volume.csv").write_bytes(b"t,v\n0,\n1,-0\n")
    assert FlameAnalysis.load(str(folder)).check() == []


@pytest.mark.parametrize("version", [[], {}, 1, None])
def test_wrong_version_type_is_an_issue(folder, version):
    edit(folder / "event.json", lambda d: d.update(version=version))
    issues = FlameAnalysis.load(str(folder)).check()
    assert any(i.code == "event" and "event.json" in i.message and "version" in i.message for i in issues)


@pytest.mark.parametrize("file", ["event.json", "series.csv", "outlines/camA.json"])
def test_undecodable_utf8_is_an_issue(folder, file):
    (folder / file).write_bytes(b"\xff")
    issues = FlameAnalysis.load(str(folder)).check()
    assert any(file.replace("/", "\\") in i.message.replace("/", "\\") for i in issues)


@pytest.mark.parametrize("file", ["event.json", "series.csv", "outlines/camA.json", "hull/0.npz"])
def test_unreadable_file_is_an_issue(folder, file, monkeypatch):
    original = builtins.open
    target = folder / file
    def denied(path, *args, **kwargs):
        if Path(path) == target:
            raise PermissionError("injected unreadable file")
        return original(path, *args, **kwargs)
    monkeypatch.setattr(builtins, "open", denied)
    issues = FlameAnalysis.load(str(folder)).check()
    assert any(target.name in i.message for i in issues)


@pytest.mark.parametrize("file", ["analysis.json", "event.json", "outlines/camA.json"])
def test_json_bom_is_accepted(folder, file):
    path = folder / file
    path.write_bytes(b"\xef\xbb\xbf" + path.read_bytes())
    assert FlameAnalysis.load(str(folder)).check() == []
    path.write_bytes(b"\xef\xbb\xbf" + path.read_bytes())
    if file == "analysis.json":
        with pytest.raises(FlameAnalysisError):
            FlameAnalysis.load(str(folder))
    else:
        assert any(i.severity == "error" for i in FlameAnalysis.load(str(folder)).check())


@pytest.mark.parametrize("constant", ["NaN", "Infinity", "-Infinity", "1e999"])
def test_nonfinite_json_is_an_issue(folder, constant):
    path = folder / "event.json"
    path.write_bytes(path.read_bytes().replace(b'"onset_s": 0', ('"onset_s": ' + constant).encode()))
    issues = FlameAnalysis.load(str(folder)).check()
    assert any("event.json" in i.message for i in issues)


@pytest.mark.parametrize("text, row", [('t,v\n\n0,1\n\n1,bad\n', 5), ('t,v\r\n\r\n0,1\r\n,\r\n', 4),
                                     ('t,v\r0,1\r\r0,2', 4), ('t,v\n\n0,"12', 3),
                                     ('t,v\n0,"1"x', 2)])
def test_csv_errors_name_physical_lines(folder, text, row):
    path = folder / "series.csv"
    path.write_bytes(text.encode())
    with pytest.raises(FlameAnalysisError, match="row {}".format(row)) as caught:
        read_series_csv(str(path), "t", "v")
    assert "series.csv" in str(caught.value)


@pytest.mark.parametrize("text", ["", "\n\r\n", "t,v\n\n"])
def test_csv_without_samples_is_refused(folder, text):
    path = folder / "series.csv"
    path.write_bytes(text.encode())
    with pytest.raises(FlameAnalysisError, match="no samples"):
        read_series_csv(str(path), "t", "v")


@pytest.mark.parametrize("record", [" ", ",", '\"\",\"\"'])
def test_csv_only_completely_empty_lines_are_skipped(folder, record):
    path = folder / "series.csv"
    path.write_bytes(('t,v\n0,1\n' + record + '\n1,2').encode())
    with pytest.raises(FlameAnalysisError, match="row 3"):
        read_series_csv(str(path), "t", "v")


def test_csv_decimal_quoting_and_multiline_physical_lines(folder):
    path = folder / "series.csv"
    path.write_bytes(b't,v\r0, " +1.2e2 " \r1,.5\r2,1.\r3,-0\r')
    assert read_series_csv(str(path), "t", "v")[1].tolist() == [120, 0.5, 1, -0.0]
    path.write_bytes(b'"t\ntime",v\n0,1\n\n1,bad')
    with pytest.raises(FlameAnalysisError, match="row 5"):
        read_series_csv(str(path), "t\ntime", "v")


@pytest.mark.parametrize("size, accepted", [(0.03, True), (0.03 * (1 + 0.5e-9), True),
                                         (0.03 * (1 - 0.5e-9), True), (0.03 * (1 + 2e-9), False), (0.015625, False)])
@pytest.mark.parametrize("empty", [False, True])
def test_every_hull_size_matches_even_when_empty(folder, size, accepted, empty):
    path = folder / "hull/1.npz"
    voxels, _ = read_frame(str(path))
    np.savez(path, voxels=np.empty((0, 3)) if empty else voxels, voxel_size=np.array(size))
    issues = FlameAnalysis.load(str(folder)).check()
    assert (not any("voxel_size" in i.message for i in issues)) == accepted


@pytest.mark.parametrize("vertices, faces", [
    ([[float("nan"), 0, 0]], []), ([[float("inf"), 0, 0]], []), ([[1e100, 0, 0]], []),
    ([[0, 0, 0]], [[0, 0, 1]]), ([[0, 0, 0]], [[-1, 0, 0]]),
    ([[0, 0, 0]], [[0.9, 0, 0]]), ([[0, 0, 0]], [[float("nan"), 0, 0]]),
])
def test_mesh_writer_refuses_invalid_geometry_before_writing(tmp_path, vertices, faces):
    path = tmp_path / "mesh.ply"
    path.write_bytes(b"keep")
    with pytest.raises(FlameAnalysisError):
        write_mesh(str(path), np.array(vertices), np.array(faces))
    assert path.read_bytes() == b"keep"


def test_default_npz_writer_is_byte_identical(tmp_path):
    from test_flame_analysis import generator
    writer = generator._synthetic_flame
    voxels = np.array([[0., 0., 0.]], dtype="<f8")
    implicit, explicit = tmp_path / "implicit.npz", tmp_path / "explicit.npz"
    writer.write_npz(implicit, voxels)
    writer.write_npz(explicit, voxels, voxel_size=writer.SIZE)
    assert implicit.read_bytes() == explicit.read_bytes()
    assert read_frame(str(implicit))[1] == writer.SIZE

THERMAL = json.loads((CORPUS / "thermal.json").read_text())


@pytest.fixture
def thermal_folder(folder):
    edit(folder / "analysis.json", lambda a: a["cameras"].extend(
        {"id": cid, "planCameraId": "camA"} for cid in ("ir", "ir2", "ir3", "ir4", "ir5")))
    def upgrade(e):
        e.update(version="1.3.0", thermal=[copy.deepcopy(THERMAL["thermal"])])
        e["series"].append({**e["series"][0], "id": "power", "quantity": "radiantPower", "role": "measured"})
        e["series"][-1].pop("basis", None)
    edit(folder / "event.json", upgrade)
    path = folder / "thermal"
    path.mkdir()
    for stem in ["a", "b"]:
        write_thermal_npz(path / (stem + ".npz"), np.ones((2, 3)))
    (path / "outlines.json").write_text(json.dumps({"format": "fireplan-flame-outlines", "version": "1.0.0",
        "size_px": [3, 2], "camera": "ir", "outlines": [[], []]}))
    return folder


@pytest.mark.parametrize("case", THERMAL["cases"], ids=lambda c: c["name"])
def test_thermal_corpus(thermal_folder, case):
    def mutate(e):
        keys = [int(k) if k.isdigit() else k for k in case["path"].split(".")]
        for k in keys[:-1]:
            e = e[k]
        if case.get("remove"):
            del e[keys[-1]]
        else:
            e[keys[-1]] = case["value"]
    edit(thermal_folder / "event.json", mutate)
    issues = FlameAnalysis.load(thermal_folder).check()
    assert (not any(i.severity == "error" for i in issues)) == case["accept"], issues


def test_thermal_writer(tmp_path):
    from zipfile import ZipFile, ZIP_DEFLATED
    path = tmp_path / "picture.npz"
    write_thermal_npz(path, np.array([[np.nan, 0, -1], [300.24, 312.16, 7000]]))
    with ZipFile(path) as z:
        assert [(i.filename, i.compress_type) for i in z.infolist()] == [("temperature_dK.npy", ZIP_DEFLATED)]
    with np.load(path) as z:
        a = z["temperature_dK"]
        assert a.dtype == np.uint16 and a.tolist() == [[0, 1, 1], [3002, 3122, 65535]]


@pytest.mark.parametrize("case", json.loads((CORPUS / "thermal-arrays/cases.json").read_text()), ids=lambda c: c["name"])
def test_thermal_npz_corpus(thermal_folder, case):
    from fireplan.flame_analysis import read_thermal_npz
    path = thermal_folder / "thermal/b.npz"
    shutil.copyfile(CORPUS / "thermal-arrays" / (case["name"] + ".npz"), path)
    analysis = FlameAnalysis.load(thermal_folder)
    assert [i.code for i in analysis.check(False)] == ["thermal-size"]
    issues = analysis.check(True)
    if case["accept"]:
        assert read_thermal_npz(path, [3, 2]).tolist() == [[0, 2932, 4000], [8192, 14732, 65535]]
        assert [i.code for i in issues] == ["thermal-size"]
    else:
        assert any(i.code == "thermal-file" and "b.npz" in i.message for i in issues)


def test_deep_thermal_outlines_and_missing_files(thermal_folder):
    (thermal_folder / "thermal/b.npz").unlink()
    edit(thermal_folder / "thermal/outlines.json", lambda o: o.update(size_px=[2, 3]))
    a = FlameAnalysis.load(thermal_folder)
    assert {i.code for i in a.check(False)} == {"thermal-file-missing", "thermal-size"}
    assert {i.code for i in a.check(True)} == {"thermal-file-missing", "thermal-size", "thermal-outlines"}


@pytest.mark.parametrize("version", ["1.0.0", "1.1.0", "1.2.0"])
def test_radiant_power_requires_1_3(thermal_folder, version):
    def downgrade(e):
        e.pop("thermal")
        e["version"] = version
    edit(thermal_folder / "event.json", downgrade)
    assert any(i.severity == "error" and "quantity" in i.message for i in FlameAnalysis.load(thermal_folder).check())


@pytest.mark.parametrize("version", ["1.0.0", "1.1.0", "1.2.0", "1.3.0"])
def test_reference_role_requires_1_4(folder, version):
    data = json.loads((CORPUS / "cases/v14_reference_hrr/event.json").read_text(encoding="utf-8"))
    data["version"] = version
    with pytest.raises(FlameAnalysisError, match="series/2/role"):
        _validate(EVENT_FORMAT, data, "event.json")


def test_1_4_reference_basis_and_earlier_features(thermal_folder):
    data = json.loads((thermal_folder / "event.json").read_text(encoding="utf-8"))
    data["version"] = "1.4.0"
    data["files"]["mesh"] = "mesh/{stem}.ply"
    data["series"][0]["responseTime_s"] = 2.0
    data["series"].append({
        "id": "ref", "label": "Reference", "role": "reference", "quantity": "hrr",
        "unit": "kW", "basis": "total", "file": "series.csv", "time": "t", "value": "v",
    })
    _validate(EVENT_FORMAT, data, "event.json")
    data["series"][-1]["basis"] = "convective"
    _validate(EVENT_FORMAT, data, "event.json")
    del data["series"][-1]["basis"]
    _validate(EVENT_FORMAT, data, "event.json")
    assert event_version_at_least("1.4.0", "1.3.0")
    assert event_version_at_least("1.3.0", "1.3.0")
    assert not event_version_at_least("1.2.0", "1.3.0")
    assert not event_version_at_least("1.9.0", "1.0.0")
