import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState, useSyncExternalStore } from 'react';

import type { Listing } from './market';
import { supabase } from './supabase';

/* ══════════ Panier (gardé sur le téléphone) ══════════ */

export type CartItem = { id: string; sellerId: string; title: string; photo: string | null; priceGnf: number; qty: number; variant?: string };

const KEY = 'bitiki_cart_v1';
let cart: CartItem[] = [];
let loaded = false;
const subs = new Set<() => void>();
const emit = () => {
  subs.forEach((f) => f());
  AsyncStorage.setItem(KEY, JSON.stringify(cart)).catch(() => undefined);
};

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) cart = (JSON.parse(raw) as CartItem[]).filter((i) => i && i.id && i.qty > 0);
    subs.forEach((f) => f());
  } catch {
    /* panier vide */
  }
}

export function useCart() {
  useEffect(() => {
    load();
  }, []);
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => cart,
  );
}

export const cartCount = (c: CartItem[]) => c.reduce((n, i) => n + i.qty, 0);
export const cartTotal = (c: CartItem[]) => c.reduce((n, i) => n + i.qty * i.priceGnf, 0);

export function addToCart(l: Pick<Listing, 'id' | 'sellerId' | 'title' | 'photos' | 'priceGnf'>, qty = 1, variant?: string) {
  const found = cart.find((i) => i.id === l.id);
  cart = found
    ? cart.map((i) => (i.id === l.id ? { ...i, qty: Math.min(99, i.qty + qty), variant: variant ?? i.variant } : i))
    : [...cart, { id: l.id, sellerId: l.sellerId, title: l.title, photo: l.photos[0] ?? null, priceGnf: l.priceGnf, qty: Math.min(99, qty), variant }];
  emit();
}
export function setQty(id: string, qty: number) {
  cart = qty <= 0 ? cart.filter((i) => i.id !== id) : cart.map((i) => (i.id === id ? { ...i, qty: Math.min(99, qty) } : i));
  emit();
}
export function clearCart() {
  cart = [];
  emit();
}

/* ══════════ Favoris ══════════ */

let favs = new Set<string>();
let favLoaded = '';
const favSubs = new Set<() => void>();
const favEmit = () => favSubs.forEach((f) => f());

export function useFavorites(uid?: string | null) {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    favSubs.add(f);
    if (uid && favLoaded !== uid) {
      favLoaded = uid;
      supabase
        .from('favorite_listings')
        .select('listing_id')
        .then(({ data }) => {
          favs = new Set((data ?? []).map((r) => r.listing_id as string));
          favEmit();
        });
    }
    return () => {
      favSubs.delete(f);
    };
  }, [uid]);
  return favs;
}

export async function toggleFavorite(uid: string, listingId: string) {
  const on = favs.has(listingId);
  favs = new Set(favs);
  if (on) favs.delete(listingId);
  else favs.add(listingId);
  favEmit();
  const { error } = on
    ? await supabase.from('favorite_listings').delete().eq('listing_id', listingId)
    : await supabase.from('favorite_listings').insert({ user_id: uid, listing_id: listingId });
  if (error) {
    // Retour en arrière si le serveur refuse.
    favs = new Set(favs);
    if (on) favs.add(listingId);
    else favs.delete(listingId);
    favEmit();
  }
}

/* ══════════ Commandes ══════════ */

export type OrderStatus = 'pending' | 'confirmed' | 'shipping' | 'delivered' | 'cancelled';
export type Order = {
  id: string;
  code: string;
  buyerId: string;
  sellerId: string;
  status: OrderStatus;
  totalGnf: number;
  address: string;
  phone: string;
  note: string | null;
  createdAt: string;
  items: { title: string; photo: string | null; unitPriceGnf: number; quantity: number; listingId: string | null }[];
  receiptCode: string | null;
  receiptAt: string | null;
  discountGnf: number;
  deliveryFeeGnf: number;
  paymentMethod: string | null;
  promoCode: string | null;
};

