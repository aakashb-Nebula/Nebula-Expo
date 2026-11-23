"""
Deep comparison of Nebula Knowledge Base in Supabase vs nebula.html
"""
import os
import sys
import json
import re

sys.path.insert(0, os.path.abspath("backend"))

from app.database.supabase import supabase_manager

client = supabase_manager.get_client()

print("=" * 60)
print("COMPARING SERVICES")
print("=" * 60)
services = client.table("nebula_services").select("id, name, description").order("name").execute().data or []
for s in services:
    print(f"- {s['name']}: {s['description'][:90]}...")

print("\n" + "=" * 60)
print("COMPARING CAPABILITIES")
print("=" * 60)
caps = client.table("nebula_capabilities").select("id, name, description").order("name").execute().data or []
for c in caps:
    print(f"- {c['name']}: {c['description'][:90]}...")

print("\n" + "=" * 60)
print("COMPARING PHASES")
print("=" * 60)
phases = client.table("transformation_phases").select("phase_number, name, description, objectives").order("phase_number").execute().data or []
for p in phases:
    print(f"- Phase {p['phase_number']} ({p['name']}): Objectives={p.get('objectives')}")

print("\n" + "=" * 60)
print("COMPARING INDUSTRIES & SOLUTIONS")
print("=" * 60)
industries = client.table("industries").select("id, name").order("name").execute().data or []
for ind in industries:
    sols = client.table("industry_solutions").select("id, solution_name, solution_description").eq("industry_id", ind["id"]).execute().data or []
    print(f"\nIndustry: {ind['name']} ({len(sols)} solutions)")
    for sol in sols:
        # Check links to services
        links = client.table("solution_service_links").select("service_id").eq("solution_id", sol["id"]).execute().data or []
        print(f"  * {sol['solution_name']} -> Linked to {len(links)} services")

print("\n" + "=" * 60)
print("COMPARING SERVICE-CAPABILITY MAPPINGS")
print("=" * 60)
sc_links = client.table("nebula_service_capabilities").select("service_id, capability_id").execute().data or []
print(f"Total service-capability links: {len(sc_links)}")
# Group by service
by_svc = {}
for link in sc_links:
    by_svc.setdefault(link['service_id'], []).append(link['capability_id'])
for sid, cids in by_svc.items():
    sname = next((s['name'] for s in services if s['id'] == sid), sid)
    print(f"  Service '{sname}' -> {len(cids)} capabilities")
