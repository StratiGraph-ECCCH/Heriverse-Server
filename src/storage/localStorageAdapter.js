const fs = require("fs");
const path = require("path");
const multer = require("multer");
const unzipper = require("unzipper");
const { BaseStorageAdapter } = require("./baseStorageAdapter");

class LocalStorageAdapter extends BaseStorageAdapter {
  constructor({ directory }) {
    super();
    this.directory = directory;
  }

  createUpload() {
    const storage = multer.diskStorage({
      destination: (req, file, cb) => {
        if (!req.relativeDir) {
          const uniqueFolder = Date.now() + "-" + Math.round(Math.random() * 1e9);
          req.relativeDir = path.join("uploads", uniqueFolder);
          req.absoluteDir = path.join(this.directory, "uploads", uniqueFolder);
          fs.mkdirSync(req.absoluteDir, { recursive: true });
        }

        cb(null, req.absoluteDir);
      },
      filename: (req, file, cb) => {
        cb(null, file.originalname);
      },
    });

    return multer({
      storage,
      limits: { fileSize: 3000 * 1024 * 1024 },
    });
  }

  async extractZip(zipFilePath, outputDir) {
    await fs.promises.mkdir(outputDir, { recursive: true });

    await new Promise((resolve, reject) => {
      fs.createReadStream(zipFilePath)
        .pipe(unzipper.Extract({ path: outputDir }))
        .on("close", resolve)
        .on("error", reject);
    });

    await fs.promises.unlink(zipFilePath);
  }

  async getHeriverseProject(outputDir) {
    const projectFilePath = path.join(outputDir, "project.json");
    const exists = await fs.promises
      .access(projectFilePath, fs.constants.F_OK)
      .then(() => true)
      .catch(() => false);

    if (!exists) {
      await fs.promises.rm(outputDir, { recursive: true, force: true });
      return null;
    }

    const projectFileContent = await fs.promises.readFile(projectFilePath, "utf8");
    return JSON.parse(projectFileContent);
  }

  mapUploadedFiles(baseUrl, relativeDir, files) {
    const cleanBaseUrl = baseUrl ? baseUrl.replace(/\/$/, "") : "";
    return files.map((file) => `${cleanBaseUrl}/${relativeDir}/${file.originalname}`);
  }

  getOutputDir(relativeDir) {
    return path.join(this.directory, relativeDir);
  }

  getUploadsRootDir() {
    return path.join(this.directory, "uploads");
  }

  getPublicDirUrl(baseUrl, relativeDir) {
    const cleanBaseUrl = baseUrl ? baseUrl.replace(/\/$/, "") : "";
    return `${cleanBaseUrl}/${relativeDir}/`;
  }
}

module.exports = {
  LocalStorageAdapter,
};
