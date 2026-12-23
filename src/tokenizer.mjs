import { encode } from 'gpt-tokenizer';

/**
 * Exact BPE token counting using cl100k_base (gpt-tokenizer).
 * Used to measure real prompt token savings (Full Context Stuffing vs Meko Engineered Context).
 */
export function countTokens(input) {
  if (input == null) return 0;
  const text = typeof input === 'string' ? input : JSON.stringify(input);
  if (!text) return 0;
  return encode(text).length;
}

export function estimateCostUsd(tokens, ratePerMillionUsd = 3.0) {
  return Number(((tokens / 1_000_000) * ratePerMillionUsd).toFixed(6));
}

export function computeSavings(baselineTokens, engineeredTokens) {
  const saved = Math.max(0, baselineTokens - engineeredTokens);
  const pct = baselineTokens > 0 ? Number(((saved / baselineTokens) * 100).toFixed(2)) : 0;
  return {
    baseline_tokens: baselineTokens,
    engineered_tokens: engineeredTokens,
    tokens_saved: saved,
    savings_pct: pct,
    compression_ratio: engineeredTokens > 0 ? Number((baselineTokens / engineeredTokens).toFixed(2)) : 0,
    baseline_cost_usd_at_3_per_1m: estimateCostUsd(baselineTokens, 3.0),
    engineered_cost_usd_at_3_per_1m: estimateCostUsd(engineeredTokens, 3.0),
  };
}
