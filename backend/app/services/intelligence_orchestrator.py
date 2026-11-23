"""Coordinated Pipeline Orchestrator for Phase 3 Intelligence & Solution Matching."""
import os
import time
import uuid
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.agents.company_understanding import company_understanding_agent
from app.agents.opportunity_analysis import opportunity_analysis_agent
from app.agents.solution_matching import solution_matching_agent
from app.core.config import settings
from app.core.logging import get_logger
from app.schemas.intelligence import (
    IntelligenceAnalysisRequest,
    IntelligenceAnalysisResponse,
    SelectedDomainContext,
)
from app.services.nebula_knowledge_service import nebula_knowledge_service

logger = get_logger("services.intelligence_orchestrator")


class IntelligenceOrchestrator:
    """Coordinates Agent 1, Agent 2, and Agent 3 through a verified, evidence-grounded workflow."""

    def __init__(self) -> None:
        self.results_dir = os.path.join(settings.STORAGE_PROCESSED_DIR, "intelligence_results")
        os.makedirs(self.results_dir, exist_ok=True)
        # In-memory execution index
        self._execution_cache: Dict[str, Dict[str, Any]] = {}
        self._company_latest_execution: Dict[str, str] = {}  # company_id -> execution_id

    async def run_analysis(
        self,
        request: IntelligenceAnalysisRequest
    ) -> IntelligenceAnalysisResponse:
        """Execute the coordinated 3-agent intelligence pipeline."""
        execution_id = str(uuid.uuid4())
        start_time = time.time()
        logger.info(
            "Starting Intelligence Analysis execution %s for company_id='%s', company_name='%s'",
            execution_id,
            request.company_id,
            request.company_name,
        )

        # -------------------------------------------------------------
        # STEP 1: Agent 1 - Company Understanding & Identity Resolution
        # -------------------------------------------------------------
        agent1_inputs = {
            "company_id": request.company_id,
            "company_name": request.company_name,
            "selected_domain": request.selected_domain,
            "visitor_context": request.visitor_context,
        }
        agent1_result = await company_understanding_agent.execute(agent1_inputs)

        # Handle ambiguous identity resolution
        if agent1_result.get("status") == "ambiguous":
            resolution_data = agent1_result.get("resolution", {})
            response = IntelligenceAnalysisResponse(
                execution_id=execution_id,
                status="ambiguous",
                company=resolution_data,
                selected_domain=None,
                opportunities=[],
                solution_matches=[],
                unmatched_opportunities=[],
                unknown_information=[],
                summary=agent1_result.get("message") or "Ambiguous company identity.",
                execution_metrics={"elapsed_seconds": round(time.time() - start_time, 3)},
            )
            self._save_result(execution_id, response.model_dump())
            return response

        profile = agent1_result.get("profile")
        if not profile:
            # Construct honest Generic Enterprise Transformation Profile (Section 11)
            comp_name = request.company_name or "Enterprise Participant"
            profile = {
                "company_id": request.company_id or f"unverified-{uuid.uuid4().hex[:8]}",
                "display_name": comp_name,
                "legal_name": comp_name,
                "website_url": None,
                "website_domain": None,
                "overview": f"Enterprise exploration mode for {comp_name}. Verified primary operational records not documented in public sources; presenting foundational enterprise transformation framework.",
                "verification_status": "unverified",
                "confidence_score": 0.30,
                "industries": ["General Enterprise"],
                "locations": [],
                "products_and_services": [],
                "operations": [],
                "manufacturing_processes": [],
                "technologies_and_standards": [],
                "markets_and_segments": [],
                "evidence_sources": [],
                "missing_information": ["verified_product_catalog", "shop_floor_operations", "plant_telemetry"],
                "data_quality_flags": ["UNVERIFIED_ENTERPRISE", "EXPLORATION_MODE"],
            }

        company_id = profile["company_id"]

        # -------------------------------------------------------------
        # STEP 2: Agent 2 - Business Opportunity Analysis
        # -------------------------------------------------------------
        agent2_inputs = {
            "profile": profile,
            "visitor_context": request.visitor_context,
        }
        agent2_result = await opportunity_analysis_agent.execute(agent2_inputs)
        opportunities = agent2_result.get("opportunities", [])

        # -------------------------------------------------------------
        # STEP 3: Agent 3 - Nebula Solution Matching
        # -------------------------------------------------------------
        agent3_inputs = {
            "opportunities": opportunities,
            "profile": profile,
            "selected_domain": request.selected_domain,
        }
        agent3_result = await solution_matching_agent.execute(agent3_inputs)

        solution_matches = agent3_result.get("solution_matches", [])
        unmatched_opportunities = agent3_result.get("unmatched_opportunities", [])
        selected_domain_dict = agent3_result.get("selected_domain")

        # -------------------------------------------------------------
        # STEP 4: Evidence & Relationship Validation Pass
        # -------------------------------------------------------------
        # Verify that all recommended services strictly exist in database
        validated_matches = []
        for match in solution_matches:
            services = match.get("nebula_services", [])
            valid_svcs = [s for s in services if nebula_knowledge_service.validate_service_name(s) is not None]
            match["nebula_services"] = valid_svcs
            if valid_svcs:
                validated_matches.append(match)
            else:
                unmatched_opportunities.append({
                    "opportunity_id": match.get("opportunity_id"),
                    "opportunity_title": match.get("opportunity_title"),
                    "reason": "No confirmed Nebula service match found for this opportunity.",
                    "proposed_approach": match.get("proposed_approach", ""),
                })

        # -------------------------------------------------------------
        # STEP 5: Synthesize Executive Summary
        # -------------------------------------------------------------
        comp_name = profile.get("display_name", "the enterprise")
        opp_count = len(opportunities)
        match_count = len(validated_matches)
        domain_note = ""
        if selected_domain_dict:
            domain_note = f" The analysis evaluated areas aligned with visitor interest in {selected_domain_dict.get('name')}."

        summary = (
            f"Analyzed {comp_name} across {len(profile.get('products_and_services', []))} documented products "
            f"and {len(profile.get('operations', []))} plant operations. Identified {opp_count} grounded "
            f"improvement opportunities and established {match_count} verified solution mappings to Nebula's "
            f"service catalog.{domain_note} Implementation roadmap is staged across Nebula's transformation phases."
        )

        elapsed = round(time.time() - start_time, 3)
        response = IntelligenceAnalysisResponse(
            execution_id=execution_id,
            status="completed",
            company={
                "company_id": profile["company_id"],
                "name": profile["display_name"],
                "legal_name": profile.get("legal_name"),
                "domain": profile.get("website_domain"),
                "website": profile.get("website_url"),
                "overview": profile.get("overview"),
                "verification_status": profile.get("verification_status"),
                "products": profile.get("products_and_services", []),
                "operations": profile.get("operations", []),
                "technologies": profile.get("technologies_and_standards", []),
                "logos": profile.get("logos", []),
                "evidence": profile.get("evidence_sources", []),
            },
            selected_domain=SelectedDomainContext(**selected_domain_dict) if selected_domain_dict else None,
            opportunities=opportunities,
            solution_matches=validated_matches,
            unmatched_opportunities=unmatched_opportunities,
            unknown_information=profile.get("missing_information", []),
            summary=summary,
            execution_metrics={
                "elapsed_seconds": elapsed,
                "opportunities_generated": opp_count,
                "solutions_matched": match_count,
                "unmatched_count": len(unmatched_opportunities),
                "timestamp": datetime.now(timezone.utc).isoformat(),
            },
        )

        # -------------------------------------------------------------
        # STEP 6: Result Persistence
        # -------------------------------------------------------------
        self._save_result(execution_id, response.model_dump(), company_id=company_id)
        return response

    def _save_result(
        self,
        execution_id: str,
        data: Dict[str, Any],
        company_id: Optional[str] = None
    ) -> None:
        """Persist structured analysis result to filesystem and in-memory cache."""
        self._execution_cache[execution_id] = data
        if company_id:
            self._company_latest_execution[company_id] = execution_id

        # Save to disk
        file_path = os.path.join(self.results_dir, f"{execution_id}.json")
        try:
            with open(file_path, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=2)
        except Exception as exc:
            logger.error("Failed to write intelligence result to disk: %s", exc)

    def get_result_by_execution_id(self, execution_id: str) -> Optional[Dict[str, Any]]:
        """Retrieve execution result by execution_id."""
        if execution_id in self._execution_cache:
            return self._execution_cache[execution_id]

        file_path = os.path.join(self.results_dir, f"{execution_id}.json")
        if os.path.exists(file_path):
            try:
                with open(file_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    self._execution_cache[execution_id] = data
                    return data
            except Exception as exc:
                logger.error("Failed to read intelligence result file: %s", exc)
        return None

    def get_latest_result_by_company_id(self, company_id: str) -> Optional[Dict[str, Any]]:
        """Retrieve latest generated result for a company."""
        exec_id = self._company_latest_execution.get(company_id)
        if exec_id:
            return self.get_result_by_execution_id(exec_id)

        # Scan directory if not in memory
        for fname in os.listdir(self.results_dir):
            if fname.endswith(".json"):
                fpath = os.path.join(self.results_dir, fname)
                try:
                    with open(fpath, "r", encoding="utf-8") as f:
                        data = json.load(f)
                        comp = data.get("company", {})
                        if comp.get("company_id") == company_id:
                            return data
                except Exception:
                    continue
        return None


# Singleton instance
intelligence_orchestrator = IntelligenceOrchestrator()
