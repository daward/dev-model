import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {createServer} from './mcp.mjs';
await createServer().connect(new StdioServerTransport());
