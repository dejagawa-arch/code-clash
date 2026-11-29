import { DeckConfig, SYNTAX_CATALOG } from './types';

const CODE_PREFIX_V3 = 'CC3-';
const CODE_PREFIX_V2 = 'CC2-';
const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += B64_ALPHABET[(triple >> 18) & 0x3f];
    out += B64_ALPHABET[(triple >> 12) & 0x3f];
    out += B64_ALPHABET[(triple >> 6) & 0x3f];
    out += B64_ALPHABET[triple & 0x3f];
  }
  return out;
}

function base64UrlToBytes(str: string): Uint8Array | null {
  if (str.length % 4 !== 0) return null;
  const out = new Uint8Array((str.length / 4) * 3);
  let outIdx = 0;

  for (let i = 0; i < str.length; i += 4) {
    const c0 = B64_ALPHABET.indexOf(str[i]);
    const c1 = B64_ALPHABET.indexOf(str[i + 1]);
    const c2 = B64_ALPHABET.indexOf(str[i + 2]);
    const c3 = B64_ALPHABET.indexOf(str[i + 3]);
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return null;

    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    out[outIdx++] = (triple >> 16) & 0xff;
    out[outIdx++] = (triple >> 8) & 0xff;
    out[outIdx++] = triple & 0xff;
  }
  return out;
}

function computeChecksum(payload: Uint8Array): number {
  let hash = 0x5a;
  for (let i = 0; i < payload.length; i++) {
    hash = ((hash * 33) ^ payload[i]) & 0xff;
  }
  return hash;
}

/**
 * デッキ構成（最大40構文まで対応：20バイト＋1バイトChecksum＝21バイト＝28文字）をデッキコードに変換する
 */
export function encodeDeckCode(deck: DeckConfig): string {
  const bytes = new Uint8Array(21);

  for (let i = 0; i < SYNTAX_CATALOG.length; i++) {
    const kind = SYNTAX_CATALOG[i].kind;
    const val = Math.max(0, Math.min(15, Math.floor(deck[kind] ?? 0)));
    const byteIndex = Math.floor(i / 2);
    if (i % 2 === 0) {
      bytes[byteIndex] |= (val & 0x0f) << 4;
    } else {
      bytes[byteIndex] |= val & 0x0f;
    }
  }

  bytes[20] = computeChecksum(bytes.subarray(0, 20));
  return `${CODE_PREFIX_V3}${bytesToBase64Url(bytes)}`;
}

/**
 * デッキコード文字列（CC3- 28文字 / 旧CC3- 24文字 / 旧CC2- 20文字）を検証して DeckConfig に復元する
 */
export function decodeDeckCode(
  rawCode: string
): { ok: true; deck: DeckConfig } | { ok: false; error: string } {
  const trimmed = rawCode.trim();
  if (!trimmed) {
    return { ok: false, error: 'デッキコードを入力してください。' };
  }

  let body = trimmed;
  if (trimmed.toUpperCase().startsWith(CODE_PREFIX_V3)) {
    body = trimmed.slice(CODE_PREFIX_V3.length);
  } else if (trimmed.toUpperCase().startsWith(CODE_PREFIX_V2)) {
    body = trimmed.slice(CODE_PREFIX_V2.length);
  }

  if (body.length !== 28 && body.length !== 24 && body.length !== 20) {
    return { ok: false, error: 'デッキコードの長さが正しくありません。' };
  }

  const bytes = base64UrlToBytes(body);
  const expectedByteLen = body.length === 28 ? 21 : body.length === 24 ? 18 : 15;
  if (!bytes || bytes.length !== expectedByteLen) {
    return { ok: false, error: 'デッキコードに無効な文字が含まれています。' };
  }

  const payloadLen = expectedByteLen - 1;
  const expectedChecksum = computeChecksum(bytes.subarray(0, payloadLen));
  if (bytes[payloadLen] !== expectedChecksum) {
    return { ok: false, error: 'デッキコードが破損しているか誤りがあります。' };
  }

  const maxItems = Math.min(SYNTAX_CATALOG.length, payloadLen * 2);
  const deck: DeckConfig = {};
  for (let i = 0; i < maxItems; i++) {
    const meta = SYNTAX_CATALOG[i];
    const byteIndex = Math.floor(i / 2);
    const nibble =
      i % 2 === 0 ? (bytes[byteIndex] >> 4) & 0x0f : bytes[byteIndex] & 0x0f;
    const clamped = Math.min(meta.maxInDeck, nibble);
    if (clamped > 0) {
      deck[meta.kind] = clamped;
    }
  }

  return { ok: true, deck };
}
