const registerAuthRoutes = ({ app, apiBasePath, controller }) => {
  app.post(apiBasePath + "logout", controller.logoutHandler);
  app.post(apiBasePath + ":wapp/token/refresh", controller.refreshTokenHandler);
  app.post(apiBasePath + ":wapp/token", controller.tokenHandler);
  app.get(apiBasePath + ":wapp/token/introspect", controller.introspectHandler);
};

module.exports = {
  registerAuthRoutes,
};
