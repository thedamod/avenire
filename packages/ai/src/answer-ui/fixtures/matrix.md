# Solve a system by elementary row operations

The first three columns are coefficients of $x$, $y$ and $z$. The last column is the right-hand side. The starting matrix has a zero in the first pivot position, so choose a swap before dividing.

<UI label="Gaussian elimination workbench" fallback="Swap the first two rows to obtain a first pivot. The starting system has the solution x = 2, y = 1, z = 3.">
:::js
const original = [[0, 2, 1, 5], [1, -1, 2, 7], [2, 1, -1, 2]]
const rowNames = ["Row 1", "Row 2", "Row 3"]
const headings = ["x", "y", "z", "right-hand side"]
const [steps, setSteps] = useState([{ matrix: original, description: "Starting system" }])
const [target, setTarget] = useState(0)
const [source, setSource] = useState(1)
const [column, setColumn] = useState(0)
const [factor, setFactor] = useState(1)
const current = steps[steps.length - 1]
const matrix = current.matrix
const record = (next, description) => setSteps(prev => [...prev.slice(-11), { matrix: next, description }])
const edit = (row, cell, value) => record(
  matrix.map((entries, i) => i === row ? entries.map((entry, j) => j === cell ? value : entry) : entries),
  "Edited " + rowNames[row] + ", " + headings[cell]
)
const swap = () => record(
  matrix.map((entries, i) => i === target ? matrix[source] : i === source ? matrix[target] : entries),
  rowNames[target] + " ↔ " + rowNames[source]
)
const pivot = matrix[target][column]
const normalize = () => record(
  matrix.map((entries, i) => i === target ? entries.map(entry => entry / pivot) : entries),
  rowNames[target] + " divided by " + pivot.toFixed(3)
)
const add = () => record(
  matrix.map((entries, i) => i === target ? entries.map((entry, j) => entry + factor * matrix[source][j]) : entries),
  rowNames[target] + " plus " + factor.toFixed(3) + " × " + rowNames[source]
)
const display = value => Math.abs(value) < 0.0000001 ? "0.000" : value.toFixed(3)
const isIdentity = matrix.every((entries, row) =>
  headings.slice(0, 3).every((name, col) => Math.abs(entries[col] - (col === row ? 1 : 0)) < 0.0000001)
)
:::
<Table label="Current augmented matrix" headers={["x", "y", "z", "RHS"]} rows={matrix.map(entries => entries.map(entry => display(entry)))} />
<Metric label="Latest step" value={current.description} />
<Grid columns={2}>
  <Select label="Target row" options={rowNames} value={target} onChange={setTarget} />
  <Select label="Source row" options={rowNames} value={source} onChange={setSource} />
  <Select label="Pivot column" options={headings.slice(0, 3)} value={column} onChange={setColumn} />
  <NumberInput label="Source multiplier" min={-20} max={20} step={0.01} value={factor} onChange={setFactor} />
</Grid>
<Row>
  <Button label="Swap rows" onClick={swap} visible={source !== target} />
  <Button label="Divide target by pivot" onClick={normalize} visible={Math.abs(pivot) >= 0.0000001} />
  <Button label="Add scaled source to target" onClick={add} visible={source !== target && factor !== 0} />
</Row>
<Text value="Choose a nonzero pivot to divide the target row." visible={Math.abs(pivot) < 0.0000001} />
<Text value={"Solution: x = " + display(matrix[0][3]) + ", y = " + display(matrix[1][3]) + ", z = " + display(matrix[2][3])} visible={isIdentity} />
<Row>
  <Button label="Undo last step" onClick={setSteps(prev => prev.slice(0, -1))} visible={steps.length > 1} />
  <Button label="Reset system" onClick={setSteps([{ matrix: original, description: "Starting system" }])} />
</Row>
<Disclosure label="Edit the matrix">
  <Text value="Changing a cell changes the system. Undo restores the previous matrix. The workbench retains up to 11 undo steps." />
  <For each={matrix} as="entries" index="row">
    <Box>
      <Text value={rowNames[row]} />
      <Grid columns={2}>
        <For each={entries} as="entry" index="cell">
          <NumberInput label={rowNames[row] + " " + headings[cell]} min={-100} max={100} step={0.001} value={entry} onChange={value => edit(row, cell, value)} />
        </For>
      </Grid>
    </Box>
  </For>
</Disclosure>
</UI>
