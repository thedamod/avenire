# Avenire marketing design system

The marketing site uses the app's design system, `@avenire/ui`, in its dark theme
(`<html class="dark">`). `src/styles/marketing.css` adds a thin layer for what a landing
page needs and the app doesn't: display type, the dawn colours, one extra text tone and
page widths. Nothing else.

Visual source: the "Landing · Avenire" artboard on the **Landing Page** page of the Paper
file "Avenire". Its values were mapped onto the tokens below; where Paper drifted from
the app by a shade (#F2F2F2 vs #EDEDED, #1A1A1A vs #222222) the app's token wins.

`pnpm --filter @avenire/marketing check:design` enforces the rules at the bottom.

## Character

Dark and quiet, like a monitor left on overnight. The page is set in type: two-tone
headlines (a dim line above, a bright line below) carry the story. The only colour is
**dawn**, the nightly-toast mesh, and it appears only in illustrations, glows and the
text selection. No cards inside cards: sections are separated by hairlines, lists by dividers.

## Voice

The page sells two things: Avenire **keeps your material in order** (capture, notebooks
that file themselves, one library), and it **brings you the part you need** so you don't
go searching for it. Lead with those. Ava's background work is how that happens, not the
pitch: don't frame the product around overnight runs, mornings or "while you're away".
Plain, concrete sentences; name real things (PDFs, lectures, notebooks), not abstractions.

## Primitives (from `@avenire/ui`)

| Primitive                                          | Used for                                                                                                                                     |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`, `buttonVariants`                         | Every call to action. `shape="pill"`; `size="default"` in the nav, `size="xl"` in the email field. Links use `buttonVariants()` on an `<a>`. |
| `InputGroup`, `InputGroupInput`, `InputGroupAddon` | The email field with its button inside (`size="lg" shape="pill"`).                                                                           |
| `Kbd`, `Chip`                                      | Keycaps, source filters, and the Ask Ava button in the library preview.                                                                      |
| `Separator`                                        | Not used; section rules are borders on the section itself.                                                                                   |

`Breadcrumb`, `Table`, `InputGroup` and the `shape` variant on `Button` were added to
`@avenire/ui` for this page, in the same style as the rest of the package.

## Colour

App tokens (dark theme):

| Token                            | Value             | Use here                                                 |
| -------------------------------- | ----------------- | -------------------------------------------------------- |
| `background`                     | #0B0B0B           | Page                                                     |
| `surface-2`                      | #111111           | Screenshot frames, the file table                        |
| `surface-3`                      | #161616           | Email field, table path bar                              |
| `border`                         | #222222           | Section rules, dividers, table rows                      |
| `input`                          | #2E2E2E           | Frame and field borders                                  |
| `foreground`                     | #EDEDED           | Bright headline line, titles, file names                 |
| `foreground-soft`                | #A3A3A3           | Body, nav links, lead copy                               |
| `muted-foreground`               | #6E6E6E           | Dim headline line, placeholders, table header, copyright |
| `primary` / `primary-foreground` | #EDEDED / #0A0A0A | Button fill / label                                      |

Marketing additions:

| Token               | Value                       | Use                                            |
| ------------------- | --------------------------- | ---------------------------------------------- |
| `foreground-subtle` | #8A8A8A                     | Eyebrows, secondary copy, table cells          |
| `ghost`             | white 7%                    | Footer watermark only                          |
| `dawn-1…3`          | #ABC4FF → #7A6CF0 → #B05BE0 | The liquid (hero exhaust, CTA glow), selection |

A two-tone headline uses `muted-foreground` then `foreground`. Product previews use the app’s original status and notebook colors.

## Type

Geist for everything, Geist Mono for eyebrows and keycaps. App sizes (`text-xs` 12,
`text-sm` 14) are reused; marketing adds:

| Token      | Size / leading | Tracking | Weight | Use                              |
| ---------- | -------------- | -------- | ------ | -------------------------------- |
| `display`  | 44→72 / 1.06   | -0.04em  | 500    | Hero and final CTA               |
| `headline` | 34→52 / 1.08   | -0.035em | 500    | Numbered section headings, Trust |
| `subhead`  | 28→44 / 1.18   | -0.03em  | 500    | Statement and Files headings     |
| `lead`     | 19 / 29        |          | 400    | Hero subline                     |
| `body-lg`  | 17 / 26        |          | 400    | Section intros                   |
| `label`    | 16 / 20        |          | 500    | Feature titles                   |
| `body`     | 15 / 23        |          | 400    | Feature copy                     |
| `logo`     | 18 / 22        | -0.02em  | 600    | Name next to the mark            |
| `wordmark` | 120→384 / 1    | -0.08em  | 600    | Footer watermark                 |

Eyebrow: `font-mono text-xs uppercase tracking-eyebrow text-foreground-subtle`.
Type tokens carry their own weight and tracking; don't override them.

## Space and layout

- The app's 4px spacing scale (`gap-5` = 20px).
- Page column: `mx-auto max-w-page px-6 md:px-10` → a 1216px column at 1440.
- Section: `border-t border-border pt-24 pb-30` (96 / 120). Header to media: `gap-14` (56).
- Ava features alternate copy and demo on wide screens and stack on phones.
- Widths: `field` 440, `lead` 600, `aside` 360, `heading` 780, `window` 1120.
- Breakpoints: the app's `md` (768) and `lg` (1024). Below `lg`, two-column rows stack.

## Shape and depth

- App radii only: `rounded-sm` (4px) on screenshot frames, `rounded-full` on pills.
  Primitives bring their own radius.
- Frame: `overflow-clip rounded-sm border border-input bg-surface-2`.
- Shadows: `shadow-window` (the hero window ring). No others.

## Motion

Emil Kowalski's rules on the app's tokens (`--ease-out`, `--duration-*`), plus two
marketing tokens in `marketing.css`: `--duration-reveal` (700ms) and `--reveal-distance` (24px).

- **Float in.** Put `data-reveal` on an element and it floats in (opacity + `translate`)
  once, the first time it enters the viewport. Elements arriving together stagger by
  70ms. The hero uses the same mechanism, so it floats in on load. Never nest
  `data-reveal` (`Eyebrow` takes `reveal={false}` inside an element that already floats).
  The script is inline in `Base.astro`; without it (`html:not(.js)`) nothing is hidden.
- **Liquid.** One WebGL2 shader (`src/shaders/liquid.frag`, a port of
  `design/landing-v4/tools/hero_flow.py`) run by `src/lib/liquid.ts`, in two places:
  - `HeroArt` (`client:load`): the rocket's exhaust. It pours out of the nozzle on load and
    its bands keep flowing outward. The rocket flies in along its heading, then hovers and
    leans toward the pointer on a spring, and the stream's source follows the nozzle. The art lives in the
    `hero-frame` utility (a 1440px frame centred on wide screens, pinned right below
    1440); the stream's far end always rides the viewport's left edge.
  - `CtaGlow` (`client:visible`): the same liquid as a low arc of light under the final
    CTA, like a horizon at night. It pours in from the right the first time it's on screen. Its crest
    stays below the email field, never behind the headline.

  The pointer moves the liquid only slightly (at most ~11px of drag, 6px of parting).
  Both render at half resolution and pause offscreen and in background tabs.

- **Fallbacks.** No WebGL2, a lost context, or a GPU that can't draw a frame within 16ms
  (timed once at startup) gets a still of the same liquid (`hero-flow.webp`,
  `cta-glow.webp`) and a resting rocket. Below `lg` the hero has no art.
- **Reduced motion.** Gentler, not zero: reveals keep the fade and drop the travel; the
  liquid renders one still frame (the full stream, the rocket at rest) and ignores the pointer;
  the report video stays on its poster and native demos show a still.
- **Video.** `VideoFrame` is a muted loop with no controls. It loads and plays only while
  on screen and pauses offscreen. The ripple tank runs automatically and pauses offscreen and in background tabs.
- **Screen annotation.** A cursor approaches the neuron label, then Ava’s explanation types character by character. The sequence begins in view and pauses when hidden; reduced motion shows the complete answer.
- **Framing.** All four Ava demos use 4:3; SVGs fit within the title and footer. Product previews inherit shared app and figure tokens.
- **Hover.** Colour transitions only.

The liquid's palette lives in the shader. It is night only (ice, periwinkle, indigo,
violet, purple, with no warm or orange stops), built from `dawn-1…3`. It is illustration, not UI colour.

## Components

Astro renders the React sections to static HTML. `HeroArt` hydrates on load. `CtaGlow`, `VideoFrame`, `QuizPreview` and `ScreenReadingDemo` hydrate when visible. The ripple tank loads in an isolated, lazy iframe. Page copy and links live in `src/content.ts`.

## Rules the checker enforces (in `src/`)

1. No arbitrary values in class names (`w-[…]`, `text-[#…]`, `p-[13px]`).
2. No hex, `rgb()` or `px` values outside `src/styles/marketing.css`.
3. No `style=` props.

The ripple tank is generated from the local Anatomy source in `scripts/anatomy` with `pnpm figures:generate`. Keep its decorative figure labels hidden; keyboard instructions remain in its accessible name. Image attribution lives on `/image-credits.html`, outside the demos.
