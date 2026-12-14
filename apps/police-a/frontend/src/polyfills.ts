import { Buffer } from 'buffer';

const win = window as unknown as {
  Buffer?: typeof Buffer;
  global?: typeof globalThis;
};

win.Buffer = Buffer;
win.global = globalThis;
