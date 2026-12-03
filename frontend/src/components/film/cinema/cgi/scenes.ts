/** family → CGI scene builder. A family without an entry keeps the original code-drawn diorama. */
import type { Family } from '../dioramas';
import type { Builder } from './engine';
import { buildMachining } from './machining';
import { buildLogistics } from './logistics';
import { buildHealthcare } from './healthcare';
import { buildAgri } from './agri';

export const BUILDERS: Partial<Record<Family, Builder>> = {
  machining: buildMachining,
  logistics: buildLogistics,
  healthcare: buildHealthcare,
  agri: buildAgri,
};
