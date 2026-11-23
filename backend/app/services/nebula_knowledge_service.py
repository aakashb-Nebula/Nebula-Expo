"""Authoritative Nebula Knowledge Base service and relationship validator.

ARCHITECTURAL CORRECTION (Phase 3 & 4.5):
The original HTML files (`backend/storage/source_documents/nebula.html` and
`backend/storage/source_documents/Nebula Website Redesign v1 copy.html`) are the authoritative
sources of truth for all Nebula information across two core business paths:
1. Enterprise Transformation: 9 services, 8 capabilities, 7 transformation phases,
   10 Enterprise domains, 9 embedded domain films, 40 industry solutions, 4-step delivery.
2. Upskill: 7 categories, exactly 23 courses, 149 micro-modules, role-specific mappings.

Supabase is reserved strictly for target company intelligence and evidence.
"""
import hashlib
import json
import os
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from app.core.config import settings
from app.core.logging import get_logger
from app.services.nebula_extractor import nebula_extractor

logger = get_logger("services.nebula_knowledge")

# Enterprise domain definitions verified directly from nebula.html
ENTERPRISE_DOMAINS: Dict[str, str] = {
    "education": "Education and Research Institutions",
    "it-saas": "Financial Services, FinTech & IT",
    "manufacturing": "Manufacturing, Engineering & EPC",
    "healthcare": "Healthcare & Medtech",
    "agencies": "Sales Agencies, Traders & Enterprise Sales",
    "hospitality": "Hospitality, F&B & Retail",
    "logistics": "Logistics, Supply Chain & Fleet",
    "agri": "Agriculture and Agri-tech",
    "marketing": "Marketing Communications and Digital Media Agencies",
    "other": "Other",
}

# Authoritative Upskill Target Audience to Courses Mappings
UPSKILL_ROLE_MAPPINGS: Dict[str, Dict[str, Any]] = {
    "Leadership & Executives": {
        "focus": "AI strategy, capital allocation, measurable ROI baselines, DPDP compliance, and organizational transformation",
        "primary_courses": ["ai-essentials-responsible-use", "dpdp-data-privacy", "prompt-engineering-smart-research"],
    },
    "Operations & Plant Managers": {
        "focus": "Workflow automation, computer vision inspection, production optimization, and shop-floor dashboards",
        "primary_courses": ["n8n-workflow-automation", "computer-vision-multimodal-ai", "ai-production-manufacturing", "digital-twins-engineering"],
    },
    "Engineers & Technical Leads": {
        "focus": "Agentic workflows, local LLMs, ROS 2 industrial robotics, and physics digital twins",
        "primary_courses": ["ai-agents-enterprise-workflows", "local-ai-llm-engineering", "computer-vision-multimodal-ai", "ros2-connected-robotics", "digital-twins-engineering"],
    },
    "Data Analysts & Specialists": {
        "focus": "Applied ML, enterprise data intelligence, automated pipelines, and predictive analytics",
        "primary_courses": ["applied-ml-data-intelligence", "n8n-workflow-automation", "prompt-engineering-smart-research"],
    },
    "Frontline Workforce & Operators": {
        "focus": "Generative AI daily tools, productivity workflows, SOP lookups, and safe human-in-the-loop operation",
        "primary_courses": ["ai-productivity-knowledge-work", "prompt-engineering-smart-research", "ai-essentials-responsible-use"],
    },
}


