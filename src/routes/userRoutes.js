const { createUserController } = require("../controllers/userController");

const registerUserRoutes = ({
  app,
  apiBasePath,
  dbAdapter,
  constants,
  userLogged,
}) => {
  const controller = createUserController({
    dbAdapter,
    constants,
    userLogged,
  });

  app.get(apiBasePath + ":wapp/users", controller.listUsersHandler);
};

module.exports = {
  registerUserRoutes,
};
