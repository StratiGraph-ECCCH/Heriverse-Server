const { createAuthController } = require("./controllers/authController");
const { registerAuthRoutes: registerAuthRoutesMap } = require("./routes/authRoutes");

const registerAuthRoutes = ({ app, apiBasePath, dbAdapter, constants }) => {
  const controller = createAuthController({
    dbAdapter,
    constants,
  });

  registerAuthRoutesMap({
    app,
    apiBasePath,
    controller,
  });

  return {
    userLogged: controller.userLogged,
  };
};

module.exports = {
  registerAuthRoutes,
};
