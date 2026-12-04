import { createApiApp } from './app.ts';

// Vercel's filesystem router creates a function for each file in /api.
// All entrypoints share this app factory so local and deployed routes stay aligned.
const handler = createApiApp();

export default handler;
