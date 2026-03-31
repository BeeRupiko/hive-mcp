import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema, } from '@modelcontextprotocol/sdk/types.js';
import http from 'node:http';
// Startup logging
console.error('=== Hive MCP Starting ===');
process.on('uncaughtException', (err) => {
    console.error('UNCAUGHT EXCEPTION:', err);
    process.exit(1);
});
process.on('unhandledRejection', (reason) => {
    console.error('UNHANDLED REJECTION:', reason);
    process.exit(1);
});
// Configuration from environment
const API_TOKEN = process.env.HIVE_API_TOKEN;
const API_URL = process.env.HIVE_API_URL || 'http://127.0.0.1:59999';
console.error('=== ENV CHECK ===');
console.error('HIVE_API_TOKEN:', API_TOKEN ? 'SET' : 'NOT SET');
console.error('HIVE_API_URL:', API_URL);
if (!API_TOKEN) {
    console.error('Error: HIVE_API_TOKEN environment variable is required');
    process.exit(1);
}
// Simple GraphQL fetch helper using http module
function graphqlRequest(query, variables) {
    return new Promise((resolve, reject) => {
        const url = new URL(API_URL);
        const options = {
            hostname: url.hostname,
            port: url.port || 80,
            path: url.pathname,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${API_TOKEN}`,
            },
        };
        const req = http.request(options, (res) => {
            const chunks = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () => {
                const text = Buffer.concat(chunks).toString();
                if (text.trim().startsWith('<!doctype html>') || text.trim().startsWith('<html')) {
                    reject(new Error('Got HTML response instead of JSON. Server may be unreachable.'));
                    return;
                }
                try {
                    const result = JSON.parse(text);
                    if (result.errors) {
                        reject(new Error(result.errors.map(e => e.message).join(', ')));
                        return;
                    }
                    if (!result.data) {
                        reject(new Error('No data in response'));
                        return;
                    }
                    resolve(result.data);
                }
                catch (e) {
                    reject(new Error(`Failed to parse JSON: ${text.substring(0, 200)}`));
                }
            });
        });
        req.on('error', reject);
        req.setTimeout(30000, () => {
            req.destroy();
            reject(new Error('Request timeout'));
        });
        req.write(JSON.stringify({ query, variables }));
        req.end();
    });
}
// GraphQL queries
const LIST_PROJECTS = `
  query ListProjects {
    projects {
      id
      name
      path
    }
  }
`;
const LIST_TICKETS = `
  query ListTickets($projectId: ID!, $includeArchived: Boolean) {
    kanbanTicketsByProject(projectId: $projectId, includeArchived: $includeArchived) {
      id
      title
      description
      column
      sortOrder
      archived
      createdAt
      updatedAt
    }
  }
`;
const CREATE_TICKET = `
  mutation CreateTicket($input: KanbanCreateTicketInput!) {
    kanbanCreateTicket(input: $input) {
      id
      title
      column
      createdAt
    }
  }
`;
const UPDATE_TICKET = `
  mutation UpdateTicket($id: ID!, $input: KanbanUpdateTicketInput!) {
    kanbanUpdateTicket(id: $id, input: $input) {
      id
      title
      column
      updatedAt
    }
  }
`;
const DELETE_TICKET = `
  mutation DeleteTicket($id: ID!) {
    kanbanDeleteTicket(id: $id) {
      success
    }
  }
`;
// Helper to parse arguments
function getArg(args, key) {
    const value = args[key];
    if (value === undefined || value === null) {
        throw new Error(`Missing required argument: ${key}`);
    }
    return value;
}
function getOptionalArg(args, key) {
    const value = args[key];
    return value !== undefined && value !== null ? value : undefined;
}
// Server implementation
class HiveMcpServer {
    server;
    constructor() {
        this.server = new Server({
            name: 'hive-mcp',
            version: '1.0.0',
        }, {
            capabilities: {
                tools: {},
            },
        });
        this.server.setRequestHandler(ListToolsRequestSchema, async () => {
            return {
                tools: [
                    {
                        name: 'list_projects',
                        description: 'List all Hive projects',
                        inputSchema: {
                            type: 'object',
                            properties: {},
                        },
                    },
                    {
                        name: 'list_tickets',
                        description: 'List kanban tickets for a project',
                        inputSchema: {
                            type: 'object',
                            properties: {
                                projectId: {
                                    type: 'string',
                                    description: 'Project ID (use list_projects to get IDs)',
                                },
                                includeArchived: {
                                    type: 'boolean',
                                    description: 'Include archived tickets (default: false)',
                                },
                            },
                            required: ['projectId'],
                        },
                    },
                    {
                        name: 'create_ticket',
                        description: 'Create a new kanban ticket',
                        inputSchema: {
                            type: 'object',
                            properties: {
                                projectId: {
                                    type: 'string',
                                    description: 'Project ID',
                                },
                                title: {
                                    type: 'string',
                                    description: 'Ticket title',
                                },
                                description: {
                                    type: 'string',
                                    description: 'Ticket description (optional)',
                                },
                                column: {
                                    type: 'string',
                                    enum: ['todo', 'in_progress', 'review', 'done'],
                                    description: 'Kanban column',
                                },
                            },
                            required: ['projectId', 'title', 'column'],
                        },
                    },
                    {
                        name: 'update_ticket',
                        description: 'Update an existing kanban ticket',
                        inputSchema: {
                            type: 'object',
                            properties: {
                                ticketId: {
                                    type: 'string',
                                    description: 'Ticket ID to update',
                                },
                                title: {
                                    type: 'string',
                                    description: 'New title (optional)',
                                },
                                description: {
                                    type: 'string',
                                    description: 'New description (optional)',
                                },
                                column: {
                                    type: 'string',
                                    enum: ['todo', 'in_progress', 'review', 'done'],
                                    description: 'New column (optional)',
                                },
                            },
                            required: ['ticketId'],
                        },
                    },
                    {
                        name: 'delete_ticket',
                        description: 'Delete a kanban ticket',
                        inputSchema: {
                            type: 'object',
                            properties: {
                                ticketId: {
                                    type: 'string',
                                    description: 'Ticket ID to delete',
                                },
                            },
                            required: ['ticketId'],
                        },
                    },
                ],
            };
        });
        this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
            const { name, arguments: args } = request.params;
            if (!args) {
                return {
                    content: [{ type: 'text', text: 'Error: No arguments provided' }],
                    isError: true,
                };
            }
            console.error('DEBUG: Tool called:', name);
            try {
                switch (name) {
                    case 'list_projects': {
                        const data = await graphqlRequest(LIST_PROJECTS);
                        return {
                            content: [
                                {
                                    type: 'text',
                                    text: JSON.stringify(data.projects, null, 2),
                                },
                            ],
                        };
                    }
                    case 'list_tickets': {
                        const projectId = getArg(args, 'projectId');
                        const includeArchived = args.includeArchived === true;
                        const data = await graphqlRequest(LIST_TICKETS, { projectId, includeArchived });
                        return {
                            content: [
                                {
                                    type: 'text',
                                    text: JSON.stringify(data.kanbanTicketsByProject, null, 2),
                                },
                            ],
                        };
                    }
                    case 'create_ticket': {
                        const projectId = getArg(args, 'projectId');
                        const title = getArg(args, 'title');
                        const description = getOptionalArg(args, 'description');
                        const column = getArg(args, 'column');
                        const data = await graphqlRequest(CREATE_TICKET, {
                            input: {
                                projectId,
                                title,
                                description,
                                column,
                                sortOrder: 0,
                            },
                        });
                        return {
                            content: [
                                {
                                    type: 'text',
                                    text: JSON.stringify(data.kanbanCreateTicket, null, 2),
                                },
                            ],
                        };
                    }
                    case 'update_ticket': {
                        const ticketId = getArg(args, 'ticketId');
                        const input = {};
                        const title = getOptionalArg(args, 'title');
                        const description = getOptionalArg(args, 'description');
                        const column = getOptionalArg(args, 'column');
                        if (title)
                            input.title = title;
                        if (description !== undefined)
                            input.description = description;
                        if (column)
                            input.column = column;
                        const data = await graphqlRequest(UPDATE_TICKET, { id: ticketId, input });
                        return {
                            content: [
                                {
                                    type: 'text',
                                    text: JSON.stringify(data.kanbanUpdateTicket, null, 2),
                                },
                            ],
                        };
                    }
                    case 'delete_ticket': {
                        const ticketId = getArg(args, 'ticketId');
                        const data = await graphqlRequest(DELETE_TICKET, { id: ticketId });
                        return {
                            content: [
                                {
                                    type: 'text',
                                    text: JSON.stringify(data.kanbanDeleteTicket, null, 2),
                                },
                            ],
                        };
                    }
                    default:
                        throw new Error(`Unknown tool: ${name}`);
                }
            }
            catch (error) {
                console.error('DEBUG: Error:', error);
                const message = error instanceof Error ? error.message : String(error);
                return {
                    content: [
                        {
                            type: 'text',
                            text: `Error: ${message}`,
                        },
                    ],
                    isError: true,
                };
            }
        });
    }
    async run() {
        const transport = new StdioServerTransport();
        await this.server.connect(transport);
        console.error('Hive MCP server running on stdio');
    }
}
new HiveMcpServer().run();
