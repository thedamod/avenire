import { expect, it } from "vite-plus/test";
import { plateHtml, ISO_CSS } from "./iso-kit.ts";
it("keeps widget titles accessible and live values visible without a figure header", () => {
  const html = plateHtml({
    fig: "Fig 10",
    title: 'Wave "model".html',
    hint: "Drag",
    readout: "2 Hz",
    body: "<svg></svg>",
  });
  expect(html).toContain('aria-label="Wave &quot;model&quot;.html"');
  expect(html).not.toContain("Fig 10");
  expect(html).not.toContain('data-corner="title"');
  expect(html).toContain("Drag");
  expect(html).toContain("2 Hz");
  expect(ISO_CSS.match(/\.iso-plate\{[^}]+\}/)?.[0]).not.toMatch(/box-shadow|border:/);
});
