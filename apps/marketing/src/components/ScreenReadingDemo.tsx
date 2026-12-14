import { useDemoAnimation } from "./useDemoAnimation.ts";
import neuron from "../assets/neural-tissue.png";
import myelin from "../assets/myelinated-axon.jpg";
import { cn } from "@avenire/ui/lib/utils";

const explanation = "These myelin layers insulate the axon.";

function prepare(node: HTMLDivElement) {
  const text = node.querySelector<HTMLElement>(".screen-typed");
  let previous = -1;
  return (seconds: number) => {
    // One reading sequence, followed by a settled answer. Never announce every character.
    const count = Math.min(explanation.length, Math.max(0, Math.floor((seconds - 2.3) * 24)));
    if (text && count !== previous) {
      text.textContent = explanation.slice(0, count);
      previous = count;
    }
  };
}

export default function ScreenReadingDemo({ className, alt }: { className?: string; alt: string }) {
  const root = useDemoAnimation(prepare, 7, 7);
  return (
    <div ref={root} className={cn("screen-reading-demo", className)} role="img" aria-label={alt}>
      <p className="screen-document-title">Neurons &amp; myelin · Biology notes</p>
      <div className="screen-source-images">
        <figure>
          <figcaption>Neuron structure</figcaption>
          <img
            src={neuron.src}
            alt="Medical illustration of a neuron, with dendrites, cell body and axon"
            loading="lazy"
          />
        </figure>
        <figure>
          <figcaption>Myelinated axon · electron micrograph</figcaption>
          <img
            src={myelin.src}
            alt="Electron micrograph: concentric layers of myelin wrap around an axon"
            loading="lazy"
          />
        </figure>
      </div>
      <svg viewBox="0 0 620 465" className="absolute inset-0 size-full" aria-hidden="true">
        <path className="screen-leader" d="M378 284V115H435" />
        <circle className="screen-target" cx="378" cy="284" r="9" />
      </svg>
      <div className="screen-annotation">
        <p className="font-medium">Myelin sheath</p>
        <p className="screen-typed">{explanation}</p>
      </div>
      <div className="screen-cursor-track" aria-hidden="true">
        <svg viewBox="0 0 24 30" className="screen-cursor">
          <path
            d="M3 2l16 13-7 1 4 9-4 2-4-9-5 5z"
            fill="var(--color-foreground)"
            stroke="var(--color-background)"
            strokeWidth="1.5"
          />
        </svg>
      </div>
    </div>
  );
}
