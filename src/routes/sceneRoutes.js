const { createSceneController } = require("../controllers/sceneController");

const registerSceneRoutes = ({
  app,
  apiBasePath,
  dbAdapter,
  constants,
  userLogged,
}) => {
  const controller = createSceneController({
    dbAdapter,
    constants,
    userLogged,
  });

  app.post(apiBasePath + ":wapp/scene/", controller.createSceneHandler);
  app.put(apiBasePath + ":wapp/scene/", controller.updateSceneHandler);
  app.delete(
    apiBasePath + ":wapp/scene/:id/:rev",
    controller.deleteSceneHandler,
  );
  app.get(apiBasePath + ":wapp/scene/:sceneId", controller.getSceneHandler);
  app.get(apiBasePath + "user/:wapp/scenes/", controller.getUserScenesHandler);
  app.get(
    apiBasePath + ":wapp/user/editor/:sceneId",
    controller.isEditorHandler,
  );
  app.get(apiBasePath + ":wapp/scenes", controller.listScenesHandler);
};

module.exports = {
  registerSceneRoutes,
};
