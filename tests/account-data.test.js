process.env.USE_MOCK_DB = 'true';

const test = require('node:test');
const { runAccountScenario, runRollbackCheck } = require('./helpers/accountScenario');

test('export-my-data and account erasure (in-memory mock)', runAccountScenario);
test('withTransaction rolls back when the work fails (in-memory mock)', runRollbackCheck);
