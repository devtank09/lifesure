// npm run db:seed: resets the 4 seed products to the values in products.data.js (bumps their version).
import { loadEnv } from '@lifesure/common';
import mongoose from 'mongoose';
import { seedProducts } from './seed-products.js';

loadEnv('product-quote-service'); // root .env (ADR-023)

await mongoose.connect(process.env.MONGO_URL);
const count = await seedProducts();
console.log(`seeded ${count} products`);
await mongoose.disconnect();
