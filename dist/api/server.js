"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createServer = createServer;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const routes_js_1 = require("./routes.js");
function createServer() {
    const app = (0, express_1.default)();
    app.use((0, cors_1.default)());
    app.use(express_1.default.json());
    // Log requests
    app.use((req, res, next) => {
        if (req.path.startsWith('/api')) {
            console.log(`[API] ${req.method} ${req.path}`);
        }
        next();
    });
    // API router
    app.use('/api', routes_js_1.apiRouter);
    // Serve static client frontend build if present
    const clientBuildPath = path_1.default.join(process.cwd(), 'client', 'dist');
    if (fs_1.default.existsSync(clientBuildPath)) {
        app.use(express_1.default.static(clientBuildPath));
        app.get('*', (req, res) => {
            if (!req.path.startsWith('/api')) {
                res.sendFile(path_1.default.join(clientBuildPath, 'index.html'));
            }
        });
    }
    return app;
}
