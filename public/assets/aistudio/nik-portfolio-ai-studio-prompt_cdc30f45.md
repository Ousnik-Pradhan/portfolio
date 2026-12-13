# Task
Turn this event landing page template into my personal portfolio website. EDIT the existing project. Do not rebuild it from scratch or replace its design with a new one.

## Rule 1: keep everything that moves
Before changing anything, read the whole codebase and list every animation, cursor effect, hover state, scroll effect, transition, marquee, loader, 3D or canvas effect, sound, menu behaviour and responsive breakpoint. Keep every one of them, with the same timing, easing, fonts, colour system and layout rhythm. You are changing content and imagery only. If a section has no matching content, reuse its layout and animation for other content below. Never delete an effect. At the end, show the list again and state how each item was preserved. If anything could not be preserved, say so.

## Rule 2: invent nothing
Use only the facts in this prompt. No made-up testimonials, clients, employers, degrees, awards, dates, statistics, star counts, email address or phone number. Remove all template placeholder text, fake names, sponsor logos, ticket prices, venue details and event dates.

## Rule 3: my portrait (the most important visual)
The template has a cursor-activated block image that changes colour. Make that image ME, using the SAME component and the SAME interaction. Swap only the artwork.

Take my uploaded photos to make the animated cursor activated images

## Photos I am attaching
- nik-portrait.jpg: my main photo. If the template effect reveals a real photo under the blocks, reveal this one, aligned with the grid. Also use it for the social share image.
- nik-offduty.jpg: a casual shot. Use it only as a small "Off the clock" tile in the About section, tinted to the palette, showing true colour on hover.
Use these files as they are. If an attachment is missing, leave a clearly labelled empty slot and tell me.

## Goal
A visitor (recruiter, collaborator, professor, founder) should understand within 10 seconds that I build real things across mathematics, finance, AI, security and hardware, and should be able to check the work. Tone: confident, precise, honest, first person. No hype words such as "visionary", "guru" or "world-class".

## Content mapping
Adapt to the sections the template actually has:
- Event title / hero -> my name, headline, portrait
- Date, venue, countdown -> role line, location, animated number counters
- Speakers or highlight cards -> selected projects
- Agenda / schedule / tabs -> research and engineering domains
- Sponsor strip / marquee -> technology stack
- Tickets / pricing -> three featured projects with evidence
- FAQ / accordion -> engineering principles and honest limitations
- Register button or form -> "View GitHub" and "Connect on LinkedIn" links. No form that pretends to send anything.

## Content

### Hero
Name: Nik (Ousnik Pradhan)
Role line: Independent Developer · Quantitative Research · Applied Computing
Headline: I build where mathematics meets machines.
Sub-line: Quantitative research, intelligent systems, security tools and scientific hardware.
Location: Kolkata, India
Buttons: "See my work" (scrolls to projects), "GitHub"
Counters: 12 projects and research studies · 12 programming languages · 8 research domains

### About
I build and investigate computational systems across software, science, finance and hardware. I enjoy working where theoretical mathematics meets practical engineering, from developing computational models to building physical systems and software infrastructure.
Motto (display large): Build carefully. Measure honestly. Document clearly.
Current direction: quantitative systems, applied mathematics, artificial intelligence, scientific instrumentation and infrastructure engineering.

### Research and engineering domains
- Quantitative Finance: algorithmic trading, statistical modelling, financial mathematics, market research
- Mathematics: calculus, linear algebra, vectors, matrices, numerical methods
- Artificial Intelligence: machine learning, deep learning, computer vision, neural networks
- Computational Biology: biomedical imaging, digital pathology, agricultural technology
- Security: cryptography, cybersecurity, network security, application security
- Systems: Linux, server engineering, networking, databases, infrastructure
- Hardware: electronics, embedded systems, IoT, robotics, instrumentation
- Software: backend engineering, application development, APIs, full-stack development

### Featured work (large cards, show the numbers WITH their benchmark and caveat)

A. BTC Donchian Breakout: quantitative backtesting research
A long-only 4-hour trend-following system: Donchian 20/10, EMA 200, ATR position sizing, trailing stop and a 15% equity circuit breaker. Python, with unit tests and trade logs.
Backtest, Jan 2020 to 15 Jun 2026, 0.1% fee per side, no slippage (1% ATR variant):
- Daily Sharpe: 1.18 (buy and hold 0.88)
- Max drawdown: -22.6% (buy and hold -77.0%)
- Total return: 334% (buy and hold 830%)
- 241 closed trades, profit factor 1.50
Takeaway line: Lower drawdown than holding, at the cost of total return.
Link: https://github.com/Ousnik-Pradhan/btc-donchian-breakout-strategy

