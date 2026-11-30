"""Batch company-intelligence enrichment pipeline.

Research, validate, enrich and persist every company in the existing Supabase
company database, using only the existing schema:

* core facts          -> companies, company_aliases, company_industries,
                         company_locations, company_products,
                         company_operations, company_technologies
* evidence            -> source_documents (linked to crawl_runs)
* structured analysis -> knowledge_chunks (domain='company', reserved
                         chunk_index 9001-9004, see ``config.CHUNK_KINDS``)
* job monitoring      -> crawl_runs (one row per batch) + local status file

Entry point: ``backend/scripts/run_company_enrichment.py``.
"""
