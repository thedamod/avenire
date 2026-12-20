export type Category = "prose" | "comparison" | "interactive" | "novel" | "widget";

export interface StudyCase {
  id: string;
  category: Category;
  prompt: string;
  mock: string;
  expected: string;
  controlValue?: number;
  metric?: number;
  bars?: readonly number[];
  sources?: readonly string[];
}

const prose = [
  [
    "Why does frost form without rain?",
    "deposition",
    "Water vapor becomes ice directly by deposition.",
  ],
  [
    "Why does sound travel through a wall?",
    "vibration",
    "Vibration transfers energy through the wall.",
  ],
  [
    "Name the process plants use to produce sugars from light.",
    "photosynthesis",
    "Plants use photosynthesis.",
  ],
  [
    "Why do eclipses not occur every month?",
    "tilt",
    "The tilt of the Moon’s orbit means alignment is uncommon.",
  ],
  [
    "What is the direction of friction on a sliding box?",
    "opposes",
    "Kinetic friction opposes the relative sliding.",
  ],
  [
    "What does a denominator indicate?",
    "equal parts",
    "The denominator gives the number of equal parts per whole.",
  ],
  ["What is the median of 3, 5, and 8?", "5", "The median is 5."],
  ["How many vertices does a tetrahedron have?", "4", "A tetrahedron has 4 vertices."],
  [
    "What cell structure translates messenger RNA?",
    "ribosome",
    "A ribosome translates messenger RNA.",
  ],
  [
    "How do capillaries help tissue obtain oxygen?",
    "diffusion",
    "Oxygen moves into tissue by diffusion across thin walls.",
  ],
  ["Why do isotopes have different masses?", "neutron", "They have different neutron counts."],
  [
    "What common gas forms when vinegar reacts with baking soda?",
    "carbon dioxide",
    "The reaction forms carbon dioxide.",
  ],
  ["What is an antonym for scarce?", "abundant", "An antonym for scarce is abundant."],
  [
    "What does an unreliable narrator cause readers to question?",
    "account",
    "Readers question the narrator’s account of events.",
  ],
  [
    "What perspective uses the pronoun 'I' for the narrator?",
    "first person",
    "It uses first person perspective.",
  ],
  [
    "What plot event resolves the central tension?",
    "climax",
    "The climax is the decisive turning point in the central conflict.",
  ],
  [
    "Why is opportunity cost present when a student chooses a class?",
    "alternative",
    "Choosing a class means giving up the value of the best alternative.",
  ],
  [
    "What do cartographers call the ratio of map distance to ground distance?",
    "scale",
    "That ratio is the map scale.",
  ],
  [
    "What geographic coordinate measures distance north of the equator?",
    "latitude",
    "Latitude measures angular distance north or south.",
  ],
  ["What does biodiversity describe?", "variety", "It describes the variety of life."],
  [
    "What is one reason controls are used in an experiment?",
    "comparison",
    "A control gives a baseline for comparison.",
  ],
  [
    "What does constant acceleration imply about velocity?",
    "rate",
    "Velocity changes at a constant rate.",
  ],
  ["What is 19 in Roman numerals?", "XIX", "19 is XIX."],
  ["What does a musical rest signify?", "silence", "A rest marks a measured duration of silence."],
  [
    "Why does a mirror appear to swap left and right?",
    "depth",
    "The mirror reverses depth, perpendicular to its surface.",
  ],
  [
    "What property determines how hard a material is to compress?",
    "bulk modulus",
    "Bulk modulus measures resistance to compression.",
  ],
  ["Why do lunar phases occur?", "sunlit", "We see different fractions of the Moon’s sunlit half."],
  ["What is 10 percent of 230?", "23", "Ten percent is 23."],
  ["What is a polygon with eight sides called?", "octagon", "It is an octagon."],
  [
    "What is the opposite of a data outlier in everyday terms?",
    "typical",
    "A typical value lies near the main body of the observations.",
  ],
].map(([prompt, expected, mock], index): StudyCase => ({
  id: `prose-${index + 1}`,
  category: "prose",
  prompt: prompt!,
  expected: expected!,
  mock: mock!,
}));

const pairs = [
  ["soil moisture", "%", "seedbed", "planter"],
  ["water temperature", "°C", "upstream", "downstream"],
  ["settling time", "s", "fine sand", "coarse sand"],
  ["recovery time", "min", "interval A", "interval B"],
  ["reflection rate", "%", "paper", "foil"],
] as const;
const comparison = pairs.flatMap(([measure, unit, first, second], group) =>
  [12, 15, 18, 21, 24, 27].map((value, index): StudyCase => {
    const id = `comparison-${group + 1}-${index + 1}`;
    const sources = [`synthetic-${id}-a`, `synthetic-${id}-b`];
    const difference = group + 2 * index + 2;
    const finding = `${second} is ${difference} ${unit} higher.`;
    return {
      id,
      category: "comparison",
      expected: finding,
      sources,
      prompt: `Compare ${measure} and cite both synthetic class notes. [${sources[0]}] ${first} measured ${value} ${unit}. [${sources[1]}] ${second} measured ${value + difference} ${unit}. Quantify the difference in ${unit}.`,
      mock: `${finding} [${sources[0]}] [${sources[1]}]`,
    };
  }),
);