export const ORDER_STEPS: { key: OrderStatus; label: string }[] = [
  { key: 'pending', label: 'Commandée' },
  { key: 'confirmed', label: 'Confirmée' },
  { key: 'shipping', label: 'En livraison' },
  { key: 'delivered', label: 'Reçue' },
];
export const statusLabel = (s: OrderStatus) =>
  ({ pending: 'En attente', confirmed: 'Confirmée', shipping: 'En cours de livraison', delivered: 'Livrée et reçue', cancelled: 'Annulée' })[s];

function toOrder(r: Record<string, any>): Order {
  return {
    id: r.id,
    code: r.code,
    buyerId: r.buyer_id,
    sellerId: r.seller_id,
    status: r.status,
    totalGnf: Number(r.total_gnf),
    address: r.delivery_address,
    phone: r.delivery_phone,
    note: r.note,
    createdAt: r.created_at,
    receiptCode: r.receipt_code ?? null,
    receiptAt: r.receipt_at ?? null,
    discountGnf: Number(r.discount_gnf ?? 0),
    deliveryFeeGnf: Number(r.delivery_fee_gnf ?? 0),
    paymentMethod: r.payment_method ?? null,
    promoCode: r.promo_code ?? null,
    items: (r.order_items ?? []).map((i: Record<string, any>) => ({
      title: i.title,
      photo: i.photo,
      unitPriceGnf: Number(i.unit_price_gnf),
      quantity: i.quantity,
      listingId: i.listing_id,
    })),
  };
}

const ORDER_COLS = 'id, code, buyer_id, seller_id, status, total_gnf, delivery_address, delivery_phone, note, created_at, receipt_code, receipt_at, discount_gnf, delivery_fee_gnf, payment_method, promo_code, order_items(title, photo, unit_price_gnf, quantity, listing_id)';

export async function myOrders(uid: string, role: 'buyer' | 'seller'): Promise<Order[]> {
  const { data, error } = await supabase
    .from('orders')
    .select(ORDER_COLS)
    .eq(role === 'buyer' ? 'buyer_id' : 'seller_id', uid)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []).map(toOrder);
}

export async function getOrder(id: string): Promise<Order | null> {
  const { data } = await supabase.from('orders').select(ORDER_COLS).eq('id', id).maybeSingle();
  return data ? toOrder(data) : null;
}

export async function placeOrder(items: CartItem[], address: string, phone: string, note: string, promo?: string) {
  const args = {
    p_items: items.map((i) => ({ listing_id: i.id, quantity: i.qty })),
    p_address: address,
    p_phone: phone,
    p_note: note || null,
  };
  const { data, error } = promo ? await supabase.rpc('place_order_promo', { ...args, p_promo: promo }) : await supabase.rpc('place_order', args);
  if (error) throw error;
  return data as { id: string; total_gnf: number }[];
}

export async function setOrderStatus(id: string, status: OrderStatus, reason?: string) {
  const { error } = await supabase.rpc('update_order_status', { p_order: id, p_status: status, p_reason: reason ?? null });
  if (error) throw error;
}

export async function sellerStats(): Promise<{ products: number; orders: number; pending: number; views: number; revenue: number }> {
  const { data } = await supabase.rpc('seller_stats');
  const d = (data ?? {}) as Record<string, number>;
  return { products: d.products ?? 0, orders: d.orders ?? 0, pending: d.pending ?? 0, views: d.views ?? 0, revenue: d.revenue ?? 0 };
}

export const discount = (price: number, old?: number | null) => (old && old > price ? Math.round((1 - price / old) * 100) : 0);

/** Code promo valable pour un des vendeurs du panier : { seller_id, percent, code } ou null. */
export async function checkPromo(code: string, sellers: string[]) {
  const { data } = await supabase.rpc('check_promo', { p_code: code, p_sellers: sellers });
  return (data ?? null) as { seller_id: string; percent: number; code: string } | null;
}
