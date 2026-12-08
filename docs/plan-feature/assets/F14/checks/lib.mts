// F14 — shared helpers for the server checks (a_edge.mts and later ones).
// Node 22: run .mts directly (types are stripped), built-in WebSocket client.
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import {
  ClientMessageSchema,
  ServerMessageSchema,
  type ClientMessage,
  type ServerMessage,
} from '../../../../../apps/ai_detection_viewer_client/src/lib/replay/gen/replay/v1/replay_pb.ts';

export type { ClientMessage, ServerMessage };
export type Command = ClientMessage['command'];
export type Got = { at: number; m: ServerMessage };

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}
export function quantile(values: number[], q: number): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))];
}
export const timeOf = (m: ServerMessage): number => Number((m.payload.value as any)?.timeUs ?? 0);
export const isCase = (c: string) => (g: Got) => g.m.payload.case === c;
export const value = (g: Got | ServerMessage): any => ('m' in g ? g.m : g).payload.value;

export function makeChecker() {
  let pass = 0;
  let fail = 0;
  return {
    check(name: string, ok: boolean, detail = ''): void {
      if (ok) pass += 1;
      else fail += 1;
      console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
    },
    summary(): number {
      console.log(`\n${pass} passed, ${fail} failed`);
      return fail;
    },
  };
}

export function encode(command: Command): Uint8Array {
  return toBinary(ClientMessageSchema, create(ClientMessageSchema, { command }));
}

/** A WebSocket client that keeps every message with its arrival time. */
export class Client {
  got: Got[] = [];
  closed: { code: number; reason: string } | null = null;
  ws: WebSocket;
  private waiters: { pred: (g: Got) => boolean; from: number; resolve: (g: Got) => void }[] = [];
  private closeWaiters: (() => void)[] = [];

  private constructor(ws: WebSocket) {
    this.ws = ws;
  }

  static open(host: string): Promise<Client> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://${host}/replay`);
      ws.binaryType = 'arraybuffer';
      const client = new Client(ws);
      ws.onopen = () => resolve(client);
      ws.onerror = () => reject(new Error(`cannot connect to ws://${host}/replay — is the replay server running?`));
      ws.onclose = (event) => {
        client.closed = { code: event.code, reason: event.reason };
        client.closeWaiters.forEach((w) => w());
      };
      ws.onmessage = (event) => {
        if (typeof event.data === 'string') return;
        client.push(fromBinary(ServerMessageSchema, new Uint8Array(event.data as ArrayBuffer)));
      };
    });
  }

  private push(m: ServerMessage): void {
    const g = { at: performance.now(), m };
    this.got.push(g);
    this.waiters = this.waiters.filter((w) => {
      if (this.got.length - 1 >= w.from && w.pred(g)) {
        w.resolve(g);
        return false;
      }
      return true;
    });
  }

  send(command: Command): void {
    this.ws.send(encode(command));
  }

  /** The first message matching `pred` among those received from index `from` on (default: from now). */
  waitFor(pred: (g: Got) => boolean, timeoutMs = 60_000, from = this.got.length): Promise<Got> {
    for (let i = from; i < this.got.length; i += 1) if (pred(this.got[i])) return Promise.resolve(this.got[i]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out waiting for a message')), timeoutMs);
      this.waiters.push({ pred, from, resolve: (g) => { clearTimeout(timer); resolve(g); } });
    });
  }

  /** Resolves true when the connection closes within the timeout. */
  waitClosed(timeoutMs: number): Promise<boolean> {
    if (this.closed) return Promise.resolve(true);
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), timeoutMs);
      this.closeWaiters.push(() => { clearTimeout(timer); resolve(true); });
    });
  }

  close(): void {
    this.ws.close();
  }
}

/**
 * A minimal WebSocket client on a raw TCP socket (RFC 6455: handshake, masked client frames,
 * unmasked server frames, continuation frames), so that reading can really be stopped
 * (`socket.pause()`) and the connection can be cut without a closing handshake (`socket.destroy()`).
 */
