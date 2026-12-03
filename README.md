# Alexander McGreevy · portfolio

Two ways in:

- **[The main portfolio](index.html)** (`index.html`): a professional one-pager with projects, experience, skills and contact. Its hero is a rotating 3D model of the real Presidential Range; click it, or **Play** in the top bar, to open the interactive experiences.
- **[The Climb](climb.html)** (`climb.html`): the first of those experiences, described below. More can be added as entries in `CONTENT.experiences` (`content.js`), and they show up in the homepage's Play menu and section.

`classic.html` now just redirects to `index.html`, keeping any `#p-project` anchor, so old links still work.

## The main portfolio

- `index.html`: everything the classic page had (project filters, the screenshot viewer from `lightbox.js`, the experience-to-project links, print styles), in a dark monospace style, about 85% of the window wide. The newest two projects with pictures get the big cards.
- `terrain3d.js`: the hero's rotating range, drawn with raw WebGL (no 3D library): the geometry is uploaded once and each frame only sends the angle, so it costs the main thread almost nothing. Browsers without WebGL get the same picture from a Canvas 2D fallback. Drag to spin, click or press Enter to open the experiences. It stops drawing when off screen.
- `github-term.js`: the GitHub section, a terminal that types out my stats when it scrolls into view, then takes commands (`help`, `year`, `weekly`, `streak`, `langs`, `all`, `clear`). It reads the same `stats.json` as the Climb's phone (written daily by the scoreboard Action in the AlexanderMcGreevy repo) and falls back to `data/stats.json` if GitHub can't be reached. Bars and the weekly chart size themselves to the terminal's width.
- `cloth-bg.js`: the background grid, redrawn as cloth that lifts under the mouse (click empty space for a ripple). Settings are in `CFG` at the top. Touch screens and reduced motion get the plain CSS grid instead, and the loop stops whenever the cloth is flat.
- `data/hero-terrain.js`: its 64x43 heightmap, generated from the Climb's USGS elevation data by `node scripts/hero-terrain.js`.
- The background grid lights up around the mouse and drifts slightly on scroll (off for touch screens and reduced motion).
- When the site moves to its own domain, update the canonical and `og:` URLs at the top of `index.html` and `climb.html`.

## The Climb

A portfolio you scroll up a mountain. Eight stops on the way up Mt. Washington, each one a part of the story:

1. **Home** – trailhead
2. **Journey** – the trail log (experience)
3. **Gear** – the pack (skills)
4. **Trail** – signs along the path (projects)
5. **Hut** – the hut list (wins and extras)
6. **Summit** – the view from the top (goals)
7. **Phone** – a phone at the summit with live GitHub stats (and a secret)
8. **Range** – what's next and how to reach me

After the Summit you pull a phone out of your jacket pocket (its own stop). A finger opens three apps (Summit, Year, Live) and taps Aerial, and the climb lifts off to the Range. The apps are also clickable, so you can jump straight to one. The stop's patch is a secret: pull the top of the phone's screen down, like an iPhone. See "The phone stop" below.

## Run it

It's static HTML, so any file server works:

```bash
python3 -m http.server 8766
```

Then open http://localhost:8766/ (the main portfolio) or http://localhost:8766/climb.html (The Climb).

## How it's put together

- `climb.html` – the Climb's shell. It owns scrolling, the nav, and the transitions, and loads each stop in its own iframe.
- `stops/*.html` – one self-contained page per stop. Each one can also be opened on its own.
- `bridge.js` – how the shell and the stops talk to each other (`window.Climb`).
- `content.js` – every word on the site. Each fact has exactly one home here; the pages only read from it.
- `data/` – terrain and map data for the Summit and Range 3D scenes.
- `index.html` – the main portfolio, built from the same `content.js` (see above).

To change any text, edit `content.js`. A blank value hides that element (for example `resume: ''` hides the Resume links until a PDF is added).

## The phone stop

- `stops/phone.html` – the stop page (dusk backdrop, caption). `phone.js` + `phone.css` – the phone, one index finger and the pocket, driven by scroll progress (`Phone.update(p)`); the stop's whole length is the phone's timeline. The Summit hands over with a soft cross-fade (`dip` in `climb.html`).
- **Summit and Year apps** read `stats.json`: first the scoreboard Action's live copy (`raw.githubusercontent.com/AlexanderMcGreevy/AlexanderMcGreevy/main/assets/stats.json`, updated daily, counts only), then `data/stats.json`, a snapshot of the real combined board (its weekly ridge is approximate).
- **Live app** asks GitHub's public API for the personal account only (no token, cached 10 minutes per tab). Work activity never appears there.
- **Clicking:** the home-screen icons jump straight to an app (`Climb.jump`, an instant move to a named anchor); the bar at the bottom goes back home; Aerial lifts off to the Range.
- **The secret (this stop's patch):** drag the top of the screen down (or click/tap it, or Tab to "Pull down the notification shade") to open an iPhone-style shade with control tiles and notifications; it ends in a "Say hi" button that jumps to the Range's contact card. Opening it earns the patch. A one-time peek after a few seconds on the home screen hints at it. Scrolling closes it; so does dragging up, the grabber, or Escape. The wording lives in `content.js` (`phone`).
- **Aerial waits for the Range:** the Range builds its 3D scene in the background, so tapping Aerial first asks the shell to tell it when the Range is built (`Climb.awaitStop('range')`, answered by `Climb.built()` in `range.html`), with a 7 s timeout. The phone also asks the shell to preload the Range as soon as it appears.
- To test without scrolling: open `stops/phone.html` on its own and call `Phone.update(0.9)` in the console, or load `climb.html#phone/ph-home0` (anchors: `ph-home0..3`, `ph-app0..2`, `ph-aerial`).
