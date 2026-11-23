import sys
sys.path.insert(0, 'backend')
from app.services.nebula_knowledge_service import nebula_knowledge_service

nebula_knowledge_service.ensure_loaded()
domains = nebula_knowledge_service.get_enterprise_domains()
print(f"Domain count in nebula_knowledge_service: {len(domains)}")
for d in domains:
    print(f"- {d['id']}: solutions={len(d.get('solutions', []))}, audiences={len(d.get('audiences', []))}")
