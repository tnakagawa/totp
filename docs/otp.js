"use strict";

// One-Time Password
class OTP {
  constructor() {
    this.Algorithm = "SHA-1";
    this.Digit = 6;
    this.X = 30;
    this.T0 = 0;
  }

  // https://tools.ietf.org/html/rfc4226
  hotp(secret, count) {
    // 8-byte counter value
    let counter = BigInt(count);
    const data = new Uint8Array(8);
    for (let i = 7; i >= 0; i--) {
      data[i] = Number(counter & 0xffn);
      counter >>= 8n;
    }
    return new Promise((resolve, reject) => {
      // https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/importKey
      window.crypto.subtle
        .importKey(
          "raw", // format
          secret, // keyData
          {
            name: "HMAC",
            hash: { name: this.Algorithm },
          }, // algorithm : HmacImportParams
          false, // extractable
          ["sign"], // keyUsages
        )
        .then((key) => {
          // https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/sign
          window.crypto.subtle
            .sign(
              "HMAC", // algorithm
              key, // key
              data, // data
            )
            .then((sig) => {
              // Step 1: Generate an HMAC-SHA-1 value Let HS = HMAC-SHA-1(K,C)
              const hmac_result = new Uint8Array(sig);
              // Step 2: Generate a 4-byte string (Dynamic Truncation)
              const offset = hmac_result[hmac_result.length - 1] & 0x0f;
              const bin_code =
                ((hmac_result[offset] & 0x7f) << 24) |
                ((hmac_result[offset + 1] & 0xff) << 16) |
                ((hmac_result[offset + 2] & 0xff) << 8) |
                (hmac_result[offset + 3] & 0xff);
              //  Step 3: Compute an HOTP value
              const hotp = (bin_code % 10 ** this.Digit)
                .toString()
                .padStart(this.Digit, "0");
              resolve(hotp);
            })
            .catch((err) => reject(err));
        })
        .catch((err) => reject(err));
    });
  }

  // https://tools.ietf.org/html/rfc6238
  totp(secret, time) {
    const count = Math.floor((time - this.T0) / this.X);
    return this.hotp(secret, count);
  }
}

// https://tools.ietf.org/html/rfc4648
class Base32 {
  static Enc(data) {
    const bs = new Uint8Array(data);
    let base32 = "";
    for (let i = 0; i < bs.length; i += 5) {
      const src = bs.slice(i, i + 5);
      const pos = [0, 0, 0, 0, 0, 0, 0, 0];
      switch (src.length) {
        default:
          pos[7] = src[4] & 0x1f;
          pos[6] = (src[4] >> 5) & 0x07;
        case 4:
          pos[6] |= (src[3] << 3) & 0x18;
          pos[5] = (src[3] >> 2) & 0x1f;
          pos[4] = (src[3] >> 7) & 0x01;
        case 3:
          pos[4] |= (src[2] << 1) & 0x1e;
          pos[3] = (src[2] >> 4) & 0x0f;
        case 2:
          pos[3] |= (src[1] << 4) & 0x10;
          pos[2] = (src[1] >> 1) & 0x1f;
          pos[1] = (src[1] >> 6) & 0x03;
        case 1:
          pos[1] |= (src[0] << 2) & 0x1c;
          pos[0] = (src[0] >> 3) & 0x1f;
      }
      const size = Math.ceil((src.length * 8) / 5);
      for (let j = 0; j < size; j++) {
        base32 += "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".charAt(pos[j]);
      }
      for (let j = 0; j < 8 - size; j++) {
        base32 += "=";
      }
    }
    return base32;
  }
  static Dec(base32) {
    base32 = base32.toUpperCase();
    const ret = base32.match(
      /^([A-Z2-7]{8})*([A-Z2-7]{7}=|[A-Z2-7]{5}===|[A-Z2-7]{4}====|[A-Z2-7]{2}======)?$/,
    );
    if (ret === null) {
      return null;
    }
    const pad = base32.match(/=*$/)[0];
    const size = Math.floor(((base32.length - pad.length) * 5) / 8);
    const bs = new Uint8Array(size);
    const tmp = [];
    for (let i = 0; i < base32.length - pad.length; i++) {
      tmp.push("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(base32.charAt(i)));
    }
    const round = base32.length / 8;
    for (let i = 0; i < round; i++) {
      const src = tmp.slice(i * 8, i * 8 + 8);
      switch (src.length) {
        case 8:
          bs[i * 5 + 4] = tmp[i * 8 + 7] | ((tmp[i * 8 + 6] << 5) & 0xe0);
        case 7:
          bs[i * 5 + 3] =
            ((tmp[i * 8 + 6] >> 3) & 0x03) |
            ((tmp[i * 8 + 5] << 2) & 0x7c) |
            ((tmp[i * 8 + 4] << 7) & 0x80);
        case 5:
          bs[i * 5 + 2] =
            ((tmp[i * 8 + 4] >> 1) & 0x0f) | ((tmp[i * 8 + 3] << 4) & 0xf0);
        case 4:
          bs[i * 5 + 1] =
            ((tmp[i * 8 + 3] >> 4) & 0x01) |
            ((tmp[i * 8 + 2] << 1) & 0x3e) |
            ((tmp[i * 8 + 1] << 6) & 0xc0);
        case 2:
          bs[i * 5] =
            ((tmp[i * 8 + 1] >> 2) & 0x07) | ((tmp[i * 8] << 3) & 0xf8);
      }
    }
    return bs;
  }
}
