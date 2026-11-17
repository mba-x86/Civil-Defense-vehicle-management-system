# Design system · برنامج متابعة الآليات

Personality: **institutional operations tool**. It should feel issued by an administration, not generated for a showcase. Every rule below exists to keep it that way. Tokens live in `app/globals.css` (`:root`).

## Principles
1. **Information first.** Numbers, codes and states carry the page. Decoration that does not encode data is removed.
2. **One accent per job.** Blue = action. Red = identity (emblem, destructive). Orange = signal only (active nav marker). Status colours appear only where a status exists.
3. **Borders, not shadows.** Surfaces are separated by 1px lines. The only shadow (`--sh-pop`) belongs to things that float: dialogs, popovers.
4. **Motion only for state.** Hover, focus, open and close transition in `--t-fast` (120 ms). Nothing flies in, bounces, pulses or counts up.
5. **Density over air.** Operational screens are read many times a day; rows stay compact, numbers are tabular.

## Tokens
| Group | Tokens | Notes |
|---|---|---|
| Neutrals | `--bg #f2f3f5` `--surface #fff` `--muted` `--tx #18212e` `--tx2` `--tx3` `--bd` `--bd-strong` | Never pure black text; never pure grey backgrounds. |
| Brand | `--primary #0e5a9c` `--brand #ce1126` `--signal #e05a1e` | Taken from the Civil Defence emblem and the flag; no framework default palette. |
| Semantic | `--ok` `--warn` `--bad` `--info` + `-bg` + `-bd` | Text on tint always uses the dark stop of the same hue. |
| Fleet | `--st-ready` `--st-maint` `--st-out` | Charts, cells, dots. «Maintenance but running» = maintenance fill + ready base line. |
| Shape | `--r-sm 4px` `--r-md 6px` `--r-lg 8px` | Nothing above 8px except dots and pills that are truly circular. |
| Motion | `--t-fast 120ms` `--ease` | Respect `prefers-reduced-motion`. |

## Type
IBM Plex Sans Arabic. Weights 400 / 500 / 600 only (no 700–800 display weights).
Scale: 12 (meta) · 13 (secondary) · 14 (body, h2/h3) · 17 (dashboard title) · 20 (page h1) · 26–44 (figures only).
Numbers use `font-variant-numeric: tabular-nums`; codes and plates are isolated with `<bdi dir="ltr">`.

## Components
- **Badge:** 22px, radius 4, tint + 1px tinted border, weight 500. Use for states, never as decoration.
- **Card / panel:** 1px border, radius 8, header row with a bottom rule. No card inside a card.
- **Button:** 40px (34 small), radius 8. Primary = filled blue, secondary = outlined, tertiary = text. Destructive = brand red behind a confirmation dialog.
- **Status board (dashboard):** solid navy panel, flat arc gauge in the status colour, four bordered stat cells, one square per vehicle grouped by station.
- **Letter thread:** vertical timeline; outgoing = blue node, reply = green node, awaiting = dashed amber.

## Banned (reads as generated)
Gradients as decoration · glow / neon · glassmorphism · dot-grid or noise backgrounds · emoji icons · gradient text · count-up numbers · staggered entrance animations · hover lift (`translateY`) · tinted icon squares on every KPI · radii above 8px · Tailwind default hues (`#1d4ed8`, `#10b981`, `#f59e0b`, `#ef4444`…).

## Mobile rules (UX audit, Nov 2026)
- **One identity.** The top bar carries logo + name; pages and the dashboard header do not repeat it on phones.
- **Never clip navigation.** Tab strips become equal-width columns on phones; a strip that needs horizontal scrolling is a bug. Settings is a hub page with back links, not tabs.
- **Show exceptions, not inventory.** On phones a vehicle card shows code, state, type · unit, and only the documents that need attention; valid dates are omitted.
- **Problems first.** Dashboard order on phones: status summary → documents/alerts → maintenance → letters → types.
- **No nested scrolling** on phones; long lists are capped with a link to the full view (the alerts bell, reports).
- **Progressive disclosure for rare actions:** adding a stage note is behind «+ إضافة ملاحظة».
- Measured page height at 390px: dashboard 2938 → 2125 px, vehicles 3837 → 2285 px.
