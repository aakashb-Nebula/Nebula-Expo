# Nebula Intelligence Evolution

An intelligent, agentic company research and solution recommendation platform designed for business Expo intelligence.

## Project Structure

```text
nebula-intelligence-evolution/
│
├── backend/                  # Python + FastAPI backend service
│   ├── app/
│   │   ├── api/              # API endpoints and route controllers
│   │   ├── agents/           # Modular agent implementations (planned phases)
│   │   ├── core/             # Configuration, logging, security
│   │   ├── services/         # Gemini, Supabase, and business services
│   │   ├── database/         # Database connection and clients
│   │   ├── models/           # Domain and database models
│   │   ├── schemas/          # Pydantic schemas and DTOs
│   │   └── utils/            # Helper utilities and common tools
│   │
│   ├── storage/              # Document storage and cache
│   │   └── source_documents/ # Nebula HTML, Company Master list
│   ├── logs/                 # Runtime logs
│   ├── tests/                # Unit and integration test suite
│   ├── .env                  # Environment variables (git-ignored)
│   ├── .env.example          # Environment template
│   ├── .gitignore            # Backend gitignore rules
│   ├── requirements.txt      # Python dependencies
│   └── README.md             # Backend documentation
│
├── frontend/                 # React + Vite + Tailwind CSS (future phase)
│   └── README.md             # Frontend placeholder documentation
│
└── README.md                 # Root project documentation
```

## Architecture Overview

Nebula Intelligence Evolution bridges company intelligence gathering, automated web research, deep knowledge base grounding, and agentic solution matching for expo visitors and target enterprises.

### Core Technology Stack
- **Backend:** Python 3.11+, FastAPI, Pydantic v2
- **Database:** Supabase (PostgreSQL with pgvector, Storage Buckets, Row-Level Security)
- **AI / LLM:** Google Gemini API
- **Frontend (Future Phase):** React, Vite, Tailwind CSS

## Phase 1 Status
- [x] Project structure established
- [x] Backend architecture scaffolded
- [ ] Credentials configuration (Gemini API & Supabase Service Role)
- [ ] Source documents upload (`nebula.html` & company master list)
- [ ] Supabase schema & storage inspection
- [ ] Backend connectivity verification
