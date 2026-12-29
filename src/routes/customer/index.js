import express from 'express';
import authRoutes from './auth.js';
import cartRoutes from './cartRoutes.js';
import wishlistRoutes from './wishlistRoutes.js';

const router = express.Router();

// Mount auth routes
router.use('/auth', authRoutes);

// Mount cart and wishlist routes
router.use('/cart', cartRoutes);
router.use('/wishlist', wishlistRoutes);

// Other customer routes will be added here
// router.use('/addresses', addressRoutes);
// router.use('/orders', orderRoutes);
// router.use('/reviews', reviewRoutes);

export default router;
