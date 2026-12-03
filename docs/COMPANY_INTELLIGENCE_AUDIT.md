# Company intelligence audit

Generated 2026-12-02 13:23 by `backend/scripts/audit_company_intelligence.py` (read-only: nothing in Supabase or the sector library was changed). Official websites were checked.

## Totals

| | Companies |
|---|---:|
| Reviewed | 378 |
| VERIFIED | 280 |
| PARTIALLY_VERIFIED | 66 |
| UNVERIFIED | 0 |
| NEEDS_REVIEW | 32 |
| Missing sector | 1 |
| Missing subsector | 6 |
| In a duplicate group (name / domain / alias) | 8 |
| No website on record | 36 |
| Website unreachable or blocking automated checks | 9 |
| Facts (products, operations, technologies, locations) without a source document | 0 |

## Why records need review

| Reason | Companies |
|---|---:|
| the official website does not show the company's name | 14 |
| sector unknown | 7 |
| shared alias | 6 |
| 2 primary logos | 4 |
| same website domain | 2 |
| identity check | 1 |
| 7 primary logos | 1 |

## Status rules

- **VERIFIED**: official website reachable and showing the company's name; sector and subsector classified (classification VERIFIED); a description and at least one source document on record.
- **PARTIALLY_VERIFIED**: classified, with some evidence (website, description or sources) but not all of it.
- **UNVERIFIED**: no source document, no description and no confirming website.
- **NEEDS_REVIEW**: a conflict for a person to resolve (listed per company in the JSON).
- Unknown facts stay `UNKNOWN`; nothing was inferred.

## Duplicates

- Same normalised name: 0 groups
- Same website domain: 1 groups
- Alias shared between companies: 3 groups
  - `salzergroup.net`: 2 records

## Taxonomy consistency

- Industry names with spelling variants: 0
- Sector-library entries with no matching company in Supabase: 11
  - THE PRINT PANDA
  - Sri Murugavel Textile Mills
  - Sri Maalathi engineering industriees
  - SRI VENKATALAKSHMI PACKINGS
  - SRI CHAKRA PACKAGING PRIVATE LIMITED
  - Illuminato Lighting Technologies
  - SS Systems/ FENZO
  - SRI LAKSHMI WIRE NETTING CO
  - MAK CONTROLS AND SYSTEMS PRIVATE LIMITED
  - SRI SAI LEATHERS AND FASHIONS
  - ROYAL UNIVERSYS WEBNET PRIVATE LIMITED
- Records pointing to a company that does not exist (orphans): 0

## Proposed corrections (not applied)

0 proposals in `storage/processed/company_intelligence_corrections.json`. None was applied: each needs a person to confirm it against the official website.


## Records needing review (first 60)

| Company | Sector / subsector | Reasons |
|---|---|---|
| TNCD KG Group | real-estate / real_estate | shared alias: tncd (2 records) |
| VC Green | manufacturing / renewable | shared alias: vc green energy (2 records) |
| Coco Mama | UNKNOWN / UNKNOWN | sector unknown |
| DVIPL | real-estate / real_estate | shared alias: dhanvi ventures (2 records) |
| BLUECO 360 PRIVATE LIMITED | general / UNKNOWN | sector unknown |
| Kalaikathir Achchagam & Dr GR Damodaran College of Science | education / schools_colleges | the official website does not show the company's name |
| Hanger Crew | general / UNKNOWN | sector unknown; the official website does not show the company's name |
| TNCD LLP | real-estate / real_estate | shared alias: tncd (2 records) |
| SALZER ELECTRONICS LTD | manufacturing / electrical | same website domain: salzergroup.net (2 records) |
| BHARATH VENDING CORPORATION | manufacturing / machinery | the official website does not show the company's name |
| Dhanvi Ventures India Private Limited | real-estate / real_estate | shared alias: dhanvi ventures (2 records) |
| N.N.ENGINEERING PRODUCTS | manufacturing / machinery | the official website does not show the company's name |
| GR STONE IMPEX | agencies / exporters | the official website does not show the company's name |
| Thirumurugan Company | general / UNKNOWN | sector unknown |
| Meiyappan Mohan | professional-services / business_services | identity check: The name may refer to a person rather than an organisation; confirm the organisation with the visitor. |
| AL ASHWIN INDIA SOURCING LIMITED | agencies / exporters | the official website does not show the company's name |
| M/s SFA PRINT P LTD | manufacturing / printing | the official website does not show the company's name |
| AIX3 SERVICES & SOLUTIONS | it-saas / it_software | the official website does not show the company's name |
| Multitude Solutions | general / UNKNOWN | sector unknown |
| NDA APPARELS | manufacturing / textiles | 2 primary logos |
| THE CONTINENTAL DISTRIBUTORS | healthcare / wellness | the official website does not show the company's name |
| forzeron | general / UNKNOWN | sector unknown |
| Sri Rajeswari Textiles | manufacturing / textiles | 7 primary logos |
| SS POOJA STORE AND FANCY STORE. ONDIPUDUR | hospitality / retail_stores | the official website does not show the company's name; 2 primary logos |
| Salzer | manufacturing / electrical | same website domain: salzergroup.net (2 records) |
| Royal Bouquets | hospitality / retail_stores | 2 primary logos |
| ELVIRA SERVICE & SOLUTIONS | general / UNKNOWN | sector unknown |
| MAK INDIA LIMITED | environmental-recycling / environmental | 2 primary logos |
| NETWORK CLOTHING COMPANY PVT LTD | manufacturing / textiles | the official website does not show the company's name |
| Crossfields Water Purifiers Private Limited | manufacturing / machinery | the official website does not show the company's name |
| Global Coconut Farmers Producer Company Limited | agri / farming | the official website does not show the company's name |
| VC Green Energy Private Limited | manufacturing / renewable | shared alias: vc green energy (2 records); the official website does not show the company's name |

Full per-company detail (website status, title, sources, counts) is in `backend/storage/processed/company_intelligence_audit.json`.
