const Auth = {};
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const unzipper = require("unzipper");
const PouchDB = require("pouchdb");
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
PouchDB.plugin(require("pouchdb-find"));
const https = require("https");
const http = require("http");
const { v4: uuidv4 } = require("uuid");
const app = express();

let directory = __dirname;
let db = null;
const agent = new http.Agent({
  rejectUnauthorized: false,
});

const TOKEN_ERROR = "Token not found or expired";
const USER_NOT_FOUND = "User not found";
const SCENE_NOT_FOUND = "Scene not found";
const USER_NOT_AUTHORIZED = "User permission error";
const isSecure = process.env.SECURE_CONNECTION === "true";

const PORT = process.env.PORT || 3000;

Auth.loadEnv = (envPath) => {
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

Auth.init = (app) => {
  // Middleware per parsing dei cookie
  app.use(cookieParser());

  // Configurazione CORS specifica per il dominio pilot.it
  app.use(
    cors({
      origin: function (origin, callback) {
        // Permetti richieste senza origin (es. mobile apps) e da domini pilot.it
        if (!origin || origin.includes("pilot.it")) {
          callback(null, true);
        } else {
          callback(null, true); // Per ora permetti tutto per debugging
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

  app.use(
    express.urlencoded({
      limit: "3000mb",
      extended: true,
      parameterLimit: 300000,
    }),
  );

  app.use(express.json({ limit: "3000mb" }));
  let dirname = path.join(__dirname, "..");
  let envPath = path.join(dirname, "conf", ".env");
  Auth.loadEnv(envPath);
  Auth.API = "/" + process.env.API_BASE_PATH + "/" || "/h2iosc/";

  db = new PouchDB(
    process.env.DB_HTTP_PROTOCOL +
      process.env.DB_USER +
      ":" +
      process.env.DB_PASSWORD +
      "@" +
      process.env.DB_PATH,
    {
      fetch: (url, opts) => {
        opts.agent = agent;
        return PouchDB.fetch(url, opts);
      },
    },
  );
  directory = process.env.UPLOAD_DIR || path.join(__dirname, "..");
  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      if (!req.relativeDir) {
        const uniqueFolder = Date.now() + "-" + Math.round(Math.random() * 1e9);
        req.relativeDir = path.join("uploads", uniqueFolder);
        req.absoluteDir = path.join(directory, "uploads", uniqueFolder);

        fs.mkdirSync(req.absoluteDir, { recursive: true });
      }

      cb(null, req.absoluteDir);
    },
    filename: (req, file, cb) => {
      cb(null, file.originalname);
    },
  });

  const upload = multer({
    storage: storage,
    limits: { fileSize: 3000 * 1024 * 1024 },
  });

  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

  app.post(Auth.API + "logout", (req, res) => {
    res.clearCookie("access_token", {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
    });
    res.clearCookie("refresh_token", {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
    });
    res.send("Logged out and cookie cleared.");
  });

  app.post(Auth.API + ":wapp/token/refresh", async (req, res) => {
    let wapp = req.params.wapp;
    let token = req.cookies.refresh_token;
    //if (!token) return res.status(401).json({ error: TOKEN_ERROR });
    try {
      const clientId =
        process.env["CLIENT_ID_" + wapp] || process.env.CLIENT_ID;
      const clientSecret =
        process.env["CLIENT_SECRET_" + wapp] || process.env.CLIENT_SECRET;
      const tokenResponse = await fetch(process.env.TOKEN_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: token,
          client_id: clientId,
          client_secret: clientSecret,
        }),
      });

      const tokenData = await tokenResponse.json();
      if (!tokenData.access_token) {
        console.log("Access token non ricevuto Riga139");
        return res.status(400).json({ error: "Access token non ricevuto" });
      }

      res.cookie("access_token", tokenData.access_token, {
        httpOnly: true,
        secure: false, // Forza secure per HTTPS
        sameSite: "lax",
        path: "/",
      });

      res.cookie("refresh_token", tokenData.refresh_token, {
        httpOnly: true,
        secure: false, // Forza secure per HTTPS
        sameSite: "lax",
        path: "/",
      });

      let user = await app.userLogged(
        tokenData.access_token,
        "DIGILAB",
        tokenData.refresh_token,
        res,
        wapp,
      );

      const thirdPartyData = "";

      res.json({
        message: "Login e verifica completati",
        userinfo: user,
      });
    } catch (err) {
      console.error(err);
      res
        .status(500)
        .json({ error: "Errore nella comunicazione con il server OIDC" });
    }
  });

  app.post(Auth.API + ":wapp/token", async (req, res) => {
    /*let user = await app.userLogged(
      "ddd",
      "DIGILAB",
      "ddd",
      res,
      req.params.wapp
    );

    const thirdPartyData = "";

    res.json({
      message: "Login e verifica completati",
      userinfo: user,
    });
    return;*/
    const { code, redirectURI } = req.body;
    let wapp = req.params.wapp;
    try {
      let client_id = process.env["CLIENT_ID_" + wapp] || process.env.CLIENT_ID;
      let client_secret =
        process.env["CLIENT_SECRET_" + wapp] || process.env.CLIENT_SECRET;

      const tokenResponse = await fetch(process.env.TOKEN_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: redirectURI,
          client_id: client_id,
          client_secret: client_secret,
        }),
      });

      const tokenData = await tokenResponse.json();
      console.log("🔑 TOKEN DATA:", tokenData);
      if (!tokenData.access_token) {
        return res.status(400).json({ error: "Access token non ricevuto" });
      }

      res.cookie("access_token", tokenData.access_token, {
        httpOnly: true,
        secure: false, // Forza secure per HTTPS
        sameSite: "lax",
        path: "/",
      });

      res.cookie("refresh_token", tokenData.refresh_token, {
        httpOnly: true,
        secure: false, // Forza secure per HTTPS
        sameSite: "lax",
        path: "/",
      });

      let user = await app.userLogged(
        tokenData.access_token,
        "DIGILAB",
        tokenData.refresh_token,
        res,
        wapp,
      );

      const thirdPartyData = "";

      res.json({
        message: "Login e verifica completati",
        userinfo: user,
      });
    } catch (err) {
      console.error(err);
      res
        .status(500)
        .json({ error: "Errore nella comunicazione con il server OIDC" });
    }
  });

  app.post(
    Auth.API + ":wapp/upload",
    upload.array("files", 10),
    async (req, res) => {
      let token = req.cookies.access_token;
      let wapp = req.params.wapp;
      //if (!token) return res.status(401).json({ error: TOKEN_ERROR });
      let authServer = req.headers.authserver;
      let user = await app.userLogged(
        token,
        authServer,
        req.cookies.refresh_token,
        res,
        wapp,
      );
      if (user == USER_NOT_FOUND) {
        res.status(404).send(USER_NOT_FOUND);
      } else if (user == TOKEN_ERROR) {
        res.status(401).send(TOKEN_ERROR);
      } else if (user == "ERROR" || !user._id) {
        res.status(501).send("ERROR");
      } else if (!req.files || req.files.length === 0) {
        return res.status(400).send("Nessun file caricato.");
      } else {
        const baseUrl = process.env.SERVER?.replace(/\/$/, "");

        const filenames = req.files.map(
          (file) => `${baseUrl}/${req.relativeDir}/${file.originalname}`,
        );

        res.send({ message: "File caricati con successo", files: filenames });
      }
    },
  );
  app.post(
    Auth.API + ":wapp/upload-layer-zip",
    upload.single("file"),
    async (req, res) => {
      try {
        let wapp = req.params.wapp;
        let token = req.cookies.access_token;
        //if (!token) return res.status(401).json({ error: TOKEN_ERROR });
        let authServer = req.headers.authserver;
        let user = await app.userLogged(
          token,
          authServer,
          req.cookies.refresh_token,
          res,
          wapp,
        );
        if (user == USER_NOT_FOUND) {
          res.status(404).send(USER_NOT_FOUND);
        } else if (user == TOKEN_ERROR) {
          res.status(401).send(TOKEN_ERROR);
        } else if (user == "ERROR" || !user._id) {
          res.status(501).send("ERROR");
        } else if (!req.file) {
          return res.status(400).send("Nessun file caricato.");
        } else {
          const zipFilePath = req.file.path;
          const outputDir = path.join(directory, req.relativeDir);

          await fs.promises.mkdir(outputDir, { recursive: true });

          await new Promise((resolve, reject) => {
            fs.createReadStream(zipFilePath)
              .pipe(unzipper.Extract({ path: outputDir }))
              .on("close", resolve)
              .on("error", reject);
          });

          await fs.promises.unlink(zipFilePath);

          res.send({
            message: "File ZIP estratto con successo",
            content: { path: process.env.SERVER + req.relativeDir + "/" },
          });
        }
      } catch (error) {
        console.error("Errore:", error);
        res.status(500).send("Errore durante l'elaborazione del file ZIP.");
      }
    },
  );

  app.post(
    Auth.API + ":wapp/upload-heriverse-zip",
    upload.single("file"),
    async (req, res) => {
      try {
        let wapp = req.params.wapp;
        let token = req.cookies.access_token;
        //if (!token) return res.status(401).json({ error: TOKEN_ERROR });
        let authServer = req.headers.authserver;
        let user = await app.userLogged(
          token,
          authServer,
          req.cookies.refresh_token,
          res,
          wapp,
        );
        if (user == USER_NOT_FOUND) {
          res.status(404).send(USER_NOT_FOUND);
          return;
        } else if (user == TOKEN_ERROR) {
          res.status(401).send(TOKEN_ERROR);
          return;
        } else if (user == "ERROR" || !user._id) {
          res.status(501).send("ERROR");
          return;
        }
        if (!req.file) {
          return res.status(400).send("Nessun file caricato.");
        } else {
          const zipFilePath = req.file.path;
          const outputDir = path.join(directory, req.relativeDir);

          await fs.promises.mkdir(outputDir, { recursive: true });

          await new Promise((resolve, reject) => {
            fs.createReadStream(zipFilePath)
              .pipe(unzipper.Extract({ path: outputDir }))
              .on("close", resolve)
              .on("error", reject);
          });

          await fs.promises.unlink(zipFilePath);

          const projectFilePath = path.join(outputDir, "project.json");
          const projectFileExists = await fs.promises
            .access(projectFilePath, fs.constants.F_OK)
            .then(() => true)
            .catch(() => false);

          if (!projectFileExists) {
            await fs.promises.rm(outputDir, { recursive: true, force: true });
            return res
              .status(400)
              .send(
                "Il file project.json non è presente nella cartella estratta.",
              );
          }

          const projectFileContent = await fs.promises.readFile(
            projectFilePath,
            "utf8",
          );

          res.send({
            message: "File ZIP estratto con successo",
            content: {
              multigraph: JSON.parse(projectFileContent),
              path: process.env.SERVER + req.relativeDir + "/",
            },
          });
        }
      } catch (error) {
        console.error("Errore:", error);
        res.status(500).send("Errore durante l'elaborazione del file ZIP.");
      }
    },
  );

  app.get("",(req, res)=>{
    res.sendFile(path.join(__dirname, "index.html"));
  });
  
  app.get(Auth.API, (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
  });

  app.use(
    Auth.API + "uploads",
    express.static(path.join(directory, "uploads"), {
      maxAge: "30d",
      setHeaders: (res) => {
        res.setHeader("Cache-Control", "public, max-age=2592000");
      },
    }),
  );

  app.createDatabase = async (dbName) => {
    try {
      const dbList = await nano.db.list();
      if (dbList.includes(dbName)) {
        return;
      }

      const response = await nano.db.create(dbName);
    } catch (err) {
      console.error("Errore durante la creazione del database:", err);
    }
  };

  app.get(Auth.API + "uploads/", (req, res) => {
    console.log(__dirname);
    res.sendFile(path.join(__dirname, "index.html"));
  });

  app.get(Auth.API + ":wapp/token/introspect", async (req, res) => {
    console.log("🔍 Introspect request:");
    console.log("- Headers:", req.headers);
    console.log("- Cookies:", req.cookies);
    console.log("- Params:", req.params);

    // Cerca il token nei cookie o nell'header Authorization
    let token =
      (req.cookies && req.cookies.access_token) ||
      req.headers.authorization?.replace("Bearer ", "") ||
      req.headers.token;
    let wapp = req.params.wapp;

    console.log("- Token found:", token ? "YES" : "NO");
    console.log("- Token value:", token);

    //if (!token) return res.status(401).json({ error: TOKEN_ERROR });
    let authServer = req.headers.authserver;
    let response = await app.userLogged(
      token,
      authServer,
      req.cookies && req.cookies.refresh_token,
      res,
      wapp,
    );
    let r = {
      active: true,
    };
    if (
      response == "ERROR" ||
      response == TOKEN_ERROR ||
      response == USER_NOT_FOUND
    )
      r.active = false;
    res.send(r);
  });

  app.post(Auth.API + ":wapp/scene/", async (req, res) => {
    let O = req.body;
    let token = req.cookies.access_token;
    //if (!token) return res.status(401).json({ error: TOKEN_ERROR });
    let authServer = req.headers.authserver;
    let user = null;
    let wapp = req.params.wapp;
    if (authServer) {
      user = await app.userLogged(
        token,
        authServer,
        req.cookies.refresh_token,
        res,
        wapp,
      );
      if (user == USER_NOT_FOUND) {
        res.status(404).send(USER_NOT_FOUND);
        return;
      } else if (user == TOKEN_ERROR) {
        res.status(401).send(TOKEN_ERROR);
        return;
      } else if (!user._id) {
        res.status(501).send("ERROR");
        return;
      }
    }
    let scene = await app.createScene(
      user._id,
      O.resource_path,
      O.editors,
      O.viewers,
      O.title,
      O.description,
      O.resource_json,
      req.params.wapp,
      O.thumbnail,
      O.tag,
      O.categories,
      O.visibility,
      O.detail_json,
    );
    res.send(scene);
  });

  app.put(Auth.API + ":wapp/scene/", async (req, res) => {
    let O = req.body;
    let token = req.cookies.access_token;
    let wapp = req.params.wapp;
    //if (!token) return res.status(401).json({ error: TOKEN_ERROR });
    let authServer = req.headers.authserver;
    let user = null;
    if (authServer) {
      user = await app.userLogged(
        token,
        authServer,
        req.cookies.refresh_token,
        res,
        wapp,
      );
      if (user == USER_NOT_FOUND) {
        res.status(404).send(USER_NOT_FOUND);
        return;
      } else if (user == TOKEN_ERROR) {
        res.status(401).send(TOKEN_ERROR);
        return;
      } else if (!user._id) {
        res.status(501).send("ERROR");
        return;
      }
    }
    let scene = await app.getScene(O._id, req.params.wapp, false);
    if (!authServer || app.canEditScene(scene, user._id)) {
      scene = await app.updateScene(O, user);
      res.send(scene);
      return;
    } else {
      res.status(401).send("UNAUTHORIZED");
      return;
    }
  });

  app.delete(Auth.API + ":wapp/scene/:id/:rev", async (req, res) => {
    let O = req.body;
    let token = req.cookies.access_token;
    let wapp = req.params.wapp;
    let id = req.params.id;
    let rev = req.params.rev;
    if (!token) return res.status(401).json({ error: TOKEN_ERROR });
    let authServer = req.headers.authserver;
    console.log("DELETE SCENE:", { id, rev, wapp, authServer });
    console.log(authServer);
    let user = null;
    if (authServer) {
      user = await app.userLogged(
        token,
        authServer,
        req.cookies.refresh_token,
        res,
        wapp,
      );
      if (user == USER_NOT_FOUND) {
        res.status(404).send(USER_NOT_FOUND);
        return;
      } else if (user == TOKEN_ERROR) {
        res.status(401).send(TOKEN_ERROR);
        return;
      } else if (!user._id) {
        res.status(501).send("ERROR");
        return;
      }
    }
    let scene = await app.getScene(id, req.params.wapp, false);
    if (app.ownTheScene(scene, user._id)) {
      try {
        scene = await app.deleteScene(scene, rev, user);
        res.status(204).send("Scene deleted");
        return;
      }catch(e){
        console.log(e);
        res.status(500).send("ERROR");
        return;
       }
    } else {
      res.status(401).send("UNAUTHORIZED");
      return;
    }
  });

  app.get(Auth.API + ":wapp/scene/:sceneId", async (req, res) => {
    limit = 16;
    page = 0;
    let wapp = req.params.wapp;
    if (req.query.limit) {
      limit = parseInt(req.query.limit);
    }
    if (req.query.page) {
      page = parseInt(req.query.page);
    }
    let scene = await app.getScene(req.params.sceneId, req.params.wapp);
    if (!scene) {
      res.status(404).send(SCENE_NOT_FOUND);
      return;
    }
    if (scene.visibility == "public") {
      res.send(scene);
      return;
    } else {
      let token = req.cookies.access_token;
      if (!token) return res.status(401).json({ error: TOKEN_ERROR });
      let authServer = req.headers.authserver;
      let user = await app.userLogged(
        token,
        authServer,
        req.cookies.refresh_token,
        res,
        wapp,
      );
      if (user == USER_NOT_FOUND) {
        res.status(404).send(USER_NOT_FOUND);
        return;
      } else if (user == TOKEN_ERROR) {
        res.status(401).send(TOKEN_ERROR);
        return;
      } else if (!user._id) {
        res.status(501).send("ERROR");
        return;
      }
      if (app.canViewScene(scene, user._id)) {
        res.send(scene);
        return;
      }
    }
    res.status(401).send(USER_NOT_AUTHORIZED);
  });

  app.get(Auth.API + "user/:wapp/scenes/", async (req, res) => {
    let token = req.cookies.access_token;
    let wapp = req.params.wapp;
    if (!token) {
      console.log("TOKEN NOT FOUND");
      return res.status(401).json({ error: TOKEN_ERROR });
    }
    let authServer = req.headers.authserver;
    let user = await app.userLogged(
      token,
      authServer,
      req.cookies.refresh_token,
      res,
      wapp,
    );
    let limit = 16;
    let page = 0;
    let dynamicFilters = {};
    for (const key in req.query) {
      if (
        Object.prototype.hasOwnProperty.call(req.query, key) &&
        !["limit", "page", "tag", "categories", "sort"].includes(key)
      ) {
        dynamicFilters[key] = req.query[key];
      }
    }
    let tag = [];
    if (req.query.tag) {
      try {
        tag = req.query.tag.split(",");
      } catch (e) {}
    }
    let categories = [];
    if (req.query.categories) {
      try {
        categories = req.query.categories.split(",");
      } catch (e) {}
    }

    if (req.query.limit) {
      try {
        limit = parseInt(req.query.limit);
      } catch (e) {
        limit = 16;
      }
    }
    if (req.query.page) {
      try {
        page = parseInt(req.query.page);
      } catch (e) {
        page = 0;
      }
    }
    let sort = "_id";
    if (req.query.sort) {
      try {
        sort = req.query["sort"];
      } catch (e) {
        sort = "_id";
      }
    }
    if (user == USER_NOT_FOUND) {
      res.status(404).send(USER_NOT_FOUND);
      return;
    } else if (user == TOKEN_ERROR) {
      res.status(401).send(TOKEN_ERROR);
      return;
    } else if (user == "ERROR" || !user._id) {
      res.status(501).send("ERROR");
      return;
    }

    if (user != null) {
      let scenes = await app.getUserScenes(
        user._id,
        req.params.wapp,
        limit,
        page,
        dynamicFilters,
        tag,
        categories,
        sort,
      );
      res.send(scenes);
      return;
    } else {
      res.status(401, "");
    }
  });

  app.get(Auth.API + ":wapp/user/editor/:sceneId", async (req, res) => {
    let token = req.cookies.access_token;
    console.log(token);
    let wapp = req.params.wapp;
    //if (!token) return res.status(401).json({ error: TOKEN_ERROR });
    let authServer = req.headers.authserver;
    let user = await app.userLogged(
      token,
      authServer,
      req.cookies.refresh_token,
      res,
      wapp,
    );
    let scene = await app.getScene(req.params.sceneId, req.params.wapp, false);
    if (user == USER_NOT_FOUND) {
      res.status(404).send(USER_NOT_FOUND);
      return;
    } else if (user == TOKEN_ERROR) {
      res.status(401).send(TOKEN_ERROR);
      return;
    } else if (user == "ERROR" || !user._id) {
      res.status(501).send("ERROR");
      return;
    }
    if (!scene) {
      res.status(404).send(SCENE_NOT_FOUND);
      return;
    }
    let isEditor = app.canEditScene(scene, user._id);
    res.send(isEditor);
  });

  app.canEditScene = (scene, userId) => {
    if (scene) {
      if (scene.creator === userId) return true;
      if (scene.editors && scene.editors.includes(userId)) return true;
    }
    return false;
  };

  app.ownTheScene = (scene, userId) => {
    console.log("Checking ownership:", { sceneId: scene?._id, userId });
    if (scene && scene.creator === userId) {
      return true;
    }
    return false;
  };

  app.canViewScene = (scene, userId) => {
    if (scene) {
      if (scene.creator && scene.creator._id === userId) {
        return true;
      }
      if (scene.editors && scene.editors.includes(userId)) {
        return true;
      }
      if (scene.viewers && scene.viewers.includes(userId)) {
        return true;
      }
    }
    return false;
  };

  app.userLogged = async (token, authServer, refreshToken, res, wapp) => {
    if (authServer !== "DIGILAB") return "ERROR";

    const tokenEndpoint = process.env.USER_INFO_ENDPOINT;
    let result = {};

    try {
      let response = await fetch(tokenEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization: `Bearer ${token}`,
        },
      });

      console.log("🔑 USER INFO RESPONSE STATUS:", response.status);

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          const clientId =
            process.env[`CLIENT_ID_${wapp}`] || process.env.CLIENT_ID;
          const clientSecret =
            process.env[`CLIENT_SECRET_${wapp}`] || process.env.CLIENT_SECRET;

          const tokenResponse = await fetch(process.env.TOKEN_ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              grant_type: "refresh_token",
              refresh_token: refreshToken,
              client_id: clientId,
              client_secret: clientSecret,
            }),
          });

          const tokenData = await tokenResponse.json();
          if (!tokenData.access_token) {
            console.error("🔑 TOKEN REFRESH FAILED:", tokenData);
            return "TOKEN_ERROR";
          }

          // Aggiorna cookie
          res.cookie("access_token", tokenData.access_token, {
            httpOnly: true,
            secure: false, // cambia in true se usi HTTPS
            sameSite: "lax",
            path: "/",
          });
          res.cookie("refresh_token", tokenData.refresh_token, {
            httpOnly: true,
            secure: false,
            sameSite: "lax",
            path: "/",
          });

          // Ritenta la richiesta user info
          response = await fetch(tokenEndpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded",
              Authorization: `Bearer ${tokenData.access_token}`,
            },
          });
        }

        if (!response.ok) return "TOKEN_ERROR";
      }

      let userInfo = await response.json();
      console.log("🔑 USER INFO:", userInfo);

      if (!userInfo.user) {
        userInfo = {
          user: {
            email: userInfo.email,
            name: userInfo.name,
            given_name: userInfo.given_name,
            family_name: userInfo.family_name,
            username: userInfo.preferred_username,
            sub: userInfo.sub,
            email_verified: userInfo.email_verified,
          },
        };
      }

      result = { active: true, ...userInfo };
    } catch (error) {
      console.error("🔑 ERRORE USER INFO:", error);
      return "ERROR";
    }

    if (!result?.active || !result.user?.email) {
      return "TOKEN_ERROR";
    }

    const email = result.user.email.trim().toLowerCase();
    const userId = `user:${email}`;

    try {
      const existingUser = await db.get(userId);
      console.log("👤 Utente esistente:", existingUser.email);
      return existingUser;
    } catch (err) {
      if (err.status !== 404) {
        console.error("❌ Errore lettura utente:", err);
        return "ERROR";
      }

      const u = result.user;
      const newUser = {
        _id: userId,
        type: "user",
        email,
        name: u.given_name || u.name || "",
        surname: u.family_name || "",
        username: u.preferred_username || u.username || "",
        oidc_sub: u.sub || "",
        email_verified: !!u.email_verified,
        created_at: new Date().toISOString(),
      };

      try {
        const resp = await db.put(newUser);
        newUser._rev = resp.rev;
        console.log("✅ Utente creato:", newUser.email);
        return newUser;
      } catch (conflictErr) {
        if (conflictErr.status === 409) {
          // Qualcun altro lo ha appena creato
          console.warn("⚠️ Conflict: utente già creato, lo recupero...");
          return await db.get(userId);
        }
        console.error("❌ Errore creazione utente:", conflictErr);
        return "ERROR";
      }
    }
  };

  app.get(Auth.API + ":wapp/scenes", async (req, res) => {
    let limit = 16;
    let page = 0;
    let dynamicFilters = {};
    for (const key in req.query) {
      if (
        Object.prototype.hasOwnProperty.call(req.query, key) &&
        !["limit", "page", "tag", "categories", "sort"].includes(key)
      ) {
        dynamicFilters[key] = req.query[key];
      }
    }
    let tag = [];
    if (req.query.tag) {
      try {
        tag = req.query.tag.split(",");
      } catch (e) {}
    }
    let sort = "_id";
    if (req.query.sort) {
      try {
        sort = req.query["sort"];
      } catch (e) {
        sort = "_id";
      }
    }
    let categories = [];
    if (req.query.categories) {
      try {
        categories = req.query.categories.split(",");
      } catch (e) {}
    }

    if (req.query.limit) {
      try {
        limit = parseInt(req.query.limit);
      } catch (e) {
        limit = 16;
      }
    }
    if (req.query.page) {
      try {
        page = parseInt(req.query.page);
      } catch (e) {
        page = 0;
      }
    }
    let scenes = await app.getScenes(
      req.params.wapp,
      limit,
      page,
      dynamicFilters,
      tag,
      categories,
      sort,
    );
    res.send(scenes);
  });

  app.get(Auth.API + ":wapp/users", async (req, res) => {
    let token = req.cookies.access_token;
    let wapp = req.params.wapp;
    //if (!token) return res.status(401).json({ error: TOKEN_ERROR });
    let authServer = req.headers.authserver;

    let user = await app.userLogged(
      token,
      authServer,
      req.cookies.refresh_token,
      res,
      wapp,
    );
    if (user == USER_NOT_FOUND) {
      return res.status(404).send(USER_NOT_FOUND);
    } else if (user == TOKEN_ERROR) {
      return res.status(401).send(TOKEN_ERROR);
    } else if (user == "ERROR" || !user._id) {
      return res.status(501).send("ERROR");
    }

    let email = req.query.email;

    let selector = {
      type: "user",
    };

    if (email) {
      selector.email = {
        $regex: "(?i)" + email,
      };
    }

    try {
      let users = await db.find({
        selector: selector,
        limit: 5,
        fields: ["_id", "name", "surname", "email"],
      });

      res.send({
        docs: users.docs,
      });
    } catch (err) {
      console.error("Errore durante il recupero degli utenti:", err);
      res.status(500).send("Errore durante il recupero degli utenti.");
    }
  });

  app.get(Auth.API + ":wapp/tag", async (req, res) => {
    let selector = {
      type: "tag",
      wapp: req.params.wapp,
    };
    let tag = await db.find({
      selector: selector,
      fields: ["tag"],
    });
    let tag_array = [];
    if (tag.docs && tag.docs.length > 0) {
      for (_tag in tag.docs) {
        tag_array.push(tag.docs[_tag].tag);
      }
    }
    res.send(tag_array);
  });

  app.get(Auth.API + ":wapp/categories", async (req, res) => {
    let selector = {
      type: "category",
      wapp: req.params.wapp,
    };
    let categories = await db.find({
      selector: selector,
      fields: ["category"],
    });
    let categories_array = [];
    if (categories.docs && categories.docs.length > 0) {
      for (_category in categories.docs) {
        categories_array.push(categories.docs[_category].category);
      }
    }
    res.send(categories_array);
  });

  app.getScene = async (sceneId, wapp, withUser = true) => {
    try {
      let scene = await db.get(sceneId);
      if (scene.wapp !== wapp) {
        return;
      }
      if (withUser && scene.creator) {
        const creatorDetails = await db.find({
          selector: {
            _id: scene.creator,
          },
          fields: ["_id", "name", "surname", "email"],
        });
        scene.creator = creatorDetails.docs[0];
      }

      if (withUser && scene.editors && scene.editors.length > 0) {
        const editorDetails = await db.find({
          selector: {
            _id: { $in: scene.editors },
          },
          fields: ["_id", "name", "surname", "email"],
        });
        scene.editors = editorDetails.docs;
      }
      if (withUser && scene.viewers && scene.viewers.length > 0) {
        const viewerDetails = await db.find({
          selector: {
            _id: { $in: scene.viewers },
          },
          fields: ["_id", "name", "surname", "email"],
        });
        scene.viewers = viewerDetails.docs;
      }
      return scene;
    } catch (err) {
      return err;
    }
  };

  app.getScenegraph = async (sceneId) => {
    return db.get(sceneId);
  };

  app.getScenes = async (
    wapp,
    results_for_page = 16,
    page = 0,
    dynamicFilters,
    tag,
    categories,
    sort,
  ) => {
    let scenes = [];
    let skip = page * results_for_page;
    let selector = {
      type: "scene",
      visibility: "public",
      wapp: wapp,
    };
    let pre = "";
    if (wapp == "manuscripts") pre = "details.";
    if (dynamicFilters && Object.keys(dynamicFilters).length > 0) {
      for (const key in dynamicFilters) {
        if (Object.prototype.hasOwnProperty.call(dynamicFilters, key)) {
          if (key === "title" && wapp === "manuscripts") {
            const pattern = "(?i)" + dynamicFilters[key];
            selector["$or"] = [
              { [pre + "title-it"]: { $regex: pattern } },
              { [pre + "title-en"]: { $regex: pattern } },
            ];
          } else {
            selector[pre + `${key}`] = {
              $regex: "(?i)" + dynamicFilters[key],
            };
          }
        }
      }
    }

    if (tag != null && tag.length > 0) {
      selector.tag = {
        $in: tag.map((t) => t.toLowerCase()),
      };
    }
    if (categories != null && categories.length > 0) {
      selector.categories = {
        $in: categories.map((t) => t.toLowerCase()),
      };
    }
    try {
      await db.createIndex({
        index: { fields: [sort] },
      });
      scenes = await db.find({
        selector: selector,
        limit: results_for_page + 1,
        skip: skip,
        sort: [{ [sort]: "asc" }],
      });
      const hasNextPage = scenes.docs.length > results_for_page;
      const docs = hasNextPage
        ? scenes.docs.slice(0, results_for_page)
        : scenes.docs;
      let pagination = {
        hasNextPage: hasNextPage,
        nextPage: null,
        hasPrevPage: page > 0,
        prevPage: null,
        actualPage: page,
      };
      if (hasNextPage) {
        pagination.nextPage = page + 1;
      }

      if (page > 0) {
        pagination.prevPage = page - 1;
      }

      return {
        docs: docs,
        pagination: pagination,
      };
    } catch (err) {
      return err;
    }
  };

  app.getUserScenes = async (
    userId,
    wapp,
    results_for_page = 16,
    page = 0,
    dynamicFilters,
    tag,
    categories,
    sort = "_id",
  ) => {
    let skip = page * results_for_page;
    let scenes = [];
    let baseSelector = {
      type: "scene",
      wapp: wapp,
      $or: [
        { creator: userId },
        {
          editors: { $elemMatch: { $eq: userId } },
        },
        {
          viewers: { $elemMatch: { $eq: userId } },
        },
      ],
    };
    let pre = "";
    if (wapp == "manuscripts") pre = "details.";

    let andFilters = [];
    if (dynamicFilters && Object.keys(dynamicFilters).length > 0) {
      for (const key in dynamicFilters) {
        if (key === "title" && wapp === "manuscripts") {
          const pattern = "(?i)" + dynamicFilters[key];
          andFilters.push({
            $or: [
              { [pre + "title-it"]: { $regex: pattern } },
              { [pre + "title-en"]: { $regex: pattern } },
            ],
          });
        } else {
          andFilters.push({
            [pre + `${key}`]: { $regex: "(?i)" + dynamicFilters[key] },
          });
        }
      }
    }

    let selector;
    if (andFilters.length > 0) {
      selector = {
        $and: [baseSelector, ...andFilters],
      };
    } else {
      selector = baseSelector;
    }
    if (tag != null && tag.length > 0) {
      selector.tag = {
        $in: tag.map((t) => t.toLowerCase()),
      };
    }
    if (categories != null && categories.length > 0) {
      selector.categories = {
        $in: categories.map((t) => t.toLowerCase()),
      };
    }
    try {
      await db.createIndex({
        index: { fields: [sort] },
      });
      scenes = await db.find({
        selector: selector,
        limit: results_for_page + 1,
        skip: skip,
        sort: [{ [sort]: "asc" }],
      });
      const hasNextPage = scenes.docs.length > results_for_page;
      const docs = hasNextPage
        ? scenes.docs.slice(0, results_for_page)
        : scenes.docs;
      let pagination = {
        hasNextPage: hasNextPage,
        nextPage: null,
        hasPrevPage: page > 0,
        prevPage: null,
        actualPage: page,
      };
      if (hasNextPage) {
        pagination.nextPage = page + 1;
      }

      if (page > 0) {
        pagination.prevPage = page - 1;
      }

      return {
        docs: docs,
        pagination: pagination,
      };
    } catch (err) {
      return err;
    }
  };

  app.createScene = async (
    creatorId,
    path,
    editors,
    viewers,
    title,
    description,
    resource_json,
    wapp,
    thumbnail,
    tag,
    categories,
    visibility,
    detail_json,
  ) => {
    try {
      const sceneDoc = {
        _id: `scene:${uuidv4()}`,
        type: "scene",
        creator: creatorId,
        resource_path: path,
        editors: editors.map((editorId) => editorId),
        viewers: viewers.map((viewerId) => viewerId),
        title: title,
        description: description,
        resource_json: resource_json,
        details: detail_json,
        wapp: wapp,
        thumbnail: thumbnail,
        tag: tag.map((t) => t.toLowerCase()),
        categories: categories.map((t) => t.toLowerCase()),
        visibility: visibility,
        created_at: new Date(Date.now()).toLocaleString(),
      };
      const response = await db.put(sceneDoc);
      return sceneDoc;
    } catch (err) {
      console.error("Errore durante la creazione della scena:", err);
      return err;
    }
  };

  app.updateScene = async (updated_scene) => {
    try {
      const scene = await db.get(updated_scene["_id"]);
      Object.assign(scene, updated_scene);
      const response = await db.put(scene);
      if (response.ok) {
        updated_scene["_rev"] = response.rev;
      }
      return updated_scene;
    } catch (err) {
      return err;
    }
  };
};

  app.deleteScene = async (scene, rev, user) => {
    try {
      await db.remove(scene._id, rev);
      return true;
    } catch (err) {
      console.error("Errore durante la cancellazione della scena:", err);
      return err;
    }
  };

// Inizializza il modulo Auth con l'app Express
Auth.init(app);

// Configurazione HTTPS
const httpsKeyPath = path.join(__dirname, "../certs/server.key");
const httpsCertPath = path.join(__dirname, "../certs/server.crt");

// Controlla se esistono i certificati HTTPS
const httpsAvailable =
  fs.existsSync(httpsKeyPath) && fs.existsSync(httpsCertPath);

if (httpsAvailable) {
  const httpsOptions = {
    key: fs.readFileSync(httpsKeyPath),
    cert: fs.readFileSync(httpsCertPath),
  };

  // Avvia il server HTTPS sulla porta 3001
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

// Avvia anche il server HTTP sulla porta 3000
app.listen(PORT, "0.0.0.0", () => {
  console.log(`🌐 HTTP Server listening on port ${PORT}`);
  console.log(`📱 HTTP URL: http://localhost:${PORT}`);
});

module.exports = Auth;
