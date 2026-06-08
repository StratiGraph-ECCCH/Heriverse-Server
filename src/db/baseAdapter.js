class BaseDbAdapter {
  async findOrCreateUser() {
    throw new Error("findOrCreateUser not implemented");
  }

  async findUsersByEmail() {
    throw new Error("findUsersByEmail not implemented");
  }

  async getTags() {
    throw new Error("getTags not implemented");
  }

  async getCategories() {
    throw new Error("getCategories not implemented");
  }

  async getScene() {
    throw new Error("getScene not implemented");
  }

  async getScenegraph() {
    throw new Error("getScenegraph not implemented");
  }

  async getScenes() {
    throw new Error("getScenes not implemented");
  }

  async getUserScenes() {
    throw new Error("getUserScenes not implemented");
  }

  async createScene() {
    throw new Error("createScene not implemented");
  }

  async updateScene() {
    throw new Error("updateScene not implemented");
  }

  async deleteScene() {
    throw new Error("deleteScene not implemented");
  }
}

module.exports = {
  BaseDbAdapter,
};
