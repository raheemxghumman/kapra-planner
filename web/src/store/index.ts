import { configureStore } from '@reduxjs/toolkit';
import { useDispatch, useSelector } from 'react-redux';
import { cartReducer, type CartItem } from './cartSlice';

const CART_KEY = 'kapra.cart';

function loadCart(): CartItem[] {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY) ?? '[]') as CartItem[];
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

/** Builds the Redux store. The cart is kept in localStorage so it survives reloads. */
export function createAppStore() {
  const store = configureStore({
    reducer: { cart: cartReducer },
    preloadedState: { cart: { items: loadCart(), open: false } },
  });

  let saved = store.getState().cart.items;
  store.subscribe(() => {
    const { items } = store.getState().cart;
    if (items === saved) return; // e.g. only the drawer opened
    saved = items;
    localStorage.setItem(CART_KEY, JSON.stringify(items));
  });
  return store;
}

export type AppStore = ReturnType<typeof createAppStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];

export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
