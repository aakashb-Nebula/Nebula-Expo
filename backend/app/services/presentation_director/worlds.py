"""Domain Visual Direction: pick the visual world a company's film lives in, and its film language.

The world is chosen from verified company facts first (industry label, sub-industry, products, operations),
then from the visitor's selected domain, then from the DB industry slug. Each world defines what the
renderer draws, how the brand is revealed, how scenes cut, the colour grade and the score mood.
"""
from __future__ import annotations

import hashlib
import re
from typing import Dict, List, Tuple

from .facts import CompanyFacts

# world -> (keywords with weights). Order matters only for ties.
WORLD_KEYWORDS: List[Tuple[str, Dict[str, float]]] = [
    ("fluid", {"pump": 4, "pumps": 4, "valve": 2, "irrigation": 2, "borewell": 3, "submersible": 3, "water purif": 3,
               "ro plant": 2, "fluid": 3, "pipe": 1.5, "pipes": 1.5, "hydraulic": 2, "motor": 1, "compressor": 1.5}),
    ("foundry", {"foundry": 5, "casting": 4, "castings": 4, "forging": 4, "forge": 3, "molten": 3, "pressure vessel": 2,
                 "burner": 2, "fabrication": 1.5, "steel": 1, "iron": 1.5, "metal": 1, "smelting": 3}),
    ("machining", {"cnc": 4, "machining": 4, "precision": 2, "machined": 3, "component": 1.5, "components": 1.5,
                   "automation": 2, "robotic": 2, "robotics": 2, "machine": 1.5, "machinery": 2, "gear": 2,
                   "automotive": 2, "tooling": 2, "packaging machine": 3, "conveying": 2, "elevator": 1}),
    ("textile", {"textile": 5, "textiles": 5, "yarn": 4, "fabric": 4, "fabrics": 4, "garment": 4, "garments": 4,
                 "apparel": 3, "knit": 3, "knitted": 3, "weaving": 4, "spinning": 3, "handloom": 4, "saree": 3,
                 "sarees": 3, "hosiery": 3, "cotton": 2, "silk": 2, "hoodies": 2}),
    ("electrical", {"electrical": 3, "electronics": 4, "electronic": 3, "cable": 2.5, "cables": 2.5, "switch": 2,
                    "switches": 2, "transformer": 3, "pcb": 4, "lamination": 3, "control panel": 2, "sensor": 1.5,
                    "inverter": 2, "battery": 2, "charging": 2, "display": 1, "ev ": 1.5}),
    ("healthcare", {"hospital": 5, "clinic": 4, "health": 2.5, "healthcare": 4, "patient": 4, "medical": 3,
                    "dermatology": 3, "ayurveda": 3, "naturopathy": 3, "wellness": 2, "diagnostic": 2,
                    "pharma": 3, "rehabilitation": 3, "eye care": 3, "ophthalmology": 3, "dental": 3, "surgery": 3}),
    ("software", {"software": 4, "saas": 4, "it services": 3, "it consulting": 3, "sap": 3, "cloud": 3, "app development": 3,
                  "digital transformation": 2, "erp": 2, "tally": 2, "plm": 2, "data analytics": 2, "web development": 3,
                  "fintech": 2, "ai ": 1, "product studio": 3, "devops": 3}),
    ("mining", {"mining": 7, "mine": 4, "mines": 4, "quarry": 5, "quarrying": 5, "ore": 3, "iron ore": 4, "coal": 4,
                "mineral": 4, "minerals": 4, "earthmov": 4, "overburden": 5, "excavation": 3, "bauxite": 4,
                "limestone": 3, "natural resources": 3}),
    ("logistics", {"logistics": 5, "freight": 4, "fleet": 4, "transport": 3, "supply chain": 4, "warehouse": 3,
                   "warehousing": 3, "shipping": 3, "courier": 4, "cargo": 4, "travel": 2, "dispatch": 2}),
    ("agri", {"agri": 4, "agriculture": 4, "agro": 4, "farm": 3, "crop": 3, "coconut": 4, "plantation": 3,
              "organic": 2, "seeds": 3, "dairy": 3, "food processing": 3, "spice": 3, "tea": 2, "reforestation": 3,
              "agroforestry": 4, "horticulture": 3, "poultry": 3}),
    ("construction", {"construction": 5, "infrastructure": 3, "real estate": 4, "residential": 2, "epc": 3, "building": 2,
                      "architect": 3, "interior": 2, "civil": 3, "structural": 3, "upvc": 2, "windows and doors": 2}),
    ("retail", {"retail": 4, "store": 3, "showroom": 3, "jewellery": 4, "jewelry": 4, "diamond": 3, "e-commerce": 3,
                "ecommerce": 3, "footwear": 3, "boutique": 3, "fancy": 2, "gift": 2, "fashion": 1.5}),
    ("hospitality", {"hotel": 5, "resort": 5, "restaurant": 5, "catering": 4, "hospitality": 4, "cafe": 4, "bakery": 3}),
    ("education", {"school": 5, "college": 5, "university": 5, "education": 4, "academy": 3, "training institute": 4,
                   "e-learning": 4, "coaching": 3}),
    ("agency", {"marketing": 4, "advertising": 4, "branding": 3, "digital media": 4, "agency": 3, "creative": 2,
                "consulting": 1, "recruitment": 3, "staffing": 3, "hr ": 2, "trading": 2, "distribution": 2, "sales": 1}),
]

