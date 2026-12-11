import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const projectMode = (fallback: 'classic' | 'swarm' = 'classic') => {
  try {
    const mode = readFileSync(join(process.cwd(), '.rallypoint/mode'), 'utf8').trim();
    if (mode === 'flow' || mode === 'classic' || mode === 'swarm') return mode;
    throw Error('Invalid Rallypoint mode');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fallback;
    throw error;
  }
};
