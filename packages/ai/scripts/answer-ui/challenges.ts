/** Generate self-contained, history-free authoring requests. No credentials or provider calls. */
import { cp, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { RUTH_DEFAULT_MODEL, RUTH_MODEL_CAPABILITIES } from "../../src/models/index.ts";
import { RUTH_PROMPT } from "../../src/prompts/ruth.ts";
import { ANSWER_UI_PROMPT } from "../../src/answer-ui/projection.ts";
import { coordinateContract } from "../../src/tools/computer.ts";
import { AVAILABLE_SKILLS, loadSkills, type SkillId } from "../../src/skills/index.ts";

const tasks: Record<string, { skills: SkillId[]; question: string }> = {
  afterburner: {
    skills: [],
    question: "Can you explain how an afterburner works?",
  },
  ecology: {
    skills: ["chart", "explainer"],
    question: `My wetland transect has four taxa, with counts [12, 6, 3, 3]. Make an inline interactive rarefaction exercise in native controls. Let me edit each taxon count independently, from 0 to 20. Compare expected richness at sample sizes 1 through 10 by drawing without replacement. For an exact sample of size n from N records, a taxon with c individuals is absent with probability product over k from 0 through n-1 of (N-c-k)/(N-k), or zero when n exceeds N-c. Show a graph, let me choose a sample size to inspect, and show the per-taxon detection probabilities. Do not sample more records than exist and handle an empty site. Explain why the curve flattens. No external data.`,
  },
  dispersion: {
    skills: ["style", "chart", "explainer"],
    question: `I have a synthetic radio burst, not a picture of one. Build an interactive diagnostic to decide whether the pulse is dispersed or a broadband interference stripe. Use 48 equally spaced channels from 400 to 800 MHz and 2 ms samples from -120 to 920 ms. At each frequency f the pulse is a unit Gaussian of sigma 7 ms centered at 80 + 4148808 * 32 * (1/f² - 1/800²) ms. Add a vertical Gaussian stripe at 440 ms, amplitude .55, sigma 5 ms and weak deterministic noise. Let me scrub a trial dispersion measure from 0 to 64, mask the stripe, and compare the observed and corrected waterfalls with the frequency-summed profile on the same time axis. No circular wrapping. Link a channel probe to the expected arrival and residual, mark the profile peak and tell me how to distinguish the two phenomena. Label synthetic units and make it readable on my phone.`,
  },
  loom: {
    skills: ["style", "explainer", "chart"],
    question: `I'm repairing a weaving draft for a museum facsimile. Show an editable four-shaft rising-shed draft with a 24-end threading, 24 picks of treadling, a 4 by 4 tie-up and a live black-and-white drawdown. Start from threading and treadling 1,2,3,4 repeated. Treadle t lifts shaft t and the next shaft cyclically. Give me a point-twill threading that repeats 1,2,3,4,3,2 and a way to flip individual tie-up cells. Mark long floats across both repeat boundaries, show the longest warp and weft float separately, and distinguish an unbound thread from a finite float. Make the crossing under my pointer or keyboard focus explain its end, pick, shaft and treadle. Let me switch face and reset. No decorative texture that could be confused with the weave. I need the draft, analysis and controls to work on a phone.`,
  },
  storage: {
    skills: ["style", "chart"],
    question: `Use native inline interactive figures for a reservoir mass-curve exercise. My six equal seasons have inflows [2, 1, 7, 8, 3, 3] in millions of cubic metres. I can choose a constant release between 2 and 5 in steps of 0.5. Plot the six cumulative net flows against season, including the initial zero. In a second, linked inline figure show the seasonal deficits and the required storage for a repeating year. Storage is the largest cumulative positive shortfall over any consecutive cyclic interval of at most six seasons, including intervals that cross the year boundary. If total release exceeds inflow, say no finite storage works instead of displaying a number. Let me rotate the starting season without changing the physical storage result. Show which consecutive seasons cause the worst shortfall, handle ties, and give a short explanation. Keep both figures in the answer and let me change the release before the second one arrives.`,
  },
};
const profile = RUTH_MODEL_CAPABILITIES[RUTH_DEFAULT_MODEL].screenProfile!;
const system = [RUTH_PROMPT(), coordinateContract(profile), ANSWER_UI_PROMPT].join("\n\n");
const output = process.argv[2];
if (!output) throw new Error("Pass an output directory for the isolated requests.");
await Promise.all(
  Object.entries(tasks).map(async ([id, task]) => {
    const directory = resolve(output, id);
    await mkdir(directory, { recursive: true });
    // This is a routing trial. The generator chooses what to load from the catalog.
    if (id === "afterburner") {
      await mkdir(resolve(directory, "skills"), { recursive: true });
      await Promise.all(
        AVAILABLE_SKILLS.map((skill) =>
          writeFile(resolve(directory, "skills", skill + ".md"), loadSkills([skill])),
        ),
      );
      await cp(
        new URL("../../../cloud/assets/figures/", import.meta.url),
        resolve(directory, "figures"),
        {
          recursive: true,
        },
      );
      await cp(
        new URL("../../../widget-kit/src/iso/combustion.mjs", import.meta.url),
        resolve(directory, "figures/kit/combustion.mjs"),
      );
    }
    await writeFile(
      resolve(directory, "request.txt"),
      [system, loadSkills(task.skills), "User request", task.question].join("\n\n") + "\n",
    );
  }),
);
