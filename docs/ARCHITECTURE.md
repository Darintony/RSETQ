# RSETQ System Architecture & Design Diagrams

## 1. System Architecture Diagram

```mermaid
flowchart TD
    B["Student / Guest / Shop Staff / Admin Browser"] --> FE["React + TypeScript + Tailwind Frontend (PDF.js, Recharts, QR)"]
    FE -->|HTTPS REST API + JWT| API["FastAPI Backend"]
    FE <-->|WebSocket Real-Time Channels| WS["WebSocket Connection Manager"]
    API --> AUTH["Auth, RBAC, Rate Limiter & Audit Logger"]
    AUTH --> CORE["Order, Walk-In & Batch Services"]
    CORE --> SCHED["Aging-SJF Scheduler + Multi-Printer Balancer + ETA Engine"]
    CORE --> CRYPTO["AES-256-GCM Encrypted Document Storage"]
    SCHED --> DB["PostgreSQL / SQLite Relational Database"]
    CRYPTO --> PRIV["Private Storage Directory / Bucket (No Public URLs)"]
    SCHED --> PRINT["Printer Adapter (Simulated / CUPS-IPP Abstraction)"]
    PRINT --> QR["Single-Use QR Collection & Auto-Cleanup"]
```

## 2. Data Flow Diagram (Order & Queue Lifecycle)

```mermaid
flowchart LR
    U["Student / Walk-In User"] -->|Upload PDF| V["PyMuPDF Validation + AES-256-GCM Encrypt"]
    V -->|document_id + page_count| O["Order Cost Verifier + Duplicate Detector"]
    O -->|Confirmed Order| Q["Unified Aging-SJF Queue"]
    Q -->|Load Balance| P["Compatible Printer Assignment"]
    P -->|Print Complete| R["Issue Single-Use QR + Purge Encrypted PDF"]
    R -->|QR Verified at Counter| C["Order Collected + Digital Receipt"]
```

## 3. Use Case Diagram

```mermaid
flowchart LR
    ST["Student / Faculty"] --> UC1["Compare Shops & Smart Recommend"]
    ST --> UC2["Upload Encrypted PDF & Order"]
    ST --> UC3["Create / Join Class Batch"]
    ST --> UC4["Track Live ETA & Collection QR"]
    WK["Walk-In Guest"] --> UC5["Scan Shop QR & Submit Guest Order"]
    SH["Shop Owner / Staff"] --> UC6["Accept/Reject & Manage Unified Queue"]
    SH --> UC7["Register Staff Walk-In & Approve Batch Discounts"]
    SH --> UC8["Simulate Printer Failure / Verify Pickup QR"]
    AD["Platform Admin"] --> UC9["Approve Shops, Manage Roles & Audit Logs"]
```

## 4. Entity Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ ORDERS : places
    USERS ||--o{ BATCHES : creates
    SHOPS ||--o{ PRINTERS : owns
    SHOPS ||--|| PRICING_RULES : defines
    SHOPS ||--o{ ORDERS : receives
    DOCUMENTS ||--o{ ORDERS : backs
    BATCHES ||--o{ BATCH_PARTICIPANTS : includes
    BATCHES ||--o{ ORDERS : generates
    ORDERS ||--|| QUEUE_ENTRIES : scheduled_via
    ORDERS ||--o{ COLLECTION_TOKENS : issues
    ORDERS ||--o{ ORDER_STATUS_HISTORY : logs
```

## 5. Queue Scheduling Flowchart (Aging-Based SJF + Failure Recovery)

```mermaid
flowchart TD
    E["Event: New Order / Walk-in / Batch Closed / Job Done / Printer Fault"] --> R["Keep Active Running Jobs Non-Preemptive"]
    R --> W["For Each Waiting Job: Calculate Wait Time & Est. Duration"]
    W --> F{"Wait >= Max Threshold?"}
    F -->|Yes| B["Apply Guaranteed Anti-Starvation Boost"]
    F -->|No| S["Score = Est_Duration - Aging_Factor * Wait"]
    B --> SORT["Sort Ascending by Priority Score"]
    S --> SORT
    SORT --> ASSIGN["Assign to Compatible Printer with Earliest Finish Time"]
    ASSIGN --> ETA["Update Order Completion ETA & Uncertainty Range + Emit WS"]
```

## 6. Secure Document Lifecycle Diagram

```mermaid
stateDiagram-v2
    [*] --> Validated: PyMuPDF Magic Bytes & Page Count
    Validated --> EncryptedAtRest: AES-256-GCM + Random Nonce
    EncryptedAtRest --> HeldConfidential: If Confidential Mode
    HeldConfidential --> ReleasedForPrint: Student Counter PIN / QR Verified
    EncryptedAtRest --> Printing: Standard Order Accepted
    ReleasedForPrint --> Printing
    Printing --> SecurelyDeleted: Print Completed (Ready)
    EncryptedAtRest --> SecurelyDeleted: Cancelled / Rejected / Expired
    SecurelyDeleted --> [*]
```