DOMAIN_FALLBACK = {
    "manufacturing": "machining", "it-saas": "software", "healthcare": "healthcare", "logistics": "logistics",
    "agri": "agri", "hospitality": "hospitality", "education": "education", "marketing": "agency",
    "agencies": "agency", "other": "enterprise", "general": "enterprise", "mining": "mining",
}

# Grades use the ten NEBULA palette colours (bg is the palette's plum/teal taken towards black); a company's own logo
# colour remains its accent.
# Film language per world: renderer world id, brand reveal, signature transition, grade, score mood, motifs.
WORLD_DIRECTION: Dict[str, Dict] = {
    "fluid": dict(label="Fluid & pumping systems", reveal="flow_fill", transition="liquid_wipe", mood="industrial",
                  grade=dict(bg="#0a0f11", primary="#bdd1cf", secondary="#335a64", accent="#a63826", ink="#f3efed"),
                  motifs=["impeller", "pipe network", "water column", "pressure line"]),
    "foundry": dict(label="Metal & foundry", reveal="molten_pour", transition="heat_flash", mood="industrial",
                    grade=dict(bg="#120a0b", primary="#c7a699", secondary="#7a232e", accent="#a63826", ink="#f3efed"),
                    motifs=["ladle", "mould", "sparks", "cooling casting"]),
    "machining": dict(label="Precision engineering", reveal="machined_cut", transition="shutter_cut", mood="industrial",
                      grade=dict(bg="#0c0d0f", primary="#9ca4a6", secondary="#335a64", accent="#a63826", ink="#f3efed"),
                      motifs=["spindle", "toolpath", "gears", "inspection"]),
    "textile": dict(label="Textiles & apparel", reveal="thread_weave", transition="weave_wipe", mood="organic",
                    grade=dict(bg="#0f0a10", primary="#c7a699", secondary="#592d58", accent="#a63826", ink="#f3efed"),
                    motifs=["warp & weft", "yarn cones", "loom", "fabric roll"]),
    "electrical": dict(label="Electrical & electronics", reveal="circuit_trace", transition="spark_cut", mood="digital",
                       grade=dict(bg="#0b0e10", primary="#bdd1cf", secondary="#686779", accent="#c7a699", ink="#f3efed"),
                       motifs=["circuit traces", "copper", "current pulse", "switchgear"]),
    "healthcare": dict(label="Healthcare", reveal="pulse_line", transition="soft_iris", mood="calm",
                       grade=dict(bg="#0a0f10", primary="#bdd1cf", secondary="#335a64", accent="#c7a699", ink="#f3efed"),
                       motifs=["patient journey", "care rooms", "pulse", "records"]),
    "software": dict(label="Software & IT services", reveal="code_compile", transition="glitch_slice", mood="digital",
                     grade=dict(bg="#0e0b12", primary="#c9c1be", secondary="#592d58", accent="#bdd1cf", ink="#f3efed"),
                     motifs=["architecture blocks", "code", "deploy pipeline", "tickets"]),
    "logistics": dict(label="Logistics & supply chain", reveal="route_draw", transition="route_swipe", mood="pulse",
                      grade=dict(bg="#0f0d0d", primary="#c7a699", secondary="#686779", accent="#bdd1cf", ink="#f3efed"),
                      motifs=["routes", "fleet", "warehouse racks", "dispatch"]),
    "mining": dict(label="Mining & natural resources", reveal="blueprint_build", transition="grid_build", mood="industrial",
                   grade=dict(bg="#0f0c0a", primary="#c7a699", secondary="#686779", accent="#a63826", ink="#f3efed"),
                   motifs=["open pit", "haul road", "crusher", "stockpile"]),
    "agri": dict(label="Agriculture & agri-products", reveal="growth_rise", transition="leaf_dissolve", mood="organic",
                 grade=dict(bg="#0b0f0f", primary="#bdd1cf", secondary="#335a64", accent="#c7a699", ink="#f3efed"),
                 motifs=["field rows", "crop cycle", "sun arc", "harvest"]),
    "construction": dict(label="Construction & infrastructure", reveal="blueprint_build", transition="grid_build",
                         mood="industrial",
                         grade=dict(bg="#0f0d0f", primary="#c9c1be", secondary="#686779", accent="#a63826", ink="#f3efed"),
                         motifs=["blueprint", "structure rising", "crane", "site plan"]),
    "retail": dict(label="Retail & consumer", reveal="light_sweep", transition="light_sweep", mood="calm",
                   grade=dict(bg="#120a0c", primary="#c7a699", secondary="#7a232e", accent="#c9c1be", ink="#f3efed"),
                   motifs=["storefront", "shelves", "orders", "customers"]),
    "hospitality": dict(label="Hospitality", reveal="light_sweep", transition="soft_iris", mood="calm",
                        grade=dict(bg="#100a0f", primary="#c7a699", secondary="#592d58", accent="#c9c1be", ink="#f3efed"),
                        motifs=["guest journey", "rooms", "kitchen", "bookings"]),
    "education": dict(label="Education", reveal="ink_reveal", transition="soft_iris", mood="calm",
                      grade=dict(bg="#0c0d10", primary="#bdd1cf", secondary="#686779", accent="#c7a699", ink="#f3efed"),
                      motifs=["campus", "learners", "courses", "records"]),
    "agency": dict(label="Services & agencies", reveal="ink_reveal", transition="light_sweep", mood="pulse",
                   grade=dict(bg="#100a0f", primary="#c9c1be", secondary="#592d58", accent="#a63826", ink="#f3efed"),
                   motifs=["briefs", "campaigns", "clients", "deliverables"]),
    "enterprise": dict(label="Enterprise", reveal="ink_reveal", transition="iris", mood="calm",
                       grade=dict(bg="#0b0f10", primary="#bdd1cf", secondary="#335a64", accent="#c7a699", ink="#f3efed"),
                       motifs=["teams", "documents", "systems", "decisions"]),
}


