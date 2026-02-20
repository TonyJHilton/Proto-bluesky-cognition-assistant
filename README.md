# Cognition Assistant

AI-powered assistant for managing vehicle stock in the Cognition system.

## Step 1: Basic API Connection

This first step sets up a simple Node.js server that connects to the Cognition API and can fetch dealerships and vehicles.

### Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment:**
   ```bash
   cp .env.example .env
   ```
   Then edit `.env` and add your Cognition API key.

3. **Start the server:**
   ```bash
   npm start
   ```
   Or for development (auto-reload on changes):
   ```bash
   npm run dev
   ```

### Test the API

Once running, try these endpoints:

```bash
# Health check
curl http://localhost:3000/api/health

# Get dealerships
curl http://localhost:3000/api/dealerships

# Get vehicles for a dealership (replace {id} with actual dealership ID)
curl http://localhost:3000/api/dealerships/{id}/vehicles

# Get single vehicle details
curl http://localhost:3000/api/dealerships/{dealershipId}/vehicles/{stockId}
```

### Project Structure

```
cognition-assistant/
├── server.js           # Express server with API routes
├── cognition-api.js    # Wrapper for Cognition API calls
├── package.json        # Dependencies and scripts
├── .env.example        # Environment variable template
└── README.md           # This file
```

### Next Steps

- Step 2: Add SQLite database to cache vehicles locally
- Step 3: Add LLM integration with Claude for natural language queries
- Step 4: Build the chat widget frontend
- Step 5: Add mutation tools (propose changes, approval flow)
