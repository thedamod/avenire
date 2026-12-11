import { useState } from "react";
import { cn } from "@avenire/ui/lib/utils";

const choices = ["The waves always cancel", "Their displacements add", "Their frequency doubles"];

/** Presentational replica of QuizPane's question, choice and explanation states. */
export default function QuizPreview() {
  const [chosen, setChosen] = useState<number | null>(null);
  return (
    <div
      className="ava-demo quiz-preview"
      aria-label="Try a sample quiz from wave interference notes"
    >
      <div className="flex items-center gap-3 text-xs text-foreground-soft">
        <span>Sample question</span>
        <div className="flex flex-1 gap-1.5" aria-hidden="true">
          {[0].map((index) => (
            <span
              key={index}
              className={cn(
                "h-1 flex-1 rounded-full",
                index === 0 && chosen !== null
                  ? chosen === 1
                    ? "bg-success"
                    : "bg-destructive"
                  : "bg-surface-6",
              )}
            />
          ))}
        </div>
        <span className="font-mono">
          {chosen === null ? "0 / 0" : chosen === 1 ? "1 / 1" : "0 / 1"}
        </span>
      </div>
      <h4 className="quiz-question">What happens when two wave crests meet?</h4>
      <ol className="flex flex-col gap-2">
        {choices.map((choice, index) => (
          <li key={choice}>
            <button
              type="button"
              disabled={chosen !== null}
              onClick={() => setChosen(index)}
              className={cn(
                "quiz-choice",
                chosen === null
                  ? "quiz-choice-open"
                  : index === 1
                    ? "quiz-choice-correct"
                    : index === chosen
                      ? "quiz-choice-wrong"
                      : "text-foreground-soft",
              )}
            >
              <span className="font-mono text-xs text-muted-foreground">
                {String.fromCharCode(65 + index)}
              </span>
              <span className="min-w-0 flex-1">{choice}</span>
              {chosen !== null && index === 1 ? (
                <span className="text-xs text-success">Correct</span>
              ) : null}
              {chosen === index && index !== 1 ? (
                <span className="text-xs text-destructive">Your answer</span>
              ) : null}
            </button>
          </li>
        ))}
      </ol>
      <div aria-live="polite">
        {chosen === null ? (
          <p className="text-xs text-muted-foreground">Pick an answer to see why.</p>
        ) : (
          <div className="quiz-explanation">
            <p className="font-medium">Constructive interference</p>
            <p className="text-foreground-soft">
              Displacements add: two equal crests make a crest with twice the amplitude.
            </p>
            <p className="text-xs text-muted-foreground">Wave interference · p. 4</p>
            <button type="button" className="text-ruth-text" onClick={() => setChosen(null)}>
              Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
