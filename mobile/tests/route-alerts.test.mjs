import test from 'node:test';
import assert from 'node:assert/strict';
import { restoreSavedRoutes, resolveSavedRoutes } from '../src/services/routeView.mjs';
import { watchSettings } from '../../shared/alertSummary.mjs';

test('mobile restores only explicit per-route notification opt-ins', () => {
  const base = { centerCode:'ANS4', route:'군자', shift:'주간조', seenId:'read' };
  const config = watchSettings({id:'start',timestamp:'2026-12-19 17:21'},true);
  const restore = row => resolveSavedRoutes(null,restoreSavedRoutes(JSON.stringify([{...base,...row}])).routes)[0];
  assert.equal(restore(config).deviceAlert,true);
  assert.equal(restore(config).seenId,'read');
  assert.equal(restore(config).alertSince,config.alertSince);
  assert.equal(restore({ ...config, deviceAlert:"true" }).deviceAlert,false);
  assert.equal(restore({ deviceAlert:true }).alertAfter,undefined);
  assert.equal(restore({ ...config, ...watchSettings() }).deviceAlert,undefined);
});
