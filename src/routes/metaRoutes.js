const { createMetaController } = require("../controllers/metaController");

const registerMetaRoutes = ({ app, apiBasePath, dbAdapter }) => {
  const controller = createMetaController({ dbAdapter });

  app.get(apiBasePath + ":wapp/tag", controller.listTagsHandler);
  app.get(apiBasePath + ":wapp/categories", controller.listCategoriesHandler);
};

module.exports = {
  registerMetaRoutes,
};
