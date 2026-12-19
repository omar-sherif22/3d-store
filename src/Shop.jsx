import { useState } from 'react';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { KINDS, productsFor } from './data/catalog.js';
import { Card } from './parts.jsx';

const SORTS = { featured: null, low: (a, b) => a.price - b.price, high: (a, b) => b.price - a.price };

export default function Shop({ sex }) {
  const [kind, setKind] = useState('all'), [style, setStyle] = useState('any'), [sort, setSort] = useState('featured');
  const all = productsFor(sex), patterned = all.some((p) => p.pattern);
  const list = all.filter((p) => (kind === 'all' || p.kind === kind) && (!patterned || style === 'any' || (style === 'plain') === !p.pattern));
  if (SORTS[sort]) list.sort(SORTS[sort]);
  return (
    <main className="container shop">
      <h1>Shop</h1>
      <div className="filters">
        <SegmentedControl label="Type" value={kind} onChange={setKind} size="lg">
          <SegmentedControlItem value="all" label="All" />{Object.entries(KINDS).map(([id, k]) => <SegmentedControlItem key={id} value={id} label={k.name} />)}
        </SegmentedControl>
        {patterned && <SegmentedControl label="Style" value={style} onChange={setStyle} size="lg">
          <SegmentedControlItem value="any" label="Any style" /><SegmentedControlItem value="plain" label="Plain" /><SegmentedControlItem value="pattern" label="Patterned" />
        </SegmentedControl>}
        <label className="sort">Sort by<select value={sort} onChange={(e) => setSort(e.target.value)}><option value="featured">Featured</option><option value="low">Price, low to high</option><option value="high">Price, high to low</option></select></label>
      </div>
      <p className="visually-hidden" role="status">{list.length} products</p>
      <div className="cards" data-few={all.length < 4 || undefined}>{list.map((p) => <Card key={p.id} product={p} sex={sex} />)}</div>
    </main>
  );
}
