
import { Injectable } from '@angular/core';
import * as CryptoJS from 'crypto-js';

@Injectable({
  providedIn: 'root',
})
export class CryptooService {
  // 1. Must match C# configuration exactly
  private readonly ROTATION_INTERVAL_SECONDS = 20;
  private readonly STATIC_CORRELATION_ID = '1zmafdrlmbaqze5b7f9a2c4e609iuhgb';
  private readonly STATIC_TOKEN_PADDING = 'oiuy65rc4b3a210sft34aft10a493827202122232425262728292alkmn654fg0';
  
  /**
   * Generates headers required by HmacValidationMiddleware (.NET)
   */
  generateSecurityHeaders(payload: any): { [key: string]: string } {
    const timestampMs = Date.now();
    const clientUnixSeconds = Math.floor(timestampMs / 1000);
    const currentIntervalStep = Math.floor(clientUnixSeconds / this.ROTATION_INTERVAL_SECONDS);

    // Normalize request body (handling null/undefined safely)
    let requestBodyText = '';
    if (payload !== null && payload !== undefined) {
      if (typeof payload === 'string') {
        requestBodyText = payload.trim();
      } else {
        requestBodyText = JSON.stringify(payload).trim();
      }
    }

    // Structure unique message: "{timestampMs}.{body}"
    const messageToSign = `${timestampMs}.${requestBodyText}`;

    // Derive dynamic key & Compute HMAC-SHA256 signature
    const derivedKey = this.deriveTimeBasedKey(this.STATIC_TOKEN_PADDING, currentIntervalStep);
    const computedSignature = CryptoJS.HmacSHA256(messageToSign, derivedKey).toString(CryptoJS.enc.Hex);

    return {
      'X-FP-Timestamp': timestampMs.toString(),
      'X-FP-Signature': computedSignature,
      'X-Correlation-Id': this.STATIC_CORRELATION_ID
    };
  }

  /**
   * Replicates .NET's BitConverter & byte-reversing logic to derive a dynamic key
   */
  private deriveTimeBasedKey(baseSecretUtf8: string, timeStep: number): CryptoJS.lib.WordArray {
    // Generate a Big-Endian 64-bit integer byte representation of timeStep (8 bytes)
    const stepBytes = new Uint8Array(8);
    const view = new DataView(stepBytes.buffer);
    
    // Set lower 32-bits (safe for JS numeric limit) in Big-Endian representation
    view.setUint32(4, timeStep, false); 

    const stepWordArray = CryptoJS.lib.WordArray.create(stepBytes as any);
    const baseSecretWordArray = CryptoJS.enc.Utf8.parse(baseSecretUtf8);

    // Compute derived key: HMAC-SHA256(baseSecret, timeStepBytes)
    return CryptoJS.HmacSHA256(stepWordArray, baseSecretWordArray);
  }
}