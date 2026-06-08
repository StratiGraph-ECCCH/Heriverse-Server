const Auth = {};
const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const https = require("https");
const http = require("http");
const dbService = require("./db");
const authService = require("./auth");
const fileService = require("./fileService");
const { registerFileRoutes } = require("./routes/fileRoutes");
const { registerApiRoutes } = require("./routes/apiRoutes");

const app = express();
let dbAdapter = null;
let storageAdapter = null;
let directory = __dirname;

const agent = new http.Agent({
  rejectUnauthorized: false,
});

const TOKEN_ERROR = "Token not found or expired";
const USER_NOT_FOUND = "User not found";
const SCENE_NOT_FOUND = "Scene not found";
const USER_NOT_AUTHORIZED = "User permission error";
const PORT = process.env.PORT || 3000;

Auth.loadEnv = (envPath) => {
  if (process.env.DOCKER_ENV === "true") {
    return;
  }

  const fullPath = path.resolve(envPath);
  if (!fs.existsSync(fullPath)) {
    console.error(`.env file not found at: ${fullPath}`);
    return;
  }

  const envContent = fs.readFileSync(fullPath, "utf8");
  envContent.split("\n").forEach((line) => {
    const trimmedLine = line.trim();
    if (!trimmedLine || trimmedLine.startsWith("#")) return;

    const [key, ...valParts] = trimmedLine.split("=");
    const value = valParts
      .join("=")
      .trim()
      .replace(/^['"]|['"]$/g, "");

    if (key && !(key in process.env)) {
      process.env[key.trim()] = value;
    }
  });
};

Auth.init = (expressApp) => {
  expressApp.use(cookieParser());
  expressApp.use(
    cors({
      origin: function (origin, callback) {
        if (!origin || origin.includes("pilot.it")) {
          callback(null, true);
        } else {
          callback(null, true);
        }
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH", "HEAD"],
      allowedHeaders: [
        "Origin",
        "X-Requested-With",
        "Content-Type",
        "Accept",
        "Authorization",
        "token",
        "wapp",
        "authserver",
        "sessionid",
      ],
      exposedHeaders: ["Set-Cookie", "Authorization"],
    }),
  );

  expressApp.use(
    express.urlencoded({
      limit: "3000mb",
      extended: true,
      parameterLimit: 300000,
    }),
  );
  expressApp.use(express.json({ limit: "3000mb" }));

  const dirname = path.join(__dirname, "..");
  const envPath = path.join(dirname, "conf", ".env");
  Auth.loadEnv(envPath);
  Auth.API = "/" + process.env.API_BASE_PATH + "/" || "/h2iosc/";

  dbAdapter = dbService.createDbAdapter({
    provider: process.env.DB_PROVIDER || "pouchdb",
    env: process.env,
    agent,
  });
  directory = process.env.UPLOAD_DIR || path.join(__dirname, "..");

  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

  const auth = authService.registerAuthRoutes({
    app: expressApp,
    apiBasePath: Auth.API,
    dbAdapter,
    constants: { TOKEN_ERROR, USER_NOT_FOUND },
  });

  storageAdapter = fileService.createStorageAdapter({
    provider: process.env.FILE_PROVIDER || "local",
    directory,
    env: process.env,
  });
  const upload = storageAdapter.createUpload();
  const legacyUploadsDir = process.env.LEGACY_UPLOADS_DIR || path.join(directory, "uploads");

  registerFileRoutes({
    app: expressApp,
    apiBasePath: Auth.API,
    storageAdapter,
    legacyUploadsDir,
    upload,
    constants: { TOKEN_ERROR, USER_NOT_FOUND },
    userLogged: auth.userLogged,
  });

  registerApiRoutes({
    app: expressApp,
    apiBasePath: Auth.API,
    dbAdapter,
    constants: { TOKEN_ERROR, USER_NOT_FOUND, SCENE_NOT_FOUND, USER_NOT_AUTHORIZED },
    userLogged: auth.userLogged,
  });
};

Auth.init(app);

const httpsKeyPath = path.join(__dirname, "../certs/server.key");
const httpsCertPath = path.join(__dirname, "../certs/server.crt");
const httpsAvailable = fs.existsSync(httpsKeyPath) && fs.existsSync(httpsCertPath);

if (httpsAvailable) {
  const httpsOptions = {
    key: fs.readFileSync(httpsKeyPath),
    cert: fs.readFileSync(httpsCertPath),
  };

  const httpsServer = https.createServer(httpsOptions, app);
  const HTTPS_PORT = 3001;

  httpsServer.listen(HTTPS_PORT, "0.0.0.0", () => {
    console.log(`🔒 HTTPS Server listening on port ${HTTPS_PORT}`);
    console.log(`📱 HTTPS URL: https://localhost:${HTTPS_PORT}`);
    console.log(`🌐 External HTTPS URL: https://h2iosc.pilot.it:${HTTPS_PORT}`);
  });
} else {
  console.log("⚠️  HTTPS certificates not found, skipping HTTPS server");
  console.log(`   Missing files: ${httpsKeyPath}, ${httpsCertPath}`);
}

app.listen(PORT, "0.0.0.0", () => {
  console.log(`🌐 HTTP Server listening on port ${PORT}`);
  console.log(`📱 HTTP URL: http://localhost:${PORT}`);
});

module.exports = Auth;
