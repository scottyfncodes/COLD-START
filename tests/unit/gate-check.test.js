// Temporary: proves the merge gate refuses a pull request with a failing check. Never merged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
test('deliberate failure for the merge-gate check', () => assert.equal(1, 2));
