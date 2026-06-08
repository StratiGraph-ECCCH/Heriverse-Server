const { registerSceneRoutes } = require("./sceneRoutes");
const { registerUserRoutes } = require("./userRoutes");
const { registerMetaRoutes } = require("./metaRoutes");

const registerApiRoutes = ({
  app,
  apiBasePath,
  dbAdapter,
  constants,
  userLogged,
}) => {
  registerSceneRoutes({
    app,
    apiBasePath,
    dbAdapter,
    constants,
    userLogged,
  });

  registerUserRoutes({
    app,
    apiBasePath,
    dbAdapter,
    constants,
    userLogged,
  });

  registerMetaRoutes({
    app,
    apiBasePath,
    dbAdapter,
  });
};

module.exports = {
  registerApiRoutes,
};
