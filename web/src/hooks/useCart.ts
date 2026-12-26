import { useMemo } from 'react';
import { useAppDispatch, useAppSelector } from '../store';
import {
  brandCleared,
  drawerToggled,
  itemAdded,
  itemRemoved,
  quantitySet,
  selectCartCount,
  selectCartGroups,
  selectCartItems,
  selectCartOpen,
  type CartItem,
} from '../store/cartSlice';

/** The cart from the Redux store, plus the actions that change it. */
export function useCart() {
  const dispatch = useAppDispatch();
  const items = useAppSelector(selectCartItems);
  const groups = useAppSelector(selectCartGroups);
  const count = useAppSelector(selectCartCount);
  const open = useAppSelector(selectCartOpen);

  const actions = useMemo(
    () => ({
      setOpen: (value: boolean) => dispatch(drawerToggled(value)),
      add: (item: Omit<CartItem, 'quantity'>, quantity = 1) => dispatch(itemAdded({ item, quantity })),
      setQuantity: (variantId: string, quantity: number) => dispatch(quantitySet({ variantId, quantity })),
      remove: (variantId: string) => dispatch(itemRemoved(variantId)),
      clearBrand: (brandId: string) => dispatch(brandCleared(brandId)),
    }),
    [dispatch],
  );

  return { items, groups, count, open, ...actions };
}
