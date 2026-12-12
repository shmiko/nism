process.env.USE_MOCK_DB = 'true';
process.env.RATE_LIMIT_AUTH_MAX = '1000';

const test = require('node:test');
const { runSecretsScenario } = require('./helpers/secretsScenario');

test('tokens and API keys are stored hashed, old plaintext rows keep working, and security events are logged', runSecretsScenario);
