import { dash } from '../lib/dash.js';

document.getElementById('no-labs').hidden = dash.data('labs').status === 'ok';
