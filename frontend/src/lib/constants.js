// Terminal status steps shown while the backend works.
export const STATUS_STEPS = [
  '> ESTABLISHING MARKET DATA LINK...',
  '> RETRIEVING VECTOR CHUNKS...',
  '> ANALYZING INDICATORS [RSI / VOL / S-R]...',
  '> STREAMING RESPONSE...',
];

// Example prompts for the empty state, tuned for crypto research.
export const EXAMPLE_PROMPTS = [
  {
    tag: 'MARKET',
    text: 'What is the current Bitcoin trend and what does the RSI suggest?',
  },
  {
    tag: 'RISK',
    text: 'How volatile is BTC right now, and where are the key support levels?',
  },
  {
    tag: 'RESEARCH',
    text: 'Explain what a bullish divergence means for short-term traders.',
  },
  {
    tag: 'STRATEGY',
    text: 'Summarize the case for and against dollar-cost averaging into BTC.',
  },
];

// Formats an ISO timestamp as HH:MM:SS (UTC) for message metadata.
export const formatUtcTime = (iso) => {
  const d = new Date(iso);
  return d.toISOString().slice(11, 19) + ' UTC';
};
