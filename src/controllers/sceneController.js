const { createResolveUser, parseListQuery } = require("../routes/helpers/routeHelpers");
const {
  createGetScene,
  canEditScene,
  ownTheScene,
  canViewScene,
} = require("../routes/helpers/sceneAccess");
const { handleAdapterError } = require("./helpers/adapterError");

const createSceneController = ({ dbAdapter, constants, userLogged }) => {
  const { TOKEN_ERROR, SCENE_NOT_FOUND, USER_NOT_AUTHORIZED } = constants;
  const resolveUser = createResolveUser({ userLogged, constants });
  const getScene = createGetScene({ dbAdapter });

  const createSceneHandler = async (req, res) => {
    const body = req.body;
    const wapp = req.params.wapp;

    if (!req.headers.authserver) {
      return res.status(401).send("UNAUTHORIZED");
    }

    const user = await resolveUser(req, res, wapp);
    if (!user) return;

    try {
      const scene = await dbAdapter.createScene({
        creatorId: user._id,
        path: body.resource_path,
        editors: body.editors,
        viewers: body.viewers,
        title: body.title,
        description: body.description,
        resource_json: body.resource_json,
        wapp,
        thumbnail: body.thumbnail,
        tag: body.tag,
        categories: body.categories,
        visibility: body.visibility,
        detail_json: body.detail_json,
      });

      res.send(scene);
    } catch (error) {
      handleAdapterError(res, error);
    }
  };

  const updateSceneHandler = async (req, res) => {
    const body = req.body;
    const wapp = req.params.wapp;
    let user = null;

    if (req.headers.authserver) {
      user = await resolveUser(req, res, wapp);
      if (!user) return;
    }

    try {
      let scene = await getScene(body._id, wapp, false);
      if (!req.headers.authserver || canEditScene(scene, user._id)) {
        scene = await dbAdapter.updateScene(body);
        res.send(scene);
        return;
      }

      res.status(401).send("UNAUTHORIZED");
    } catch (error) {
      handleAdapterError(res, error, { notFoundMessage: SCENE_NOT_FOUND });
    }
  };

  const deleteSceneHandler = async (req, res) => {
    const token = req.cookies.access_token;
    const wapp = req.params.wapp;
    const id = req.params.id;
    const rev = req.params.rev;
    if (!token) return res.status(401).json({ error: TOKEN_ERROR });

    if (!req.headers.authserver) {
      return res.status(401).send("UNAUTHORIZED");
    }

    const user = await resolveUser(req, res, wapp);
    if (!user) return;

    try {
      const scene = await getScene(id, wapp, false);
      if (ownTheScene(scene, user._id)) {
        await dbAdapter.deleteScene(scene, rev);
        res.status(204).send("Scene deleted");
        return;
      }

      res.status(401).send("UNAUTHORIZED");
    } catch (error) {
      handleAdapterError(res, error, { notFoundMessage: SCENE_NOT_FOUND });
    }
  };

  const getSceneHandler = async (req, res) => {
    const wapp = req.params.wapp;
    try {
      const scene = await getScene(req.params.sceneId, wapp);
      if (!scene) {
        res.status(404).send(SCENE_NOT_FOUND);
        return;
      }

      if (scene.visibility == "public") {
        res.send(scene);
        return;
      }

      const token = req.cookies.access_token;
      if (!token) return res.status(401).json({ error: TOKEN_ERROR });

      const user = await resolveUser(req, res, wapp);
      if (!user) return;

      if (canViewScene(scene, user._id)) {
        res.send(scene);
        return;
      }

      res.status(401).send(USER_NOT_AUTHORIZED);
    } catch (error) {
      handleAdapterError(res, error, { notFoundMessage: SCENE_NOT_FOUND });
    }
  };

  const getUserScenesHandler = async (req, res) => {
    const token = req.cookies.access_token;
    const wapp = req.params.wapp;

    if (!token) {
      console.log("TOKEN NOT FOUND");
      return res.status(401).json({ error: TOKEN_ERROR });
    }

    const user = await resolveUser(req, res, wapp);
    if (!user) return;

    const { limit, page, sort, dynamicFilters, tag, categories } = parseListQuery(
      req.query,
    );

    try {
      const scenes = await dbAdapter.getUserScenes(
        user._id,
        wapp,
        limit,
        page,
        dynamicFilters,
        tag,
        categories,
        sort,
      );

      res.send(scenes);
    } catch (error) {
      handleAdapterError(res, error);
    }
  };

  const isEditorHandler = async (req, res) => {
    const wapp = req.params.wapp;
    const user = await resolveUser(req, res, wapp);
    if (!user) return;

    try {
      const scene = await getScene(req.params.sceneId, wapp, false);
      if (!scene) {
        res.status(404).send(SCENE_NOT_FOUND);
        return;
      }

      const isEditor = canEditScene(scene, user._id);
      res.send(isEditor);
    } catch (error) {
      handleAdapterError(res, error, { notFoundMessage: SCENE_NOT_FOUND });
    }
  };

  const listScenesHandler = async (req, res) => {
    const { limit, page, sort, dynamicFilters, tag, categories } = parseListQuery(
      req.query,
    );
    try {
      const scenes = await dbAdapter.getScenes(
        req.params.wapp,
        limit,
        page,
        dynamicFilters,
        tag,
        categories,
        sort,
      );

      res.send(scenes);
    } catch (error) {
      handleAdapterError(res, error);
    }
  };

  return {
    createSceneHandler,
    updateSceneHandler,
    deleteSceneHandler,
    getSceneHandler,
    getUserScenesHandler,
    isEditorHandler,
    listScenesHandler,
  };
};

module.exports = {
  createSceneController,
};
