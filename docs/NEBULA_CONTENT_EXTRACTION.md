# NEBULA content extraction (Stage 3) and Phase 0–6 mapping (Stage 4)

Source inspected: `Nebula_KnowLab_New_Ptn_.html` (repo root, 12.7 MB; 12.6 MB of it is embedded images). Its text
was extracted on 2026-12-03 by removing the base64 images, scripts and tags (366 lines, about 9,600 characters). The
second source already used by the app, the official site content in `backend/app/content/nebula_site` (solutions,
audiences), is unchanged.

Labels: **CONFIRMED** = text in the source; **INFERRED** = a reasonable reading, not stated; **RECOMMENDED** = how a
confirmed item is used in the presentation; **UNKNOWN** = not available as text.

## 1. Extracted content

| Topic | Source text (abridged) | Label |
|---|---|---|
| Company | "Nebula KnowLab™ · Nebula Knowledge Laboratory"; "Future-skills education · Corporate AI transformation" | CONFIRMED |
| Contact | www.nebulaknowlab.com · contact@nebulaknowlab.com · +91 82209 95005 · Lakshmi Mills Junction, Avinashi Road, Coimbatore | CONFIRMED |
| Two tracks | Track one *Future-Skills Education* (micro-learning across five domains, capability proved by shipped work, role-specific catalogue, multiple languages; outcome career-proof capability). Track two *Corporate Transformation* (seven staged phases 0–6, starts with a measured ROI baseline, ends in agentic operations and a digital twin; outcome an organisation that funds its own next phase). "The two tracks feed each other." | CONFIRMED |
| Learning platform | Three pillars: Learning (hyperpersonalised micro-learning, multiple languages), Task (hands-on challenges, simulations, industry scenarios), Capstone Project (end-to-end projects). "LEARN. APPLY. TRANSFORM." | CONFIRMED |
| Engagement tiers | L1 self-learn (100%, Phase 0); L2 self-learn + guided practice (25%, Phases 1–2); L3 tailored modules + SME (25%, Phases 3–4); L4 one-to-one mentoring (5%, Phases 5–6). "Same topics at every tier." | CONFIRMED |
| Courses named in text | Gen AI & Agentic AI for Leaders; Building Apps & Multi-Agent Systems; AI Video Generation; n8n Automation; ChatGPT at Work | CONFIRMED |
| Five domains, full course catalogue, platform screens | Drawn as images only | UNKNOWN |
| Phase 0 | "Define AI goals. Start with clear business outcomes — not technology." "What should this business become in five years?" Outcomes worth naming: self-optimising factories, near-zero unplanned downtime, real-time supply-chain visibility, faster product development, connected products. "The objective is business value, not AI adoption." | CONFIRMED |
| Phase 1 | "Build the digital foundation. AI hates process chaos. First unify the data, then standardise the work." Sources: SAP/ERP, MES, quality, maintenance, Excel, email, vendor portals, machine/IoT → data lake. Standardise procurement, quality, maintenance, engineering, change management. Simplify → Standardize → Digitize → Automate → Agentify. | CONFIRMED |
| Phase 2 | "Create an enterprise knowledge layer. Most company knowledge is trapped in documents." SOPs, manuals, drawings, quality reports, engineering docs, vendor contracts, audit reports, tribal knowledge → knowledge graph: every document indexed, every machine connected, every process linked, answers traceable. | CONFIRMED |
| Phase 3 | "Deploy internal AI assistants. Assistants before autonomous agents." Engineering, Quality, Procurement, HR assistants with their topics. "An assistant answers; an agent acts." | CONFIRMED |
| Phase 4 | "Agentic workflows. Agents that perform work." Maintenance, Supplier Risk, Quality and Inventory agents with inputs and actions. "A human still approves every critical action. Autonomy is granted, never assumed." | CONFIRMED |
| Phase 5 | "The multi-agent centre. A control room where AI agents collaborate — and escalate to humans." Production, maintenance, energy, supply chain, quality, sustainability. "Agents negotiate trade-offs, humans hold the final call." | CONFIRMED |
| Phase 6 | "The factory AI layer. Simulate the factory digitally." Digital twin: machines, material flow, production, energy; simulate NPI, line balancing, capacity planning. "The cheapest mistake is the one made in the model." | CONFIRMED (manufacturing wording) |
| Phase 6 outside manufacturing | Official site: "Simulation and optimisation — model the organisation and test changes before making them." | CONFIRMED (site) |
| Immersion programme | 8 hrs per person, ~2 months rollout, 4 modules + capture chatbot, 100% of white-collar staff; front-stage literacy, back-stage task map, pain points, automation-potential score, ranked opportunity pipeline | CONFIRMED |
| Measurement | Task → frequency → time → AI fit → reduction (conservative 20–30%) → ROI baseline. Worked example labelled "Illustrative only … we quote from your data". | CONFIRMED (illustrative, never a promise) |
| Why AI | "Capability used to be something you bought. Now it is something your people have." Domain expertise + AI = the work, done in-house. | CONFIRMED |
| Client logos | Alt text: ASME, Altum, Atatri, CadEazy, DVIPL, Effica, Ganga Hospitals, Kadir, LMC, MTK, Mepco, Sieger, Swelect, Tekmak under "Real Teams, Real Solutions" | CONFIRMED as logos shown; that they are clients is INFERRED; what was done for them is UNKNOWN |
| ECI | The product name ECI does not appear in this file's text; it comes from the application and site content | UNKNOWN in this source |

Not used anywhere: the 20–30% figure as a promise, client names as references, any project result. No case studies
are stated as text, so none are presented.

## 2. Phase 0–6 mapping

The source's own seven phases remain the subject of each stage: each display PC is labelled with the phase it shows.
The requested framework (introduction → business → challenges → solutions → architecture → impact → closing) is the
story told *through* those phases. Nothing in it replaces source content.

| Phase (screen, length) | Source phase (subject) | Framework role | What it shows (company facts only when verified) |
|---|---|---|---|
| 0 (laptop, 15 s after a 5 s welcome) | Define AI goals | Company introduction | Company identity, sector / subsector and verified activities; "start from outcomes, not technology" |
| 1 (PC1, 15 s) | Build the digital foundation | Understanding the business | The sector's operations and systems; data unified, processes standardised |
| 2 (PC2, 27 s) | Enterprise knowledge layer | Challenges | Knowledge trapped in the sector's documents (industry-level, never claimed for the company) |
| 3 (PC3, 27 s) | Internal AI assistants | NEBULA solutions | One assistant per team, answers with sources |
| 4 (PC4, 27 s) | Agentic workflows | Architecture and implementation | Detect → decide → approve → act on approved systems |
| 5 (PC5, 27 s) | Multi-agent centre | Business impact (potential) | Coordinated operation; the source's own "outcomes worth naming" as *potential* outcomes |
| 6 (PC6, 27 s + form) | Factory AI layer / Simulation & optimisation | Closing and contact | Simulate before changing; recap; contact form |

Every claim about a company comes from the company profile pipeline (directory, CompanyFacts, the official website),
labelled as such; sector challenges come from the sector library and are labelled industry context.
