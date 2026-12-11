import type { ReactNode } from "react";
import { cn } from "@avenire/ui/lib/utils";
import { ava } from "../content.ts";
import { Column, Section, SectionHeader } from "./Section.tsx";
import { EphemeralPreview } from "./EphemeralPreview.tsx";

function Example({
  feature,
  reverse,
  children,
  showQuestion = true,
}: {
  feature: { title: string; copy: string; question: string };
  reverse?: boolean;
  showQuestion?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      data-reveal=""
      className="grid items-center gap-5 border-t border-border py-8 md:grid-cols-2 md:gap-12 md:py-12"
    >
      <div className={cn("flex flex-col gap-3", reverse && "md:order-last")}>
        <h3 className="text-title">{feature.title}</h3>
        <p className="max-w-aside text-body text-foreground-soft">{feature.copy}</p>
      </div>
      <div className="app-preview min-w-0">
        {showQuestion ? <p className="prompt-preview-question mb-3">{feature.question}</p> : null}
        {children}
      </div>
    </div>
  );
}

export function Ava({
  explainer,
  screenDemo,
  quizDemo,
}: {
  explainer: ReactNode;
  screenDemo: ReactNode;
  quizDemo: ReactNode;
}) {
  const { cited, quiz, explainer: diagram, screen } = ava;

  return (
    <Section id={ava.id}>
      <Column className="flex flex-col gap-10">
        <SectionHeader {...ava} />
        <div>
          <Example feature={cited} showQuestion={false}>
            <EphemeralPreview />
          </Example>
          <Example feature={quiz} reverse>
            {quizDemo}
          </Example>
          <Example feature={diagram}>
            {explainer}
            <p className="mt-2 text-xs leading-4 text-muted-foreground">
              Two in-phase sources, viewed by strobe light. Bright bands reinforce; dark bands
              cancel.
            </p>
          </Example>
          <Example feature={screen} reverse>
            {screenDemo}
          </Example>
        </div>
      </Column>
    </Section>
  );
}
