import express from 'express';
import authRoutes from './auth.js';
import categoryRoutes from './categoryRoutes.js';
import productRoutes from './productRoutes.js';
import inventoryRoutes from './inventoryRoutes.js';
import orderRoutes from './orderRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import couponRoutes from './couponRoutes.js';
import reviewRoutes from './reviewRoutes.js';
import paymentsRoutes from './paymentsRoutes.js';
import customersRoutes from './customersRoutes.js';
import notificationRoutes from './notificationRoutes.js';
import bannerRoutes from './bannerRoutes.js';
import messageRoutes from './messageRoutes.js';
import { requireVendor } from '../../middlewares/requireRole.js';
import { authenticate } from '../../middlewares/auth.js';

const router = express.Router();

// Auth routes (public)
router.use('/auth', authRoutes);

// All other vendor routes require vendor role
router.use(authenticate, requireVendor);

// Protected vendor routes
router.use('/categories', categoryRoutes);
router.use('/products', productRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/orders', orderRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/coupons', couponRoutes);
router.use('/reviews', reviewRoutes);
router.use('/payments', paymentsRoutes);
router.use('/customers', customersRoutes);
router.use('/notifications', notificationRoutes);
router.use('/banners', bannerRoutes);
router.use('/messages', messageRoutes);

export default router;
