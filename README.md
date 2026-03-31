# Hive MCP Server

Model Context Protocol (MCP) server for Hive ticket management.

## Prerequisites

- Node.js 22+
- pnpm (or npm/yarn)

## Setup

1. Install dependencies:
   ```bash
   pnpm install
   ```

2. Build the project:
   ```bash
   pnpm build
   ```

3. Configure environment:
   ```bash
   cp .env.example .env
   # Edit .env and set HIVE_API_TOKEN
   ```

## Getting the API Token

The API token is required for authentication and is generated on first run of Hive headless/server mode. You can obtain it from:
- The console output when starting Hive (printed as "Hive Headless API Key")
- The database settings table (`headless_api_key_hash` stored as SHA-256 hash)
- Hive application settings (if available)

**Note:** The API key starts with `hive_` prefix (e.g., `hive_abc123...`).

## Usage

### Running the MCP Server

```bash
# With environment file
source .env && pnpm start

# Or directly
HIVE_API_TOKEN=your_token pnpm start
```

### Available Tools

| Tool | Description |
|------|-------------|
| `list_projects` | List all Hive projects |
| `list_tickets` | List kanban tickets for a project |
| `create_ticket` | Create a new kanban ticket |
| `update_ticket` | Update an existing kanban ticket |
| `delete_ticket` | Delete a kanban ticket |

## Example Usage

```python
# Example: Using with an MCP client
from mcp import Client

client = Client("hive-mcp")

# List projects
projects = client.call_tool("list_projects", {})

# Create a ticket
ticket = client.call_tool("create_ticket", {
    "projectId": "project_123",
    "title": "Fix bug in login",
    "description": "Users cannot log in with OAuth",
    "column": "todo"
})
```

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `HIVE_API_TOKEN` | Yes | - | API token for Hive authentication |
| `HIVE_API_URL` | No | `http://127.0.0.1:59999` | Hive GraphQL server URL |