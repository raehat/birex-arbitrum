const express = require('express');

const ASSETS = [
  { id: 'btc',    pythId: 'e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43' },
  { id: 'eth',    pythId: 'ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace' },
  { id: 'sol',    pythId: 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d' },
  { id: 'bnb',    pythId: '2f95862b045670cd22bee3114c39763a4a08beeb663b145d283c31d7d1101c4f' },
  { id: 'avax',   pythId: '93da3352f9f1d105fdfe4971cfa80e9dd777bfc5d0f683ebb6e1294b92137bb7' },
  { id: 'eurusd', pythId: 'a995d00bb36a63cef7fd2c287dc105fc8f3d93779f062f09551b0af3e81ec30b' },
  { id: 'gbpusd', pythId: '84c2dde9633d93d1bcad84e7dc41c9d56578b7ec52fabedc1f335d673df0a7c1' },
  { id: 'usdjpy', pythId: 'ef2c98c804ba503c6a707e38be4dfbb16683775f195b091252bf24693042fd52' },
  { id: 'audusd', pythId: '67a6f93030420c1c9e3fe37c1ab6b77966af82f995944a9fefce357a22854a80' },
  { id: 'usdchf', pythId: '0b1e3297e69f162877b577b0d6a47a0d63b2392bc8499e6540da4187a63e28f8' },
  { id: 'gold',   pythId: '765d2ba906dbc32ca17cc11f5310a89e9ee1f6420508c63861f2f8ba4ee34bb2' },
  { id: 'silver', pythId: 'f2fb02c32b055c805e7238d628e5e9dadef274376114eb1f012337cabe93871e' },
];

const MAX_AGE_MS = 4 * 60 * 1000;

const history = {};
const pythIdMap = {};
for (const asset of ASSETS) {
  history[asset.id] = [];
  pythIdMap[asset.pythId] = asset.id;
}


const SSE_URL = 'https://hermes.pyth.network/v2/updates/price/stream?' +
  ASSETS.map(a => `ids[]=${a.pythId}`).join('&');

async function connectSSE() {
  try {
    const res = await fetch(SSE_URL, { headers: { Accept: 'text/event-stream' } });
    console.log(`Pyth SSE connected (status ${res.status})`);

    if (!res.ok) {
      console.error('Pyth SSE error:', (await res.text()).slice(0, 200));
      setTimeout(connectSSE, 2000);
      return;
    }

    let buf = '';
    for await (const chunk of res.body) {
      buf += Buffer.from(chunk).toString();
      const events = buf.split('\n\n');
      buf = events.pop();

      for (const event of events) {
        const dataLine = event.split('\n').find(l => l.startsWith('data:'));
        if (!dataLine) continue;
        try {
          const payload = JSON.parse(dataLine.slice(5).trim());
          const now = Date.now();
          const cutoff = now - MAX_AGE_MS;
          const snapshot = {};

          for (const feed of (payload.parsed || [])) {
            const id = pythIdMap[feed.id];
            if (!id) continue;
            const price = +( feed.price.price * Math.pow(10, feed.price.expo) ).toFixed(8);
            history[id].push({ price, t: now });
            while (history[id].length && history[id][0].t < cutoff) history[id].shift();
            snapshot[id] = price;
          }

        } catch (_) {}
      }
    }

    console.log('Pyth SSE stream ended, reconnecting...');
  } catch (e) {
    console.error('Pyth SSE error:', e.message);
  }
  setTimeout(connectSSE, 1000);
}

connectSSE();

const app = express();

app.use((_, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  next();
});


function windowResponse(seconds) {
  const now = Date.now();
  const cutoff = now - seconds * 1000;
  const assets = {};
  for (const id of Object.keys(history)) {
    assets[id] = history[id].filter(p => p.t >= cutoff);
  }
  return { timestamp: now, window: seconds, assets };
}

app.get('/prices/30s', (_, res) => res.json(windowResponse(30)));
app.get('/prices/1m',  (_, res) => res.json(windowResponse(60)));
app.get('/prices/2m',  (_, res) => res.json(windowResponse(120)));
app.get('/prices/4m',  (_, res) => res.json(windowResponse(240)));

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Price server on :${PORT}`));
