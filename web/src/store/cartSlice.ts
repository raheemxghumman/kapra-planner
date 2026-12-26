import { createSelector, createSlice, type PayloadAction } from '@reduxjs/toolkit';

/** One size of one product in the cart. Prices are shown from here but re-checked at checkout. */
export interface CartItem {
  variantId: string;
  productId: string;
  brandId: string;
  brandName: string;
  brandSlug: string;
  title: string;
  size: string;
  image: string | null;
  price: number;
  quantity: number;
}

export interface CartGroup {
  brandId: string;
  brandName: string;
  brandSlug: string;
  items: CartItem[];
  subtotal: number;
}

export interface CartState {
  items: CartItem[];
  /** Whether the cart drawer is showing. */
  open: boolean;
}

export const MAX_PER_LINE = 5;

const initialState: CartState = { items: [], open: false };

/**
 * The shopping cart. Redux Toolkit runs these reducers through Immer, so code that looks like
 * it changes the state really produces a new copy.
 */
const cartSlice = createSlice({
  name: 'cart',
  initialState,
  reducers: {
    itemAdded(state, action: PayloadAction<{ item: Omit<CartItem, 'quantity'>; quantity: number }>) {
      const { item, quantity } = action.payload;
      const line = state.items.find((existing) => existing.variantId === item.variantId);
      if (line) line.quantity = Math.min(MAX_PER_LINE, line.quantity + quantity);
      else state.items.push({ ...item, quantity: Math.min(MAX_PER_LINE, quantity) });
    },
    quantitySet(state, action: PayloadAction<{ variantId: string; quantity: number }>) {
      const { variantId, quantity } = action.payload;
      if (quantity <= 0) {
        state.items = state.items.filter((line) => line.variantId !== variantId);
        return;
      }
      const line = state.items.find((existing) => existing.variantId === variantId);
      if (line) line.quantity = Math.min(MAX_PER_LINE, quantity);
    },
    itemRemoved(state, action: PayloadAction<string>) {
      state.items = state.items.filter((line) => line.variantId !== action.payload);
    },
    /** After an order is placed: that brand's items leave, the other brands' items stay. */
    brandCleared(state, action: PayloadAction<string>) {
      state.items = state.items.filter((line) => line.brandId !== action.payload);
    },
    drawerToggled(state, action: PayloadAction<boolean>) {
      state.open = action.payload;
    },
  },
});

export const { itemAdded, quantitySet, itemRemoved, brandCleared, drawerToggled } = cartSlice.actions;
export const cartReducer = cartSlice.reducer;

type WithCart = { cart: CartState };

export const selectCartItems = (state: WithCart) => state.cart.items;
export const selectCartOpen = (state: WithCart) => state.cart.open;
export const selectCartCount = createSelector(selectCartItems, (items) =>
  items.reduce((sum, item) => sum + item.quantity, 0),
);

/** Items grouped by brand, because each partner brand ships its own order. */
export const selectCartGroups = createSelector(selectCartItems, (items) => {
  const byBrand = new Map<string, CartGroup>();
  for (const item of items) {
    const group = byBrand.get(item.brandId) ?? {
      brandId: item.brandId,
      brandName: item.brandName,
      brandSlug: item.brandSlug,
      items: [],
      subtotal: 0,
    };
    group.items.push(item);
    group.subtotal += item.price * item.quantity;
    byBrand.set(item.brandId, group);
  }
  return [...byBrand.values()];
});
