"""Test deterministic extraction on company websites."""
import re
from bs4 import BeautifulSoup

def extract_deterministic(company_name: str, url: str, html: str, text: str):
    soup = BeautifulSoup(html, "html.parser")
    title = soup.title.string.strip() if soup.title else company_name
    
    # Description from meta
    desc = ""
    for meta_name in ["description", "og:description", "twitter:description"]:
        tag = soup.find("meta", attrs={"name": meta_name}) or soup.find("meta", property=meta_name)
        if tag and tag.get("content"):
            desc = tag["content"].strip()
            break
    if not desc:
        # First non-trivial paragraph
        for p in soup.find_all("p"):
            p_text = p.get_text(strip=True)
            if len(p_text) > 40 and not any(k in p_text.lower() for k in ["cookie", "javascript", "browser"]):
                desc = p_text[:300]
                break
    if not desc:
        desc = f"{company_name} is an established business enterprise operating in India."

    # Industry detection
    industry_keywords = {
        "manufacturing": ["manufacturing", "manufacturer", "factory", "machinery", "engineering", "pump", "casting", "foundry", "textile", "polymer", "metal", "tools", "automation", "equipment", "industrial", "cnc", "plastic", "tubes", "pipes", "gears", "valves"],
        "hospitality": ["hotel", "resort", "restaurant", "catering", "hospitality", "dining", "bakery", "food service"],
        "agencies": ["agency", "consulting", "marketing", "media", "creative", "branding", "public relations"],
        "education": ["school", "college", "university", "academy", "institute", "education", "learning", "students"],
        "healthcare": ["health", "hospital", "clinic", "medical", "pharma", "care", "wellness", "diagnostic"],
        "it-saas": ["software", "cloud", "saas", "tech", "technology", "platform", "digital", "app", "systems", "cyber"],
        "logistics": ["logistics", "freight", "transport", "cargo", "warehouse", "supply chain", "shipping", "fleet"],
        "agri": ["agro", "agri", "agriculture", "farm", "crop", "fertilizer", "plantation", "seeds", "produce"],
    }
    
    text_lower = (title + " " + desc + " " + text[:5000]).lower()
    best_ind = "manufacturing"
    max_matches = 0
    for ind, kw_list in industry_keywords.items():
        matches = sum(1 for kw in kw_list if kw in text_lower)
        if matches > max_matches:
            max_matches = matches
            best_ind = ind

    # Products extraction
    products = []
    seen_products = set()
    # Look for list items or headings under product sections
    for sec in soup.find_all(["section", "div", "ul"], class_=lambda c: c and any(k in str(c).lower() for k in ["product", "service", "offering"])):
        for item in sec.find_all(["li", "h3", "h4"]):
            it_text = item.get_text(strip=True)
            if 3 < len(it_text) < 60 and it_text.lower() not in seen_products:
                if not any(k in it_text.lower() for k in ["menu", "home", "contact", "about", "read more", "view all", "click"]):
                    products.append({"name": it_text, "category": best_ind.title()})
                    seen_products.add(it_text.lower())
                    if len(products) >= 8:
                        break
        if len(products) >= 8:
            break

    # Technologies & Certifications
    technologies = []
    seen_tech = set()
    tech_patterns = [
        r"\bISO\s*\d{4,5}(?::\d{4})?\b", r"\bNABL\b", r"\bCE\s*Mark\b", r"\bBIS\b", r"\bCNC\b", r"\bVMC\b",
        r"\bSCADA\b", r"\bPLC\b", r"\bCAD/?CAM\b", r"\bERP\b", r"\bSAP\b", r"\bIoT\b", r"\bIndustry\s*4\.0\b",
        r"\bAutomation\b", r"\bRobotic[s]?\b", r"\bLaser\s*Cutting\b", r"\bInjection\s*Moulding\b"
    ]
    for pat in tech_patterns:
        m = re.findall(pat, text, re.IGNORECASE)
        for t in m:
            clean_t = t.strip().upper()
            if clean_t not in seen_tech:
                technologies.append({"technology_name": clean_t, "evidence_status": "publicly_documented"})
                seen_tech.add(clean_t)

    # Operations
    operations = []
    seen_ops = set()
    op_keywords = ["Foundry", "Machining", "Casting", "Fabrication", "Assembly", "Testing & Inspection", "Packaging", "Quality Control", "Design & Engineering", "Heat Treatment", "Surface Coating", "Dispatch & Logistics"]
    for op in op_keywords:
        if op.lower() in text_lower and op not in seen_ops:
            operations.append({"operation_name": op, "department": "Operations", "evidence_status": "publicly_documented"})
            seen_ops.add(op)

    # Location (Coimbatore default for expo companies unless specific city found)
    city = "Coimbatore"
    for c_candidate in ["Coimbatore", "Chennai", "Tirupur", "Salem", "Erode", "Bengaluru", "Bangalore", "Hosur", "Madurai", "Mumbai", "Delhi", "Hyderabad"]:
        if re.search(r'\b' + c_candidate + r'\b', text[:5000], re.I):
            city = c_candidate
            break

    return {
        "display_name": company_name,
        "legal_name": company_name,
        "description": desc[:500],
        "headquarters_city": city,
        "headquarters_state": "Tamil Nadu" if city in ["Coimbatore", "Chennai", "Tirupur", "Salem", "Erode", "Hosur", "Madurai"] else "India",
        "headquarters_country": "India",
        "primary_industry_slug": best_ind,
        "products": products[:6],
        "operations": operations[:6],
        "technologies": technologies[:6],
        "locations": [{"location_name": "Main Office", "city": city, "state": "Tamil Nadu", "country": "India"}],
        "aliases": []
    }

print("Deterministic parser ready")
