import { files } from "../content.ts";
import { LibraryPreview } from "./LibraryPreview.tsx";
import { Column, Frame, Section } from "./Section.tsx";
import { TwoTone } from "./Type.tsx";

export function Files() {
  return (
    <Section id={files.id} className="pt-24 pb-24">
      <Column className="flex flex-col gap-12 lg:flex-row lg:items-center">
        <div className="flex flex-col gap-5 lg:w-85 lg:shrink-0">
          <TwoTone size="subhead" dim={files.dim} bright={files.bright} />
          <p data-reveal="" className="text-foreground-soft text-body-lg">
            {files.copy}
          </p>
        </div>
        <Frame data-reveal="" className="app-preview min-w-0 flex-1 bg-transparent">
          <LibraryPreview />
        </Frame>
      </Column>
    </Section>
  );
}
