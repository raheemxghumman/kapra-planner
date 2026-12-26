import { act, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Provider } from 'react-redux';
import { useCart } from '../hooks/useCart';
import { createAppStore } from './index';
import { MAX_PER_LINE, type CartItem } from './cartSlice';

const kurta: Omit<CartItem, 'quantity'> = {
  variantId: 'v1',
  productId: 'p1',
  brandId: 'b1',
  brandName: 'Limelight',
  brandSlug: 'limelight',
  title: 'Lawn kurta',
  size: 'M',
  image: null,
  price: 3000,
};
const shoes = { ...kurta, variantId: 'v2', productId: 'p2', brandId: 'b2', brandName: 'Outfitters', price: 2500 };

function setup() {
  const store = createAppStore();
  const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
  return { store, wrapper, cart: renderHook(() => useCart(), { wrapper }).result };
}

describe('cart (Redux)', () => {
  beforeEach(() => localStorage.clear());

  it('adds a piece and joins the same size into one line', () => {
    const { cart } = setup();
    act(() => void cart.current.add(kurta));
    act(() => void cart.current.add(kurta, 2));
    expect(cart.current.items).toHaveLength(1);
    expect(cart.current.count).toBe(3);
  });

  it(`never holds more than ${MAX_PER_LINE} of one size`, () => {
    const { cart } = setup();
    act(() => void cart.current.add(kurta, 9));
    act(() => void cart.current.setQuantity('v1', 50));
    expect(cart.current.count).toBe(MAX_PER_LINE);
  });

  it('groups pieces by brand with a subtotal for each', () => {
    const { cart } = setup();
    act(() => void cart.current.add(kurta, 2));
    act(() => void cart.current.add(shoes));
    expect(cart.current.groups.map((group) => [group.brandName, group.subtotal])).toEqual([
      ['Limelight', 6000],
      ['Outfitters', 2500],
    ]);
  });

  it('removes a line when its quantity becomes zero', () => {
    const { cart } = setup();
    act(() => void cart.current.add(kurta));
    act(() => void cart.current.setQuantity('v1', 0));
    expect(cart.current.items).toEqual([]);
  });

  it('clears only the brand that was ordered', () => {
    const { cart } = setup();
    act(() => void cart.current.add(kurta));
    act(() => void cart.current.add(shoes));
    act(() => void cart.current.clearBrand('b1'));
    expect(cart.current.items.map((item) => item.brandId)).toEqual(['b2']);
  });

  it('survives a page reload through localStorage', () => {
    const { cart } = setup();
    act(() => void cart.current.add(kurta, 2));
    expect(setup().cart.current.count).toBe(2);
  });

  it('starts empty when the saved cart is damaged', () => {
    localStorage.setItem('kapra.cart', '{broken');
    expect(setup().cart.current.items).toEqual([]);
  });

  it('shares one cart between components', () => {
    const { wrapper: Wrapper, store } = setup();
    const Badge = () => <span>{useCart().count} in cart</span>;
    render(
      <Wrapper>
        <Badge />
      </Wrapper>,
    );
    act(() => void store.dispatch({ type: 'cart/itemAdded', payload: { item: kurta, quantity: 1 } }));
    expect(screen.getByText('1 in cart')).toBeInTheDocument();
  });
});
