import assert from 'node:assert/strict';

// These Speech harnesses exercise narration/transport/preview/catalogue, not
// the listening persistence domain. Substitute only the synchronous idle
// guard registration introduced by V3. Deliberately no record/restore mock:
// unexpected persistence calls still fail, and the real store and Speech
// capture are exercised in round3-listening-data-v3-store.test.mjs.
export function attachListeningIdleRegistration(context) {
  let bound;
  if (!context.GeneratedServiceGate) { context.GeneratedServiceGate = {async require(){return 1},current(){return true},assert(){},subscribe(){},watch(){return ()=>{}}}; }
  context.ListeningDataV3Store = {
    bindIdleGuard(guard) {
      assert.equal(typeof guard, 'function');
      assert.equal(bound, undefined, 'Speech registers the idle guard once');
      bound = guard;
      return true;
    }
  };
  return () => {
    assert.equal(typeof bound, 'function');
    assert.equal(bound(), true, 'new Speech class is idle before fixture setup');
  };
}
