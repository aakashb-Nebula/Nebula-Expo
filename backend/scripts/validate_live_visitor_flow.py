import urllib.request
import urllib.parse
import json
import time

def post(url, data):
    req = urllib.request.Request(
        url,
        data=json.dumps(data).encode('utf-8'),
        headers={'Content-Type': 'application/json'}
    )
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode('utf-8'))

def get(url):
    with urllib.request.urlopen(url) as resp:
        return json.loads(resp.read().decode('utf-8'))

print("=== STARTING COMPREHENSIVE LIVE VISITOR EXPERIENCE VALIDATION ===")

# Test 1: Validate 5 Real Companies Across 3 Different Domains
test_companies = [
    {
        "name": "Thriveni",
        "domain_id": "manufacturing",
        "expected_domain_name": "Manufacturing, Engineering & EPC",
        "keywords": ["mining", "hemm"],
        "forbidden": ["precision engineering, industrial manufacturing, automated assembly", "foundry casting"],
    },
    {
        "name": "Aqua Group",
        "domain_id": "manufacturing",
        "expected_domain_name": "Manufacturing, Engineering & EPC",
        "keywords": ["casting", "pump"],
        "forbidden": ["mining", "hemm"],
    },
    {
        "name": "C.R.I. Pumps",
        "domain_id": "manufacturing",
        "expected_domain_name": "Manufacturing, Engineering & EPC",
        "keywords": ["pump", "hydraulic"],
        "forbidden": ["mining", "hemm"],
    },
    {
        "name": "KaarTech",
        "domain_id": "it-saas",
        "expected_domain_name": "Financial Services, FinTech & IT",
        "keywords": ["sap", "transformation"],
        "forbidden": ["foundry casting", "mining"],
    },
    {
        "name": "Apex Coco",
        "domain_id": "agri",
        "expected_domain_name": "Agriculture and Agri-tech",
        "keywords": ["coco", "relationship"],
        "forbidden": ["hydraulic pump", "hemm"],
    },
]

for test in test_companies:
    cname = test["name"]
    did = test["domain_id"]
    print(f"\n--- Testing End-to-End Visitor Flow for: {cname} (Domain: {did}) ---")

    # 1. Start Session
    sess = post('http://127.0.0.1:8000/api/v1/visitor/session/start', {})
    session_id = sess['session_id']
    print(f"  [1] Started Session: {session_id}")

    # 2. Search Company
    search_data = get(f'http://127.0.0.1:8000/api/v1/visitor/company/search?q={urllib.parse.quote(cname)}&limit=1')
    companies = search_data.get('companies', [])
    assert len(companies) > 0, f"No company found for search query: {cname}"
    comp = companies[0]
    print(f"  [2] Matched Company: {comp['display_name']} (ID: {comp['id']})")

    # 3. Confirm Company
    conf = post('http://127.0.0.1:8000/api/v1/visitor/company/confirm', {
        'session_id': session_id,
        'company_id': comp['id'],
        'company_name': comp['display_name']
    })
    print(f"  [3] Confirmed: {conf.get('display_name') or conf.get('company_name')}")

    # 4. Domain Selection (MUST NOT return 422)
    dom = post('http://127.0.0.1:8000/api/v1/visitor/domain/select', {
        'session_id': session_id,
        'domain_id': did,
        'visitor_context': None
    })
    print(f"  [4] Domain Selected: {dom['domain_name']} (Status: {dom.get('presentation_status')})")

    # 5. Fetch Presentation Content
    pres = get(f'http://127.0.0.1:8000/api/v1/visitor/presentation/{session_id}')
    assert len(pres['sections']) == 10, f"Expected 10 sections, received {len(pres['sections'])}"
    print(f"  [5] Retrieved Presentation: 10 Sections for {pres['company_name']}")

    # Check content specificity and absence of forbidden boilerplate
    pres_text = json.dumps(pres).lower()
    for kw in test["keywords"]:
        assert kw in pres_text, f"Expected domain keyword '{kw}' not found in {cname} presentation!"
    for fb in test["forbidden"]:
        assert fb not in pres_text, f"Forbidden boilerplate '{fb}' found in {cname} presentation!"
    print(f"  [OK] Company specificity verified: contains {test['keywords']}, 0 boilerplate leakage.")

# Test 2: Audio Endpoint
print("\n--- Testing Audio Endpoint (iron_stamp.mp3) ---")
req_audio = urllib.request.Request('http://127.0.0.1:8000/api/v1/visitor/audio/iron_stamp.mp3')
with urllib.request.urlopen(req_audio) as resp:
    print(f"  [OK] /api/v1/visitor/audio/iron_stamp.mp3 returned status: {resp.status} (Expected 204)")
    assert resp.status in (200, 204)

# Test 3: All 10 Domains Verification
print("\n--- Testing All 10 Enterprise Domains from nebula.html ---")
domains = get('http://127.0.0.1:8000/api/v1/visitor/domains')
assert len(domains) == 10, f"Expected 10 enterprise domains, got {len(domains)}"
print(f"  [OK] Successfully retrieved all {len(domains)} authoritative domains:")
for d in domains:
    print(f"       * {d['id']}: {d['name']} (Has film: {d['has_film']})")

# Test 4: Logo Recognition Endpoint with Gemini 3.1 Flash Lite
print("\n--- Testing Camera Logo Recognition with Gemini 3.1 Flash Lite ---")
# 1. Text payload with Thriveni badge
import base64
thriveni_b64 = "data:image/jpeg;base64," + base64.b64encode(b"Conference Badge: Thriveni Earthmovers Mining Delegate").decode('ascii')
logo_resp = post('http://127.0.0.1:8000/api/v1/visitor/company/recognize-logo', {'image_base64': thriveni_b64})
print(f"  [OK] Thriveni badge: success={logo_resp['success']}, candidates={len(logo_resp['candidates'])}")
assert logo_resp['candidates'], "Expected candidates for Thriveni badge"
top_name = logo_resp['candidates'][0]['display_name']
print(f"       Top candidate: {top_name} (Confidence: {logo_resp['candidates'][0]['confidence']})")
assert "thriveni" in top_name.lower()
assert "aqua" not in top_name.lower()

# 2. Blank/noise image
noise_b64 = "data:image/jpeg;base64," + base64.b64encode(b"pure noise texture with no legible characters or logos").decode('ascii')
noise_resp = post('http://127.0.0.1:8000/api/v1/visitor/company/recognize-logo', {'image_base64': noise_b64})
print(f"  [OK] Noise frame: success={noise_resp['success']}, candidates={len(noise_resp['candidates'])} (Expected 0)")
assert len(noise_resp['candidates']) == 0

print("\n=== ALL CRITICAL VISITOR JOURNEY, COMPANY INTELLIGENCE & API REPAIRS VERIFIED! ===")