def select_world(f: CompanyFacts) -> Tuple[str, Dict[str, float]]:
    """Return (world, scores). Company facts outweigh the visitor's domain choice."""
    text = " " + re.sub(r"[^a-z0-9&+\- ]", " ", f.corpus()) + " "
    scores: Dict[str, float] = {}
    for world, kws in WORLD_KEYWORDS:
        s = 0.0
        for kw, w in kws.items():
            n = text.count(" " + kw) if not kw.endswith(" ") else text.count(" " + kw)
            s += w * min(n, 4)
        if s:
            scores[world] = s
    if scores:
        best = max(scores.items(), key=lambda kv: kv[1])
        if best[1] >= 3:
            return best[0], scores
    dom = (f.selected_domain_id or "").lower()
    return DOMAIN_FALLBACK.get(dom, "enterprise"), scores


def variant_seed(name: str) -> int:
    """Stable per-company seed so two companies in one world still get different compositions."""
    return int(hashlib.sha1(name.lower().encode("utf-8")).hexdigest()[:8], 16)


def direction_for(f: CompanyFacts) -> Dict:
    world, scores = select_world(f)
    d = dict(WORLD_DIRECTION[world])
    seed = variant_seed(f.name)
    return {
        "world": world,
        "world_label": d["label"],
        "world_scores": {k: round(v, 1) for k, v in sorted(scores.items(), key=lambda kv: -kv[1])[:4]},
        "world_source": "company_facts" if scores and max(scores.values()) >= 3 else "selected_domain",
        "reveal_style": d["reveal"],
        "signature_transition": d["transition"],
        "music_mood": d["mood"],
        "grade": d["grade"],
        "motifs": d["motifs"],
        "seed": seed,
        # Brand colour is taken from the real logo in the browser when one exists; the grade is the fallback.
        "brand_colour_source": "logo" if f.logo_url else "world_grade",
    }