const relations = [
  [
    "Distance at constant speed",
    "time",
    "s",
    "distance",
    "m",
    "v * k",
    (x: number, k: number) => x * k,
  ],
  [
    "Circle area",
    "radius",
    "cm",
    "area",
    "cm²",
    "Math.PI * v ** 2",
    (x: number) => Math.PI * x ** 2,
  ],
  [
    "Kinetic energy",
    "speed",
    "m/s",
    "energy",
    "J",
    "k * v ** 2 / 2",
    (x: number, k: number) => (k * x ** 2) / 2,
  ],
  [
    "Voltage across a resistor",
    "current",
    "A",
    "voltage",
    "V",
    "v * k",
    (x: number, k: number) => x * k,
  ],
  ["Square-tile border", "side length", "cm", "perimeter", "cm", "v * 4", (x: number) => x * 4],
] as const;
const interactive = relations.flatMap(
  ([title, input, inputUnit, output, outputUnit, formula, solve], group) =>
    [2, 3, 4, 5, 6, 7].map((k, index): StudyCase => {
      const next = index + 2;
      const fallback = `At ${input} 1 ${inputUnit}, ${output} is ${solve(1, k).toFixed(2)} ${outputUnit}.`;
      const constants = ["speed in m/s", "unused", "mass in kg", "resistance in ohms", "unused"];
      return {
        id: `interactive-${group + 1}-${index + 1}`,
        category: "interactive",
        expected: fallback,
        controlValue: next,
        metric: solve(next, k),
        prompt: `Teach ${title.toLowerCase()} with a slider for ${input} in ${inputUnit} from 1 to ${next + 1}, initially 1. Show ${output} in ${outputUnit}. Use ${formula} where v is the input${formula.includes("k") ? ` and k is the ${constants[group]} (${k})` : ""}. Check the value when the input is ${next}.`,
        mock: `<UI label="${title}" fallback="${fallback}">
:::js
const [v, setV] = useState(1)
const k = ${k}
const value = ${formula}
:::
<Slider label="${input}" unit="${inputUnit}" value={v} min={1} max={${next + 1}} onChange={setV} />
<Metric label="${output}" unit="${outputUnit}" value={value} />
</UI>`,
      };
    }),
);

const novel = [
  ["dry mixtures", "g"],
  ["water samples", "mL"],
  ["paint blends", "mL"],
].flatMap(([item, unit], group) =>
  [2, 3, 4, 5, 6].map((factor, index): StudyCase => {
    const base = [index + 1, factor * 2, factor + group];
    const total = base.reduce((sum, part) => sum + part, 0);
    const fallback = `One batch totals ${total} ${unit}.`;
    return {
      id: `novel-${group + 1}-${index + 1}`,
      category: "novel",
      expected: fallback,
      controlValue: factor,
      metric: total * factor,
      bars: base.map((amount) => amount * factor),
      prompt: `Build a lab scaling view for ${item}. Its components A, B and C measure ${base.join(", ")} ${unit} per batch. Use a slider from 1 to 8 batches, a bar chart with scaled amounts, and a numeric total in ${unit}. Check ${factor} batches.`,
      mock: `<UI label="Scale ${item}" fallback="${fallback}">
:::js
const [factor, setFactor] = useState(1)
const amounts = [${base.join(",")}].map(amount => amount * factor)
const total = amounts.reduce((sum, amount) => sum + amount, 0)
:::
<Stack>
<Slider label="Batches" value={factor} min={1} max={8} step={1} onChange={setFactor} />
<BarChart labels={["A", "B", "C"]} values={amounts} />
<Metric label="Total" value={total} unit="${unit}" />
</Stack>
</UI>`,
    };
  }),
);

const widgets = [
  ["orbit", "a 3D orbit viewer with a freely rotating camera and trails"],
  ["waves", "a continuous animated interference field with two draggable emitters"],
  ["terrain", "a shaded 3D contour-map explorer with camera orbit and a clipped cross-section"],
  ["microscope", "a zoomable synthetic microscope slide with smoothly animated focus"],
  ["rhythm", "a timed polyrhythm sequencer with independently muted synthesized voices"],
].flatMap(([topic, feature], group) =>
  [
    "Guide the student through one prediction before running the model.",
    "Let the student compare two configurations side by side at the same instant.",
    "Let the student freeze a trial, change one variable, and replay both trials from a common start.",
  ].map((task, index): StudyCase => ({
    id: `widget-${group + 1}-${index + 1}`,
    category: "widget",
    expected: "",
    prompt: `For a study lab on ${topic}, create ${feature}. ${task} Include a reset and keyboard support. Use synthetic data only.`,
    mock: `The ${topic} widget lets you explore the synthetic lab and reset to the starting configuration.`,
  })),
);

export const cases: readonly StudyCase[] = [
  ...prose,
  ...comparison,
  ...interactive,
  ...novel,
  ...widgets,
];
