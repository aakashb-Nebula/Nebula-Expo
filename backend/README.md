# Nebula Intelligence Evolution - Backend Service

FastAPI-powered backend service orchestrating company intelligence extraction, agentic web research, knowledge grounding, and solution matching.

## Architecture

```text
backend/
├── app/
│   ├── api/              # Versioned API routes (v1: health, system inspection)
│   ├── agents/           # 12 planned autonomous intelligence agents
│   ├── core/             # Configuration (pydantic-settings), structured logging
│   ├── services/         # Gemini AI & core services
│   ├── database/         # Supabase client manager & schema inspection
│   ├── models/           # Domain and DB models
│   ├── schemas/          # Pydantic validation schemas
│   └── utils/            # Document verification & parsing tools
│
├── storage/
│   ├── source_documents/ # nebula.html & company_master_list (.xlsx / .csv)
│   └── processed/        # Parsed knowledge chunks & extracted artifacts
├── logs/                 # Runtime logs
├── tests/                # Test suite
├── .env                  # Environment variables (git-ignored)
├── .env.example          # Environment template
├── requirements.txt      # Python dependencies
└── README.md
```

## Setup & Running

### 1. Requirements
- Python 3.11+
- Virtual environment recommended

### 2. Environment Configuration
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
Populate the required credentials:
- `GEMINI_API_KEY`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

### 3. Install Dependencies
```bash
pip install -r requirements.txt
```

### 4. Run Development Server
```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```
- Interactive API Documentation: [http://localhost:8000/docs](http://localhost:8000/docs)
- Health Check: [http://localhost:8000/api/v1/health](http://localhost:8000/api/v1/health)
- Supabase Schema Inspection: [http://localhost:8000/api/v1/system/inspection](http://localhost:8000/api/v1/system/inspection)
