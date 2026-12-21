import { readFileSync } from 'node:fs';

const dataset = JSON.parse(readFileSync(new URL('./research-simulation.json', import.meta.url), 'utf8'));
export function simulationCatalog() {
  const {version, from, to, days, source, products} = dataset;
  return {version, from, to, days, source,
    products: products.map(({quantity, ...p}) => p)};
}
export function simulationInput(sku, horizon) {
  if(typeof sku !== 'string' || ![7,14,30].includes(horizon)) return null;
  const p = dataset.products.find(x => x.sku === sku);
  if(!p) return null;
  const start = Date.parse(dataset.from + 'T00:00:00Z');
  const rows = p.quantity.map((quantity, i) => ({
    date: new Date(start + i * 86400000).toISOString().slice(0,10), quantity
  }));
  return {productName:p.name, rows, horizon};
}
