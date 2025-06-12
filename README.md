# SplitSense - Shared Expenses App

SplitSense is an enterprise-grade, mathematically bulletproof expense splitting application built to handle complex real-world roommate scenarios (mixed currencies, staggered move-in/move-out dates, and precise decimal allocations).

## Setup Instructions

### Prerequisites
- Node.js (v18 or higher)
- npm

### 1. Backend Setup
Navigate to the backend directory and install dependencies:
```bash
cd backend
npm install
```

Start the backend server (runs on `http://localhost:3001`):
```bash
npm start
```
*Note: The backend automatically initializes a SQLite database (`expenses.db`) and seeds it with demo users upon the first startup.*

### 2. Frontend Setup
Open a new terminal, navigate to the frontend directory, and install dependencies:
```bash
cd frontend
npm install
```

Start the Vite development server:
```bash
npm run dev
```
The application will be live at `http://localhost:5173`.

### Demo Credentials
- **Email**: aisha@flat.com
- **Password**: flatmate123

## AI Used
This application was rapidly prototyped and architecturally hardened using **Antigravity**, a Google DeepMind agentic coding assistant. For full details on the prompts and AI debugging process, refer to `AI_USAGE.md`.
