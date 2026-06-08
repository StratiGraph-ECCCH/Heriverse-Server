const createGetScene = ({ dbAdapter }) => {
  return async (sceneId, wapp, withUser = true) => {
    return dbAdapter.getScene(sceneId, wapp, withUser);
  };
};

const canEditScene = (scene, userId) => {
  if (scene) {
    if (scene.creator === userId) return true;
    if (scene.editors && scene.editors.includes(userId)) return true;
  }
  return false;
};

const ownTheScene = (scene, userId) => {
  return !!(scene && scene.creator === userId);
};

const canViewScene = (scene, userId) => {
  if (scene) {
    if (scene.creator && scene.creator._id === userId) {
      return true;
    }
    if (scene.editors && scene.editors.includes(userId)) {
      return true;
    }
    if (scene.viewers && scene.viewers.includes(userId)) {
      return true;
    }
  }
  return false;
};

module.exports = {
  createGetScene,
  canEditScene,
  ownTheScene,
  canViewScene,
};
