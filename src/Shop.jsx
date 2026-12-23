import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { KINDS, PRICES, price, stageFor } from './data/stage.js';
import { picture } from './store.js';
import { Button } from './ui.jsx';

const SORTS = { featured: ['Featured'], low: ['Price, low to high', (a, b) => PRICES[a.id] - PRICES[b.id]], high: ['Price, high to low', (a, b) => PRICES[b.id] - PRICES[a.id]] };

export default function Shop({ kind, shop: { sex, outfit, wear } }) {
  const [sort, setSort] = useState('featured'), at = KINDS.find((k) => k.id === kind);
  const list = stageFor(sex).filter((p) => !at || p.slot === at.slot); if (SORTS[sort][1]) list.sort(SORTS[sort][1]);
  return (
    <main className="container shop">
      <h1>{at?.name ?? 'Shop all'}</h1>
      <div className="filters">
        <nav className="pills" aria-label="Categories">{[{ id: 'all', name: 'All' }, ...KINDS].map((k) => <a key={k.id} href={k.id === 'all' ? '#/shop' : `#/shop/${k.id}`} aria-current={k.id === kind ? 'page' : undefined}>{k.name}</a>)}</nav>
        <label className="sort">Sort by<span><select value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORTS).map(([id, [name]]) => <option key={id} value={id}>{name}</option>)}</select><ChevronDown aria-hidden="true" /></span></label>
      </div>
      <p className="visually-hidden" role="status">{list.length} pieces</p>
      <ul className="cards">{list.map((p) => {
        const worn = outfit[p.slot] === p.id;
        return (
          <li key={p.id} className="card" data-slot={p.slot}>
            <span className="card-image"><img src={picture(p.id, p.slot === 'shoes' ? 'card' : 'front')} alt="" loading="lazy" /><img src={picture(p.id, 'back')} alt="" loading="lazy" /></span>
            <div className="card-name"><h2><a href={`#/product/${p.id}`}>{p.name}</a></h2><span>{price(PRICES[p.id])}</span></div>
            <p>{p.text}</p>
            <Button size="sm" variant="quiet" href="#/stage" onClick={() => wear(p)} aria-label={worn ? `${p.name}: on the stage now` : `Wear the ${p.name} on the stage`}>{worn ? 'On the stage now' : 'Wear it on the stage'}</Button>
          </li>
        );
      })}</ul>
    </main>
  );
}
