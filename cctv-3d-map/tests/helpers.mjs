import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
export const tmpDir = () => mkdtemp(path.join(os.tmpdir(), 'cctvmap-'));
export const rmDir = (d) => rm(d, { recursive: true, force: true });
