# AI Usage Log

## AI Tools Used
- **Antigravity** (Google DeepMind's Agentic Coding Assistant)
- Fully autonomous execution environment leveraging internal sandboxing for validation and testing.

## Key Prompts
1. *"Act as both Product Manager and Developer. Build a Shared Expenses App... Make it mathematically bulletproof."*
2. *"We are transforming a basic, naive prototype of a project into a bulletproof, production-grade, industry-ready system... Implement robust data modeling and constraints."*
3. *"Write a comprehensive CSV anomaly detector."*

## AI Mistakes & Resolutions

### 1. The Floating Point Disaster
- **What went wrong:** The AI initially implemented the `split_amount` logic using standard JavaScript division (`amount / n`). When splitting a $100 expense 3 ways, this resulted in `33.3333333`. This caused the books to be permanently unbalanced by missing remainder cents.
- **How it was caught:** The automated PowerShell test script printed the output of `100 / 3`, revealing the floating-point bleed.
- **What changed:** The AI entirely overhauled the system to enforce an integer-only (`amount_raw_cents`) architecture. The division logic was replaced with a greedy remainder algorithm (`Math.floor(cents / n)` and iterating to give the first `remainder` people an extra cent).

### 2. The Cross-Environment Error Handling Crash
- **What went wrong:** The AI implemented a global error boundary checking `if (err instanceof ZodError)` to catch validation errors. However, because the middleware was loaded in a different module context than the schema definitions, `instanceof` silently failed, resulting in validation errors throwing `500 Internal Server Errors` instead of `400 Bad Requests`.
- **How it was caught:** The automated test script explicitly fired a negative amount (`-50`) into the API. The API returned a raw `500` stack trace instead of the expected `400 Validation failed` JSON.
- **What changed:** The AI realized `instanceof` is unreliable across module boundaries and patched the Global Error Boundary to use duck-typing: `if (err.name === 'ZodError')`, perfectly restoring the `400` validation responses.

### 3. The Localtunnel 503 Deployment Blackout
- **What went wrong:** When deploying the Vite frontend to the public internet via `localtunnel`, the AI assumed Vite would automatically accept incoming network traffic on port 5173. 
- **How it was caught:** The human user visited the live `https://split-app-live.loca.lt` URL and received a `503 tunnel unavailable` error. The AI subsequently discovered that Vite blocked the unexpected external Host header to prevent DNS rebinding attacks.
- **What changed:** The AI manually patched `vite.config.js` to explicitly bypass the security block by injecting `allowedHosts: ['split-app-live.loca.lt']`, instantly restoring internet access to the frontend.
