// Helpers used by more than one overview section.
import { assessRows, getRows } from '../../lib/data.js';

export const assessOf = (k) => assessRows().filter((r) => r.kind === k);

const protocolRows = () => getRows('protocol_status');

export const protocolStat = (id) => protocolRows().find((r) => r.id === id) || {};
