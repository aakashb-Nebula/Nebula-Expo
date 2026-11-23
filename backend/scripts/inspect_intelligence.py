import os, sys, asyncio
sys.path.insert(0, os.path.abspath('backend'))

from app.services.company_researcher import CompanyResearcher

async def test_lg():
    researcher = CompanyResearcher()
    # Test fetch web content
    res = await researcher.fetch_company_web_content("https://www.lg.com/in")
    text = res.get("text_content", "")
    print("Fetched text length for LG:", len(text))
    print("Sample text:", text[:500])

    # Test structured intelligence extraction
    intel = researcher.extract_structured_intelligence(
        company_name="LG Electronics",
        website_url="https://www.lg.com/in",
        text_content=text,
        html_markup=res.get("html_markup", "")
    )
    print("Extracted intelligence legal name:", intel.get("legal_name"))
    print("Products:", [p.get("name") for p in intel.get("products", [])][:5])
    print("Operations:", [o.get("operation_name") for o in intel.get("operations", [])][:5])
    print("Technologies:", [t.get("technology_name") for t in intel.get("technologies", [])][:5])

asyncio.run(test_lg())
