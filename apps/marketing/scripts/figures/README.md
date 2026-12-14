# Marketing ripple tank

Adapted from Ryan’s MIT-licensed Anatomy ripple-tank example. The original license is in LICENSE. Source and runtime are local; generated HTML makes no network requests.

Run `pnpm --filter @avenire/marketing figures:generate`; the marketing build also runs this command. The output is `public/widgets/ripple-tank.html`. Pass `--light` directly to the build script for a light-theme inspection page.

The model solves gravity-capillary dispersion in 6 mm water and drives both SVG dippers and WebGL water/caustics from the same frequency and spacing. It includes a stroboscopic slow-motion view, viscosity damping, and an absorbing boundary. Real surface contamination would damp waves sooner.

The assembly includes a base and adjustable feet, ruler strip, paper screen, four levelling legs, glass-bottomed tray and foam beach, support bridge, sprung dipper bar, motor/eccentric, control box with knob and gauge, and a lamp with its stand and routed cables. Drawing and shader share the same world-space camera. It pauses offscreen and while the document is hidden, supports arrow-key controls, and has reduced-motion and SVG fallbacks.
