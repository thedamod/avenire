# Time a synthetic ECG trace

Place each caliper on the top of an R peak, the tallest spike in each repeated pulse. Measure adjacent peaks first. Then span all three peaks and count the two intervals between them.

<UI label="Synthetic ECG calipers" fallback="The three R peaks occur at 0.48, 1.28 and 2.08 seconds. The interval is 800 ms, which gives 75 beats per minute in this simulated trace.">
:::js
const [left, setLeft] = useState(80)
const [right, setRight] = useState(370)
const [intervals, setIntervals] = useState(1)
const milliseconds = (right - left) * 4
const perBeat = milliseconds / intervals
const verticals = [0, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600]
const beat = "m -80 110 l 34 0 q 8 -14 16 0 l 15 0 l 6 10 l 9 -76 l 11 99 l 9 -33 l 12 0 q 18 -32 36 0"
const starts = [120, 320, 520]
const limit = (x, min, max) => Math.max(min, Math.min(max, Math.round(x)))
const moveLeft = x => setLeft(limit(x, 0, right - 1))
const moveRight = x => setRight(limit(x, left + 1, 600))
:::
<Diagram label="Three synthetic ECG beats and two time calipers" width={600} height={180} zoomable={true}>
  <For each={verticals} as="tick">
    <Line x1={tick} x2={tick} y1={149} y2={157} />
  </For>
  <Line x1={0} x2={600} y1={157} y2={157} />
  <Line x1={0} x2={40} y1={110} y2={110} />
  <For each={starts} as="peak">
    <Path d={"M " + peak + " 0 " + beat + (peak < 520 ? " h 52" : " h 12")} />
  </For>
  <Label x={5} y={175} value="0 ms" />
  <Label x={510} y={175} value="2400 ms" />
  <Line x1={left} x2={right} y1={24} y2={24} />
  <Line x1={left} x2={left} y1={24} y2={150} />
  <Line x1={right} x2={right} y1={24} y2={150} />
  <Point label="Left caliper" x={left} y={24} onChange={position => moveLeft(position[0])} />
  <Point label="Right caliper" x={right} y={24} onChange={position => moveRight(position[0])} />
</Diagram>
<Grid columns={2}>
  <NumberInput label="Left caliper (ms)" min={0} max={(right - 1) * 4} step={4} value={left * 4} onChange={value => moveLeft(value / 4)} />
  <NumberInput label="Right caliper (ms)" min={(left + 1) * 4} max={2400} step={4} value={right * 4} onChange={value => moveRight(value / 4)} />
  <NumberInput label="Intervals spanned" min={1} max={2} step={1} value={intervals} onChange={value => setIntervals(limit(value, 1, 2))} />
</Grid>
<Row>
  <Metric label="Elapsed time" value={milliseconds} unit="ms" />
  <Metric label="Mean interval" value={perBeat.toFixed(0)} unit="ms" />
  <Metric label="Simulated rate" value={(60000 / perBeat).toFixed(1)} unit="bpm" />
</Row>
<Hint label="Check your placement">
  <Text value="Each division on the time ruler is 200 ms. The first and second R peaks are four divisions apart. Measuring from the first to the third peak doubles the elapsed time, so divide by two before calculating the rate." />
</Hint>
</UI>
