import { createApiApp } from '../src/server/app.ts';

// Vercel builds this catch-all as a Node.js Function for every /api/* request.
// Exporting the Express app lets the same routes run locally and on Vercel.
export default createApiApp();
