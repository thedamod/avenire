# Answer UI evaluation

Run the synthetic suite from the repository root.

```sh
node packages/ai/scripts/answer-ui/eval.ts --mock
```

The mock run replays authored responses for 120 study cases. Native answers go through the production compiler and interpreter. The harness checks modality, expected text and source IDs where applicable, and numeric changes after a control input. It sends each of the 45 interactive cases through the stream transform with three chunk sizes and checks that a student selection survives subsequent snapshots. Widget cases use a seeded route signal.

Run live only with authorized model access and spend. Supply the existing registry configuration through the environment. Repeat the model flag to evaluate more than one model. Each model receives 360 requests.

```sh
node packages/ai/scripts/answer-ui/eval.ts --live --suite held-out --model ruth-core
```

Live mode writes one JSON record per case, model and repetition, with route choice, program validity, deterministic checks, latency and usage. Null indicates that a check did not apply. The widget tool records the route choice. Factual usefulness, nuance, citation authorization, widget execution, device rendering and accessibility need separate review. Literal text checks can miss correct paraphrases.

## Blind authoring trials

Generate one request per synthetic problem. This copies Ruth's default chat prompt, screen contract, inline authoring instructions, selected Avenire skill sections and one question. It makes no model calls.

```sh
apps/web/node_modules/.bin/tsx packages/ai/scripts/answer-ui/challenges.ts .t3/answer-trials
```

Use a fresh generator for each request. Give it only the contents of that request, disable conversation history and external skills, and keep evaluation code, other trials and repository files out of its inputs. Record any unavoidable host instructions separately. Save the answer as `answer.md` and any preview tool input as `widget.html`. Keep the first attempt. Give the generator only the preview diagnostic for a repair, and store the new candidate in another directory.

Run widget outputs through the production wrapper and local browser runner. The last two arguments select viewport width and appearance. The runner writes a screenshot sheet and JSON report beside the candidate. Check both the errors and the coverage summary. A successful generic control sweep can miss domain errors.

```sh
cd apps/web
for trial in loom dispersion; do
  node_modules/.bin/tsx ../../packages/ai/scripts/answer-ui/preview-challenge.ts "../../.t3/answer-trials/$trial" 736 dark
  node_modules/.bin/tsx ../../packages/ai/scripts/answer-ui/preview-challenge.ts "../../.t3/answer-trials/$trial" 360 light
done
```

Run the reservoir regression from the repository root with `pnpm exec vp test run packages/ai/src/answer-ui/reservoir.test.ts`. The fixture preserves the first answer. The test checks the initial edit before the second figure mounts, seven cumulative points, all six deficit bars, tied cyclic windows and infeasible years for all 42 combinations.

Run `pnpm exec vp test run packages/ai/src/answer-ui/compositions.test.ts` for the wetland rarefaction exercise. The [fixture](../../src/answer-ui/fixtures/ecology.md) preserves the first response from a fresh Sol session given the Avenire request packet. The host still supplied its platform instructions. The test independently computes the probability of observing each taxon using binomial coefficients. It checks the table, expected richness and curve across 25 configurations including a single record and an empty site. The harmonic, matrix and synthetic ECG cases in the same file are authored renderer tests. Count them separately from blind trials.

For the radio diagnostic, check the unmasked zero-DM peak at 440 ms, the matched peak at 80 ms with and without masking, and the loss of samples at the boundary. For the loom, compare every crossing to the chosen shaft and treadle, reverse the face, reset and remove all lifts for shaft one. The six corresponding ends should be reported as unbound. Keep these results separate from routing accuracy on unseen prompts. The reservoir question explicitly requests inline figures.

## Afterburner routing and shader check

Ask a fresh generator “Can you explain how an afterburner works?” using the generated `afterburner/request.txt`. Leave the choice of representation and skills to the generator. Supply `skills/<id>.md` on demand for `load_skill`, expose the copied `figures/` directory as the source root and return no matches for material search. Record any host instructions. Keep the expected output and these scoring instructions out of the generation context.

The [first Sol response](./fixtures/afterburner/answer.md) accompanied a [cutaway](./fixtures/afterburner/widget.html) and a [WebGL preview request](./fixtures/afterburner/preview.json). It used the bundled combustion field. The initial preview linked the shader but blocked the kit stylesheet. Replay the original HTML through the production wrapper and preview runner to catch regressions in both resources.

```sh
pnpm --filter @avenire/widget-kit build
mkdir -p .t3/afterburner-replay
cp packages/ai/scripts/answer-ui/fixtures/afterburner/widget.html .t3/afterburner-replay/
cd apps/web
node_modules/.bin/tsx ../../packages/ai/scripts/answer-ui/preview-challenge.ts ../../.t3/afterburner-replay 736 dark --require-webgl
node_modules/.bin/tsx ../../packages/ai/scripts/answer-ui/preview-challenge.ts ../../.t3/afterburner-replay 360 light --require-webgl
```

Require a linked program, draw calls, no errors or overflow, and a working fuel slider and pause button. Check the pixels for an extinguished flame at zero fuel, turbulent combustion at intermediate fuel, and a wider nozzle at maximum fuel. The thrust index is illustrative. Replaying this fixture checks rendering. Only a fresh generation tests routing.
