process.env.USE_MOCK_DB = 'true';

const test = require('node:test');
const { runWorkspaceScenario } = require('./helpers/workspaceScenario');

test('workspaces isolate records and enforce roles (in-memory mock)', runWorkspaceScenario);
