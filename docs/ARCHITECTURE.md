# Architecture
```mermaid
flowchart TD
    UI[React dashboard] --> API[FastAPI core :8000]
    API --> P[Runtime planner]
    P --> IA[Inventory Intelligence Agent]
    IA --> I[GET inventory]
    I --> DB[(Tool service SQLite)]
    IA --> PA[Smart Procurement Agent]
    PA --> S[GET suppliers]
    S --> DB
    PA --> G{Human review}
    G -->|Reject| A[(Core audit database)]
    G -->|Approve| O[POST orders]
    O --> DB
    O --> V[GET orders read-back]
    V --> A
    API --> A
    P -. optional provider .-> LLM[OpenAI-compatible LLM]
    IA -. tool calls .-> LLM
    PA -. tool calls .-> LLM
```
The independent tool server runs at port 8001. Factual evidence and numeric results are determined by tool/database records; language models only choose safe functions. Tool actions have an explicit allowlist. Orders are recorded only after operator approval.
