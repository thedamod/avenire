<UI label="Reservoir mass curve" stateGroup="reservoir" fallback="At a release of 4 million m³ per season, starting with season 1, cumulative net flow is 0, −2, −5, −2, 2, 1, 0 million m³.">
:::js
const [release, setRelease] = useState(4)
const [start, setStart] = useState(0)
const inflows = [2, 1, 7, 8, 3, 3]
const positions = [0, 1, 2, 3, 4, 5]
const seasons = positions.map(i => (start + i) % 6)
const cumulative = [0, 1, 2, 3, 4, 5, 6].map(n => seasons.reduce((sum, s, i) => sum + (i < n ? inflows[s] - release : 0), 0))
const segment = x => Math.min(5, Math.max(0, Math.floor(x)))
:::
<Slider label="Release per season" value={release} min={2} max={5} step={0.5} unit="million m³" onChange={setRelease} />
<Tabs label="Starting season" options={["1", "2", "3", "4", "5", "6"]} value={start} onChange={setStart} />
<Plot y={cumulative[segment(x)] + (x - segment(x)) * (cumulative[segment(x) + 1] - cumulative[segment(x)])} xMin={0} xMax={6} yMin={Math.min(0, ...cumulative)} yMax={Math.max(0, ...cumulative)} xLabel="Seasons elapsed" yLabel="Cumulative net flow (million m³)" />
<Metric label="Net flow after six seasons" value={cumulative[6]} unit="million m³" />
</UI>

At each season boundary, add inflow minus release to the running total. Rotating the starting season changes the curve because it changes where you set the initial zero.

<UI label="Seasonal deficits and repeating-year storage" stateGroup="reservoir" fallback="At a release of 4 million m³ per season, deficits in seasons 1–6 are 2, 3, 0, 0, 1, 1 million m³. The required storage is 7 million m³, set by seasons 5 → 6 → 1 → 2. Above a release of 4 million m³ per season, no finite storage works.">
:::js
const [release, setRelease] = useState(4)
const [start, setStart] = useState(0)
const inflows = [2, 1, 7, 8, 3, 3]
const positions = [0, 1, 2, 3, 4, 5]
const seasons = positions.map(i => (start + i) % 6)
const intervals = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35]
const first = k => Math.floor(k / 6)
const length = k => k % 6 + 1
const seasonAt = (k, i) => (first(k) + i) % 6
const shortfalls = intervals.map(k => positions.reduce((sum, i) => sum + (i < length(k) ? release - inflows[seasonAt(k, i)] : 0), 0))
const storage = shortfalls.reduce((max, value) => Math.max(max, value), 0)
const sequence = k => positions.reduce((label, i) => i < length(k) ? label + (i === 0 ? "" : " → ") + (seasonAt(k, i) + 1) : label, "")
const worst = intervals.filter(k => shortfalls[k] === storage).reduce((label, k) => label + (label === "" ? "" : " / ") + sequence(k), "")
const feasible = 6 * release <= 24
:::
<Text value="Seasonal deficits (million m³)" />
<BarChart values={seasons.map(s => Math.max(0, release - inflows[s]))} labels={seasons.map(s => "Season " + (s + 1))} />
<Metric label="Required storage" value={feasible ? storage : "No finite storage works"} unit={feasible ? "million m³" : ""} />
<Text visible={feasible} value={"Worst shortfall intervals: " + worst} />
</UI>

The bars show each season’s deficit on its own. For storage, sum **release minus inflow** across each consecutive interval, so surplus seasons offset deficits within that interval. Checking every starting season and every length from one to six includes intervals that wrap into the next year. Every tied maximum is listed. The same intervals exist after rotation, so storage stays the same. Annual inflow is 24 million m³. When release exceeds 4 million m³ per season, each year draws down the reservoir further, so no finite capacity can sustain it.
