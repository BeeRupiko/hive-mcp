#!/usr/bin/env node

const TOKEN = process.env.HIVE_API_TOKEN
const API_URL = process.env.HIVE_API_URL || 'http://localhost:59999/graphql'

if (!TOKEN) {
  console.error('Usage: HIVE_API_TOKEN=<token> node hive.mjs <command> [args]')
  console.error('\nCommands:')
  console.error('  list-projects')
  console.error('  list-tickets <projectId>')
  process.exit(1)
}

async function graphql(query, variables = {}) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${TOKEN}`,
    },
    body: JSON.stringify({ query, variables }),
  })

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${res.statusText}`)
  }

  const text = await res.text()

  if (text.trim().startsWith('<!doctype html>') || text.trim().startsWith('<html')) {
    throw new Error('Got HTML instead of JSON - is Hive running?')
  }

  const { data, errors } = JSON.parse(text)
  if (errors) throw new Error(errors.map((e) => e.message).join('\n'))
  return data
}

const [cmd, ...args] = process.argv.slice(2)

const COMMANDS = {
  'list-projects': async () => {
    const data = await graphql(`{ projects { id name path } }`)
    for (const p of data.projects) {
      console.log(`${p.id}  ${p.name}  ${p.path}`)
    }
  },

  'list-tickets': async () => {
    const projectId = args[0]
    if (!projectId) {
      // get first project
      const projs = await graphql(`{ projects { id name } }`)
      if (projs.projects.length === 0) {
        console.error('No projects found')
        process.exit(1)
      }
      console.error(`No projectId given, using first: ${projs.projects[0].name}`)
    }
    const pid = projectId || (await graphql(`{ projects { id } }`)).projects[0].id
    const data = await graphql(
      `query List($pid: ID!) {
        kanbanTicketsByProject(projectId: $pid) {
          id title column description
        }
      }`,
      { pid }
    )
    for (const t of data.kanbanTicketsByProject) {
      console.log(`[${t.column.padEnd(10)}] ${t.id}  ${t.title}${t.description ? '\n  ' + t.description : ''}`)
    }
  },

  'create-ticket': async () => {
    const [projectId, title, column = 'todo'] = args
    if (!projectId || !title) {
      console.error('Usage: create-ticket <projectId> <title> [column]')
      process.exit(1)
    }
    const data = await graphql(
      `mutation Create($input: KanbanCreateTicketInput!) {
        kanbanCreateTicket(input: $input) {
          id title column createdAt
        }
      }`,
      { input: { projectId, title, column, sortOrder: 0 } }
    )
    console.log(`Created: ${data.kanbanCreateTicket.id}`)
    console.log(`  Title: ${data.kanbanCreateTicket.title}`)
    console.log(`  Column: ${data.kanbanCreateTicket.column}`)
  },
}

if (!cmd || !COMMANDS[cmd]) {
  console.error(`Unknown command: ${cmd || '(none)'}`)
  console.error('Commands:', Object.keys(COMMANDS).join(', '))
  process.exit(1)
}

COMMANDS[cmd]().catch((err) => {
  console.error('Error:', err.message)
  process.exit(1)
})