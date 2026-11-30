import "@testing-library/jest-dom/vitest";

// Ensure NODE_ENV=test never accidentally relies on developer .env.local secrets
process.env.TZ = "UTC";
