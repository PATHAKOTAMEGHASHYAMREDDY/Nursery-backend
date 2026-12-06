# GreenLeaf Nursery - Backend API

RESTful API for an online plant nursery e-commerce platform built with Node.js, Express, and Supabase.

## 🛠️ Tech Stack

- **Runtime**: Node.js with ES Modules
- **Framework**: Express.js
- **Database**: PostgreSQL via Supabase
- **Authentication**: Supabase Auth
- **Payments**: Razorpay
- **Storage**: Supabase Storage (images)
- **Security**: Helmet, CORS, Rate Limiting

## 📁 Project Structure

```
src/
├── config/            # Configuration files
│   ├── env.js        # Environment variables
│   ├── supabase.js   # Supabase client setup
│   └── razorpay.js   # Razorpay configuration
├── routes/           # Route definitions
│   ├── public/       # Public routes (no auth)
│   ├── customer/     # Customer routes (auth required)
│   ├── vendor/       # Vendor routes (vendor role required)
│   └── payments/     # Payment routes
├── controllers/      # Request handlers
├── services/         # Business logic and database queries
├── middlewares/      # Custom middleware
├── validators/       # Request validation
├── utils/           # Utility functions
├── app.js           # Express app setup
└── server.js        # Server entry point
```

## 🚀 Getting Started

### Prerequisites

- Node.js 18+ and npm
- Supabase account with project created
- Razorpay account (test mode)

### Installation

1. Install dependencies:
```bash
npm install
```

2. Create `.env` file from `.env.example`:
```bash
cp .env.example .env
```

3. Update environment variables in `.env`:
```env
# Server
NODE_ENV=development
PORT=5000
FRONTEND_URL=http://localhost:5173

# Supabase
SUPABASE_URL=your_supabase_project_url
SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key

# Razorpay
RAZORPAY_KEY_ID=your_razorpay_test_key_id
RAZORPAY_KEY_SECRET=your_razorpay_test_key_secret
RAZORPAY_WEBHOOK_SECRET=your_webhook_secret
```

### Database Setup

1. Run the migration in your Supabase SQL editor:
```bash
# Copy and execute the contents of:
supabase/migrations/001_initial_schema.sql
```

2. Run the seed data:
```bash
# Copy and execute the contents of:
supabase/seed.sql
```

3. Create vendor account:
```bash
node scripts/createVendor.js
```

Follow the prompts to create the vendor account. Save the credentials securely!

### Development

Start the development server with auto-reload:
```bash
npm run dev
```

Start the production server:
```bash
npm start
```

The API will be available at `http://localhost:5000`

## 📡 API Endpoints

### Public Routes (`/api/v1`)
- `GET /categories` - List categories
- `GET /products` - List products with filters
- `GET /products/:slug` - Product details
- `POST /contact` - Submit contact form
- `POST /orders/track` - Track order

### Customer Routes (`/api/v1/customer`)
- `POST /auth/register` - Register
- `POST /auth/login` - Login
- `GET /auth/me` - Get profile
- `GET /addresses` - List addresses
- `POST /orders` - Create order
- `GET /orders` - List orders
- `POST /products/:id/reviews` - Add review

### Vendor Routes (`/api/v1/vendor`)
- `POST /auth/login` - Vendor login
- `GET /dashboard` - Dashboard stats
- `GET /products` - List products
- `POST /products` - Create product
- `PUT /products/:id` - Update product
- `GET /orders` - List orders
- `PUT /orders/:id/status` - Update order status
- `GET /customers` - List customers
- `GET /reports/sales` - Sales report

### Payment Routes (`/api/v1/payments`)
- `POST /create-order` - Create Razorpay order
- `POST /verify` - Verify payment
- `POST /webhook` - Razorpay webhook

## 🔐 Security

- **Authentication**: JWT tokens via Supabase Auth
- **Authorization**: Role-based access (customer, vendor)
- **Rate Limiting**: Protects against abuse
- **CORS**: Configured for frontend origin
- **Helmet**: Security headers
- **Input Validation**: express-validator
- **RLS**: Row Level Security on database

## 🗄️ Database

The database uses PostgreSQL via Supabase with:
- 16 tables
- Foreign keys and constraints
- Indexes for performance
- Row Level Security policies
- Automatic `updated_at` triggers

Key tables:
- `profiles` - User accounts
- `products` - Product catalog
- `orders` - Order management
- `payments` - Payment tracking
- `reviews` - Product reviews
- `coupons` - Discount coupons

## 💳 Payment Flow

1. Customer initiates checkout
2. Backend creates Razorpay order
3. Frontend shows Razorpay checkout
4. Payment completion triggers webhook
5. Backend verifies signature
6. Order status updated to "paid"
7. Stock deducted

## 📝 Code Conventions

- ES Modules (`import`/`export`)
- Async/await for async operations
- Try-catch in controllers
- Business logic in services
- Validation before processing
- Standard response format

## 🧪 Testing

The API can be tested using:
- Postman/Insomnia
- cURL
- Frontend application

## 📦 Deployment

Deploy to:
- Railway
- Render
- Heroku
- Any Node.js hosting

Steps:
1. Build not required (no TypeScript)
2. Set environment variables
3. Run database migrations
4. Create vendor account
5. Start with `npm start`

## 🔧 Scripts

- `npm run dev` - Development with auto-reload
- `npm start` - Production server
- `node scripts/createVendor.js` - Create vendor account

## 📄 License

Private project - All rights reserved
