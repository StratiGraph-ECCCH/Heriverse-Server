const { LocalStorageAdapter } = require("./localStorageAdapter");
const { S3StorageAdapter } = require("./s3StorageAdapter");

const createStorageAdapter = ({ provider = "local", directory, env }) => {
  const normalizedProvider = String(provider).toLowerCase();

  if (normalizedProvider === "local") {
    return new LocalStorageAdapter({ directory, env });
  }

  if (normalizedProvider === "s3") {
    return new S3StorageAdapter({ directory, env });
  }

  throw new Error(`Unsupported FILE_PROVIDER: ${provider}`);
};

module.exports = {
  createStorageAdapter,
};