export class RawClient {
  messages: ServerMessage[] = [];
  socket: net.Socket;
  ended = false;
  closeCode: number | null = null;
  private buffer = Buffer.alloc(0);
  private fragments: Buffer[] = [];
  private waiters: { pred: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }[] = [];

  private constructor(socket: net.Socket) {
    this.socket = socket;
  }

  static open(hostPort: string): Promise<RawClient> {
    return new Promise((resolve, reject) => {
      const [host, port] = hostPort.split(':');
      const socket = net.connect(Number(port), host);
      const client = new RawClient(socket);
      let handshake = Buffer.alloc(0);
      let upgraded = false;
      socket.on('error', (e) => { client.ended = true; reject(e); });
      socket.on('close', () => { client.ended = true; });
      socket.on('connect', () => {
        socket.write(
          `GET /replay HTTP/1.1\r\nHost: ${hostPort}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
            `Sec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
        );
      });
      socket.on('data', (chunk: Buffer) => {
        if (!upgraded) {
          handshake = Buffer.concat([handshake, chunk]);
          const endOfHead = handshake.indexOf('\r\n\r\n');
          if (endOfHead < 0) return;
          if (!handshake.subarray(0, 12).toString().includes('101')) {
            reject(new Error(`handshake refused: ${handshake.subarray(0, 40).toString()}`));
            return;
          }
          upgraded = true;
          client.feed(handshake.subarray(endOfHead + 4));
          resolve(client);
          return;
        }
        client.feed(chunk);
      });
    });
  }

  private feed(chunk: Buffer): void {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    while (true) {
      if (this.buffer.length < 2) return;
      const fin = (this.buffer[0] & 0x80) !== 0;
      const opcode = this.buffer[0] & 0x0f;
      let length = this.buffer[1] & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (this.buffer.length < 4) return;
        length = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (this.buffer.length < 10) return;
        length = Number(this.buffer.readBigUInt64BE(2));
        offset = 10;
      }
      if (this.buffer.length < offset + length) return;
      const payload = this.buffer.subarray(offset, offset + length);
      this.buffer = this.buffer.subarray(offset + length);
      if (opcode === 0x8) {
        this.closeCode = payload.length >= 2 ? payload.readUInt16BE(0) : 1005;
        return;
      }
      if (opcode === 0x9 || opcode === 0xa) continue; // ping / pong
      this.fragments.push(payload);
      if (fin) {
        const whole = this.fragments.length === 1 ? this.fragments[0] : Buffer.concat(this.fragments);
        this.fragments = [];
        const m = fromBinary(ServerMessageSchema, new Uint8Array(whole));
        this.messages.push(m);
        this.waiters = this.waiters.filter((w) => {
          if (w.pred(m)) {
            w.resolve(m);
            return false;
          }
          return true;
        });
      }
    }
  }

  /** Sends one masked frame. `opcode` 0x2 = binary (default), 0x1 = text. */
  sendFrame(payload: Buffer, opcode = 0x2): void {
    const mask = randomBytes(4);
    let header: Buffer;
    if (payload.length <= 125) {
      header = Buffer.from([0x80 | opcode, 0x80 | payload.length]);
    } else if (payload.length <= 0xffff) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 126;
      header.writeUInt16BE(payload.length, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 127;
      header.writeBigUInt64BE(BigInt(payload.length), 2);
    }
    const masked = Buffer.alloc(payload.length);
    for (let i = 0; i < payload.length; i += 1) masked[i] = payload[i] ^ mask[i % 4];
    this.socket.write(Buffer.concat([header, mask, masked]));
  }

  send(command: Command): void {
    this.sendFrame(Buffer.from(encode(command)));
  }

  waitFor(pred: (m: ServerMessage) => boolean, timeoutMs = 10_000): Promise<ServerMessage> {
    const found = this.messages.find(pred);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out')), timeoutMs);
      this.waiters.push({ pred, resolve: (m) => { clearTimeout(timer); resolve(m); } });
    });
  }

  async waitEnded(timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (!this.ended && this.closeCode === null && Date.now() < deadline) await sleep(50);
    return this.ended || this.closeCode !== null;
  }

  close(): void {
    this.socket.destroy();
  }
}
