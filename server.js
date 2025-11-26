import express from 'express';
import http from 'http';
import { readdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import cors from './config/cors.js';
import responseMiddleware from "./middleware.js";
import dotenv from 'dotenv';
import {WebSocketServer} from "ws";
import {devLog, prodLog} from "./utils/logging.js";
import {HttpError} from "./utils/route.js";
import setupChat from "./websocket/chat.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });
const port = process.env.PORT || 5000;

app.use(cors);
app.use(express.json());
app.use(responseMiddleware);

// Track routes dynamically
const routesList = [];

// 🔍 Dynamically load all routes in the routes/ directory (including subdirectories)
async function loadRoutes(dirPath, baseRoute = '') {
  const entries = await readdir(dirPath, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    const routePath = path.join(baseRoute, entry.name.replace(/\.js$/, ''));

    if (entry.isDirectory()) {
      await loadRoutes(fullPath, routePath); // ✅ Fixed
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      const file = await import(pathToFileURL(fullPath));
      const func = file.default;
      if (typeof func !== 'function') {
        devLog(`Expected a function as default export in ${fullPath}, got ${typeof func}`);
        continue;
      }

      const safePath = '/' + routePath.replace(/\\/g, '/').replace(/^\/+/, '');
      app.use(safePath, func);
      routesList.push(safePath)
      devLog(`Loaded route: ${safePath}`);
    }
  }
}

// Start loading routes
await loadRoutes(path.join(__dirname, 'routes'));

setupChat(wss);

// Expose the list of routes at the root endpoint
app.get('/', (req, res) => {
  res.json({
    routes: routesList,
  });
});

// Catch-All 404 Handler
app.use((req, res) => {
  res.status(404).json({
    message: `Cannot ${req.method} ${req.originalUrl}`
  });
});

app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({ error: err?.message });
  } else {
    console.error(err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

server.listen(port, () => {
  prodLog(`Server has responded! Loaded ${routesList.length} routes!`);
  devLog(`Server is running on port ${port}`);

  setupRunners().catch(console.error);
});

/**
 * Load and immediately execute all JS files in the /runners directory (non-nested)
 * Each file should export a default function.
 */
async function setupRunners() {
  try {
    const runnersDir = path.join(__dirname, 'runners');
    const entries = await readdir(runnersDir, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.js')) continue;

      const fullPath = path.join(runnersDir, entry.name);
      const imported = await import(pathToFileURL(fullPath));
      const func = imported.default;

      if (typeof func !== 'function') {
        devLog(`Runner ${entry.name} does not export a default function, skipping.`);
        continue;
      }

      try {
        func(); // Execute immediately
        devLog(`Executed runner: ${entry.name}`);
      } catch (err) {
        console.error(`Error executing runner ${entry.name}:`, err);
      }
    }
  } catch (err) {
    console.error("Failed to load runners:", err);
  }
}
