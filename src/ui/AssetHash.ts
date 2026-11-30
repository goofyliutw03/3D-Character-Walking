// FIPS 180-4, sections 5–6. Used for package integrity on local HTTP origins.
const constants = new Uint32Array(
  ('428a2f98 71374491 b5c0fbcf e9b5dba5 3956c25b 59f111f1 923f82a4 ab1c5ed5 ' +
   'd807aa98 12835b01 243185be 550c7dc3 72be5d74 80deb1fe 9bdc06a7 c19bf174 ' +
   'e49b69c1 efbe4786 0fc19dc6 240ca1cc 2de92c6f 4a7484aa 5cb0a9dc 76f988da ' +
   '983e5152 a831c66d b00327c8 bf597fc7 c6e00bf3 d5a79147 06ca6351 14292967 ' +
   '27b70a85 2e1b2138 4d2c6dfc 53380d13 650a7354 766a0abb 81c2c92e 92722c85 ' +
   'a2bfe8a1 a81a664b c24b8b70 c76c51a3 d192e819 d6990624 f40e3585 106aa070 ' +
   '19a4c116 1e376c08 2748774c 34b0bcb5 391c0cb3 4ed8aa4a 5b9cca4f 682e6ff3 ' +
   '748f82ee 78a5636f 84c87814 8cc70208 90befffa a4506ceb bef9a3f7 c67178f2')
    .split(' ').map(value => Number.parseInt(value, 16)),
);
const rotate = (value: number, shift: number) => (value >>> shift) | (value << (32 - shift));
const bigSigma0 = (value: number) => rotate(value, 2) ^ rotate(value, 13) ^ rotate(value, 22);
const bigSigma1 = (value: number) => rotate(value, 6) ^ rotate(value, 11) ^ rotate(value, 25);
const smallSigma0 = (value: number) => rotate(value, 7) ^ rotate(value, 18) ^ (value >>> 3);
const smallSigma1 = (value: number) => rotate(value, 17) ^ rotate(value, 19) ^ (value >>> 10);

export async function sha256Fallback(bytes: Uint8Array): Promise<string> {
  const state = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const words = new Uint32Array(64);
  function compress(block: DataView, offset: number): void {
    for (let i = 0; i < 16; i++) words[i] = block.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i++) {
      words[i] = smallSigma1(words[i - 2]) + words[i - 7] + smallSigma0(words[i - 15]) + words[i - 16];
    }
    let [a, b, c, d, e, f, g, h] = state;
    for (let i = 0; i < 64; i++) {
      const choose = (e & f) ^ (~e & g);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const first = (h + bigSigma1(e) + choose + constants[i] + words[i]) >>> 0;
      const second = (bigSigma0(a) + majority) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + first) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (first + second) >>> 0;
    }
    state[0] += a;
    state[1] += b;
    state[2] += c;
    state[3] += d;
    state[4] += e;
    state[5] += f;
    state[6] += g;
    state[7] += h;
  }

  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = Math.floor(bytes.length / 64) * 64;
  for (let offset = 0; offset < end; offset += 64) {
    if (offset > 0 && offset % (1024 * 1024) === 0) await new Promise(resolve => setTimeout(resolve, 0));
    compress(data, offset);
  }
  const remainder = bytes.subarray(end);
  const tail = new Uint8Array(remainder.length < 56 ? 64 : 128);
  tail.set(remainder);
  tail[remainder.length] = 0x80;
  const lastBlocks = new DataView(tail.buffer);
  lastBlocks.setBigUint64(tail.length - 8, BigInt(bytes.length) * 8n);
  for (let offset = 0; offset < tail.length; offset += 64) compress(lastBlocks, offset);
  return Array.from(state, (word) => word.toString(16).padStart(8, '0')).join('');
}
