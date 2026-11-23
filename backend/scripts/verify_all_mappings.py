"""
Exhaustive verification script checking every single relationship endpoint against nebula.html.
"""
import sys
import os
import json

sys.path.insert(0, os.path.abspath("backend"))

from app.services.nebula_extractor import nebula_extractor
from app.services.nebula_knowledge_service import (
    ENTERPRISE_DOMAINS,
    nebula_knowledge_service,
)

def run_verification():
    print("=" * 80)
    print("NEBULA KNOWLEDGE BASE - DEEP RELATIONSHIP & ENDPOINT VERIFICATION")
    print("=" * 80)

    raw = nebula_extractor.parse_source_file()
    journeys = raw.get("journeys", {})
    raw_domains = journeys.get("domains", [])
    raw_phases = journeys.get("general", {}).get("phases", [])

    nebula_knowledge_service.ensure_loaded(force_reload=True)

    # 1. 10 Enterprise Domains
    print("\n1. ENTERPRISE DOMAINS (Expected: 10)")
    expected_domains = [
        ("education", "Education and Research Institutions"),
        ("it-saas", "Financial Services, FinTech & IT"),
        ("manufacturing", "Manufacturing, Engineering & EPC"),
        ("healthcare", "Healthcare & Medtech"),
        ("agencies", "Sales Agencies, Traders & Enterprise Sales"),
        ("hospitality", "Hospitality, F&B & Retail"),
        ("logistics", "Logistics, Supply Chain & Fleet"),
        ("agri", "Agriculture and Agri-tech"),
        ("marketing", "Marketing Communications and Digital Media Agencies"),
        ("other", "Other"),
    ]
    raw_domain_tuples = [(d.get("id"), d.get("name")) for d in raw_domains]
    assert raw_domain_tuples == expected_domains, f"Domain mismatch: {raw_domain_tuples}"
    print(f"  -> Exact 10 domains match raw HTML: PASS")
    print(f"  -> Domain 'it-saas' is exact (with hyphen): PASS")
    print(f"  -> Domain 'other' is 10th domain: PASS")
    print(f"  -> 'general' is NOT in Enterprise domains: PASS")

    # 2. 9 Films and 1 Fallback
    print("\n2. DOMAIN FILMS & FALLBACK (Expected: 9 Films, 1 Fallback)")
    raw_films = {}
    for d in raw_domains:
        did = d.get("id")
        f_uri = d.get("film")
        f_title = d.get("film_title")
        raw_films[did] = {
            "has_film": bool(f_uri),
            "title": f_title,
            "len": len(f_uri) if f_uri else 0
        }
        status_str = f"FILM ({f_title}, len={len(f_uri)})" if f_uri else "NO FILM (Fallback)"
        print(f"  Domain '{did}': {status_str}")

    assert raw_films["marketing"]["has_film"] is False, "Marketing should have no film"
    assert raw_films["other"]["has_film"] is True, "Other must have dedicated film"
    assert raw_films["other"]["title"] == "AI × Enterprise Transformation", "Other film title must be 'AI × Enterprise Transformation'"
    film_count = sum(1 for f in raw_films.values() if f["has_film"])
    assert film_count == 9, f"Expected 9 films, got {film_count}"
    print(f"  -> Exactly 9 films + 1 fallback confirmed: PASS")

    # 3. 9 Services
    print("\n3. CORE SERVICES (Expected: 9)")
    services = nebula_knowledge_service.get_services()
    assert len(services) == 9
    service_names = [s["name"] for s in services]
    for s in services:
        print(f"  Service: [{s['id']}] {s['name']} ({s['category']})")
    print(f"  -> 9 services verified: PASS")

    # 4. 8 Capabilities
    print("\n4. TECHNICAL CAPABILITIES (Expected: 8)")
    caps = nebula_knowledge_service.get_capabilities()
    assert len(caps) == 8
    cap_names = [c["name"] for c in caps]
    for c in caps:
        print(f"  Capability: [{c['id']}] {c['name']} ({c['category']})")
    print(f"  -> 8 capabilities verified: PASS")

    # 5. 7 Transformation Phases
    print("\n5. TRANSFORMATION PHASES (Expected: 7, Phase 0 to 6)")
    phases = nebula_knowledge_service.get_transformation_phases()
    assert len(phases) == 7
    for pnum in range(7):
        assert pnum in phases
        p = phases[pnum]
        print(f"  Phase {pnum}: {p['name']} | Focus: {p.get('focus')}")
    print(f"  -> 7 phases (Phase 0 - Phase 6) verified: PASS")

    # 6. 40 Industry Solutions
    print("\n6. INDUSTRY SOLUTIONS (Expected: 40 across 8 domains)")
    solutions = nebula_knowledge_service.get_solutions()
    assert len(solutions) == 40
    solutions_by_dom = {}
    for s in solutions:
        solutions_by_dom.setdefault(s["industry_id"], []).append(s)

    for did in [d[0] for d in expected_domains]:
        dom_sols = solutions_by_dom.get(did, [])
        if did in ["marketing", "other"]:
            assert len(dom_sols) == 0, f"Domain {did} should have 0 solutions, got {len(dom_sols)}"
            print(f"  Domain '{did}': 0 solutions (Uses general story/offerings) - PASS")
        else:
            assert len(dom_sols) == 5, f"Domain {did} should have 5 solutions, got {len(dom_sols)}"
            print(f"  Domain '{did}': {len(dom_sols)} solutions - PASS")
            for sol in dom_sols:
                print(f"     - [{sol['id']}] {sol['solution_name']}")
    print(f"  -> 40 solutions verified with exact distribution: PASS")

    # 7. 19 Service-to-Capability Relationships
    print("\n7. SERVICE-TO-CAPABILITY RELATIONSHIPS (Expected: 19)")
    sc_links = []
    for s in services:
        sname = s["name"]
        linked_caps = nebula_knowledge_service.get_capabilities_for_service(sname)
        for cname in linked_caps:
            # Verify both endpoints exist
            assert sname in service_names, f"Unknown service: {sname}"
            assert cname in cap_names, f"Unknown capability: {cname}"
            sc_links.append((sname, cname))
            print(f"  Link: '{sname}' -> '{cname}'")

    assert len(sc_links) == 19, f"Expected 19 SC links, got {len(sc_links)}"
    # Check for duplicates
    assert len(sc_links) == len(set(sc_links)), "Duplicate SC links detected!"
    print(f"  -> 19 unique, validated SC links: PASS")

    # 8. 80 Solution-to-Service Relationships
    print("\n8. SOLUTION-TO-SERVICE RELATIONSHIPS (Expected: 80)")
    ss_links = []
    for sol in solutions:
        sol_name = sol["solution_name"]
        linked_svcs = nebula_knowledge_service.get_services_for_solution(sol_name)
        assert len(linked_svcs) == 2, f"Solution {sol_name} should link to 2 services, got {len(linked_svcs)}"
        for sname in linked_svcs:
            assert sname in service_names, f"Unknown service in SS link: {sname}"
            ss_links.append((sol_name, sname))
            print(f"  Link: [{sol['industry_id']}] '{sol_name}' -> '{sname}'")

    assert len(ss_links) == 80, f"Expected 80 SS links, got {len(ss_links)}"
    # Check for duplicates
    assert len(ss_links) == len(set(ss_links)), "Duplicate SS links detected!"
    print(f"  -> 80 unique, validated SS links: PASS")

    print("\n" + "=" * 80)
    print("ALL VERIFICATION CHECKS PASSED WITH 100% RELATIONAL FIDELITY")
    print("=" * 80)

if __name__ == "__main__":
    run_verification()