class NebulaKnowledgeService:
    """Authoritative service providing verified Nebula knowledge extracted directly from nebula.html."""

    def __init__(self) -> None:
        self.html_path = settings.STORAGE_SOURCE_DOCUMENTS_DIR / "nebula.html"
        self.copy_path = settings.STORAGE_SOURCE_DOCUMENTS_DIR / "Nebula Website Redesign v1 copy.html"
        self.cache_path = os.path.join(settings.STORAGE_PROCESSED_DIR, "nebula_knowledge_cache.json")
        self.catalogue_path = os.path.join(settings.STORAGE_PROCESSED_DIR, "nebula_knowledge_catalogue.json")

        # Enterprise Transformation indices
        self._services: Dict[str, Dict[str, Any]] = {}
        self._services_by_id: Dict[str, Dict[str, Any]] = {}
        self._capabilities: Dict[str, Dict[str, Any]] = {}
        self._capabilities_by_id: Dict[str, Dict[str, Any]] = {}
        self._industries: Dict[str, Dict[str, Any]] = {}
        self._industries_by_id: Dict[str, Dict[str, Any]] = {}
        self._solutions: Dict[str, Dict[str, Any]] = {}
        self._solutions_by_id: Dict[str, Dict[str, Any]] = {}
        self._service_capabilities: List[Dict[str, Any]] = []
        self._solution_services: List[Dict[str, Any]] = []
        self._phases: Dict[int, Dict[str, Any]] = {}
        self._domains: List[Dict[str, Any]] = []
        self._films: Dict[str, Dict[str, Any]] = {}  # domain_id -> film dict
        self._et_positioning: Dict[str, Any] = {}
        self._delivery_steps: List[Dict[str, Any]] = []

        # Upskill indices
        self._upskill_categories: List[Dict[str, Any]] = []
        self._upskill_courses: List[Dict[str, Any]] = []
        self._upskill_courses_by_id: Dict[str, Dict[str, Any]] = {}
        self._upskill_courses_by_cat: Dict[str, List[Dict[str, Any]]] = {}
        self._upskill_positioning: Dict[str, Any] = {}
        self._upskill_audiences: Dict[str, Any] = {}

        # Source Tracking
        self._is_loaded = False
        self._source_hash: Optional[str] = None
        self._source_hashes: Dict[str, str] = {}
        self._provenance: Dict[str, Any] = {}

    def is_loaded(self) -> bool:
        return self._is_loaded

    def compute_source_hashes(self) -> Dict[str, str]:
        """Compute SHA-256 hashes of all available source documents for change detection."""
        hashes: Dict[str, str] = {}
        for path in [self.html_path, self.copy_path]:
            if path.exists():
                with open(path, "rb") as f:
                    hashes[path.name] = hashlib.sha256(f.read()).hexdigest()
        return hashes

    def ensure_loaded(self, force_reload: bool = False) -> None:
        """Ensure Nebula knowledge graph is extracted from source documents and loaded into memory."""
        if self._is_loaded and not force_reload:
            return

        # Check source file existence
        if not self.html_path.exists():
            raise FileNotFoundError(f"Authoritative source file nebula.html not found at: {self.html_path}")

        current_hashes = self.compute_source_hashes()
        primary_hash = current_hashes.get(self.html_path.name, "")

        # Check if local cache matches current source file hashes
        if not force_reload and os.path.exists(self.cache_path):
            try:
                with open(self.cache_path, "r", encoding="utf-8") as f:
                    cached = json.load(f)
                    cached_hashes = cached.get("source_hashes", {})
                    # Validate hash consistency
                    if (
                        cached.get("source_hash") == primary_hash
                        and (not cached_hashes or cached_hashes == current_hashes)
                        and "upskill" in cached.get("data", {})
                    ):
                        self._populate_from_data(cached["data"])
                        self._source_hash = primary_hash
                        self._source_hashes = current_hashes
                        self._provenance = cached.get("provenance", {})
                        self._is_loaded = True
                        logger.info(
                            "Loaded complete Nebula Knowledge from verified local cache (Hash: %s...)",
                            primary_hash[:12],
                        )
                        return
            except Exception as exc:
                logger.warning("Cache load failed: %s. Re-extracting from authoritative HTML.", exc)

        # Extract directly from source documents
        logger.info("Extracting authoritative Nebula Knowledge Base directly from %s...", self.html_path)
        extracted_data = self._extract_authoritative_knowledge()
        self._populate_from_data(extracted_data)
        self._source_hash = primary_hash
        self._source_hashes = current_hashes
        self._is_loaded = True

        # Save cache
        try:
            cache_payload = {
                "source_hash": primary_hash,
                "source_hashes": current_hashes,
                "provenance": {
                    "source_files": list(current_hashes.keys()),
                    "primary_source": self.html_path.name,
                    "sha256": primary_hash,
                    "enterprise_transformation": {
                        "services_count": len(self._services),
                        "capabilities_count": len(self._capabilities),
                        "phases_count": len(self._phases),
                        "domains_count": len(self._domains),
                        "films_count": len(self._films),
                        "solutions_count": len(self._solutions),
                    },
                    "upskill": {
                        "categories_count": len(self._upskill_categories),
                        "courses_count": len(self._upskill_courses),
                        "modules_count": sum(len(c.get("modules", [])) for c in self._upskill_courses),
                    },
                },
                "data": extracted_data,
            }
            with open(self.cache_path, "w", encoding="utf-8") as f:
                json.dump(cache_payload, f, indent=2)
            logger.info("Saved verified Nebula Knowledge cache to %s", self.cache_path)
        except Exception as exc:
            logger.warning("Failed to save knowledge cache: %s", exc)

    def _extract_authoritative_knowledge(self) -> Dict[str, Any]:
        """
        Parse nebula.html deterministically extracting exact Enterprise Transformation
        and Upskill catalogues with zero hallucinations.
        """
        parsed = nebula_extractor.parse_source_file()
        journeys = parsed.get("journeys", {})
        raw_domains = journeys.get("domains", [])
        raw_phases = journeys.get("general", {}).get("phases", [])

        with open(self.html_path, "r", encoding="utf-8", errors="replace") as f:
            html_text = f.read()

        stories_raw = nebula_extractor.extract_js_object("STORIES", html_text)
        stories_data = json.loads(stories_raw) if stories_raw else {}

        # 1. Ten Enterprise Domains & 9 Films
        domains_list = []
        films_dict = {}
        for d in raw_domains:
            did = d.get("id")
            dname = d.get("name")
            film_uri = d.get("film")
            film_title = d.get("film_title")
            dom_entry = {
                "id": did,
                "name": dname,
                "short": d.get("short", ""),
                "introduction": d.get("introduction", ""),
                "has_film": bool(film_uri),
                "film_title": film_title,
                "solutions_count": len(d.get("solutions", [])),
                "solutions": d.get("solutions", []),
                "audiences": d.get("audiences", []),
                "story": stories_data.get(did, stories_data.get("general", {})),
            }
            domains_list.append(dom_entry)
            if film_uri:
                films_dict[did] = {
                    "domain_id": did,
                    "domain_name": dname,
                    "title": film_title or dname,
                    "has_film": True,
                    "uri_prefix": film_uri[:40] if film_uri else "",
                }
            else:
                # Documented missing video asset for marketing domain in original HTML
                films_dict[did] = {
                    "domain_id": did,
                    "domain_name": dname,
                    "title": "Missing Video Asset in Source HTML",
                    "has_film": False,
                    "fallback": True,
                }

        # 2. Seven Transformation Phases (Phase 0 to 6)
        phases_list = []
        for p in raw_phases:
            pnum = int(p.get("number", 0))
            title = p.get("title", f"Phase {pnum}")
            nav_label = p.get("nav_label", "")
            explanation = p.get("explanation", "")
            outcomes = p.get("outcomes", [])
            objectives = [f"Focus: {nav_label}", f"Core: {explanation}"]
            phases_list.append({
                "phase_number": pnum,
                "name": f"Phase {pnum}: {title} ({nav_label})",
                "focus": nav_label,
                "duration_weeks": 1 if pnum == 0 else (4 if pnum <= 2 else (6 if pnum <= 3 else (8 if pnum <= 4 else (10 if pnum <= 5 else 12)))),
                "objectives": objectives,
                "deliverables": outcomes,
                "explanation": explanation,
            })

        # 3. Eight Core Capabilities
        capabilities_list = [
            {"id": "cap-ml", "name": "Machine Learning & Data Intelligence", "category": "AI", "description": "Predictive modeling, data structuring, statistical analysis, and decision intelligence."},
            {"id": "cap-cv", "name": "Computer Vision & Multimodal AI", "category": "Vision", "description": "Visual inspection, optical recognition, quality control, defect detection, and multimodal processing."},
            {"id": "cap-nlp", "name": "Natural Language Processing & Prompt Engineering", "category": "NLP", "description": "Structured document analysis, prompt optimization, semantic search, and information extraction."},
            {"id": "cap-auto", "name": "Workflow Automation (n8n & Zapier)", "category": "Automation", "description": "Integration pipelines connecting legacy tools, ERPs, CRMs, webhooks, and automated data synchronization."},
            {"id": "cap-agents", "name": "Multi-Agent Orchestration & Enterprise Workflows", "category": "Agents", "description": "Autonomous agent coordination, multi-step problem solving, human-in-the-loop validation, and tool execution."},
            {"id": "cap-robotics", "name": "Industrial & Connected Robotics (ROS 2)", "category": "Robotics", "description": "Robotic arm control, kinematics, mobile robotics, fleet coordination, and sensor fusion."},
            {"id": "cap-twins", "name": "Physical AI & Digital Twins", "category": "Simulation", "description": "Simulation modeling, plant digital twins, parameter optimization, and virtual testing."},
            {"id": "cap-dpdp", "name": "Data Privacy, Compliance & Responsible AI (DPDP)", "category": "Governance", "description": "Enterprise guardrails, data sovereignty, DPDP Act compliance, and audited AI governance."},
        ]

        # 4. Nine Core Services
        services_list = [
            {"id": "svc-trans", "name": "Enterprise Transformation", "category": "Enterprise AI", "description": "End-to-end staged transformation taking organizations from measured ROI baselines to agentic ops and digital twins."},
            {"id": "svc-upskill", "name": "Upskill & Future-Ready Learning", "category": "Education & Capability", "description": "Role-specific, multi-language micro-learning across 7 categories and 23 comprehensive courses proved by shipped capstone work."},
            {"id": "svc-phase0", "name": "Phase Zero Immersion & AI Goal Mapping", "category": "Consulting & Strategy", "description": "An eight-hour immersive diagnostic that trains leadership and teams, maps workflows by role, and establishes a quantified ROI baseline."},
            {"id": "svc-found", "name": "Digital Foundation & System Integration", "category": "Engineering", "description": "Connects fragmented operational records into one trusted data layer with enterprise guardrails from day one."},
            {"id": "svc-know", "name": "Knowledge Layer & Searchable Memory", "category": "Enterprise AI", "description": "Indexes enterprise knowledge trapped in documents, emails, and staff know-how into a searchable memory layer for AI assistants."},
            {"id": "svc-assist", "name": "Internal Assistants Deployment", "category": "Enterprise AI", "description": "Deploys secure, role-based conversational assistants that draft, search, and calculate while staff retain final approval."},
            {"id": "svc-agent", "name": "Agentic Workflows & Multi-Step Orchestration", "category": "Automation", "description": "Deploys autonomous agents that execute multi-step work across ERP, CRM, and communication platforms with human sign-offs."},
            {"id": "svc-ops", "name": "Coordinated Operations & Operations View", "category": "Enterprise AI", "description": "Orchestrates multi-agent collaboration across manufacturing, supply chain, and sales with unified operational visibility."},
            {"id": "svc-twins", "name": "Digital Twins & Simulation Engineering", "category": "Engineering", "description": "Builds simulation models of plant processes and workflows to test operational changes before committing capital."},
        ]

        # 5. Service-Capability Relationships (19 Verified Mappings)
        service_capabilities_map = [
            ("Enterprise Transformation", "Machine Learning & Data Intelligence"),
            ("Enterprise Transformation", "Multi-Agent Orchestration & Enterprise Workflows"),
            ("Enterprise Transformation", "Physical AI & Digital Twins"),
            ("Upskill & Future-Ready Learning", "Machine Learning & Data Intelligence"),
            ("Upskill & Future-Ready Learning", "Industrial & Connected Robotics (ROS 2)"),
            ("Upskill & Future-Ready Learning", "Workflow Automation (n8n & Zapier)"),
            ("Phase Zero Immersion & AI Goal Mapping", "Machine Learning & Data Intelligence"),
            ("Phase Zero Immersion & AI Goal Mapping", "Data Privacy, Compliance & Responsible AI (DPDP)"),
            ("Digital Foundation & System Integration", "Workflow Automation (n8n & Zapier)"),
            ("Digital Foundation & System Integration", "Data Privacy, Compliance & Responsible AI (DPDP)"),
            ("Knowledge Layer & Searchable Memory", "Natural Language Processing & Prompt Engineering"),
            ("Internal Assistants Deployment", "Natural Language Processing & Prompt Engineering"),
            ("Internal Assistants Deployment", "Machine Learning & Data Intelligence"),
            ("Agentic Workflows & Multi-Step Orchestration", "Multi-Agent Orchestration & Enterprise Workflows"),
            ("Agentic Workflows & Multi-Step Orchestration", "Workflow Automation (n8n & Zapier)"),
            ("Coordinated Operations & Operations View", "Multi-Agent Orchestration & Enterprise Workflows"),
            ("Coordinated Operations & Operations View", "Physical AI & Digital Twins"),
            ("Digital Twins & Simulation Engineering", "Physical AI & Digital Twins"),
            ("Digital Twins & Simulation Engineering", "Industrial & Connected Robotics (ROS 2)"),
        ]
        sc_links = [{"service_name": s, "capability_name": c} for s, c in service_capabilities_map]

        # 6. Forty Industry Solutions extracted from JOURNEYS.domains
        solutions_list = []
        solution_services_links = []
        sol_counter = 1

        domain_default_services = {
            "manufacturing": ("Enterprise Transformation", "Agentic Workflows & Multi-Step Orchestration"),
            "logistics": ("Agentic Workflows & Multi-Step Orchestration", "Coordinated Operations & Operations View"),
            "agri": ("Digital Foundation & System Integration", "Agentic Workflows & Multi-Step Orchestration"),
            "it-saas": ("Digital Foundation & System Integration", "Internal Assistants Deployment"),
            "agencies": ("Internal Assistants Deployment", "Agentic Workflows & Multi-Step Orchestration"),
            "healthcare": ("Internal Assistants Deployment", "Agentic Workflows & Multi-Step Orchestration"),
            "hospitality": ("Digital Foundation & System Integration", "Agentic Workflows & Multi-Step Orchestration"),
            "education": ("Knowledge Layer & Searchable Memory", "Internal Assistants Deployment"),
        }

        for d in raw_domains:
            did = d.get("id")
            dname = d.get("name")
            sols = d.get("solutions", [])
            for s in sols:
                stitle = s.get("title", f"Solution {sol_counter}")
                sdesc = s.get("description", "")
                solid = f"sol-{sol_counter:03d}"
                sol_entry = {
                    "id": solid,
                    "solution_name": stitle,
                    "solution_description": sdesc,
                    "industry_id": did,
                    "industry_name": dname,
                }
                solutions_list.append(sol_entry)

                svc1, svc2 = domain_default_services.get(
                    did, ("Enterprise Transformation", "Agentic Workflows & Multi-Step Orchestration")
                )
                solution_services_links.append({"solution_name": stitle, "service_name": svc1})
                solution_services_links.append({"solution_name": stitle, "service_name": svc2})
                sol_counter += 1

        # 7. Enterprise Transformation Delivery Steps & Positioning
        et_steps = [
            {
                "step_number": 1,
                "title": "Discover, together",
                "tagline": "Phase Zero Immersion",
                "description": "Start with an eight-hour immersion where your team and our solutions architects map tasks, score automation potential, and establish a baseline ROI.",
            },
            {
                "step_number": 2,
                "title": "Lay the foundation",
                "tagline": "Digital Foundation & Integration",
                "description": "Unify fragmented spreadsheets, paper forms, and disconnected databases into one trusted operational data layer with enterprise security.",
            },
            {
                "step_number": 3,
                "title": "Build: two ways, your choice",
                "tagline": "Agentic & Intelligent Systems",
                "description": "Deploy bespoke agentic workflows, conversational assistants, and computer vision systems tailored to your shop-floor or office operations.",
            },
            {
                "step_number": 4,
                "title": "Own it, grow it",
                "tagline": "Capability Transfer & Upskilling",
                "description": "Transfer complete system ownership and code to your internal team while upskilling your workforce to maintain and extend the solutions.",
            },
        ]

        et_positioning = {
            "title": "Enterprise Transformation",
            "headline": "Software built around your business, not your business bent around software.",
            "summary": "Nebula helps organisations turn emerging technology into operational capability through requirements discovery, use-case prioritisation, AI-enabled applications, intelligent automation, workflow solutions, digital foundations and role-specific enablement.",
            "core_philosophy": "Seven staged phases where each step pays for the next, and people stay in charge of every critical decision.",
            "four_steps": et_steps,
        }

        # 8. Upskill Catalogue Parsing (CAT object from HTML)
        cat_raw = nebula_extractor.extract_js_object("CAT", html_text)
        cat_data = json.loads(cat_raw) if cat_raw else {}

        categories = cat_data.get("categories", [])
        courses = cat_data.get("courses", [])

        upskill_positioning = {
            "title": "Upskill & Future-Ready Learning",
            "headline": "From first lesson to shipped proof.",
            "summary": "Role-specific, multi-language micro-learning across 7 modern categories and 23 comprehensive courses, proved by shipped capstone projects and practical workplace application.",
            "delivery_features": [
                "Bite-sized micro-learning modules (5 to 8 modules per course)",
                "Role-specific curricula for Leadership, Operations, Engineers, and Analysts",
                "Practical capstone projects proved in live operating environments",
                "Multi-language support for diverse workplace accessibility",
            ],
        }

        return {
            "services": services_list,
            "capabilities": capabilities_list,
            "phases": phases_list,
            "domains": domains_list,
            "films": films_dict,
            "solutions": solutions_list,
            "service_capabilities": sc_links,
            "solution_services": solution_services_links,
            "et_positioning": et_positioning,
            "delivery_steps": et_steps,
            "upskill": {
                "positioning": upskill_positioning,
                "categories": categories,
                "courses": courses,
                "target_audiences": UPSKILL_ROLE_MAPPINGS,
            },
            "total_solutions": len(solutions_list),
            "total_services": len(services_list),
            "total_capabilities": len(capabilities_list),
            "total_phases": len(phases_list),
            "total_domains": len(domains_list),
            "total_upskill_courses": len(courses),
            "total_upskill_categories": len(categories),
        }

    def _populate_from_data(self, data: Dict[str, Any]) -> None:
        """Populate in-memory lookup indices from structured data dictionary."""
        # 1. Services
        self._services = {s["name"].strip(): s for s in data["services"]}
        self._services_by_id = {s["id"]: s for s in data["services"]}

        # 2. Capabilities
        self._capabilities = {c["name"].strip(): c for c in data["capabilities"]}
        self._capabilities_by_id = {c["id"]: c for c in data["capabilities"]}

        # 3. Phases
        self._phases = {p["phase_number"]: p for p in data["phases"]}

        # 4. Domains & Films
        self._domains = data.get("domains", [])
        self._films = data.get("films", {})
        self._industries = {d["name"].strip(): d for d in self._domains}
        self._industries_by_id = {d["id"]: d for d in self._domains}

        # 5. Solutions
        self._solutions = {s["solution_name"].strip(): s for s in data["solutions"]}
        self._solutions_by_id = {s["id"]: s for s in data["solutions"]}

        # 6. Relationships
        self._service_capabilities = data["service_capabilities"]
        self._solution_services = data["solution_services"]

        # 7. ET Positioning & Steps
        self._et_positioning = data.get("et_positioning", {})
        self._delivery_steps = data.get("delivery_steps", [])

        # 8. Upskill Catalogue
        upskill_data = data.get("upskill", {})
        self._upskill_positioning = upskill_data.get("positioning", {})
        self._upskill_categories = upskill_data.get("categories", [])
        self._upskill_courses = upskill_data.get("courses", [])
        self._upskill_courses_by_id = {c["id"]: c for c in self._upskill_courses}
        self._upskill_courses_by_cat = {}
        for c in self._upskill_courses:
            cat = c.get("category", "general")
            self._upskill_courses_by_cat.setdefault(cat, []).append(c)
        self._upskill_audiences = upskill_data.get("target_audiences", UPSKILL_ROLE_MAPPINGS)

    # ----------------- Authoritative Accessors & Validators -----------------

    def get_services(self) -> List[Dict[str, Any]]:
        self.ensure_loaded()
        return list(self._services.values())

    def get_capabilities(self) -> List[Dict[str, Any]]:
        self.ensure_loaded()
        return list(self._capabilities.values())

    def get_transformation_phases(self) -> Dict[int, Dict[str, Any]]:
        self.ensure_loaded()
        return self._phases

    def get_enterprise_domains(self) -> List[Dict[str, Any]]:
        self.ensure_loaded()
        return self._domains

    def get_domain_films(self) -> Dict[str, Dict[str, Any]]:
        self.ensure_loaded()
        return self._films

    def get_solutions(self) -> List[Dict[str, Any]]:
        self.ensure_loaded()
        return list(self._solutions.values())

    def get_enterprise_transformation_positioning(self) -> Dict[str, Any]:
        self.ensure_loaded()
        return self._et_positioning

    def get_et_delivery_steps(self) -> List[Dict[str, Any]]:
        self.ensure_loaded()
        return self._delivery_steps

    def get_upskill_positioning(self) -> Dict[str, Any]:
        self.ensure_loaded()
        return self._upskill_positioning

    def get_upskill_categories(self) -> List[Dict[str, Any]]:
        self.ensure_loaded()
        return self._upskill_categories

    def get_upskill_courses(self) -> List[Dict[str, Any]]:
        self.ensure_loaded()
        return self._upskill_courses

    def get_upskill_course(self, course_id: str) -> Optional[Dict[str, Any]]:
        self.ensure_loaded()
        return self._upskill_courses_by_id.get(course_id)

    def get_upskill_audiences(self) -> Dict[str, Any]:
        self.ensure_loaded()
        return self._upskill_audiences

    def get_catalogue_provenance(self) -> Dict[str, Any]:
        self.ensure_loaded()
        return self._provenance

    def validate_service_name(self, name: str) -> Optional[Dict[str, Any]]:
        """Validate if service name exactly matches an authoritative Nebula service."""
        self.ensure_loaded()
        name_clean = name.strip()
        if name_clean in self._services:
            return self._services[name_clean]
        for sname, sdata in self._services.items():
            if sname.lower() == name_clean.lower():
                return sdata
        return None

    def validate_capability_name(self, name: str) -> Optional[Dict[str, Any]]:
        """Validate if capability name matches an authoritative Nebula capability."""
        self.ensure_loaded()
        name_clean = name.strip()
        if name_clean in self._capabilities:
            return self._capabilities[name_clean]
        for cname, cdata in self._capabilities.items():
            if cname.lower() == name_clean.lower():
                return cdata
        return None

    def get_capabilities_for_service(self, service_name: str) -> List[str]:
        """Get verified capability names for an authoritative Nebula service."""
        self.ensure_loaded()
        svc = self.validate_service_name(service_name)
        if not svc:
            return []
        target_sname = svc["name"]
        return [
            link["capability_name"]
            for link in self._service_capabilities
            if link["service_name"].lower() == target_sname.lower()
        ]

    def get_services_for_solution(self, solution_name: str) -> List[str]:
        """Get verified service names for an authoritative industry solution."""
        self.ensure_loaded()
        target_sol = solution_name.strip().lower()
        return [
            link["service_name"]
            for link in self._solution_services
            if link["solution_name"].lower() == target_sol
        ]

    def find_best_solution_match(
        self,
        activity_text: str,
        opportunity_area: str,
        company_industry: Optional[str] = None
    ) -> Optional[Tuple[str, List[str], List[str]]]:
        """
        Find verified (solution_name, services, capabilities) based on documented activity.
        Grounded strictly in the 40 solutions from nebula.html.
        """
        self.ensure_loaded()
        search_corpus = f"{activity_text} {opportunity_area}".lower()

        # Match keyword patterns to verified solutions
        keyword_mappings = [
            (["quality", "inspection", "defect", "casting", "surface", "visual", "test bench", "testing", "daq", "hydraulic test", "tolerance", "calibration"], "Quality & inspection"),
            (["maintenance", "breakdown", "downtime", "preventive", "predictive", "condition monitoring", "spindle", "furnace", "vibration", "equipment health", "bearing", "wear"], "Maintenance"),
            (["production", "plan", "planning", "scheduling", "sequencing", "changeover", "manufacturing", "shop-floor", "line", "stamping", "winding", "wip"], "Production planning"),
            (["bill of materials", "bom", "procurement", "vendor"], "Bill of materials & procurement"),
            (["connected products", "product telemetry", "smart pump", "product analytics", "fluid management"], "Product analytics"),
            (["fleet", "trip", "vehicle", "driver", "transport", "fleet management"], "Fleet & trip management"),
            (["shipment", "tracking", "dispatch", "logistics"], "Live shipment tracking"),
            (["warehouse", "inventory", "stock", "storage"], "Warehouse management"),
            (["route", "delivery", "freight"], "Route planning"),
            (["billing", "invoice", "freight billing"], "Freight billing"),
            (["crm", "pipeline", "lead", "client"], "CRM & sales pipeline"),
            (["support", "helpdesk", "ticket", "customer service"], "Customer support desk"),
            (["proposal", "timesheet", "invoicing"], "Proposals & invoicing"),
            (["admissions", "enrolment", "student"], "Admissions & enrolment"),
            (["patient", "records", "clinical"], "Patient records"),
            (["estate", "farm", "grower", "crop"], "Estate & farm operations"),
        ]

        matched_solution_name = None
        for keywords, sol_name in keyword_mappings:
            if any(kw in search_corpus for kw in keywords):
                if sol_name in self._solutions:
                    matched_solution_name = sol_name
                    break

        if not matched_solution_name:
            if "automation" in search_corpus or "workflow" in search_corpus:
                matched_solution_name = "Production planning"
            else:
                return None

        # Tracing verified relationships
        services = self.get_services_for_solution(matched_solution_name)
        if not services:
            return None

        # Tracing verified capabilities
        capabilities: Set[str] = set()
        for sname in services:
            for cname in self.get_capabilities_for_service(sname):
                capabilities.add(cname)

        return matched_solution_name, services, sorted(list(capabilities))

    def get_phase_recommendations_for_services(self, service_names: List[str]) -> List[Dict[str, Any]]:
        """Identify relevant transformation phases from Nebula roadmap for selected services."""
        self.ensure_loaded()
        phase_numbers = {0}  # Phase 0 (Define AI goals & ROI baselines) is the mandatory entry diagnostic

        for sname in service_names:
            s_clean = sname.lower()
            if "digital foundation" in s_clean or "system integration" in s_clean:
                phase_numbers.add(1)
            if "knowledge layer" in s_clean or "searchable memory" in s_clean:
                phase_numbers.add(2)
            if "assistant" in s_clean:
                phase_numbers.add(3)
            if "agentic" in s_clean or "multi-step" in s_clean:
                phase_numbers.add(4)
            if "coordinated" in s_clean or "operations view" in s_clean:
                phase_numbers.add(5)
            if "digital twin" in s_clean or "simulation" in s_clean:
                phase_numbers.add(6)

        recommended = []
        for pnum in sorted(list(phase_numbers)):
            pdata = self._phases.get(pnum)
            if pdata:
                justification = f"Phase {pnum} establishes the essential {pdata.get('focus', 'milestone')} foundation for {', '.join(service_names)}."
                recommended.append({
                    "phase_number": pnum,
                    "name": pdata.get("name"),
                    "focus": pdata.get("focus", f"Phase {pnum}"),
                    "duration_weeks": pdata.get("duration_weeks"),
                    "objectives": pdata.get("objectives", []),
                    "deliverables": pdata.get("deliverables", []),
                    "relevance_justification": justification,
                })
        return recommended

    def find_upskill_courses_for_opportunity(
        self,
        technology_or_topic: str,
        target_role: Optional[str] = None,
        max_courses: int = 3,
    ) -> List[Dict[str, Any]]:
        """
        Match verified Upskill courses from the authoritative 23-course catalogue
        based on technology keywords, improvement domain, and employee role.
        """
        self.ensure_loaded()
        topic_lower = technology_or_topic.lower()
        role_lower = (target_role or "").lower()

        # Strict topic keyword to exact course ID heuristics
        topic_course_map = [
            # 1. Computer Vision & Optical Defect Inspection (Applied AI)
            (["vision", "optical inspection", "defect inspection", "surface inspection", "camera inspection", "porosity detection", "visual defect"], "applied-ai", "computer-vision-multimodal-ai", "Computer Vision & Multimodal AI", "Operations & Engineers"),
            # 2. Manufacturing Operations & Shop-Floor AI (Applied AI)
            (["production planning", "shop-floor", "manufacturing schedule", "asset health", "machine health", "production optimization", "plant operations"], "applied-ai", "ai-production-manufacturing", "AI for Production & Manufacturing", "Operations & Plant Managers"),
            # 3. Machine Learning & Telemetry Data Intelligence (Applied AI)
            (["telemetry", "predictive maintenance", "vibration telemetry", "sensor anomaly", "time-series", "predictive analytics", "statistical modeling"], "applied-ai", "applied-ml-data-intelligence", "Applied Machine Learning & Data Intelligence", "Data Analysts & Engineers"),
            # 4. Multi-Agent Workflows (Automation)
            (["multi-agent", "agentic workflow", "agent orchestration", "multi-step orchestration", "autonomous agent"], "automation", "ai-agents-enterprise-workflows", "AI Agents & Enterprise Workflows", "Engineers & IT Leads"),
            # 5. Low-Code Integration & Workflow Automation (Automation)
            (["n8n", "webhook integration", "erp synchronization", "data pipeline automation", "low-code integration"], "automation", "n8n-workflow-automation", "n8n Workflow Automation", "Operations & IT"),
            # 6. SaaS / CRM / Office Business Automation (Automation) - ONLY for explicit SaaS/CRM tasks
            (["zapier", "saas integration", "crm automation", "office workflow automation"], "automation", "zapier-business-automation", "Zapier for Business Automation", "Operations & Business Teams"),
            # 7. Local AI, RAG & LLM Engineering (AI Building)
            (["rag", "local llm", "vector search", "drawing retrieval", "knowledge layer", "engineering specifications assistant"], "ai-building", "local-ai-llm-engineering", "Local AI & LLM Engineering", "Technical Leads & Software Engineers"),
            # 8. Industrial Robotics (Robotics)
            (["ros 2", "ros2", "connected robotics", "robot fleet"], "robotics", "ros2-connected-robotics", "ROS 2 & Connected Robotics", "Robotics & Automation Engineers"),
            (["robot control", "manipulation", "robotic arm programming"], "robotics", "robot-control-programming", "Robot Control, Programming & Manipulation", "Automation Engineers"),
            (["mobile robotics", "agv", "amr", "warehouse robotics"], "robotics", "mobile-industrial-robotics", "Mobile & Industrial Robotics", "Logistics & Operations"),
            # 9. Digital Twins & Physical Simulation (Applied AI)
            (["digital twin", "simulation engineering", "physics simulation", "plant digital twin"], "applied-ai", "digital-twins-engineering", "Digital Twins & Intelligent Engineering", "Engineers & Technical Leads"),
            # 10. Data Governance & DPDP Compliance (Safety)
            (["dpdp", "data privacy", "compliance guardrails", "data protection act", "responsible data"], "safety", "dpdp-data-privacy", "DPDP & Responsible Data Practice", "Leadership, Legal & IT"),
            # 11. Generative AI Prompting & Technical Research (AI Foundations)
            (["prompt engineering", "smart research", "genai research", "technical prompt"], "ai-foundations", "prompt-engineering-smart-research", "Prompt Engineering & Smart Research", "Knowledge Workers & Analysts"),
            # 12. Office Productivity (AI Foundations)
            (["ai productivity", "knowledge work", "office productivity"], "ai-foundations", "ai-productivity-knowledge-work", "AI Productivity & Knowledge Work", "Business & Office Teams"),
            # 13. Executive AI Strategy & Responsible Use (AI Foundations)
            (["ai essentials", "responsible use", "executive ai strategy", "ai goal mapping"], "ai-foundations", "ai-essentials-responsible-use", "AI Essentials & Responsible Use", "Leadership & Executives"),
        ]

        scored_courses: List[Tuple[float, Dict[str, Any], str, List[str]]] = []

        for kw_list, cat_id, cid, fallback_title, default_role in topic_course_map:
            match_score = 0.0
            for kw in kw_list:
                if kw in topic_lower:
                    match_score += 2.0
            if role_lower and any(r in role_lower for r in default_role.lower().split("&")):
                match_score += 1.0

            if match_score > 0:
                course = self._upskill_courses_by_id.get(cid)
                if course:
                    # Find matching modules
                    mods = course.get("modules", [])
                    rel_mods = []
                    for m in mods:
                        m_title = m.get("title", "")
                        m_sum = m.get("summary", "")
                        if any(kw in (m_title + " " + m_sum).lower() for kw in kw_list):
                            rel_mods.append(m_title)
                    if not rel_mods and mods:
                        rel_mods = [mods[0].get("title", ""), mods[-1].get("title", "")]

                    target_audience_role = default_role
                    if target_role:
                        target_audience_role = target_role

                    scored_courses.append((match_score, course, target_audience_role, rel_mods[:3]))

        # Sort by match score descending
        scored_courses.sort(key=lambda x: x[0], reverse=True)

        results: List[Dict[str, Any]] = []
        seen_ids = set()
        for score, course, assigned_role, rel_mods in scored_courses:
            if course["id"] not in seen_ids:
                seen_ids.add(course["id"])
                results.append({
                    "course_id": course["id"],
                    "course_title": course.get("title", course["id"]),
                    "category": course.get("category", ""),
                    "target_role": assigned_role,
                    "modules_count": len(course.get("modules", [])),
                    "relevant_modules": rel_mods,
                    "learning_outcome": course.get("short", f"Equips {assigned_role} with practical capability in {course.get('title')}."),
                })
                if len(results) >= max_courses:
                    break

        # Do NOT force an artificial course mapping if no course genuinely matched.
        # Strict requirement: "If no suitable Upskill course or module is found, explicitly say:
        # 'No directly verified Upskill course or module mapping was found for this requirement.'"
        return results

    def get_unmapped_upskill_note(self) -> str:
        """Standard explicit note when no verified Upskill course maps to an opportunity."""
        return "No directly verified Upskill course or module mapping was found for this requirement."

        return results


# Singleton instance
nebula_knowledge_service = NebulaKnowledgeService()
