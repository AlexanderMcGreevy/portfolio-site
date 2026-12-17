/* =====================================================================
   THE CLIMB · content.js
   The single source of truth for every word on the site (the main portfolio at index.html AND the Climb at climb.html).
   Rule: every fact has exactly ONE home. Other stops may link to it by id, never restate it.
     person / links ...... ① Home (name, tagline) + ⑦ Range (contact)
     journey ............. ② Journey  (where & when: role, dates, one line)
     skills .............. ③ Gear     (skills + comfort level; projects only by id)
     projects ............ ④ Trail    (the ONLY place builds and awards are described)
     hut ................. ⑤ Hut      (life outside code)
     summit .............. ⑥ Summit   (where I'm headed)
     phone ............... ⑦ Phone   (live GitHub on a phone at the summit)
     contact ............. ⑧ Range
   TODO = needs a real value.
   ===================================================================== */
window.CONTENT = {
  person: {
    name: 'Alexander McGreevy',
    short: 'Alex',
    tagline: 'Software Engineer',
    place: 'White Mountains · N.H.',
    /* one line, shown on the Home poster */
    oneLiner: 'Full-stack, iOS, and AI',
    /* TODO: the one thing a recruiter should remember that isn\'t a job or a project */
    why: '',
    based: 'Boston, MA & Doylestown, PA',
    workAuth: 'Authorized to work in the USA, UK and Brazil',
    languages: 'English, Spanish (intermediate), Portuguese (basic)',
    hackathons: '11 attended · 3 wins'
  },

  links: {
    github: 'https://github.com/AlexanderMcGreevy',
    linkedin: 'https://www.linkedin.com/in/alexander-mcgreevy',
    resume: 'resume.pdf',          /* the PDF next to index.html (blank hides every Resume link) */
    email: 'mcgreevy.a@northeastern.edu'
  },

  /* ② JOURNEY: places, in order. No builds here: `trail` points at the trail branch instead.
     hike:false = classic page only (not a waypoint on the Journey map).
     logo: a small square mark for the main page's experience cards (img/logos/, 96px PNG on transparent);
     without one, the card shows the place's initials. */
  journey: [
    { id: 'mowglis', hike: false, logo: 'img/logos/mowglis.png', place: 'Mowglis: School of the Open', role: 'Lead Fencing Instructor & Senior Counselor', dates: 'Summers 2021 – 2024', where: 'Hebron, NH',
      line: 'Ran the fencing program, teaching boys aged 7 to 14, and led a cabin of campers.' },
    { id: 'psu', logo: 'img/logos/psu.png', place: 'Penn State', role: 'Computer science · IT Consultant (Altoona, Aug 2024 – May 2025)', dates: 'Aug 2023 – May 2025', where: 'State College, PA',
      line: 'Where I started computer science, and my first tech job, on the IT help desk (50+ tickets closed).' },
    { id: 'tch', logo: 'img/logos/tch.png', place: 'The Clearing House', role: 'Software Engineering Intern', dates: 'Jun – Aug 2025', where: 'New York, NY',
      line: 'First real engineering team, first production codebase.', trail: 'clearinghouse' },
    { id: 'neu', logo: 'img/logos/neu.png', place: 'Northeastern University', role: 'B.S. Computer Science, software concentration (Khoury) · GPA 3.5', dates: 'Aug 2025 – May 2028', where: 'Boston, MA',
      line: 'Transferred in. Director of Growth for the Northeastern Claude Club (150+ members): I run events, the club\'s social media and workshops on using AI well. NUHOC Lodge Committee trainee.' },
    { id: 'wsg', logo: 'img/logos/wsg.png', place: 'Waterside Group', role: 'Software Engineering Co-op', dates: 'Jul – Dec 2026', where: 'Boston, MA',
      line: 'At a hospitality and real estate group with a dozen brands, I helped redesign the websites for Flying Bridge Marina, South Peak Resort and Harbor Lights. I built the marina’s CMS, turned it into a reusable kit, launched South Peak on it and built AI and analytics tools for sales. 873 pull requests across 13 repositories.', trail: 'coop' }
  ],

  /* ③ GEAR: each gear item is a skill group. level: 3 = every day, 2 = comfortable, 1 = have used. */
  skills: [
    { id: 'map', gear: 'Trail map', group: 'Frontend', items: [
      ['TypeScript', 3], ['React', 3], ['Next.js', 3], ['Tailwind', 2], ['HTML / CSS', 3], ['JavaScript', 3], ['Material UI', 2] ], used: ['fbm', 'southpeak', 'harborlights'] },
    { id: 'headlamp', gear: 'Headlamp', group: 'iOS', items: [
      ['Swift', 3], ['SwiftUI', 3], ['Core ML', 2], ['Vision', 2], ['MapKit', 2], ['SwiftData', 1], ['Xcode / TestFlight', 3] ], used: ['obscurafy', 'clast', 'whoosh'] },
    { id: 'stove', gear: 'Stove', group: 'Backend & cloud', items: [
      ['Node.js', 2], ['Supabase', 3], ['PostgreSQL', 3], ['REST APIs', 3], ['Vercel', 3], ['AWS (EC2, RDS)', 1], ['Google Cloud Run', 1] ], used: ['platform', 'fbm', 'hilabels'] },
    { id: 'radio', gear: 'Radio', group: 'AI', items: [
      ['Claude API', 3], ['Claude Batch API', 2], ['Gemini API', 2], ['RAG (pgvector)', 2], ['Voyage embeddings', 2], ['Vercel AI SDK', 2] ], used: ['callbrief', 'fbm', 'platform', 'clast'] },
    { id: 'compass', gear: 'Compass', group: 'CMS & editors', items: [
      ['Payload CMS', 2], ['Custom Supabase CMS', 3], ['Lexical', 2], ['TipTap / ProseMirror', 2] ], used: ['cmskit', 'fbm', 'southpeak', 'harborlights'] },
    { id: 'multitool', gear: 'Multitool', group: 'Languages', items: [
      ['Python', 2], ['Java', 2], ['SQL', 3], ['Bash', 2], ['OCaml', 1], ['RISC-V', 1] ], used: ['hilabels', 'looksmith'] },
    { id: 'firstaid', gear: 'Repair kit', group: 'Testing & tooling', items: [
      ['Vitest', 2], ['GitHub Actions', 2], ['Git', 3], ['pnpm / Turborepo', 2], ['Claude Code', 3] ], used: ['cmskit', 'fbm', 'callbrief'] }
  ],
  /* sewn onto the pack */
  softSkills: ['Teaching', 'Explaining tech to non-engineers', 'Shipping fast', 'Owning a codebase end to end'],

  /* certificates, shown under Experience */
  certificates: [
    { name: 'ACH Beginner Certificate', by: 'The Clearing House', note: 'Jul 2025 · ACH payments' },
    { name: 'Corporate ACH', by: 'The Clearing House', note: 'Jul 2025 · financial risk management and ACH payments' },
    { name: 'Wilderness First Aid (WFA)', note: 'wilderness and remote-location first aid' },
    { name: 'CPR and AED' },
    { name: 'Programming with Python', by: 'OpenEDG Python Institute', note: 'professional certificate' }
  ],

  /* coursework, a collapsible list under Experience. Penn State courses transferred to Northeastern. */
  coursework: [
    { school: 'Northeastern University', when: 'Fall 2025 – Spring 2026', groups: [
      ['Computer science', ['CS 3000 Algorithms & Data', 'CS 3100 Program Design & Implementation 2', 'CS 2800 Logic & Computation', 'CY 2550 Foundations of Cybersecurity', 'EECE 2310 Digital Design & Computer Architecture (with lab)']],
      ['Math', ['MATH 1365 Introduction to Mathematical Reasoning']],
      ['Writing & more', ['ENGW 3302 Advanced Writing in the Technical Professions', 'PHIL 1145 Technology & Human Values', 'CS 1210 Professional Development for Co-op']] ] },
    { school: 'Penn State', when: 'Fall 2023 – Spring 2025', groups: [
      ['Computer science', ['CMPSC 131 Programming & Computation I', 'CMPSC 132 Programming & Computation II', 'CMPSC 221 Object-Oriented Programming with Web Applications', 'CMPSC 360 Discrete Mathematics for Computer Science', 'CMPEN 270 Digital Design']],
      ['Math & physics', ['MATH 140 Calculus I', 'MATH 141 Calculus II', 'MATH 230 Calculus & Vector Analysis', 'MATH 220 Matrices', 'PHYS 211 Mechanics', 'PHYS 212 Electricity & Magnetism']],
      ['Writing & more', ['ENGL 202C Technical Writing', 'CAS 100A Effective Speech', 'SPAN 2 Elementary Spanish II']] ] }
  ],

  /* ④ TRAIL: the only place builds are described. branch: wins | coop | projects
     public:false = describe only, no screenshots or links. link:'' = add once confirmed live.
     date: 'YYYY-MM' of the most recent work (classic page: newest first; trail: oldest first up the hill). type: work | hackathon | side. shots: [{ src, kind: 'phone' | 'browser' | 'logo', alt }, ...] = images in a device frame, first one shown first (files in img/projects/). A single `shot` also works. */
  projects: [
    { id: 'obscurafy', type: 'hackathon', date: '2025-11', branch: 'wins', title: 'Obscurafy', award: 'Winner · HackUMass 2025', when: 'Nov 2025', dist: '0.9 mi',
      one: 'Finds and censors IDs, cards and documents hiding in your photo library before you share them.',
      what: 'An iOS app that uses a local ML model to scan your whole photo library on-device, flag sensitive photos, and lets you swipe to keep, redact or delete them, in under half a second per photo. Optional Gemini explains why each one was flagged. We first tried blurring automatically, but the detected text positions weren\'t reliable enough to trust, so you confirm each redaction in the swipe review instead.',
      stack: ['Swift', 'SwiftUI', 'Core ML (YOLO)', 'Vision OCR', 'Gemini', 'Background Tasks'], role: 'Hackathon team',
      links: [['GitHub', 'https://github.com/AlexanderMcGreevy/Obscurafy'], ['Devpost', 'https://devpost.com/software/vaulteye']], public: true,
      shots: [
        { src: 'img/projects/obscurafy-logo.jpg', kind: 'logo', alt: 'Obscurafy app icon' },
        { src: 'img/projects/obscurafy.jpg', kind: 'phone', alt: 'Obscurafy review screen flagging a photo of an ID as high risk' },
        { src: 'img/projects/obscurafy-queue.jpg', kind: 'phone', alt: 'Swipe review with a credit card photo flagged and one photo queued for deletion' },
        { src: 'img/projects/obscurafy-scan.jpg', kind: 'phone', alt: 'Background scan working through the photo library' },
        { src: 'img/projects/obscurafy-stats.jpg', kind: 'phone', alt: 'Statistics: photos scanned, deleted and kept' } ] },
    { id: 'ecoprompt', type: 'hackathon', date: '2025-10', branch: 'wins', title: 'EcoPrompt', award: '3rd · HackMIT 2025 (Infosys Carbon-Conscious AI)', when: 'Sep – Oct 2025', dist: '0.4 mi',
      one: 'Shows and decreases the CO₂ cost of every AI prompt you type.',
      what: 'A browser extension that estimates the energy and CO₂ of each AI prompt in real time, turns watt-hours into everyday comparisons, and trims prompts to reduce wasted tokens without sacrificing response quality. The trimmer cut token waste by about 15% in testing, and the hackathon build added a Supabase dashboard with leaderboards, streaks and tips.',
      stack: ['React', 'TypeScript', 'Plasmo', 'Chrome extension', 'Tailwind', 'Supabase'], role: 'Hackathon team',
      links: [['GitHub', 'https://github.com/AlexanderMcGreevy/EcoPrompt-Extension'], ['Full hackathon build', 'https://github.com/davidaponce/EcoPrompt']], public: true,
      shots: [
        { src: 'img/projects/ecoprompt-logo.jpg', kind: 'logo', alt: 'EcoPrompt icon' },
        { src: 'img/projects/ecoprompt-estimate.jpg', kind: 'browser', alt: 'After sending: tokens, energy and CO2, plus what opening a web result saved' },
        { src: 'img/projects/ecoprompt-trimmed.jpg', kind: 'browser', alt: 'Trimmed prompt with the tokens and CO2 saved' },
        { src: 'img/projects/ecoprompt-page.jpg', kind: 'browser', alt: 'The EcoPrompt panel sitting on the ChatGPT page, ready before you type' } ] },

    { id: 'fbm', type: 'work', date: '2026-12', branch: 'coop', at: 'wsg', when: 'Jul – Dec 2026', title: 'Flying Bridge Marina', award: 'Waterside co-op', dist: '1.6 mi',
      one: 'We redesigned the boat dealership’s website. I built nearly all of the site and its custom CMS.',
      what: 'A CMS built from scratch: drafts, version history, a live preview that streams unsaved edits as you type, scheduled publishing, and page trash and rename with automatic redirects. Plus a boat inventory finder with compare and saved-search email alerts; "Tucker", a Claude assistant that uses tool calls to search inventory, events and locations; the old WordPress blog moved over without breaking a single address; and the trade-in valuation pop-up, built on a teammate\'s AI pricing engine.',
      stack: ['Next.js 16', 'TypeScript', 'Supabase', 'Lexical', 'Claude API (tool use)', 'HubSpot', 'Vitest'], role: 'Main developer · 366 pull requests',
      links: [['Live site', 'https://flyingbridgemarina.com']], public: true,
      shots: [
        { src: 'img/projects/fbm.jpg', kind: 'browser', alt: 'Flying Bridge Marina homepage with the Ask Tucker button' },
        { src: 'img/projects/fbm-inventory.jpg', kind: 'browser', alt: 'Boat inventory with filters across 129 boats' },
        { src: 'img/projects/fbm-tucker.jpg', kind: 'browser', alt: 'Tucker, the site\'s Claude-powered assistant' },
        { src: 'img/projects/fbm-valuation.jpg', kind: 'browser', alt: 'Flying Bridge Marina boat valuation page with the sign-in prompt for a trade-in estimate' } ] },
    { id: 'southpeak', type: 'work', date: '2026-12', branch: 'coop', at: 'wsg', when: 'Jul – Dec 2026', title: 'South Peak Resort', award: 'Waterside co-op', dist: '1.9 mi',
      one: 'We redesigned the ski resort’s website, moved it off WordPress and launched it on my custom CMS kit in one week.',
      what: 'A first rebuild on Payload CMS, then a second on cms-kit that went live on Dec 4: every old WordPress address redirected, consent-first tracking, interactive property and trail maps, a page-flip Articles reader, an Instagram feed, events from the company calendar, and the resort\'s RAG chatbot set up with a calendar tool. I led it with a teammate and owned the kit, data, CMS and infrastructure.',
      stack: ['Next.js 16', 'cms-kit', 'Supabase', 'TypeScript', 'Consent Mode v2', 'Payload CMS 3 (first build)'], role: 'Co-lead',
      links: [['Live site', 'https://www.southpeakresort.com']], public: true,
      shots: [
        { src: 'img/projects/southpeak.jpg', kind: 'browser', alt: 'South Peak Resort homepage with a snowboarder and live conditions at Loon Mountain' },
        { src: 'img/projects/southpeak-map.jpg', kind: 'browser', alt: 'Interactive property map with color-coded lots, ski trails and availability filters' },
        { src: 'img/projects/southpeak-homes.jpg', kind: 'browser', alt: 'South Peak real estate page featuring slopeside homes in winter' },
        { src: 'img/projects/southpeak-articles.jpg', kind: 'browser', alt: 'Articles and Press gallery with magazine previews' } ] },
    { id: 'cmskit', type: 'work', date: '2026-12', branch: 'coop', at: 'wsg', when: 'Nov – Dec 2026', title: 'cms-kit', award: 'Waterside co-op · internal', dist: '2.1 mi',
      one: 'Turned the Flying Bridge CMS into a kit that gives any new company site its own custom CMS.',
      what: 'After building the marina\'s CMS, I made it the company baseline: a versioned TypeScript package with a command-line tool that scaffolds a site, runs its migrations and wires its routes. A site adds its own content types and gets drafts, publishing and history for free, and forms deliver to HubSpot, file uploads included. Shipped 20 releases in three weeks, put Harbor Lights and South Peak on it, and guided the other co-ops building more sites with it.',
      stack: ['TypeScript', 'Next.js 16', 'React 19', 'Supabase', 'Lexical', 'Vitest', 'GitHub Packages'], role: 'Creator and main developer',
      links: [], public: false },
    { id: 'harborlights', type: 'work', date: '2026-11', branch: 'coop', at: 'wsg', when: 'Nov – Dec 2026', title: 'Harbor Lights', award: 'Waterside co-op · new build not live yet', dist: '2.3 mi',
      one: 'We redesigned the event venue’s website. I rebuilt it with a custom CMS. It was the first site we migrated to cms-kit.',
      what: 'A Next.js rebuild of the venue\'s site with a Supabase CMS ported from the marina\'s: section types, live preview, scheduled publishing, staff sign-in with their company accounts, and events synced from the company portal with a per-field three-way merge, so neither side\'s edits get overwritten.',
      stack: ['Next.js 16', 'React 19', 'Supabase', 'Tailwind v4', 'Lexical', 'MapLibre'], role: 'Main developer',
      links: [], public: true },
    { id: 'platform', type: 'work', date: '2026-11', branch: 'coop', at: 'wsg', when: 'Jul – Dec 2026', title: 'Document Archive & Editor', award: 'Waterside co-op · internal', dist: '2.6 mi',
      one: 'The company\'s document library and a Word-grade editor, searchable by AI.',
      what: 'A versioned archive for 1,000+ files with access rules per business enforced in the database, a collaborative editor with tracked changes and review rounds, Word and PDF import that keeps the formatting, and RAG indexing so the company assistant can answer from every document. Also built the flipbook studio that turns PDFs into page-flip books for the brand sites, and "Sign in with Waterside", which lets staff log in to each site\'s CMS with their portal account.',
      stack: ['Next.js', 'Supabase (RLS)', 'TipTap', 'Claude', 'Voyage + pgvector'], role: 'One of four core contributors',
      links: [], public: false },
    { id: 'outreach', type: 'work', date: '2026-12', branch: 'coop', at: 'wsg', when: 'Dec 2026', title: 'Outreach analytics', award: 'Waterside co-op · internal', dist: '2.8 mi',
      one: 'Showed sales which AI-written emails actually work, without storing anyone\'s IP address.',
      what: 'Open and click tracking for the AI-written first emails sales sends, on each brand\'s own domain, with bot scoring and honest open states (some mail apps just can\'t be read). Website visits are recorded only after the reader accepts cookies. A "What\'s working" view compares audiences, home values, areas and send times on replies, opens and clicks, with CSV export. Live for three brands.',
      stack: ['Next.js', 'TypeScript', 'Supabase', 'MaxMind', 'Consent Mode v2'], role: 'Built it',
      links: [], public: false },
    { id: 'callbrief', type: 'work', date: '2026-12', branch: 'coop', at: 'wsg', when: 'Dec 2026', title: 'Call Brief: AI research', award: 'Waterside co-op · internal', dist: '2.9 mi',
      one: 'Cut the cost of AI research on each sales lead by 85%.',
      what: 'In the sales team\'s calling app: a capped Claude Batch API job that writes short bios of well-known homeowners, with the rules for trusting a source checked in code. Swapping the model\'s built-in web search for Google results read by Claude took it from about 5.4¢ to 0.8¢ an owner. Also a daily job that matches 5,400+ leads to FAA, SEC and IRS public records, and the flow for approving leads reps find on calls.',
      stack: ['Claude Batch API', 'Serper', 'Next.js', 'Supabase', 'GitHub Actions'], role: 'Owned three features',
      links: [], public: false },
    { id: 'clearinghouse', type: 'work', date: '2025-08', branch: 'coop', at: 'tch', when: 'Jun – Aug 2025', title: 'CHIPS Simulation', award: 'The Clearing House internship · internal', dist: '1.2 mi',
      one: 'Rebuilt the frontend of a payments data simulation platform in React.',
      what: 'Rebuilt the CHIPS data simulation frontend in React and Material UI on AWS EC2, wired it to Amazon RDS for live queries, and added an analytics page covering 12+ months of simulation data for faster trend analysis.',
      stack: ['React', 'Material UI', 'AWS EC2', 'Amazon RDS'], role: 'Intern',
      links: [], public: false },

    { id: 'clast', type: 'side', date: '2026-11', branch: 'projects', title: 'Clast', award: '', when: 'Aug 2025 – present', dist: '3.7 mi',
      one: 'Locks your distracting apps until you prove you did the work.',
      what: 'A Screen Time app with no timers and no bypass: you unlock apps by submitting text or photo proof, and progress grows a collection of planets. The proof goes to a Cloud Run endpoint where Gemini scores it from 0 to 1 against your goal and the session so far, and returns JSON: 0.6 or higher earns a break, and better scores earn longer ones. The API key never ships in the app.',
      stack: ['Swift', 'SwiftUI', 'Screen Time API', 'Gemini', 'Cloud Run'], role: 'Solo',
      links: [['LinkedIn', 'https://www.linkedin.com/in/alexander-mcgreevy/details/projects/']], public: true,
      shots: [
        { src: 'img/projects/clast-logo.jpg', kind: 'logo', alt: 'Clast app icon' },
        { src: 'img/projects/clast-planets.jpg', kind: 'phone', alt: 'Solar system of planets earned from focus sessions' },
        { src: 'img/projects/clast-planet.jpg', kind: 'phone', alt: 'A collected planet with its traits and rarity' },
        { src: 'img/projects/clast.jpg', kind: 'phone', alt: 'Clast shield over a blocked app: Stay Focused, Build On or Give Up' },
        { src: 'img/projects/clast-proof.jpg', kind: 'phone', alt: 'Prove Your Progress: the AI scored the work 75%' },
        { src: 'img/projects/clast-break.jpg', kind: 'phone', alt: 'Break unlocked after verified progress' },
        { src: 'img/projects/clast-collection.jpg', kind: 'phone', alt: 'Planet collection list' } ] },   /* repo is private; swap in the post URL if you write a Clast post */
    { id: 'looksmith', type: 'hackathon', date: '2025-10', branch: 'projects', title: 'LookSmith', award: '', when: 'Oct 2025', dist: '3.0 mi',
      one: '3D modeling with your face instead of your hands.',
      what: 'Accessible 3D modeling: head and facial gestures tracked in real time drive a Godot sculpting tool over a WebSocket, with one-click export to a marketplace.',
      stack: ['Python', 'OpenCV', 'MediaPipe', 'Godot', 'WebSockets'], role: 'Hackathon team · built at HackHarvard 2025',
      links: [['GitHub', 'https://github.com/Vegito2367/LookSmith'], ['Devpost', 'https://devpost.com/software/looksmith']], public: true,
      shots: [
        { src: 'img/projects/looksmith-logo.jpg', kind: 'logo', alt: 'LookSmith logo' },
        { src: 'img/projects/looksmith.jpg', kind: 'browser', alt: 'LookSmith sculpting window in Godot with cube, sphere and prism tools' },
        { src: 'img/projects/looksmith-tracking.jpg', kind: 'browser', alt: 'Head tracking: the webcam reads head yaw and pitch to steer the cursor' },
        { src: 'img/projects/looksmith-market.jpg', kind: 'browser', alt: 'Companion marketplace for exported 3D models' } ] },
    { id: 'blescanner', type: 'side', date: '2026-11', branch: 'projects', title: 'BLE Scanner', award: '', when: 'Nov 2026', dist: '4.1 mi',
      one: 'A personal iPhone app that works out what the Bluetooth devices around my house are saying.',
      what: 'Scans nearby BLE devices, saves a profile for each, and decodes what they broadcast and expose, highlighting the bytes that change. It follows devices that rotate their address, finds one with beeps and a compass sweep, and is read-only by default, with writes behind a gated experiment mode. Everything stays on the phone.',
      stack: ['Swift', 'SwiftUI', 'CoreBluetooth', 'SwiftData', 'Swift Charts', 'MapKit'], role: 'Solo · 100+ tests',
      links: [], public: true,
      shots: [
        { src: 'img/projects/blescanner.jpg', kind: 'phone', alt: 'BLE Scanner device page for a Bluetooth speaker with live broadcast details' },
        { src: 'img/projects/blescanner-gatt.jpg', kind: 'phone', alt: 'GATT explorer with read-only experiments' },
        { src: 'img/projects/blescanner-log.jpg', kind: 'phone', alt: 'Live log of heart-rate measurement values' } ] },
    { id: 'hilabels', type: 'work', date: '2026-07', branch: 'projects', title: 'AI SEO Content Platform', short: 'HiLabels', award: '', when: 'May – Jul 2026', dist: '3.4 mi',
      one: 'An AI pipeline that writes, schedules and tunes SEO blog posts for HiLabels.',
      what: 'Topics and keywords go into a Google Sheet; the service writes each daily post with Gemini, schedules it on WordPress, and reads Search Console data to pick the next round of keywords.',
      stack: ['Python', 'Flask', 'Gemini', 'Google Cloud Run', 'Search Console', 'Google Sheets', 'WordPress'], role: 'Solo, for HiLabels',
      links: [], public: true,
      shot: { src: 'img/projects/hilabels.svg', kind: 'browser', alt: 'Diagram of the content loop: Google Sheet, Gemini, WordPress, Search Console' } },
    { id: 'whoosh', type: 'hackathon', date: '2026-10', branch: 'projects', title: 'Whoosh', award: '', when: 'Oct 2026', dist: '3.5 mi',
      one: 'A rear camera that spots cars closing in on a cyclist and warns them on their wrist.',
      what: 'Turns the phone a rider already owns into a rear-facing safety system. An on-device YOLO model finds approaching vehicles, an Apple Watch app uses haptic feedback to notify the rider, and opt-in crash response texts emergency contacts. Rides stay on the phone, and a web map combines shared near misses with Boston crash data.',
      stack: ['Swift 6', 'SwiftUI', 'Core ML (YOLO)', 'Apple Watch', 'Supabase', 'Next.js'], role: 'Launch lead · iOS, Watch, orchestration · team of 3 · built at Hackachusetts 2026',
      links: [['GitHub', 'https://github.com/matte-realize/whoosh'], ['Demo video', 'https://youtu.be/DGP6ZZY3hws'], ['Sundai page', 'https://www.sundai.club/projects/881aa141-d256-495e-a522-e1316032842a']], public: true,
      shots: [
        { src: 'img/projects/whoosh-logo.jpg', kind: 'logo', alt: 'Whoosh app icon' },
        { src: 'img/projects/whoosh.jpg', kind: 'phone', alt: 'Whoosh ride screen with the rear camera boxing two approaching cars' },
        { src: 'img/projects/whoosh-nearmiss.jpg', kind: 'browser', alt: 'Web simulation of a near miss: the rear camera flags a car closing in and the rider can mark the close call' },
        { src: 'img/projects/whoosh-crash.jpg', kind: 'browser', alt: 'Web simulation of crash response, with the countdown on phone and Watch' },
        { src: 'img/projects/whoosh-camera.jpg', kind: 'phone', alt: 'Camera setup: aim the phone at the road behind you' },
        { src: 'img/projects/whoosh-home.jpg', kind: 'phone', alt: 'Home screen with weekly distance and recent rides' },
        { src: 'img/projects/whoosh-map.jpg', kind: 'browser', alt: 'Community stats from shared rides next to Boston crash data' } ] },
    { id: 'moovie', type: 'side', date: '2026-04', when: 'Feb – Apr 2026', branch: 'projects', title: 'Moovie', award: '', dist: 'side trail', small: true,
      one: 'Share and rank movies with friends.', stack: ['Swift'], links: [['GitHub', 'https://github.com/AlexanderMcGreevy/Moovie']], public: true,
      shots: [
        { src: 'img/projects/moovie-logo.jpg', kind: 'logo', alt: 'Moovie app icon' },
        { src: 'img/projects/moovie-rankings.jpg', kind: 'phone', alt: 'My Rankings: a numbered list with posters and per-aspect scores' },
        { src: 'img/projects/moovie-versus.jpg', kind: 'phone', alt: 'Ranking a new movie head to head: did you enjoy Dune: Part Two more than Mad Max: Fury Road?' },
        { src: 'img/projects/moovie-compare.jpg', kind: 'phone', alt: 'Comparing scores for Interstellar with a friend, aspect by aspect' },
        { src: 'img/projects/moovie-detail.jpg', kind: 'phone', alt: 'Movie detail with rating, overview and cast' },
        { src: 'img/projects/moovie.jpg', kind: 'phone', alt: 'Moovie movies tab with search, filters and a movie card' } ] },
    { id: 'petaid', type: 'hackathon', date: '2025-03', when: 'Mar 2025', branch: 'projects', title: 'PetAid', award: '', dist: 'side trail', small: true,
      one: 'An AI vet assistant and vet finder for busy pet owners.',
      what: 'Pet profiles, an AI symptom check (describe the symptoms, optionally add a photo, and Gemini says how serious it looks and whether to see a vet), nearby clinics from your location through Google Places, and a food tracker that counts servings down and sends a reminder before you run out. A Flask backend on Render keeps the API keys off the phone.', role: 'Hackathon team · built at HackPSU Spring 2025', stack: ['Swift', 'Python', 'Gemini', 'Google Places'], links: [['GitHub', 'https://github.com/AlexanderMcGreevy/PetAid'], ['Devpost', 'https://devpost.com/software/petvitals']], public: true,
      shots: [
        { src: 'img/projects/petaid-logo.jpg', kind: 'logo', alt: 'PetAid app icon' },
        { src: 'img/projects/petaid.jpg', kind: 'phone', alt: 'PetAid AI diagnosis result for a cockatoo' },
        { src: 'img/projects/petaid-clinics.jpg', kind: 'phone', alt: 'Nearby vet clinics sorted by reviews' },
        { src: 'img/projects/petaid-profile.jpg', kind: 'phone', alt: 'A pet\'s profile' },
        { src: 'img/projects/petaid-food.jpg', kind: 'phone', alt: 'Assigning daily food servings to each pet' } ] },
    { id: 'cardinal', type: 'side', date: '2025-10', when: 'Sep – Oct 2025', branch: 'projects', title: 'CARDinal', award: '', dist: 'side trail', small: true,
      one: 'Tap phones to swap business cards and resumes.', stack: ['SwiftUI', 'Multipeer'], links: [['GitHub', 'https://github.com/AlexanderMcGreevy/CARDinal']], public: true,
      shots: [
        { src: 'img/projects/cardinal-logo.jpg', kind: 'logo', alt: 'CARDinal app icon' },
        { src: 'img/projects/cardinal-card.jpg', kind: 'phone', alt: 'Your own card, with contact links and a button to show its QR code' },
        { src: 'img/projects/cardinal-qr.jpg', kind: 'phone', alt: 'QR code sheet: point any camera at it and the card is added' },
        { src: 'img/projects/cardinal-received.jpg', kind: 'phone', alt: 'Received cards in different styles, with search' },
        { src: 'img/projects/cardinal-edit.jpg', kind: 'phone', alt: 'Editing a card: identity, contact, social links and card material' },
        { src: 'img/projects/cardinal.svg', kind: 'browser', alt: 'Diagram of two phones swapping a business card nearby or by QR code' } ] },
    { id: 'gofundtree', type: 'hackathon', date: '2024-10', when: 'Fall 2024', branch: 'projects', title: 'GoFundTree', award: '', dist: 'side trail', small: true,
      one: 'Place virtual trees on your own street in AR, then fund real planting. Built at HackPSU Fall 2024 with a team of four; I mainly built the frontend.', stack: ['Python', 'Flask', 'Jinja', 'Google Cloud', 'Firebase', 'model-viewer', 'Blender'], links: [['GitHub', 'https://github.com/matt2jog/GoFundTree'], ['Devpost', 'https://devpost.com/software/gofundtree']], public: true,
      shot: { src: 'img/projects/gofundtree.jpg', kind: 'browser', alt: 'Three 3D tree models used in the GoFundTree AR view' } },
    { id: 'outfitmatcher', type: 'side', date: '2025-02', when: 'Feb 2025', branch: 'projects', title: 'Colorblind Outfit Matcher', award: '', dist: 'side trail', small: true,
      one: 'Finds a garment\'s dominant color and suggests matching outfits for people who are colorblind.',
      what: 'Removes the background from a clothing photo, reads the strongest values from each color channel\'s histogram, names the color, and suggests complementary, analogous, triadic and split-complementary matches, saving each garment to a gallery.', stack: ['Python', 'OpenCV', 'rembg', 'NumPy', 'Pillow'], links: [['GitHub', 'https://github.com/AlexanderMcGreevy/Projects/tree/main/Colorblind%20Clothes%20Matcher']], public: true,
      shot: { src: 'img/projects/outfitmatcher.jpg', kind: 'browser', alt: 'A blue shirt photo before and after background removal' } },
    { id: 'hilabelsship', type: 'work', date: '2026-09', when: '2026', branch: 'projects', title: 'HiLabels shipping rules', award: '', dist: 'side trail', small: true,
      one: 'Reworked the store\'s WooCommerce shipping code: weight-based method switching and handling fees.', stack: ['PHP', 'WooCommerce'], links: [], public: true },
    { id: 'tetris', type: 'side', date: '2025-03', when: 'Spring 2025', branch: 'projects', title: 'Tetris', award: '', dist: 'side trail', small: true,
      one: 'Tetris from scratch in Java Swing, with a saved leaderboard.',
      what: 'All seven pieces, rotation with wall kicks, line clears scored by level, a drop speed that climbs every two lines, and a leaderboard saved between games. Finished scores can also go to a small socket server.',
      stack: ['Java', 'Swing', 'Sockets', 'IntelliJ GUI Designer'], role: 'Solo', links: [['GitHub', 'https://github.com/AlexanderMcGreevy/Tetris']], public: true },
    { id: 'library', type: 'side', date: '2024-09', when: 'Sep 2024', branch: 'projects', title: 'Library Organizer', award: '', dist: 'side trail', small: true,
      one: 'A command-line library system with accounts, borrowing and returns.',
      what: 'Books live in a hash table I wrote myself and are saved to plain files, with a check at startup that the files are intact. You log in or create an account, then donate, borrow and return books.',
      stack: ['Python'], role: 'Solo', links: [['GitHub', 'https://github.com/AlexanderMcGreevy/Projects/tree/main/Library%20Organizer']], public: true }
  ],
  /* ②b HACKATHONS: the dot map on the main page. One entry per hackathon, oldest first. lat/lon place the pin (the map redraws itself
     from these: run node scripts/hack-map.js after adding one outside the Northeast). place: 'win' | 'podium' | '' (shipped).
     proj = id of the matching entry in `projects` (the pin links to its card). logo: img/projects/. */
  hackathons: {
    sub: 'Pick a pin to see a weekend of work.',
    items: [
      { id: 'makespp21', event: 'MakeSPP 2021', when: 'Spring 2021', date: '2021-04', city: 'Jersey City', st: 'NJ', lat: 40.7178, lon: -74.0431, place: '', title: 'Typing game',
        one: 'My first hackathon and what inspired my career path. Our team of four aimed at a 3D environment simulation and scaled it down to a typing game with live accuracy, CPM and WPM.', stack: ['JavaScript'], logo: 'img/projects/makespp-typing.svg' },   /* TODO confirm the year (sophomore year) */
      { id: 'makespp22', event: 'MakeSPP 2022', when: 'Apr 2022', date: '2022-04', city: 'Jersey City', st: 'NJ', lat: 40.7178, lon: -74.0431, place: 'win', award: '1st place', track: 'Education category', title: 'CS education site',
        one: 'An education site that helps students decide which field of CS to go into, whether CS is right for them, and how to prepare for college.', stack: [], logo: 'img/projects/makespp-edu.svg' },   /* TODO the site's real name and stack */
      { id: 'gofundtree', event: 'HackPSU Fall 2024', when: 'Oct 2024', date: '2024-10', city: 'State College', st: 'PA', lat: 40.7934, lon: -77.8600, place: '', title: 'GoFundTree',
        one: 'Place virtual trees on your own street in AR, then fund real planting.', stack: ['Python', 'Flask', 'Google Cloud', 'Firebase', 'model-viewer'], logo: 'img/projects/gofundtree.jpg', proj: 'gofundtree' },
      { id: 'petaid', event: 'HackPSU Spring 2025', when: 'Mar 2025', date: '2025-03', city: 'State College', st: 'PA', lat: 40.7934, lon: -77.8600, place: '', title: 'PetAid',
        one: 'An AI vet assistant and vet finder for busy pet owners.', stack: ['Swift', 'Python', 'Gemini', 'Google Places'], logo: 'img/projects/petaid-logo.jpg', proj: 'petaid' },
      { id: 'ecoprompt', event: 'HackMIT 2025', when: 'Sep 2025', date: '2025-09', city: 'Cambridge', st: 'MA', lat: 42.3601, lon: -71.0942, place: 'podium', award: '3rd place', track: 'Infosys · Carbon-Conscious AI', title: 'EcoPrompt',
        one: 'Shows and decreases the CO₂ cost of every AI prompt you type.', stack: ['React', 'TypeScript', 'Plasmo', 'Chrome extension'], logo: 'img/projects/ecoprompt-logo.jpg', proj: 'ecoprompt' },
      { id: 'looksmith', event: 'HackHarvard 2025', when: 'Oct 2025', date: '2025-10', city: 'Cambridge', st: 'MA', lat: 42.3770, lon: -71.1167, place: '', title: 'LookSmith',
        one: '3D modeling with your face instead of your hands.', stack: ['Python', 'OpenCV', 'MediaPipe', 'Godot', 'WebSockets'], logo: 'img/projects/looksmith-logo.jpg', proj: 'looksmith' },
      { id: 'obscurafy', event: 'HackUMass XI', when: 'Nov 2025', date: '2025-11', city: 'Amherst', st: 'MA', lat: 42.3732, lon: -72.5199, place: 'win', award: '1st place', track: 'Data Privacy track', title: 'Obscurafy',
        one: 'Finds and censors IDs, cards and documents hiding in your photo library before you share them.', stack: ['Swift', 'SwiftUI', 'Core ML (YOLO)', 'Vision OCR', 'Gemini'], logo: 'img/projects/obscurafy-logo.jpg', proj: 'obscurafy' },
      { id: 'whoosh', event: 'Hackachusetts 2026', when: 'Oct 2026', date: '2026-10', city: 'Boston', st: 'MA', lat: 42.3398, lon: -71.0892, place: '', title: 'Whoosh',
        one: 'A rear camera that spots cars closing in on a cyclist and taps their wrist.', stack: ['Swift 6', 'SwiftUI', 'Core ML (YOLO)', 'Apple Watch', 'Supabase'], logo: 'img/projects/whoosh-logo.jpg', proj: 'whoosh' }   /* Sundai Club, at Northeastern */
    ]
  },

  branches: { wins: 'Wins', coop: 'Co-ops & Internships', projects: 'Projects' },

  /* ⑤ HUT: life outside code. Entries with an `id` represent room objects. `short` is an optional detail for the homepage list. */
  hut: [
    { id: 'sabre', short: 'competitive club epee', object: 'Fencing epee & mask', title: 'Fencing',
      text: 'Competitive club epee fencer. Taught it for four summers at Mowglis.' },
    { id: 'photo', object: 'Camp photo', title: 'Camp Mowglis',
      text: 'Summers on Newfound Lake in New Hampshire, first as a camper, then on staff.' },
    { id: 'boot', object: 'Trail-worn boot', title: 'Hiking',
      text: 'I hike and backpack in the White Mountains.' },
    { title: 'Backpacking' },
    { title: 'Climbing' },
    { title: 'Mountaineering' },
    { title: 'Skiing' },
    { id: 'firstaid', short: 'WFA + CPR/AED certified', object: 'First-aid kit', title: 'Wilderness First Aid',
      text: 'WFA and CPR/AED certified, because the nearest road is usually a long way down.' },
    { id: 'guitar', object: 'Guitar by the window', title: 'Guitar', text: 'Strum it.' },
    { id: 'mead', object: 'Mead jug', title: 'Mead brewing', text: 'Brewing mead. It takes months. Patience is the main ingredient.' },
    { id: 'logbook', short: '11 attended, 3 wins', object: 'Hut logbook', title: 'Hackathons', text: '11 attended, 3 wins. I go for the 3 a.m. part.' }
  ],

  /* ⑥ SUMMIT: where I'm headed. Each is a distant peak you can look at from the summit sign. */
  summit: {
    headline: 'The view from the top',
    sub: 'Where I\'m headed next',
    lookingFor: 'Co-ops and internships, then full-time after I graduate in May 2028.',
    peaks: [
      { id: 'ios', peak: 'Mt. Jefferson', bearing: -24, title: 'iOS', text: 'Native apps with real hardware in the loop: camera, ML on-device, location.' },
      { id: 'ai', peak: 'Mt. Adams', bearing: 14, title: 'Applied AI', text: 'AI features that check their own answers before a user ever sees them.' },
      { id: 'full', peak: 'Mt. Monroe', bearing: 218, title: 'Full-stack', text: 'Owning a product end to end, from the database rules to the last pixel.' },
      { id: 'cloud', peak: 'Carter Dome', bearing: 98, title: 'Backend & cloud', text: 'Systems that stay up and stay cheap: caching, queues, retries.' }
    ]
  },

  /* ⑦ PHONE: a phone at the summit with live GitHub stats. Pull the top of its screen down for the secret.
     The GitHub / hackathon / contact numbers come from stats.json, person.hackathons and links; only the wording lives here. */
  phone: {
    eyebrow: 'Stop 07 · The Phone · one bar of signal',
    headline: 'Signal at the top',
    sub: 'My GitHub, live from the summit',
    look: 'Tap an app to look around.',
    notes: [
      { app: 'Trail Log', when: '4h ago', title: 'Summit reached', body: '6,288 ft. One bar of signal. Phone at 12%.' },
      { app: 'Hackathons', when: '1h ago', body: 'The 3 a.m. part is the best part.' }
    ],
    openTitle: 'Open to work',
    openButton: 'Say hi →'
  },

  /* ⑧ RANGE: contact */
  contact: {
    headline: 'Say hi',
    line: 'Hiring for a co-op, internship or new-grad role? I\'d love to hear about it.',
    /* the sign-off at the bottom of the register; leave note empty to drop it */
    note: 'Thanks for making the climb! I wanted to have some fun with this one, so poke around: try the train, maybe not the hikers. For a more straightforward look at my projects, head back to the main portfolio, or find me on GitHub and LinkedIn.',
    signoff: 'Alexander'
  },

  /* EXPERIENCES: the playful side. Each one is a small 3D world orbiting in the homepage hero (hero-orbit.js picks its
     model by id, or by `model`), and a card in the Play section and its dialog. `img` is a 1200x630-ish preview,
     `sub` is the one-line caption under the hero, `soon: true` shows it greyed out. */
  experiences: [
    { id: 'climb', model: 'climb-poster', title: 'The Climb', href: 'climb.html', img: 'img/og.jpg', tags: ['3D', 'scroll story', 'WebGL'],
      blurb: 'Hike up Mt. Washington through my story: eight stops from the trailhead to the summit, a phone with my GitHub stats, and a tilt-shift diorama of the whole range.',
      sub: 'Hike Mt. Washington through my story' },
    { id: 'sigil', model: 'sigil-void', title: 'Sigil', href: 'magic/sigil.html', img: 'img/sigil-preview.jpg', tags: ['canvas', 'gestures', 'glyphs'],
      blurb: 'A dark void you write into. Draw a glyph and its threads write that part of my story where you drew it; trace a project\'s seal to open it, combine glyphs, and find the ones that aren\'t in the legend.',
      sub: 'Draw glyphs in the dark to summon my story' },
    { id: 'blockhead', model: 'head-gallery', title: 'BlockHead', href: 'bust.html', img: 'img/blockhead-preview.jpg', tags: ['3D', 'sculpting', 'WebGL'],
      blurb: 'A block of Carrara marble and a chisel. Carve my head out of it, strike by strike, and see what happens when the last chip falls.',
      sub: 'Chisel my head out of a block of marble' }
    /* The Wall is hidden for now (wall.html is still in the repo). To show it again, restore this entry:
    , { id: 'wall', title: 'The Wall', href: 'wall.html', img: 'img/wall-preview.jpg', tags: ['bouldering', 'game'],
      blurb: 'Climb an indoor bouldering problem one limb at a time. Grab the taped holds to uncover projects along the route.' } */
  ]
};
