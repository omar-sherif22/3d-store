import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { KINDS, kindsFor, productsFor } from './data/catalog.js';
import { Card } from './parts.jsx';
import { isTrying } from './store.js';
import { Button, Segmented } from './ui.jsx';

const SORTS = { featured: null, low: (a, b) => a.price - b.price, high: (a, b) => b.price - a.price };
const go = (kind) => { location.hash = `#/shop${kind === 'all' ? '' : `/${kind}`}`; };

export default function Shop({ kind: asked, shop: { sex, outfit } }) {
  const kinds = kindsFor(sex), kind = kinds.some(([id]) => id === asked) ? asked : 'all'; // a section this model has nothing in shows everything
  const [style, setStyle] = useState('any'), [sort, setSort] = useState('featured');
  const all = productsFor(sex), patterned = all.some((p) => p.pattern);
  const list = all.filter((p) => (kind === 'all' || p.kind === kind) && (!patterned || style === 'any' || (style === 'plain') === !p.pattern));
  if (SORTS[sort]) list.sort(SORTS[sort]);
  return (
    <main className="container shop">
      <h1>{kind === 'all' ? 'Shop' : KINDS[kind].name}</h1>
      <div className="filters">
        <Segmented label="Type" value={kind} onChange={go} options={[['all', 'All'], ...kinds.map(([id, k]) => [id, k.name])]} />
        {patterned && <Segmented label="Style" value={style} onChange={setStyle} options={[['any', 'Any style'], ['plain', 'Plain'], ['pattern', 'Patterned']]} />}
        <label className="sort">Sort by<span><select value={sort} onChange={(e) => setSort(e.target.value)}><option value="featured">Featured</option><option value="low">Price, low to high</option><option value="high">Price, high to low</option></select><ChevronDown aria-hidden="true" /></span></label>
      </div>
      <h2 className="visually-hidden">Products</h2>
      <p className="visually-hidden" role="status">{list.length} {list.length === 1 ? 'product' : 'products'}</p>
      {list.length ? <div className="cards" data-few={list.length < 4 || undefined}>{list.map((p) => <Card key={p.id} product={p} sex={sex} selected={isTrying(outfit, sex, p.id)} />)}</div>
        : <div className="nothing"><p>Nothing matches these filters.</p><Button variant="secondary" onClick={() => { go('all'); setStyle('any'); }}>Show everything</Button></div>}
    </main>
  );
}
