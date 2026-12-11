# Magic variants: shared brief

Six magic-themed takes on Alexander McGreevy's portfolio. Each is ONE self-contained HTML page in this
folder (`magic/`). They're experiments on the `magic-variants` branch, not the live site.

## Hard rules (every variant)

- **Content comes from `../content.js`.** Load it with `<script src="../content.js"></script>` and read
  `window.CONTENT`. Never hardcode facts (names, dates, projects, awards, links). Flavor/magic text is
  yours to write. Image paths in content.js are relative to the repo root, so prefix them with `../`
  (e.g. `'../' + shot.src`). The resume is `'../' + CONTENT.links.resume`.
- **Everything must be reachable:** person (name, tagline, oneLiner, based, workAuth), journey (all 5
  places), every project (title, one, what, stack, award, role, when, links, at least the first shot when
  `shots`/`shot` exists and `public` isn't false), skills (groups + items + level 1–3), hackathons
  (`CONTENT.hackathons.items`), hut (life outside code), `summit.lookingFor` + peaks (goals), and contact
  (GitHub, LinkedIn, email, resume). The magic can hide things behind interaction, but a visitor must be
  able to find all of it.
- **Vanilla only.** No frameworks, no JS libraries, no build step. Canvas 2D, SVG, CSS, WebGL if you
  really want. Google Fonts is fine (pick fonts that fit your concept, not Inter/JetBrains Mono, which the
  current site uses). No other network requests.
- **Different from the existing site.** The current site is a dark monospace one-pager with mountains,
  a 3D terrain, a terminal and a dot map. Don't reuse those ideas. Go for a strong, specific aesthetic.
- **Interactive for real.** The core way you browse should be the magic mechanic, not a page you scroll
  with some sparkles on it.
- **Escape hatches:** a small fixed link to `index.html` ("← all six") and one to `../index.html`
  ("plain portfolio"). Also a keyboard path to every section and a non-gesture fallback for any
  gesture/drag mechanic (clickable buttons/list). Respect `prefers-reduced-motion` (tone animation down).
- **Works on a phone** (375px wide, touch) and desktop. No horizontal scroll.
- **Performance:** pause animation loops when the tab is hidden (`document.hidden`); keep particle counts
  sane; use devicePixelRatio for canvases (cap at 2).
- `<title>` like "Alexander McGreevy · <Concept name>". Include the viewport meta.
- No console errors. Check syntax with `node --check` on extracted script if you like; the page will be
  tested in a browser after you're done.
- Don't edit any other file in the repo. Don't commit.
