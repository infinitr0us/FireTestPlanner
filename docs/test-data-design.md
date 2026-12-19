# Measured test data on the instruments

Released in v0.8.0 (plan format 1.6). [CONVENTIONS section 12](../CONVENTIONS.md#12-test-data-16)
is the binding reference for the format and series API.

## What it is for

A plan predicts a gauge's incident flux and a bead's plume temperature, and gives
the burner's design heat release rate. After the test, **Test data…** can show
three series side by side on the same instrument.

- **planned** (the plan's own correlation, CONVENTIONS section 5b),
- **simulated** (an FDS device of the same instrument),
- **measured** (a data-acquisition channel).

It also gives the crew an instrument schedule to wire the logger from.

## What the data looks like

A test's data arrives in one of four shapes. The reader detects the shape and shows
its guess; every guess can be overridden.

| Shape | Recognised by | Header | Time |
|---|---|---|---|
| **Logger export, paired time** | header cells `<name>_Time` (optionally with a trailing `*`) beside `<name>` | one row of names | a time column per channel, seconds from the start of logging |
| **Processed sheet** | several header rows above the first row whose leading cells are numbers | names in one of them, units in another (`[kW/m2]`, `[C]`) | one time column for the sheet, often already shifted to ignition |
| **FDS output** (`_devc.csv`, `_hrr.csv`) | first row of units starting `s`, second row starting `Time` | names in row 2, units in row 1 | the first column, seconds from the start of the simulation |
| **Plain table** | one header row | names in row 1, optional units in row 2 | [detected time column](test-data-readers.md#detection-decisions), falling back to the first |

A workbook holds several sheets, typically a raw logger sheet and hand-processed ones.
A source names the sheet it reads. Cells hold cached values: formulas are never
evaluated, and an error value (`#NUM!`, `#DIV/0!`) or an empty cell is a missing
sample, not zero. A time column that stops increasing (formula rows filled past the
end of the data are common) ends the series there, and the reader says at which row.

Supported files: `.xlsx` and `.xlsm` (Office Open XML), `.csv`, `.tsv` and `.txt`.
Not `.xls` (the binary format) or `.ods`: the reader says so and asks for one of the
others. Neither engine gains a dependency: an `.xlsx` is a ZIP of XML, the editor
already reads ZIP for flame frames, and Python has `zipfile` and `xml.etree`.

## The model (format 1.6)

Each entry in the root `testData` array is a **source**. Here is the FDS entry
from [the example plan](../fixtures/test-data/test-data.ftp.json). Its manifest
describes both mapped channels, a gauge and the first bead of a rake.

```json
{
  "id": "fds",
  "name": "Synthetic FDS",
  "role": "simulated",
  "file": { "id": "fds-file", "kind": "spreadsheet", "path": "room-test_devc.csv" },
  "table": {
    "sheet": null, "shape": "fds", "headerRow": 2, "unitsRow": 1,
    "dataRow": 3, "timeColumn": 0
  },
  "channels": [
    { "channel": "HF east", "object": "hf-east" },
    { "channel": "TC low", "object": "tc-tree", "bead": 0 }
  ],
  "manifest": {
    "size": 5547, "modified": null, "rows": 63,
    "channels": [
      { "name": "HF east", "unit": "kW/m2", "samples": 61, "t0": 0, "t1": 600 },
      { "name": "TC low", "unit": "°C", "samples": 61, "t0": 0, "t1": 600 }
    ]
  }
}
```

Decisions, and why:

- **A root-level list, not an object.** A data file is not anywhere in the room. As an
  object it would need a transform it does not have, a place in the scene graph and
  the outliner, and every spatial code path would learn to skip it. Its `file` is the
  existing `linkedFile` definition, so Save As rebases it like every other link
  ([CONVENTIONS section 10](../CONVENTIONS.md#10-linked-test-files-13)).
- **The mapping lives on the source, not on the instrument.** One instrument is
  usually recorded by one logger channel and simulated by one FDS device: two sources,
  each saying which of its columns is which instrument. Linking a second run of the
  same test is then one more source with its own mapping, and removing a source
  removes everything it brought.
- **A channel maps to an object, and to a bead of a rake.** The quantity is the
  object's: kW/m² for a gauge, °C for a bead, kW for a burner, m/s for a
  velocity probe, and kg for a load cell. Gas sampling retains the column's own
  unit, shown from the manifest in the inspector. `scale` and `offset`
  turn the column's own unit into it (`value = raw × scale + offset`), so a gauge
  logged in volts plots in kW/m² once its calibration constant is entered. A channel
  name carrying a constant in a recognisable form (`23.17kW/m2permV`) pre-fills it.
- **The plan stores the reference, the mapping and a manifest, never the samples.**
  The same rule as voxel sequences (CONVENTIONS section 11), for the same reason: a
  test's data is megabytes, and the plan is a diffable file. The manifest records what
  was read (size, modification time, rows, each mapped channel's unit, count and time
  span), so reopening a plan whose file has changed says so instead of silently
  plotting something else. **Share…** can embed loaded, mapped series for offline
  viewing, subject to the limits in CONVENTIONS section 12.
- **Plan time is seconds from ignition.** The source's `timeOffset_s` is the
  file time at ignition. The offset on the file link stays reserved. A processed
  sheet already shifted to ignition has 0; a logger sheet that started seven minutes
  early has 420. The flame playback clock, the burner's reconstruction plot and these
  series share that axis, so a cursor in one is a cursor in all.
- **Missing is missing.** No interpolation, no resampling between sources, no
  smoothing: each series is plotted on its own times. The plot reports gaps.

### Model implementation decisions

- `table.unitsSheet` is omitted for no metadata fallback, a sheet name for one
  metadata sheet, or null for merging the workbook. It is absent on delimited
  sources. The saved layout is authoritative, including overridden rows and columns.
- Thermocouples require an explicit bead, including 0 for a single bead; other
  instruments omit it. Duplicate object/bead targets within one source are warnings
  while editing and errors during extraction. One channel can map to distinct targets.
- Source files cannot carry `plot` or `sequence`. The inherited link-level offset
  stays reserved; only the source-level offset is applied, by subtraction.
- Calibration coefficients, time offsets and manifest values keep recorded precision.
  Negative non-zero scale is allowed. Output unit spellings are `kW/m2`, `°C`, `kW`, `m/s`, `kg`, or the gas column unit
  (null when unstated).
- Manifest rows count the dense grid, including headers and trailing formulas.
  Manifest channels are unique by extracted name and describe raw units/file times.
  Zero samples require null endpoints, one sample equal endpoints, and multiple
  samples increasing finite endpoints. No read automatically refreshes the manifest.
- TS `sourceSeries(source, grid, {channels, targets})` accepts metadata units and
  target units separately. `targetUnits(plan.objects)` supplies target units; object
  IDs alone cannot distinguish a calibrated gauge from a burner. A mapping with a
  bead can infer °C; other mappings require the target map. Keys encode the JSON
  tuple `[objectId, beadOrNull]`. Python resolves target units from the plan and
  returns one series per source for the requested object and exact bead.
- Manifest helpers accept metadata units in `fileInfo.units`; mismatch checks use
  `fileInfo.table` for the saved layout, falling back to detection if absent.
- Min/max decimation partitions interior sample indices, preserves endpoints and
  extrema in time order, and returns `{t, values}` float64 arrays. Budgets below 2
  or non-integer budgets are errors; odd budgets may leave a slot unused.
- The model fixture reuses the reader fixtures. Its FDS device names `HF east` and `TC low`
  equal the mapped object names; `TC low` names the five-bead rake and maps bead 0.
  The existing CSV has no HRR channel, so the fixture burner has no mapped series.
  Independent tests exercise burner calibration and kW output.

### Additional mapping targets (1.7)

`velocityProbe`, `gasSampling` and `loadCell` use the existing 1.6 mapping shape,
without a bead index. All are checked by `test-data-dangling` and have no planned
prediction: `plannedValue` returns a null value with a note, and no planned series is drawn.
A gas target uses null in `targetUnits` to select the column's original unit rather
than inventing a concentration scale. Calibration still applies to values.

The one-target-per-source rule is unchanged. Multiple species at one sampling
point do not introduce a species dimension into mappings. Use separate sources or
objects for simultaneous species channels. Automatic FDS-name suggestions omit
ambiguous multiple gas channels rather than choosing a species silently.

## In the editor

- **Test data…** in the toolbar opens the sources: add a file, pick the sheet, check the
  detected shape against a preview of the first rows, set the ignition offset, and map
  channels to instruments in a table (channel, unit, span → instrument, bead, scale).
  For FDS output the editor suggests unambiguous matches to instrument names and exported
  FDS device IDs (see [CONVENTIONS section 9](../CONVENTIONS.md#9-reading-fds-input-12)).
- **Selecting an instrument** with mapped series shows its plot in the viewport's
  upper right, the place the burner's reconstruction plot already uses: measured and
  simulated series, the planned value as a dashed line labelled as such, and for a
  gauge its full-scale range. A rake plots one line per bead and source, coloured
  by height, with the source told apart by dash, never by hue alone. A burner
  plots measured and simulated heat release rate against its design value.
- For automatic reads and browser file selection, see
  [CONVENTIONS section 10](../CONVENTIONS.md#10-linked-test-files-13).
- The drawing's **Download schedule (CSV)** lists cameras, gauges, individual
  beads, velocity probes, gas sampling points and load cells with their positions,
  applicable instrument details and mapped channels.

### Editor plumbing

`main.ts` owns one `TestDataStore` alongside `FlameStore`. The test-data store
subscribes to the document store itself: mapping, calibration and target edits
rederive from cached grids; file or table changes invalidate that source. A changed
`documentId` clears all entries, including pending reads. Local desktop reads are
queued after a page yield. Network paths use the existing `isNetworkPath` predicate
and wait for `load`; browser sources wait for `attachFile`. Desktop open already
resolves paths with `mapLinkedPaths`, including paths relative to a network plan.

The UI uses the instance from `main.ts`. The public API lives in
`web/src/state/test-data-store.ts`.

```ts
new TestDataStore(store: Store, reader?: TestDataReader)
setReader(reader?: TestDataReader): void
get(sourceId: string): TestDataEntry | undefined
seriesFor(objectId: string, bead?: number): Series[]
subscribe(listener: () => void): () => void
load(sourceId: string): Promise<TestDataEntry>
attachFile(sourceId: string, file: File): Promise<TestDataEntry>
attachBytes(sourceId: string, name: string, data: TestDataBytes): Promise<TestDataEntry>
draftFromFile(name: string, bytes: Uint8Array, options?: DraftOptions): Promise<Draft>
attachEmbedded(sourceId: string, series: Series[]): void
clear(): void
dispose(): void
```

`TestDataReader` is `(path: string) => Promise<TestDataBytes>`, where the result is
`{bytes: Uint8Array, modified: string | null}`. The constructor and `setReader`
enable automatic local loading. Explicit reads reject on failure and expose the
reason through the entry's `error`. `load` joins a pending read and returns an
already loaded entry. `attachFile` and `attachBytes` replace the entry's data.
`clear` cancels adoption of pending reads; `dispose` also unsubscribes.
Completed entries survive undoable source removal within the same plan. Attached
browser Files or supplied bytes are retained for table changes, so changing the
sheet does not require another file selection. Changing the linked path does.

Entries expose `status`, `series`, `mismatches`, optional `grid`, `units`,
`unitsGrid`, `fileInfo` and `error`. Status is `unloaded`, `needs-load`, `needs-file`,
`loading`, `loaded`, `embedded` or `error`. `unitsGrid` exists when one metadata
sheet was selected; workbook-wide metadata retains the merged `units` map.
`seriesFor` returns sources in document order and uses an exact bead match; pass
0 for a single thermocouple. Deleted or incompatible targets produce no series.
Reading a file leaves the manifest unchanged. See Editor UI for the edits that update it.

Drafts contain `name`, `size`, `sheets`, `defaultSheet`, `defaultSheetIndex`,
`preview`, `channels`, `shiftHint` and `suggestedMappings`. Each sheet includes its
`table`, full `grid`, metadata `units`, first 12 rows as `preview`, `channelCount`,
channel summaries and reader warnings. Summaries carry `name`, `unit`, `samples`,
`span: [t0, t1] | null` and `calibration`. Hints are advisory. No-series files have
a null default index. The standalone `draftFromFile(name, bytes, doc?)` helper is
in `io/test-data-sources.ts`; the store method supplies the active plan for FDS
suggestions. Exact instrument names map directly, with a bare thermocouple name
selecting bead 0 as in the model fixture. Rake names suffixed `_1`, `_2`, etc.
select the corresponding bead. Ambiguous instrument names produce no suggestion.

`embedTestData(doc, id => testDataStore.get(id))` in `io/test-data-embed.ts` returns
`{payload, bytes, included, omitted, unloaded, warnings}`. The `included`,
`omitted` and `unloaded` lists contain source IDs. CONVENTIONS section 12
specifies the size limits, the order in which sources are considered and the
warning for omitted sources. The HTML-only
`embeddedTestData` block is stripped before plan validation.
Embedded samples are already calibrated and decimated: edits can reuse included
channels, but a channel that was not embedded requires the original file.

`plannedValue` in `core/planned-value.ts` returns null for an unsupported target.
A valid target with no applicable prediction returns `{value: null, unit, note}`,
so the plot can explain why there is no planned line. `instrumentScheduleCsv` in
`core/instrument-schedule.ts` returns a BOM-prefixed, CRLF CSV. Bead IDs use
`objectId[zeroBasedBead]`; names use one-based suffixes for rakes. Positions and
aim points use the requested display unit, and facing comes from the authoritative
quaternion. The Drawing button uses the normal browser download or the desktop
CSV save route.

### Editor UI

**Test data…** in the toolbar opens a native modal dialog (`ui/test-data.ts`), the
same frame as the FDS export preview. Opening it pauses playback and suspends the
viewport; Escape closes it and returns the keyboard to the toolbar. While it is open,
Ctrl+Z / Ctrl+Y undo and redo plan edits unless a text field has focus.

- **The sources list** shows each source's role, file, sheet and ignition offset, its
  session status (loaded, needs the file in this browser tab, waits for Load data on a
  network share, reading, error) and how many of its mappings plot. A loaded file that
  differs from the manifest lists the reasons, with **Accept the file as read**. The
  source's own `test-data-dangling` and `test-data-duplicate` findings are repeated on
  its card. A browser tab offers **Choose file…** (a file input, so a session can
  attach files without a native dialog); the desktop offers **Reload**, or **Load
  data** for a network path. Reading a file is never an edit.
- **Add a source** picks a file (the native picker through the bridge, or a file
  input), drafts every sheet with a progress bar and Cancel (`DraftOptions` on
  `draftFromFile`: `onProgress` before each step, `signal` aborting at the next one),
  and opens the editor on a pending source. Nothing changes in the plan until **Add
  source**, which adds the source, its mappings and a manifest computed from the read
  as one edit, then attaches the bytes already read. The default sheet, the detected
  layout, `unitsSheet: null` for workbooks, the role (simulated for FDS output) and
  the name (the file name) come from the draft; exact FDS names are pre-selected and
  marked *suggested*.
- **The editor** sets name, role and ignition offset (with the workbook's shift hint
  as one click, naming its sheets), the sheet, shape, names, units and first data rows
  and time column, against a preview of the sheet that marks the names, units and
  first data rows and the time columns in text, not colour alone. A draft of the file
  is kept for the session, so changing the sheet never reads the file again; an
  existing source without one works on its loaded sheet and offers **Read all
  sheets…**. Without the file, the mapping table lists the manifest's channels.
- **Mapping** is a table of channel, unit, samples, file-time span and an instrument
  select (gauges, every bead labelled with its rake and height in display units,
  velocity probes, gas sampling points, load cells and burners for HRR), scale
  and offset, with a filter. Mapping a gauge pre-fills the
  constant from the channel name (`23.17 kW/m² per mV, from the channel name`), or 1
  for a channel already in kW/m²; other targets keep the row's calibration. A row says
  when the channel's unit is not the target's and nothing converts it, when two
  channels map one target, and when its target is gone.

Every change to an existing source is one undoable edit, and keeps the manifest
valid. A mapping edit keeps the recorded entries and describes a newly mapped channel
from the file as read (`updateManifestChannels`); it does not refresh size or time.
A layout or sheet change describes a different read, so it records the manifest
again from that read and drops mappings whose channels the layout does not have,
saying how many. **Accept the file as read** records the manifest from the loaded
file (dropping mappings whose channels are gone). Removal is one edit, and an
emptied list is omitted.

Checks: a test data finding carries the source's `sourceId` (an editor-only field on
`Issue`, not in Python), and clicking it opens the dialog at that source with the
first flagged mapping in view and focused.

**Plots** share the viewport panel the reconstruction CSV uses (`ui/plot-panel.ts`):
one panel for the selected object, with a Reconstruction / Test data selector when a
burner has both. The test data plot (`ui/instrument-plot.ts`) draws plan time from
ignition, in minutes when the span passes 30 min. A gauge or burner draws measured
series solid in `--plot-primary` and simulated dashed in `--plot-secondary`; a rake
draws one line per bead and source, coloured by height rank on the ordinal
`--plot-ramp-*` ramp, with the source still told by dash. The planned value is a
long-dashed line labelled Planned (per bead on a rake, in the bead's colour, the
highest one labelled); a null planned value is explained under the plot. A gauge's
range is a dotted line labelled Range while it is at most twice the plotted maximum,
and otherwise an off-scale label, so it never flattens the data. The legend is also
the readout: each series' last sample at or before the cursor, and none outside its
span. A run of samples breaks where the step exceeds three times the series' median
step, and missing samples are counted under the plot. A loaded flame sequence drives
the cursor through the shared clock, and the slider seeks it. A source whose file
differs from its manifest, or that maps the object but is not loaded, says so.

## In Python

Run this example from the repository root with `fireplan` installed. Read
the logger sheet directly to see raw channel units and file times. The plan
then gives calibrated series in seconds from ignition, one per matching source.

```python
from pathlib import Path
from fireplan import Plan, tables, xlsx

folder = Path("fixtures/test-data")
raw = (folder / "logger-export.xlsx").read_bytes()
grid = xlsx.read_sheet(raw, "Log")
layout = tables.detect_shape(grid)
result = tables.extract_series(grid, layout, xlsx.workbook_channel_units(raw))
channel = result.channels[0]
print(channel.name, channel.unit, channel.t[0], channel.values[0])

plan = Plan.load(folder / "test-data.ftp.json")
for series in plan.series("hf-east"):
    print(series.source, series.role, series.unit, series.t[0], series.values[0])
```

## Parity

Both engines read the same synthetic fixtures (`fixtures/test-data/`: a workbook with a
paired-time logger sheet and a processed sheet with several header rows, error cells
and rows filled past the data, an FDS `_devc.csv`, a plain CSV), and an
`expected.json` pins names, units, counts, first and last samples and warnings for
both suites. The [fixture builders](test-data-readers.md#reader-bounds-and-fixtures)
use only synthetic channels.

## Deferred

- `.xls` and `.ods`.
- A time-of-day time column (absolute clock times rather than seconds).
- Derived channels (a gauge computed from two thermocouples, an HRR computed from gas
  analysis). The processed sheet that computed them is the place they come from.
- Video synchronisation: the clock takes a video follower without change.
