import { describe, expect, it } from 'vitest';
import { isLocalServer, sceneListUrl, serverLabel, whyUnreachable } from './server-address';

describe('isLocalServer', () => {
  it('is true for this machine, by any of its names', () => {
    expect(isLocalServer('ws://localhost:9090/replay')).toBe(true);
    expect(isLocalServer('ws://127.0.0.1:9090/replay')).toBe(true);
    expect(isLocalServer('ws://[::1]:9090/replay')).toBe(true);
    expect(isLocalServer('ws://LOCALHOST:9090/replay')).toBe(true);
    expect(isLocalServer('ws://replay.localhost/replay')).toBe(true);
  });

  it('is false for a server somewhere else', () => {
    expect(isLocalServer('wss://replay.example.dev/replay')).toBe(false);
    expect(isLocalServer('ws://192.168.0.7:9090/replay')).toBe(false);
    // A name that merely starts with "localhost" is another machine.
    expect(isLocalServer('wss://localhost.example.dev/replay')).toBe(false);
  });

  it('treats an address that is not a URL as local (the wording that is true for a typo)', () => {
    expect(isLocalServer('')).toBe(true);
    expect(isLocalServer('not a url')).toBe(true);
  });
});

describe('sceneListUrl', () => {
  it('keeps the host and swaps scheme and path', () => {
    expect(sceneListUrl('ws://localhost:9090/replay')).toBe('http://localhost:9090/api/scenes');
    expect(sceneListUrl('wss://replay.example.dev/replay')).toBe('https://replay.example.dev/api/scenes');
    expect(sceneListUrl('wss://replay.example.dev/replay/')).toBe('https://replay.example.dev/api/scenes');
  });
});

describe('serverLabel', () => {
  it('is the host and port only', () => {
    expect(serverLabel('ws://localhost:9090/replay')).toBe('localhost:9090');
    expect(serverLabel('wss://replay.example.dev/replay')).toBe('replay.example.dev');
  });
});

describe('whyUnreachable', () => {
  it('a server on this machine is simply not running, whatever HTTP says', () => {
    expect(whyUnreachable('ws://localhost:9090/replay', null)).toBe('local');
    expect(whyUnreachable('ws://localhost:9090/replay', true)).toBe('local');
  });

  it('a public server that answers HTTP but takes no connection is full', () => {
    expect(whyUnreachable('wss://replay.example.dev/replay', true)).toBe('refused');
  });

  it('a public server that does not answer, or has not been asked yet, is away', () => {
    expect(whyUnreachable('wss://replay.example.dev/replay', false)).toBe('no-answer');
    expect(whyUnreachable('wss://replay.example.dev/replay', null)).toBe('no-answer');
  });
});
