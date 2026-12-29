import express from 'express';
import customerRoutes from './customer/index.js';
import vendorRoutes from './vendor/index.js';
import addressRoutes from './addressRoutes.js';
import checkoutRoutes from './checkoutRoutes.js';
import orderRoutes from './orderRoutes.js';
import profileRoutes from './profileRoutes.js';
import authRoutes from './authRoutes.js';
import reviewRoutes from './reviewRoutes.js';
import categoryRoutes from './categoryRoutes.js';
import productRoutes from './productRoutes.js';
import stateRoutes from './stateRoutes.js';
import couponRoutes from './couponRoutes.js';
import bannerRoutes from './bannerRoutes.js';
import contactRoutes from './contactRoutes.js';

const router = express.Router();

// Log route registration in development
if (process.env.NODE_ENV === 'development') {
  console.log('🔗 Loading route modules...');
}

// Public auth routes
router.use('/auth', authRoutes);
console.log('✓ Auth routes mounted at /auth');

// Public category routes
router.use('/categories', categoryRoutes);
console.log('✓ Category routes mounted at /categories');

// Public product routes
router.use('/products', productRoutes);
console.log('✓ Product routes mounted at /products');

// Public state routes
router.use('/states', stateRoutes);
console.log('✓ State routes mounted at /states');

// Public review routes (some require auth)
router.use('/reviews', reviewRoutes);
console.log('✓ Review routes mounted at /reviews');

// Public coupon routes (requires auth)
router.use('/coupons', couponRoutes);
console.log('✓ Coupon routes mounted at /coupons');

// Public banner routes
router.use('/banners', bannerRoutes);
console.log('✓ Banner routes mounted at /banners');

// Public contact form
router.use('/contact', contactRoutes);
console.log('✓ Contact route mounted at /contact');

// Mount customer and vendor routes
router.use('/customer', customerRoutes);
console.log('✓ Customer routes mounted at /customer (includes cart, wishlist)');
router.use('/vendor', vendorRoutes);
console.log('✓ Vendor routes mounted at /vendor');

// Shared routes (requires authentication)
router.use('/addresses', addressRoutes);
router.use('/checkout', checkoutRoutes);
router.use('/orders', orderRoutes);
router.use('/profile', profileRoutes);

export default router;
