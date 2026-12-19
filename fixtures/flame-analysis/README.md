# Synthetic flame analysis test

A flame analysis folder ([CONVENTIONS.md section 13](../../CONVENTIONS.md); E1 is event
format 1.4.0, E2 is format 1.0.0, so both the earliest and current schemas are
exercised) made entirely by `tools/build_synthetic_flame_event.py` for the flame
analysis board's tests and as a public example. Nothing in it was measured or filmed,
and its numbers say nothing about any real fire or about any analysis method.

- `site.ftp.json`: a 0.4 m square pan, a back wall, a hood, two heat flux gauges
  (`gauge-near`, `gauge-far`) and four calibrated pinhole cameras: `camA` in front and
  `camB` at the side (240 × 180 px), `camC` high at the front left in portrait
  (135 × 240 px), and a fourth portrait MWIR camera `ir` (240 × 320 px). Their
  principal points are off centre on purpose, so calibrated projection is exercised.
- `E1` (format 1.4.0, three hull views `camA`, `camB`, `camC` plus thermal camera `ir`)
  and `E2` (format 1.0.0, `camA` and `camB` only): 36 instants each, every 0.1 s from
  0.5 s before the onset, on the test clock `t_clock` (onsets at 100 s and 160 s).
- `frames/`: pictures rendered by marching each pixel's ray through a seeded flame
  shape; `outlines/`: the rings of the pixels whose ray met the flame;
  `hull/`: the visual hull of the event's cameras carved from those masks on a 3 cm
  grid, so E2's two-camera hull is visibly larger than its flame.
- `E1/mesh/`: a smoothed surface of E1's hull per instant (naive surface nets on 6 cm
  cells, then Laplacian smoothing); E2 has none.
- `E1/thermal/`: seven synthetic radiometric temperature frames (`240 × 320` uint16
  decikelvin NPZ arrays) from 99.5 s to 103.0 s with a shutter gap at 101.5 s
  (`hold_s: 0.5`), outlines in `thermal/outlines.json`, and an `outsideFrame` flag on
  instant 3.
- `series/`: hull volume, surface area (exposed faces) and flame top per instant; a
  1 Hz "hood" made from the true flame volume (1800 kW/m³, one second late, through a
  first-order lag of 2.3 s, plus noise), whose lag E1 records as its response time;
  "estimates" from the hull volume (700 kW/m³) and area (35 kW/m²) averaged over five
  instants. E1 also carries a synthetic reference heat release rate
  (`series/reference.csv`), synthetic radiant power (`series/radiant.csv`) and three
  heat flux records across the two site-plan gauges (`series/heat_flux.csv`: two on
  `gauge-near`, one on `gauge-far`). These coefficients are invented for the test.

Regenerate from the repository root with `python tools/build_synthetic_flame_event.py`
(it needs the reader's dependencies, NumPy and jsonschema: `python -m pip install -e
./python`). The content comes out the same on every platform:
the text files byte for byte, the PNGs pixel for pixel and the NPZ files array for
array (compressed bytes vary with the zlib build).
`python/tests/test_flame_analysis.py` rebuilds each event and compares.
