const path = require("path");
const express = require("express");
const { createFileController } = require("../controllers/fileController");

const registerFileRoutes = ({
  app,
  apiBasePath,
  storageAdapter,
  legacyUploadsDir,
  upload,
  constants,
  userLogged,
}) => {
  const controller = createFileController({
    storageAdapter,
    constants,
    userLogged,
  });

  app.post(
    apiBasePath + ":wapp/upload",
    upload.array("files", 10),
    controller.uploadFilesHandler,
  );

  app.post(
    apiBasePath + ":wapp/upload-layer-zip",
    upload.single("file"),
    controller.uploadLayerZipHandler,
  );

  app.post(
    apiBasePath + ":wapp/upload-heriverse-zip",
    upload.single("file"),
    controller.uploadHeriverseZipHandler,
  );

  app.get(apiBasePath + ":wapp/files/asset", controller.assetRedirectHandler);

  app.get("", controller.indexHandler);
  app.get(apiBasePath, controller.indexHandler);

  app.use(
    apiBasePath + "uploads",
    express.static(legacyUploadsDir || storageAdapter.getUploadsRootDir(), {
      maxAge: "30d",
      setHeaders: (response) => {
        response.setHeader("Cache-Control", "public, max-age=2592000");
      },
    }),
  );

  app.get(apiBasePath + "uploads/", controller.indexHandler);
};

module.exports = {
  registerFileRoutes,
};