B. Aurum MTF: XAU/USD strategy research lab
Multi-timeframe gold strategies from 1-minute to monthly context, five iterations (V2 to V6), with drawdown control and transaction-cost modelling.
V6 backtest:
- Max drawdown: -11.8% (buy and hold -45.5%)
- CAGR: 5.53% (buy and hold 11.31%)
- 969 completed baskets, profit factor 1.41
Takeaway line: Much smaller drawdown; did not beat buy and hold. Not a blind out-of-sample test.
Link: https://github.com/Ousnik-Pradhan/xauusd-mtf-quant-strategies

C. TraceGuard: document leak attribution (prototype)
Gives each recipient a uniquely fingerprinted copy of a text document using subtle whitespace patterns, then matches a leaked copy back to a recipient record. Runs fully offline, standard-library Python only. Limitation: TXT only, and reformatting can destroy the fingerprint.
Link: https://github.com/Ousnik-Pradhan/TraceGuard-CLI

### More projects (grid, filterable by tag if the template supports it; no link unless one is given)
1. Laser Projection Plankton Microscope [Hardware, Instrumentation] (in development): real-time observation of microscopic specimens using laser projection.
2. Plant Disease Detection and Cure Guidance [AI, Agriculture]: exploring disease identification, prediction and treatment recommendations with computer vision.
3. AI Tissue-Slide Analysis [Deep Learning, Biomedical] (experimental): tissue-slide analysis for infection-related patterns and cancer-related classification. Not a clinical diagnostic.
4. VeilCam [Computer Vision, macOS]: real-time face blurring for video calls, works with Zoom and Google Meet through OBS Virtual Camera.
5. ChitChat [Kotlin, Networking] (concept): offline messaging with custom data transfer and a credit system.
6. Telegram Storage Exploration [Backend, Storage] (experimental): Telegram as a file-storage layer with a Python backend and SQLite metadata.
7. Coaching Institute Platform [Web, Backend]: technical development for a Maths and Chemistry coaching institute in Garia.
8. PDF-to-Markdown [Python, Developer Tool]: turns academic PDFs into structured Markdown with images saved separately, to cut AI input tokens. Link: https://github.com/Ousnik-Pradhan/pdf-to-markdown
9. GitPush [Python, Git Automation]: initialise, commit, create a GitHub repo and push with one command. Link: https://github.com/Ousnik-Pradhan/Github-one-click-pusher

### Technology stack
Languages: Python, C++, Rust, OCaml, Java, Kotlin, JavaScript, TypeScript, SQL, HTML, CSS, Bash
Scientific: NumPy, Pandas, SciPy, SymPy, Jupyter, Statsmodels
AI: PyTorch, TensorFlow, Scikit-learn, OpenCV
Backend and data: Flask, FastAPI, Node.js, SQLite, PostgreSQL, MySQL, REST APIs
Systems: Linux, Git, Docker, Nginx, SSH, TCP/IP, DNS
Security: OpenSSL, libsodium, PyCryptodome, network security, application security
Hardware: Arduino, ESP32, Embedded C/C++, IoT, Robotics

### Engineering principles
- Understand the mathematics behind the system.
- Build solutions around real problems.
- Test assumptions through experiments and measurable results.
- Prefer reproducible research and maintainable implementations.
- Treat security, reliability and performance as engineering requirements.
- Document limitations as carefully as results.

### Contact and links (footer and nav; open in a new tab with rel="noopener noreferrer")
GitHub: https://github.com/Ousnik-Pradhan
LinkedIn: https://www.linkedin.com/in/ousnik-pradhan-a90764435/
X: https://x.com/ousnik_pradhan
Instagram: https://www.instagram.com/not_that_infamous_guy/
Reddit: https://www.reddit.com/user/Inner_Look7383/
ORCID: https://orcid.org/0009-0000-4912-6286

### Footer disclaimer
Research-stage projects, prototypes and experimental systems are identified as such. Quantitative backtests do not imply future returns, and biomedical research prototypes are not clinically validated diagnostic systems.

## Finishing requirements
- Page title: "Nik (Ousnik Pradhan): Quantitative Research and Applied Computing", plus matching meta description and Open Graph tags.
- Navigation: Work, Research, Stack, About, Contact, each scrolling to its section.
- Works well on phones (360px wide) and desktop, with no horizontal scroll or text overlap.
- Keyboard accessible, readable contrast, and respect prefers-reduced-motion (full animation for everyone else).
- Static site: no backend, no API keys, no AI calls.
- Finally, test every link and every animation, then give me the preservation checklist from Rule 1.
