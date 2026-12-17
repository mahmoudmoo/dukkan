import { z } from 'zod';

import { AdminOrderSummarySchema } from './orders';

/**
 * The store's own time zone: the overview's "today" starts at midnight in Cairo, whatever time
 * zone the server or the admin's browser is in.
 */
export const STORE_TIME_ZONE = 'Africa/Cairo';

/** At or below this many units an active product counts as low on stock (0 is out of stock). */
export const ADMIN_LOW_STOCK_THRESHOLD = 3;

/** How many orders the overview's "Recent orders" table shows. */
export const RECENT_ORDERS_COUNT = 5;

/** `GET /admin/overview`: how the store is doing today (Cairo time). */
export const AdminOverviewSchema = z.object({
  /** Sum of today's orders, cancelled ones left out. */
  salesTodayEgp: z.number().int().min(0),
  /** Orders placed today, cancelled ones included. */
  ordersToday: z.number().int().min(0),
  /** Orders waiting to be shipped, whenever they were placed. */
  ordersNew: z.number().int().min(0),
  /** Active products with `ADMIN_LOW_STOCK_THRESHOLD` units or fewer. */
  productsLowStock: z.number().int().min(0),
  /** Messages shoppers sent the assistant today. */
  assistantMessagesToday: z.number().int().min(0),
  /** Storefront searches run today. */
  searchesToday: z.number().int().min(0),
  /** The newest `RECENT_ORDERS_COUNT` orders, newest first. */
  recentOrders: z.array(AdminOrderSummarySchema).max(RECENT_ORDERS_COUNT),
});
export type AdminOverview = z.infer<typeof AdminOverviewSchema>;

/** What `POST /admin/reset-demo` put back. Counts only; no names or ids. */
export const DemoResetResultSchema = z.object({
  /** Seeded products whose price, stock, photo, text or visibility were restored. */
  productsRestored: z.number().int().nonnegative(),
  /** Orders removed: every order but the demo shopper's sample ones. */
  ordersDeleted: z.number().int().nonnegative(),
  /** The demo shopper's sample orders, re-created as seeded. */
  sampleOrdersSeeded: z.number().int().nonnegative(),
});
export type DemoResetResult = z.infer<typeof DemoResetResultSchema>;
