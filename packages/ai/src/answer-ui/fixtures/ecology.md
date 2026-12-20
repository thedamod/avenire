Rarefaction asks how many taxa you’d expect to detect if you drew a fixed number of records at random without replacement. Edit the counts, then choose a sample size to see which taxa contribute most to expected richness.

<UI label="Wetland rarefaction" fallback="With counts 12, 6, 3, and 3, a draw of one record detects exactly one taxon on average. The four detection probabilities are 50%, 25%, 12.5%, and 12.5%.">
:::js
const [counts, setCounts] = useState([12, 6, 3, 3])
const taxa = ["Taxon 1", "Taxon 2", "Taxon 3", "Taxon 4"]
:::
<For each={taxa} as="taxon" index="i">
  <NumberInput label={taxon + " count"} value={counts[i]} min={0} max={20} step={1} onChange={n => setCounts(old => old.map((c, j) => j === i ? n : c))} />
</For>
:::js
const total = counts.reduce((sum, c) => sum + c, 0)
const limit = Math.min(10, total)
const [chosen, setChosen] = useState(1)
const sample = Math.min(chosen, limit)
:::
<Slider label="Sample size to inspect" value={Math.max(1, sample)} min={1} max={Math.max(1, limit)} step={1} unit="records" onChange={setChosen} visible={limit > 1} />
<Metric label="Total available" value={total} unit="records" />
<Text value="The site is empty. No positive sample size is possible, and a sample of zero records detects zero taxa." visible={limit === 0} />
:::js
const sizes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter(n => n <= limit)
const detection = (c, n) => {
  if (n > total - c) return 1
  return 1 - sizes.filter(k => k <= n).reduce((miss, k) => miss * (total - c - k + 1) / (total - k + 1), 1)
}
const expected = n => counts.reduce((sum, c) => sum + detection(c, n), 0)
const curve = sizes.map(n => [n, expected(n)])
const probabilities = taxa.map((taxon, i) => [taxon, (100 * detection(counts[i], sample)).toFixed(2) + "%"])
:::
<Chart kind="line" series={[curve]} labels={["Expected richness"]} xLabel="Sample size (records)" yLabel="Expected richness (taxa)" visible={limit > 1} />
<Chart kind="scatter" series={[curve]} labels={["Expected richness"]} xLabel="Sample size (records)" yLabel="Expected richness (taxa)" visible={limit === 1} />
<Metric label="Sample size inspected" value={sample} unit="records" />
<Metric label="Expected richness at this size" value={expected(sample).toFixed(2)} unit="taxa" />
<Table headers={["Taxon", "Probability of detection"]} rows={probabilities} />
</UI>

For each taxon, multiply the conditional chances of missing it on each successive draw to get its absence probability. If fewer than $n$ records belong to other taxa, missing it is impossible. The detection probability is one minus the absence probability, and summing the four detection probabilities gives expected richness.

The curve flattens because each extra draw adds to richness only when it detects a taxon you haven’t seen yet. Common taxa are usually detected early, leaving fewer unseen taxa, typically with fewer records. At a full census, richness equals the number of taxa with positive counts. The graph stops at 10 records or the total available, whichever comes first.
