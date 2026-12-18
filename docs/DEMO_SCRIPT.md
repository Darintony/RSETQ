# RSETQ Live Demonstration Script (5–7 Minutes)

## Preparation
1. Start the backend (`uvicorn app.main:app --reload`) and frontend (`npm run dev`).
2. Optionally reset demo data cleanly via Admin Console -> **Reset Demo Data** (or `python scripts/seed_demo.py`).
3. Keep two browser windows side by side (or laptop + mobile):
   - **Window A**: Student / Public Portal
   - **Window B**: Shop Staff Dashboard (`staff@campusprint.demo`)

## Step-by-Step Walkthrough

### 1. Problem & Landing Page (45 sec)
- Show `http://localhost:5173/` ("RSETQ — Print smarter. Skip the queue.").
- Highlight the campus printing bottlenecks: lunch-break rush, WhatsApp/pen-drive friction, large-job starvation, repeated class uploads, and confidential document exposure.

### 2. Student Experience (75 sec)
- Click **Sign in** → one-click **Arjun Menon (Demo Student)**.
- Open **New Print**, upload a sample PDF, and show instant **PDF.js preview** + **AES-256 Encrypted** badge.
- Switch recommendation modes (**Balanced**, **Fastest**, **Cheapest**, **Nearest**) and point out transparent cost breakdown (document pages vs printed sides vs physical sheets).
- Submit the order (optionally demonstrate **Duplicate Order Detection** by clicking submit twice).

### 3. Real-Time Shop Acceptance (45 sec)
- Switch to **Window B** (Shop Staff Dashboard). The new order appears in **Incoming Orders**.
- Click **Accept**, then open **Unified Queue**. Note that all entries display **anonymous order tokens** rather than student PII.

### 4. Walk-In Integration (45 sec)
- Open **Walk-In** in Shop Dashboard. Show the **Self-Service Walk-In QR Poster** (scan or open `/guest/order/<shopId>`).
- Register a staff-assisted walk-in customer (`WK-xxx`). Show that it enters the **exact same unified queue** with zero priority penalty against walk-ins and dynamically updates ETAs.

### 5. Class Batch Printing (60 sec)
- Switch to Student Dashboard → **Batches** → open demo batch `CSE-S6-CD` (or create a new batch as `priya.faculty@rset.ac.in`).
- Show normal price vs shop-approved 15% bulk discount price.
- Click **Close & Submit Batch to Queue** (as coordinator/admin) to show automatic segmentation and individual student order + QR creation.

### 6. Technical Innovation — Scheduler Lab (60 sec)
- Open `/demo/scheduler`.
- Select **Starvation Test (180p + small)** and click **Run Simulation**.
- Compare **FCFS**, **SJF**, and **Aging-Based SJF** using the bar chart and printer **Gantt Timeline**:
  - Show how FCFS makes small 3-page jobs wait behind the 180-page report.
  - Show how pure SJF can starve the 180-page report.
  - Show how Aging-Based SJF achieves low average wait **and** zero starvation (`Starved Jobs = 0`).

### 7. Printer Failure Recovery (45 sec)
- In Shop Dashboard → **Printers**, click **Simulate Failure** on a printer.
- Point out automatic reassignment of waiting jobs to remaining compatible printers, updated ETAs, and student notifications.

### 8. Secure QR Collection & Automatic File Deletion (45 sec)
- In **Unified Queue**, click **Start Print** → **Mark Printed**.
- Show the toast confirming **Encrypted PDF purged**.
- In Student Window, open the Ready order → display **Collection QR Code** + 6-char fallback code.
- In Shop Window → **QR Verify**, verify the code → order becomes **Collected**.
- Attempt to verify the same QR payload a second time → show **409 Duplicate collection blocked (replay protection)**.
