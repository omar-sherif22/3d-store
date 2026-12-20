// #/design: every component from design/components.md in its states. Not linked from the store.
import { useState } from 'react';
import { PRODUCTS } from './data/catalog.js';
import { Card } from './parts.jsx';
import { Button, Dial, Field, Segmented, SizeResult } from './ui.jsx';

export default function Design({ say }) {
  const [type, setType] = useState('regular'), [height, setHeight] = useState(165), [tee, hoodie] = PRODUCTS;
  return (
    <main className="container design">
      <h1>Components</h1>
      <section><h2>Button</h2>
        {['primary', 'secondary', 'ghost', 'danger'].map((v) => <div className="actions" key={v}>{['sm', 'md', 'lg'].map((s) => <Button key={s} variant={v} size={s}>{v} {s}</Button>)}<Button variant={v} loading>Loading</Button><Button variant={v} disabled>Disabled</Button></div>)}
      </section>
      <section><h2>Product card</h2><div className="cards"><Card product={tee} sex="female" /><Card product={hoodie} sex="female" selected /><Card product={{ ...tee, soldOut: true }} sex="female" /></div></section>
      <section className="pair"><h2>Form field and controls</h2>
        <Field label="Default" helper="Helper text" /><Field label="With an error" defaultValue="300" error="Enter a height from 145 to 205 cm." /><Field label="Disabled" disabled defaultValue="Not now" />
        <Dial label="Height" unit="cm" limits={[145, 205]} value={height} onChange={setHeight} /><Segmented label="Body type" showLabel value={type} onChange={setType} options={[['slim', 'Slim'], ['regular', 'Regular'], ['muscular', 'Muscular']]} /><Segmented label="Disabled choice" showLabel disabled value="slim" onChange={() => {}} options={[['slim', 'Slim'], ['regular', 'Regular']]} />
      </section>
      <section className="pair"><h2>Size recommendation</h2>
        <SizeResult title="Nothing yet" best={null} /><SizeResult title="Result" best={{ size: 'M', why: 'M is made for 157–167 cm and 53–63 kg.', sure: true }} note="A good fit all over." /><SizeResult title="Not sure" best={{ size: 'XL', why: 'XL is our largest size, it may be tight.', sure: false }} note="Tight at the chest." />
      </section>
      <section><h2>Toast</h2><div className="actions">{['info', 'success', 'error'].map((k) => <Button key={k} variant="secondary" onClick={() => say(k, `This is the ${k} message.`)}>Show {k}</Button>)}</div></section>
    </main>
  );
}
