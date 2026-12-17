import test from 'node:test';
import assert from 'node:assert/strict';
import { readAtlasConfig, syncAtlasIp } from '../scripts/sync-atlas-ip.js';

const projectId = '0123456789abcdef01234567';
const uri = 'mongodb+srv://test:placeholder@cluster.example.mongodb.net/salestra_dev';
const config = { projectId, profile: 'salestra', uri };
const ip = '203.0.113.42';
const date = Date.parse('2026-12-17T01:00:00Z');
const env = { ATLAS_AUTO_IP: 'true', ATLAS_PROJECT_ID: projectId, MONGO_URI: uri };

function harness({ entries = [], detect = ip, probeErrors = [], createError, secondList } = {}) {
  const calls = [];
  const logs = [];
  let now = date;
  let probes = 0;
  let lists = 0;
  const deps = {
    detectIp: async () => detect,
    cli: async args => {
      calls.push(args);
      assert.equal(args[args.indexOf('--projectId') + 1], projectId);
      assert.equal(args[args.indexOf('--profile') + 1], 'salestra');
      if (args[1] === 'list') {
        lists++;
        return JSON.stringify({ results: lists === 2 && secondList ? secondList : entries });
      }
      assert.equal(args[1], 'create');
      if (createError) throw createError;
      return '{}';
    },
    probe: async url => {
      assert.equal(url, uri);
      const error = probeErrors[probes++];
      if (error) throw error;
    },
    sleep: async ms => { now += ms; },
    now: () => now,
    log: line => logs.push(line)
  };
  return { calls, logs, deps, get probes() { return probes; } };
}

test('opt-in only: production, disabled, and local MongoDB skip sync', () => {
  assert.equal(readAtlasConfig({ ...env, NODE_ENV: 'production' }), null);
  assert.equal(readAtlasConfig({ ...env, ATLAS_AUTO_IP: 'false' }), null);
  assert.equal(readAtlasConfig({ MONGO_URI: uri }), null);
  assert.equal(readAtlasConfig({ ...env, MONGO_URI: 'mongodb://127.0.0.1:27017/local' }), null);
  assert.deepEqual(readAtlasConfig(env), config);
});

test('accepts standard Atlas format, rejects lookalike domains and invalid config', () => {
  const standard = 'mongodb://user:pass@a.mongodb.net:27017,b.mongodb.net:27017/db?replicaSet=test';
  assert.equal(readAtlasConfig({ ...env, MONGO_URI: standard }).uri, standard);
  assert.equal(readAtlasConfig({ ...env, MONGO_URI: 'mongodb+srv://mongodb.net.evil.example/db' }), null);
  assert.throws(() => readAtlasConfig({ ...env, ATLAS_PROJECT_ID: 'invalid' }), /ATLAS_PROJECT_ID/);
  assert.throws(() => readAtlasConfig({ ...env, ATLAS_CLI_PROFILE: '--invalid profile' }), /ATLAS_CLI_PROFILE/);
  assert.throws(() => readAtlasConfig({ ...env, MONGO_URI: '' }), /MONGO_URI/);
});

test('adds only current IPv4 as temporary entry, preserving old and unrelated entries', async () => {
  const h = harness({ entries: [{ ipAddress: '203.0.113.1' }, { cidrBlock: '198.51.100.0/24' }] });
  assert.deepEqual(await syncAtlasIp(config, h.deps), { ip, added: true });
  assert.deepEqual(h.calls.map(a => a.slice(0, 2)), [['accessLists', 'list'], ['accessLists', 'create']]);
  const create = h.calls[1];
  assert.equal(create[2], ip);
  assert.equal(create[create.indexOf('--type') + 1], 'ipAddress');
  assert.equal(create[create.indexOf('--deleteAfter') + 1], '2026-12-18T01:00:00.000Z');
  assert.equal(h.probes, 1);
  assert.match(h.logs.at(-1), /siap/);
});

test('existing exact IP and /32 are not duplicated or deleted', async () => {
  for (const existing of [{ ipAddress: ip }, { cidrBlock: ip + '/32', deleteAfterDate: '2026-12-18T01:00:00Z' }]) {
    const h = harness({ entries: [existing] });
    assert.deepEqual(await syncAtlasIp(config, h.deps), { ip, added: false });
    assert.equal(h.calls.length, 1);
    assert.equal(h.probes, 1);
  }
});

test('expires old entries on Atlas; warns about a current temporary entry near expiration', async () => {
  const expired = harness({ entries: [{ ipAddress: ip, deleteAfterDate: '2026-12-16T01:00:00Z' }] });
  assert.equal((await syncAtlasIp(config, expired.deps)).added, true);
  const soon = harness({ entries: [{ ipAddress: ip, deleteAfterDate: '2026-12-17T01:30:00Z' }] });
  assert.equal((await syncAtlasIp(config, soon.deps)).added, false);
  assert.ok(soon.logs.some(line => line.includes('kedaluwarsa')));
});

test('rejects malformed or wildcard addresses before any Atlas operation', async () => {
  for (const detect of ['0.0.0.0', '0.0.0.0/0', '203.0.113.42/32', 'invalid', '::1']) {
    const h = harness({ detect });
    await assert.rejects(syncAtlasIp(config, h.deps), /IPv4 tidak valid/);
    assert.equal(h.calls.length, 0);
    assert.equal(h.probes, 0);
  }
});

test('handles concurrent creation by rechecking the exact IP only', async () => {
  const h = harness({ createError: new Error('conflict'), secondList: [{ ipAddress: ip }] });
  assert.deepEqual(await syncAtlasIp(config, h.deps), { ip, added: false });
  assert.equal(h.calls.length, 3);
});

test('retries transient network failures before startup', async () => {
  const failure = Object.assign(new Error('network'), { name: 'MongoServerSelectionError' });
  const h = harness({ probeErrors: [failure, failure] });
  assert.equal((await syncAtlasIp(config, h.deps)).added, true);
  assert.equal(h.probes, 3);
  assert.equal(h.deps.now(), date + 6000);
});

test('terminates bounded retry if access cannot be established', async () => {
  const failure = Object.assign(new Error('network'), { name: 'MongoServerSelectionError' });
  const h = harness({ probeErrors: Array(50).fill(failure) });
  await assert.rejects(syncAtlasIp(config, h.deps), /belum siap/);
  assert.equal(h.deps.now(), date + 60000);
  assert.equal(h.probes, 21);
});

test('authentication failures do not cause repeated MongoDB probes or leak credential details', async () => {
  const failure = Object.assign(new Error('sensitive-password'), { name: 'MongoServerError', code: 18 });
  const h = harness({ entries: [{ ipAddress: ip }], probeErrors: [failure] });
  await assert.rejects(syncAtlasIp(config, h.deps), error => {
    assert.match(error.message, /kredensial/);
    assert.doesNotMatch(error.message, /sensitive-password/);
    return true;
  });
  assert.equal(h.probes, 1);
});

test('unexpected Atlas list response fails before adding anything', async () => {
  const h = harness();
  let calls = 0;
  h.deps.cli = async () => { calls++; return '{"unexpected":true}'; };
  await assert.rejects(syncAtlasIp(config, h.deps), /Format respons/);
  assert.equal(calls, 1);
  assert.equal(h.probes, 0);
});

test('failed CLI creation does not proceed to MongoDB unless exact entry exists', async () => {
  const h = harness({ createError: new Error('CLI failed'), secondList: [{ ipAddress: '203.0.113.2' }] });
  await assert.rejects(syncAtlasIp(config, h.deps), /CLI failed/);
  assert.equal(h.probes, 0);
});
