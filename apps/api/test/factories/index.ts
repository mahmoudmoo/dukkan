export { createAuthIdentity, createRefreshToken } from './auth.factory';
export { addCartItem, createCart, newCartId } from './cart.factory';
export {
  createCategory,
  createProduct,
  EMBEDDING_DIMENSIONS,
  fakeEmbedding,
  type CreateProductOptions,
} from './catalog.factory';
export { createOrder, type OrderLine } from './order.factory';
export { buildUser, createAdmin, createUser, FAKE_PASSWORD_HASH } from './user.factory';
