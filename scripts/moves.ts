// Opens the viewer with every animation of the dancer (src/dev/moves.ts).   npm run moves
// With a server and a cache of its own, so it also works while `npm run dev` is running. Ctrl+C ends it.

import { resolve } from 'node:path';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');
const server = await createServer({ root, cacheDir: resolve(root, 'node_modules/.vite-moves'), server: { port: 5180, open: '/dev-moves.html' } });
await server.listen();
console.log(`Animations: ${new URL('dev-moves.html', server.resolvedUrls!.local[0])}   (Ctrl+C to stop)`);
