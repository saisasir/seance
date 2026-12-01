# Design: Report layout (Plan E)

`DeathCertificate.tsx` lays out the same sections as before in a new order. `Section.tsx` gets `className` and `compact`. `GhostGuide.tsx` gets `compact`.

- The page area breaks out of the 896px column by 96px on each side at 1280px and wider (`xl:-mx-24`), and only there.
- `SECTION_IDS` now follows the page order: header, score, cause, signals, timeline, vitals, purpose, broke, steps, forks, community, ecosystem, plan, alternatives, evidence. The heading order in the tests changed with it.
- The score and the cause moved into the header section, next to the case file. They keep their own `<section>` and heading, so assistive technology still finds them.
- The score parts sit in a native `<details>` under the gauge, so they work without JavaScript.
- The jump buttons are plain in-page links to `#section-*` and `#simulator`.
- The stage 1 mockups and the real-theme screenshots are in `docs/mockups/`.

## Not changed
No data, request, route, score rule or text of a ghost line.