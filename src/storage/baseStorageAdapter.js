class BaseStorageAdapter {
  createUpload() {
    throw new Error("createUpload not implemented");
  }

  async extractZip() {
    throw new Error("extractZip not implemented");
  }

  async getHeriverseProject() {
    throw new Error("getHeriverseProject not implemented");
  }

  mapUploadedFiles() {
    throw new Error("mapUploadedFiles not implemented");
  }

  getOutputDir() {
    throw new Error("getOutputDir not implemented");
  }

  getUploadsRootDir() {
    throw new Error("getUploadsRootDir not implemented");
  }

  getPublicDirUrl() {
    throw new Error("getPublicDirUrl not implemented");
  }
}

module.exports = {
  BaseStorageAdapter,
};
