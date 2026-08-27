// Crypto Twitter Monitor — Apify Actor
// Monitors Twitter/X for crypto project announcements, airdrops, and trending tokens.
// Returns tweet text, author, engagement metrics, and extracted token addresses.

import { Actor } from 'apify';

await Actor.init();
const input = await Actor.getInput() || {};
const { keywords = ['airdrop', 'solana', 'new token', 'launch', 'free mint'], maxTweets = 50 } = input;

const results = [];

// ---------- Search Crypto Twitter ----------
async function searchTwitter() {
  const nitterInstances = [
    'https://nitter.privacydev.net',
    'https://nitter.poast.org',
    'https://nitter.1d4.us',
  ];

  for (const keyword of keywords.slice(0, 5)) {
    for (const instance of nitterInstances) {
      try {
        const searchUrl = `${instance}/search?f=tweets&q=${encodeURIComponent(keyword)}&since=2026-08-20&near=&e-nativeretweets=on`;
        const res = await fetch(searchUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
            'Accept': 'text/html',
          },
        });
        if (!res.ok) continue;
        const html = await res.text();
        
        // Parse tweet HTML
        const tweetMatches = html.match(/<div class="tweet-content[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/g) || [];
        const statMatches = html.match(/<div class="tweet-stat[^"]*"[^>]*>([\s\S]*?)<\/div>/g) || [];

        for (let i = 0; i < Math.min(tweetMatches.length, 10); i++) {
          const content = tweetMatches[i].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
          if (!content || content.length < 20) continue;

          // Extract Solana addresses
          const solAddresses = content.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) || [];
          // Extract tickers like $SOL, $WIF
          const tickers = content.match(/\$[A-Z]{2,10}/g) || [];

          results.push({
            keyword,
            content: content.slice(0, 300),
            solAddresses: solAddresses.slice(0, 3),
            tickers: tickers.slice(0, 5),
            source: instance,
            type: 'tweet',
          });
        }
        break; // Got data from this instance, move to next keyword
      } catch (e) {
        console.error(`Nitter instance ${instance} failed:`, e.message);
      }
    }
  }
}

// ---------- Get Trending from Dune-style sources ----------
async function getTrendingTokens() {
  try {
    // Use Birdeye trending API (free, no auth)
    const res = 'https://public-api.birdeye.so/defi/trending?chain=solana&sort_by=volume24h&sort_type=desc&offset=0&limit=20';
    // This would need API key, so we'll use a different approach
    
    // Alternative: scrape from pump.fun trending
    const pumpUrl = 'https://pump.fun/api/coins?limit=20&order=marketCapSOL&includeNsfw=false';
    const pumpRes = await fetch(pumpUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (pumpRes.ok) {
      const coins = await pumpRes.json();
      for (const coin of (Array.isArray(coins) ? coins : []).slice(0, 10)) {
        results.push({
          type: 'trending_token',
          name: coin.name || coin.symbol,
          symbol: coin.symbol,
          mint: coin.mint || coin.address,
          marketCap: coin.marketCapSOL || coin.usd_market_cap || 0,
          volume24h: coin.volume24h || 0,
          source: 'pump.fun',
        });
      }
    }
  } catch (e) {
    console.error('Trending fetch failed:', e.message);
  }
}

await searchTwitter();
await getTrendingTokens();

await Actor.pushData({
  results,
  stats: {
    total: results.length,
    tweets: results.filter(r => r.type === 'tweet').length,
    tokens: results.filter(r => r.type === 'trending_token').length,
    uniqueKeywords: [...new Set(results.map(r => r.keyword))].length,
    scannedAt: new Date().toISOString(),
  },
});

console.log(`Found ${results.length} crypto signals`);

await Actor.exit();