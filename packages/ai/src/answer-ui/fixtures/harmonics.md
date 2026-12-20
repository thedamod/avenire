# Build a waveform from harmonics

A sine at three times the fundamental frequency completes three cycles while the fundamental completes one. Build the sum, then test which controls change its shape and which change its energy.

<UI label="Fourier synthesis" fallback="The default sum uses the first, third and fifth harmonics with amplitudes 1, 0.33 and 0.20. The even harmonic is off. Adding a second harmonic breaks the waveform’s half-period sign symmetry.">
:::js
const defaults = [
  { id: "fundamental", order: 1, amplitude: 1, phase: 0 },
  { id: "second", order: 2, amplitude: 0, phase: 0 },
  { id: "third", order: 3, amplitude: 0.33, phase: 0 },
  { id: "fifth", order: 5, amplitude: 0.2, phase: 0 }
]
const [partials, setPartials] = useState(defaults)
const edit = (id, key, value) => setPartials(parts => parts.map(part =>
  part.id === id ? { ...part, [key]: value } : part
))
:::
<Grid columns={2}>
  <For each={partials} as="part" trackBy="id">
    <Box>
      <Text value={"Harmonic " + part.order} />
      <Slider label={"Harmonic " + part.order + " amplitude"} min={0} max={1.5} step={0.01} value={part.amplitude} onChange={value => edit(part.id, "amplitude", value)} />
      <NumberInput label={"Harmonic " + part.order + " phase (degrees)"} min={-180} max={180} step={1} value={part.phase} onChange={value => edit(part.id, "phase", value)} />
    </Box>
  </For>
</Grid>
:::js
const component = (part, time) =>
  part.amplitude * Math.sin(Math.PI * (2 * part.order * time + part.phase / 180))
const rms = Math.sqrt(partials.reduce((energy, part) => energy + part.amplitude ** 2 / 2, 0))
const scale = Math.max(1.5, partials.reduce((total, part) => total + part.amplitude, 0))
const wave = time => {
  let sum = 0
  for (const entry of partials) sum += component(entry, time)
  return sum
}
:::
<Plot label="Sum over one fundamental period" xMin={0} xMax={1} yMin={-scale} yMax={scale} xLabel="Time (periods)" yLabel="Amplitude" y={wave(x)} />
<Metric label="RMS amplitude" value={rms.toFixed(3)} />
<Button label="Reset harmonics" onClick={setPartials(defaults)} />
<Disclosure label="Check your prediction">
  <Text value="Change the phase of harmonic 3 while keeping amplitudes fixed. The shape changes, but RMS over a whole period stays the same because distinct harmonics are orthogonal." />
  <Text value="With harmonic 2 off, a shift by half a period reverses the sign of every remaining term. Turn harmonic 2 up to see that symmetry break." />
</Disclosure>
</UI>
