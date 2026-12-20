// Build-time only. Include the supported symbols without the full gallery data.
import { FAMOUS } from '../src/famous-data.js';
import { parseSignature, sigTokenOf } from '../src/signature.js';
import { excluded } from './surface.js';

const favorites = ['*642','3333','*2223','*2222','*22222','*238','23i','*23i','2222','oo','*222','632','2*2','344','*732','442','o','**'];
export const catalog = [...new Set([...favorites, ...FAMOUS.entries.map(e => e.ascii)]
  .map(s => parseSignature(s)).filter(s => !excluded(s)).map(sigTokenOf))];
