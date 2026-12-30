import { describe, expect, it } from 'vitest';
import {
  addMissing, addOption, addValues, missingRows, moveOption, moveValue, problem, readProduct, removeOption, removeValue, rowTitle,
  writeProduct, type ProductForm,
} from '../lib/admin/product-form';
import { perUnit } from '../lib/unit-price';

const start = (): ProductForm => {
  const form = readProduct(null);
  return { ...form, title: 'Shirt', rows: [{ ...form.rows[0], price: '499.50', sku: 'ONE', cost: '200', stock: { '': '5' } }] };
};
const titles = (form: ProductForm) => form.rows.map((r) => rowTitle(form, r));
const apply = (form: ProductForm, ...steps: ((f: ProductForm) => Partial<ProductForm>)[]) => steps.reduce((f, step) => ({ ...f, ...step(f) }), form);
const sized = () => apply(start(), (f) => addOption(f, 'Size'), (f) => addValues(f, 0, ['S', 'M']), (f) => addOption(f, 'Colour'), (f) => addValues(f, 1, ['Red', 'Blue']));

describe('the product editor', () => {
  it('turns one product into variants, which keep its price and not its SKU or stock', () => {
    const form = sized();
    expect(titles(form)).toEqual(['S / Red', 'S / Blue', 'M / Red', 'M / Blue']);
    expect(form.rows.map((r) => [r.price, r.cost, r.sku, r.stock['']])).toEqual([
      ['499.50', '200', 'ONE', '5'], ['499.50', '200', '', undefined], ['499.50', '200', '', undefined], ['499.50', '200', '', undefined],
    ]);
    expect(problem(form)).toBeNull();
    expect(writeProduct(form)).toMatchObject({
      option_names: ['Size', 'Colour'],
      variants: [{ sku: 'ONE', option_values: ['S', 'Red'], price_cents: 49950, stock: [{ location_id: null, change: 5 }] }, { option_values: ['S', 'Blue'] }, {}, {}],
    });
  });

  it('reorders, removes and brings back', () => {
    const form = sized();
    expect(titles(apply(form, (f) => moveOption(f, 0, 1)))).toEqual(['Red / S', 'Red / M', 'Blue / S', 'Blue / M']);
    expect(titles(apply(form, (f) => moveValue(f, 0, 0, 1)))).toEqual(['M / Red', 'M / Blue', 'S / Red', 'S / Blue']);
    const [small] = form.options[0].values;
    expect(titles(apply(form, (f) => removeValue(f, 0, small.id)))).toEqual(['M / Red', 'M / Blue']);
    const fewer = { ...form, rows: form.rows.slice(1) };
    expect(missingRows(fewer)).toHaveLength(1);
    // A new size only comes in the colours that are still there.
    expect(titles(apply(fewer, (f) => addMissing(f)))).toEqual(titles(form));
    const plain = apply(form, (f) => removeOption(f, 1), (f) => removeOption(f, 0));
    expect(titles(plain)).toEqual(['Default']);
    expect(plain.rows[0].sku).toBe('ONE');
  });

  it('says what is wrong before saving', () => {
    const form = sized();
    expect(problem({ ...form, title: ' ' })).toContain('title');
    expect(problem(apply(form, (f) => addOption(f)))).toContain('at least one value');
    expect(problem({ ...form, rows: form.rows.map((r) => ({ ...r, price: '' })) })).toBe('Set the price of S / Red.');
    expect(problem({ ...form, rows: form.rows.map((r) => ({ ...r, sku: 'X' })) })).toContain('same SKU');
  });

  it('reads products from before there were options for everything', () => {
    const variant = { compare_at_cents: null, cost_cents: null, barcode: null, unit_price: null, image_url: null, option_values: [], weight_g: 0, sell_when_empty: true, tracked: false, available: 0, unavailable: 0 };
    const product = {
      id: 'p', title: 'Card', description: 'One\nTwo & three', description_html: null, status: 'active', publish_at: null, kind: 'gift_card', vendor: null, product_type: null,
      country_of_origin: null, details: [], option_names: [], slug: 'card', images: [], image_url: null, tags: [], categories: [], hsn_code: null, gst_rate_percent: null, seo_title: null,
      seo_description: null, created_at: '', variants: [{ ...variant, id: 'a', sku: 'A', title: '₹500', price_cents: 50000 }, { ...variant, id: 'b', sku: 'B', title: '₹1000', price_cents: 100000 }],
    } as any;
    const form = readProduct(product);
    expect(form.html).toBe('<p>One<br>Two &amp; three</p>');
    expect(writeProduct(form)).toMatchObject({ option_names: ['Amount'], variants: [{ id: 'a', option_values: ['₹500'] }, { id: 'b', option_values: ['₹1000'] }] });
  });

  it('works out the price of a unit', () => {
    expect(perUnit(25000, { amount: 250, unit: 'g', per: 1, per_unit: 'kg' })).toBe(100000);
    expect(perUnit(25000, { amount: 250, unit: 'g', per: 1, per_unit: 'l' })).toBeNull();
  });
});
