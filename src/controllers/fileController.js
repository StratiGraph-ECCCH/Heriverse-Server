const path = require("path");
const { createResolveUser } = require("../routes/helpers/routeHelpers");

const createFileController = ({ storageAdapter, constants, userLogged }) => {
  const resolveUser = createResolveUser({ userLogged, constants });

  const uploadFilesHandler = async (req, res) => {
    const user = await resolveUser(req, res, req.params.wapp);
    if (!user) return;

    if (!req.files || req.files.length === 0) {
      return res.status(400).send("Nessun file caricato.");
    }

    const filenames = await storageAdapter.mapUploadedFiles(
      process.env.SERVER,
      req.relativeDir,
      req.files,
      req.params.wapp
    );

    res.send({ message: "File caricati con successo", files: filenames });
  };

  const uploadLayerZipHandler = async (req, res) => {
    try {
      const user = await resolveUser(req, res, req.params.wapp);
      if (!user) return;

      if (!req.file) {
        return res.status(400).send("Nessun file caricato.");
      }

      const zipFilePath = req.file.path;
      const outputDir = storageAdapter.getOutputDir(req.relativeDir);
      await storageAdapter.extractZip(zipFilePath, outputDir);

      res.send({
        message: "File ZIP estratto con successo",
        content: {
          path: storageAdapter.getPublicDirUrl(process.env.SERVER, req.relativeDir, req.params.wapp),
        },
      });
    } catch (error) {
      console.error("Errore:", error);
      res.status(500).send("Errore durante l'elaborazione del file ZIP.");
    }
  };

  const uploadHeriverseZipHandler = async (req, res) => {
    try {
      const user = await resolveUser(req, res, req.params.wapp);
      if (!user) return;

      if (!req.file) {
        return res.status(400).send("Nessun file caricato.");
      }

      const zipFilePath = req.file.path;
      const outputDir = storageAdapter.getOutputDir(req.relativeDir);
      await storageAdapter.extractZip(zipFilePath, outputDir);

      const multigraph = await storageAdapter.getHeriverseProject(outputDir);
      if (!multigraph) {
        return res
          .status(400)
          .send("Il file project.json non e presente nella cartella estratta.");
      }

      res.send({
        message: "File ZIP estratto con successo",
        content: {
          multigraph,
          path: storageAdapter.getPublicDirUrl(process.env.SERVER, req.relativeDir, req.params.wapp),
        },
      });
    } catch (error) {
      console.error("Errore:", error);
      res.status(500).send("Errore durante l'elaborazione del file ZIP.");
    }
  };

  const indexHandler = (req, res) => {
    res.sendFile(path.join(__dirname, "..", "index.html"));
  };

  const assetRedirectHandler = async (req, res) => {
  const key = req.query.key;
  if (!key) return res.status(400).json({ error: "Missing key parameter" });
  try {
    if (storageAdapter.isProxyStream) {
      const { body, contentType, contentLength } = await storageAdapter.getObjectStream(key);
      if (contentType) res.setHeader("Content-Type", contentType);
      if (contentLength) res.setHeader("Content-Length", String(contentLength));
      res.setHeader("Cache-Control", "private, max-age=3600");
      return body.pipe(res);
    }
    const url = await storageAdapter.getPresignedUrl(key);
    res.redirect(302, url);
  } catch (err) {
    res.status(500).json({ error: "Failed to serve asset", message: err.message });
  }
};

  return {
    uploadFilesHandler,
    uploadLayerZipHandler,
    uploadHeriverseZipHandler,
    indexHandler,
    assetRedirectHandler,
  };
};

module.exports = {
  createFileController,
};
