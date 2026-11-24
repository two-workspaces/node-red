// Node-RED settings for Railway, driven by service variables. The editor is never
// served without a login. To change anything else, put a settings.local.js on the
// volume (/data): it is merged over these settings at start.
const crypto = require("crypto");
const fs = require("fs");
const bcrypt = require("bcryptjs");

const env = process.env;
const log = (msg) => console.log(`railway: ${msg}`);
const on = (v) => /^(1|true|yes|on)$/i.test((v || "").trim());
const hash = (password) => bcrypt.hashSync(password, 8);

// Editor login. An empty password gets a one-off one printed in the deploy log.
const username = (env.NODE_RED_USERNAME || "").trim() || "admin";
let password = env.NODE_RED_PASSWORD || "";
if (!password) {
    password = crypto.randomBytes(18).toString("base64url");
    log(`NODE_RED_PASSWORD is empty. A temporary password for this start only: ${password}`);
    log("set the NODE_RED_PASSWORD variable to keep one that survives restarts");
}

const settings = {
    flowFile: env.FLOWS || "flows.json",
    flowFilePretty: true,
    userDir: "/data",
    uiPort: Number(env.PORT) || 1880,
    // "::" listens on IPv6 and IPv4, so the public domain and Railway's private
    // network both reach it.
    uiHost: "::",

    adminAuth: {
        type: "credentials",
        users: [{ username, password: hash(password), permissions: "*" }],
    },

    // Railway's healthcheck: answered before the login, without sending the editor.
    httpAdminMiddleware: (req, res, next) => {
        if (req.path === "/healthcheck") {
            res.status(200).type("text/plain").send("ok");
        } else {
            next();
        }
    },

    diagnostics: { enabled: true, ui: true },
    runtimeState: { enabled: false, ui: false },
    telemetry: {},
    logging: { console: { level: env.NODE_RED_LOG_LEVEL || "info", metrics: false, audit: false } },
    exportGlobalContextKeys: false,
    externalModules: {},
    editorTheme: {
        palette: {},
        projects: { enabled: on(env.NODE_RED_ENABLE_PROJECTS), workflow: { mode: "manual" } },
        codeEditor: { lib: "monaco", options: {} },
        markdownEditor: { mermaid: { enabled: true } },
        multiplayer: { enabled: false },
    },
    functionExternalModules: true,
    globalFunctionTimeout: 0,
    functionTimeout: 0,
    functionGlobalContext: {},
    debugMaxLength: 1000,
    mqttReconnectTime: 15000,
    serialReconnectTime: 15000,
};

// Without this, Node-RED makes its own key on first start and keeps it on the volume,
// which is what most deploys want. Set it only to bring flows over from another
// Node-RED that used a known key.
if (env.NODE_RED_CREDENTIAL_SECRET) {
    settings.credentialSecret = env.NODE_RED_CREDENTIAL_SECRET;
}

// Optional login for what flows serve over HTTP (http-in nodes, dashboards). Off by
// default, because webhooks from other services can't sign in.
const httpUser = (env.HTTP_NODE_USERNAME || "").trim();
const httpPass = env.HTTP_NODE_PASSWORD || "";
if (httpUser && httpPass) {
    settings.httpNodeAuth = { user: httpUser, pass: hash(httpPass) };
} else if (httpUser || httpPass) {
    log("HTTP_NODE_USERNAME and HTTP_NODE_PASSWORD must both be set; flow endpoints stay open");
}

// Nested objects are merged key by key, so setting editorTheme.page keeps the rest
// of editorTheme. Arrays and functions replace what was there.
const isPlain = (v) => v !== null && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;
function merge(target, source) {
    for (const [key, value] of Object.entries(source || {})) {
        if (isPlain(value) && isPlain(target[key])) {
            merge(target[key], value);
        } else {
            target[key] = value;
        }
    }
}

const local = "/data/settings.local.js";
if (fs.existsSync(local)) {
    try {
        const extra = require(local);
        if (typeof extra === "function") {
            extra(settings);
        } else {
            merge(settings, extra);
        }
        log("merged /data/settings.local.js");
    } catch (err) {
        log(`ignoring /data/settings.local.js: ${err.message}`);
    }
}

module.exports = settings;
