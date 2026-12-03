const test = require('node:test');
const assert = require('node:assert/strict');

test('Worker schema guard skips repeated DDL when the deployed schema marker matches', async () => {
  const { default: worker } = await import('../src/worker.mjs');
  const statements = [];
  const DB = {
    prepare(sql) {
      statements.push(sql);
      return {
        bind(...values) {
          return {
            async first() {
              assert.deepEqual(values, ['schema_version']);
              return { valueText: '2' };
            },
            async run() {
              assert.fail(`unexpected schema DDL: ${sql}`);
            },
            async all() {
              return { results: [] };
            }
          };
        }
      };
    }
  };

  const response = await worker.fetch(new Request('https://audit.example/api/auth/me'), { DB });
  assert.equal(response.status, 200);
  assert.deepEqual(statements, ['SELECT value_text as valueText FROM app_meta WHERE meta_key = ?1']);
});
