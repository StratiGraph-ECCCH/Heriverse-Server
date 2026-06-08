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
          path: storageAdapter.getPublicDirUrl(process.env.SERVER, req.relativeDir),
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
          path: storageAdapter.getPublicDirUrl(process.env.SERVER, req.relativeDir),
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

  return {
    uploadFilesHandler,
    uploadLayerZipHandler,
    uploadHeriverseZipHandler,
    indexHandler,
  };
};

module.exports = {
  createFileController,
};
