"""Registry of planned and implemented Nebula agents."""
from typing import Dict

# 12 Planned agent capabilities defined in project specifications
PLANNED_AGENTS: Dict[str, Dict[str, str]] = {
    "company_intelligence": {
        "title": "Company Intelligence Agent",
        "phase": "Future",
        "description": "Aggregates and synthesizes comprehensive intelligence profiles for target companies.",
    },
    "company_research": {
        "title": "Company Research Agent",
        "phase": "Future",
        "description": "Verifies candidate URLs, crawls official web presences, and discovers missing digital footprints.",
    },
    "information_extraction": {
        "title": "Information Extraction Agent",
        "phase": "Future",
        "description": "Extracts structured company facts, products, industries, technologies, and operations.",
    },
    "evidence_validation": {
        "title": "Evidence and Validation Agent",
        "phase": "Future",
        "description": "Enforces strict source grounding and evidence verification for all extracted intelligence.",
    },
    "supabase_ingestion": {
        "title": "Supabase Ingestion Agent",
        "phase": "Future",
        "description": "Handles idempotent ingestion, relational integrity, and upserts into the Supabase database.",
    },
    "nebula_knowledge_extraction": {
        "title": "Nebula Knowledge Extraction Agent",
        "phase": "Future",
        "description": "Extracts exact services, capabilities, technologies, and projects from Nebula source documents.",
    },
    "company_understanding": {
        "title": "Company Understanding Agent",
        "phase": "Phase 3 (Implemented)",
        "description": "Resolves company identity and constructs structured intelligence profile from verified records.",
    },
    "business_opportunity_analysis": {
        "title": "Business Opportunity Analysis Agent",
        "phase": "Phase 3 (Implemented)",
        "description": "Analyzes verified operations to infer grounded digital transformation and AI opportunities.",
    },
    "nebula_solution_matching": {
        "title": "Nebula Solution Matching Agent",
        "phase": "Phase 3 (Implemented)",
        "description": "Maps opportunities to verified Nebula services, capabilities, and transformation phases.",
    },
    "unknown_company_research": {
        "title": "Unknown Company Research Agent",
        "phase": "Future",
        "description": "Performs real-time research for ad-hoc visitor companies arriving at the Expo.",
    },
    "presentation_generation": {
        "title": "Presentation Generation Agent",
        "phase": "Phase 4 (Implemented)",
        "description": "Prepares structured, 10-section cinematic presentation content grounded in verified evidence.",
    },
    "visitor_interaction": {
        "title": "Visitor Interaction Agent",
        "phase": "Phase 4 (Implemented)",
        "description": "Orchestrates visitor booth journey, film delivery, evidence-grounded Q&A, and lead captures.",
    },
}
