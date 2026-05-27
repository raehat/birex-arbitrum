'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import { ASSETS, Asset } from '@/lib/assets';

export type PriceMap = Record<string, number>;
export type HistoryMap = Record<string, number[]>;

const PRICE_SERVER = process.env.NEXT_PUBLIC_PRICE_SERVER_URL ?? 'http://localhost:3001';
const HISTORY_LEN = 600;

const streamableAssets = ASSETS.filter(a => a.pythId);
const PYTH_SSE_URL =
  'https://hermes.pyth.network/v2/updates/price/stream?' +
  streamableAssets.map(a => `ids[]=${a.pythId}`).join('&') +
  '&ignore_invalid_price_ids=true';

const pythIdToAssetId: Record<string, string> = {};
for (const a of streamableAssets) {
  pythIdToAssetId[a.pythId!] = a.id;
}

export function usePrices() {
  const [prices, setPrices] = useState<PriceMap>({});
  const [history, setHistory] = useState<HistoryMap>(() =>
    Object.fromEntries(ASSETS.map(a => [a.id, []]))
  );
  const prevPrices = useRef<PriceMap>({});
  const latestPrices = useRef<PriceMap>({});
  const historyRef = useRef<HistoryMap>(Object.fromEntries(ASSETS.map(a => [a.id, []])));

  useEffect(() => {
    let cancelled = false;

    // Seed history once on load; if server is down, start from scratch
    fetch(`${PRICE_SERVER}/prices/4m`)
      .then(r => r.json())
      .then((data: { assets: Record<string, Array<{ price: number; t: number }>> }) => {
        if (cancelled) return;
        const hist: HistoryMap = {};
        const seededPrices: PriceMap = {};
        for (const [id, points] of Object.entries(data.assets)) {
          hist[id] = points.map(p => p.price);
          if (points.length) seededPrices[id] = points[points.length - 1].price;
        }
        historyRef.current = hist;
        latestPrices.current = { ...latestPrices.current, ...seededPrices };
        prevPrices.current = seededPrices;
        setPrices(p => ({ ...seededPrices, ...p }));
        setHistory({ ...hist });
      })
      .catch(() => {});

    // Live prices direct from Pyth — no price-server dependency
    const es = new EventSource(PYTH_SSE_URL);

    es.onmessage = (e) => {
      const payload = JSON.parse(e.data);
      const snapshot: PriceMap = {};

      for (const feed of (payload.parsed ?? [])) {
        const id = pythIdToAssetId[feed.id];
        if (!id) continue;
        snapshot[id] = +(feed.price.price * Math.pow(10, feed.price.expo)).toFixed(8);
      }

      if (!Object.keys(snapshot).length) return;

      prevPrices.current = { ...latestPrices.current };
      latestPrices.current = { ...latestPrices.current, ...snapshot };

      const hist = historyRef.current;
      for (const [id, price] of Object.entries(snapshot)) {
        const arr = hist[id] ?? (hist[id] = []);
        if (arr.length >= HISTORY_LEN) arr.shift();
        arr.push(price);
      }

      setPrices({ ...latestPrices.current });
      setHistory({ ...hist });
    };

    es.onerror = () => {};

    return () => {
      cancelled = true;
      es.close();
    };
  }, []);

  const direction = useCallback((id: string): 'up' | 'down' | 'flat' => {
    const cur = latestPrices.current[id];
    const prv = prevPrices.current[id];
    if (!cur || !prv) return 'flat';
    return cur > prv ? 'up' : cur < prv ? 'down' : 'flat';
  }, [prices]);

  const pctChange = useCallback((asset: Asset): number => {
    const hist = history[asset.id];
    const cur = prices[asset.id];
    if (!hist?.length || !cur) return 0;
    return ((cur - hist[0]) / hist[0]) * 100;
  }, [history, prices]);

  return { prices, history, direction, pctChange };
}
