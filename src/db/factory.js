const { PouchDbAdapter } = require("./pouchDbAdapter");

const createDbAdapter = ({ provider = "pouchdb", env, agent }) => {
  const normalizedProvider = String(provider).toLowerCase();

  if (normalizedProvider === "pouchdb") {
    return new PouchDbAdapter({ env, agent });
  }

  throw new Error(`Unsupported DB_PROVIDER: ${provider}`);
};

module.exports = {
  createDbAdapter,
};
