# Farm2Home

Farm2Home is a farm-to-home dairy marketplace and order management platform built with MongoDB, Express, React, and Node.js. Customers can discover dairy products from local farms, place and track orders, and review product batch and quality information. Farmers manage their farm, products, inventory, and incoming orders. Admins review farm and quality submissions and assign delivery work. Delivery partners manage assigned deliveries and share their live location while a delivery is active.

## Features

- **Customer marketplace:** browse available products, manage a cart, check out with cash on delivery or Razorpay test mode, view orders, and access batch traceability.
- **Farmer workspace:** maintain farm and product information, record milk batches and quality reports, fulfill incoming orders, and review sales summaries.
- **Admin dashboard:** review farms and quality reports, control product listings, create delivery partner accounts, and assign pickup-ready orders to active partners.
- **Delivery partner dashboard:** view assigned deliveries and customer/order details, move deliveries through their allowed status steps, and share location during active deliveries.
- **Order tracking:** customers can view delivery milestones and the latest shared courier location on their order details page.
- **Account security:** role-protected routes, validated requests, cookie-based sessions, CSRF protection, hashed passwords, and scoped access to orders and delivery records.

## Technology

- **Client:** React, Vite, React Router, Axios, Tailwind CSS, Leaflet, and React Leaflet.
- **Server:** Node.js, Express, Mongoose, Zod, and MongoDB.
- **Payments:** Razorpay test-mode integration.

## Requirements

- Node.js and npm.
- MongoDB configured as a replica set. Farm2Home uses MongoDB transactions for order, inventory, payment, and delivery operations.

## Local setup

1. Configure the backend environment:

   ```powershell
   cd server
   Copy-Item ../.env.example .env
   ```

   Edit `server/.env` with your local MongoDB replica set URI and long, distinct JWT secrets. Keep real environment files and credentials out of Git. The client uses `http://localhost:5000/api/v1` by default; set `VITE_API_BASE_URL` in the client environment if your API runs elsewhere.

2. Install dependencies and start the API:

   ```powershell
   cd server
   npm install
   npm run dev
   ```

3. In another terminal, install dependencies and start the client:

   ```powershell
   cd client
   npm install
   npm run dev
   ```

   Vite serves the client at `http://localhost:5173` by default.

4. To provision the first administrator, set `ADMIN_EMAIL`, `ADMIN_NAME`, and `ADMIN_PASSWORD` in the server process environment. Use a password at least 12 characters long, then run `npm run provision:admin` from the `server` directory. The script refuses to change an existing account's role.

## Useful commands

Run these from the indicated directory:

| Directory | Command | Purpose |
| --- | --- | --- |
| `server` | `npm test` | Backend unit and integration tests |
| `server` | `npm run test:integration` | Backend integration tests |
| `server` | `npm run lint` | Backend lint |
| `client` | `npm test` | Frontend tests |
| `client` | `npm run build` | Production client build |

Integration tests use `MONGODB_URI`. Point it at a dedicated test database; do not run tests against a database containing data you need to preserve.
