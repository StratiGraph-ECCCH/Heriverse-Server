const PouchDB = require("pouchdb");
const { v4: uuidv4 } = require("uuid");
const { BaseDbAdapter } = require("./baseAdapter");

PouchDB.plugin(require("pouchdb-find"));

class PouchDbAdapter extends BaseDbAdapter {
  constructor({ env, agent }) {
    super();
    this.db = new PouchDB(
      env.DB_HTTP_PROTOCOL + env.DB_USER + ":" + env.DB_PASSWORD + "@" + env.DB_PATH,
      {
        fetch: (url, opts) => {
          opts.agent = agent;
          return PouchDB.fetch(url, opts);
        },
      },
    );
  }

  async findOrCreateUser(userInfo) {
    const email = userInfo.email.trim().toLowerCase();
    const userId = `user:${email}`;

    try {
      const existingUser = await this.db.get(userId);
      console.log("👤 Utente esistente:", existingUser.email);
      return existingUser;
    } catch (err) {
      if (err.status !== 404) {
        throw err;
      }

      const newUser = {
        _id: userId,
        type: "user",
        email,
        name: userInfo.given_name || userInfo.name || "",
        surname: userInfo.family_name || "",
        username: userInfo.preferred_username || userInfo.username || "",
        oidc_sub: userInfo.sub || "",
        email_verified: !!userInfo.email_verified,
        created_at: new Date().toISOString(),
      };

      try {
        const resp = await this.db.put(newUser);
        newUser._rev = resp.rev;
        console.log("✅ Utente creato:", newUser.email);
        return newUser;
      } catch (conflictErr) {
        if (conflictErr.status === 409) {
          console.warn("⚠️ Conflict: utente gia creato, lo recupero...");
          return await this.db.get(userId);
        }
        throw conflictErr;
      }
    }
  }

  async findUsersByEmail(email) {
    const selector = {
      type: "user",
    };

    if (email) {
      selector.email = {
        $regex: "(?i)" + email,
      };
    }

    return this.db.find({
      selector,
      limit: 5,
      fields: ["_id", "name", "surname", "email"],
    });
  }

  async getTags(wapp) {
    const tag = await this.db.find({
      selector: {
        type: "tag",
        wapp,
      },
      fields: ["tag"],
    });

    const tagArray = [];
    if (tag.docs && tag.docs.length > 0) {
      for (const t of tag.docs) {
        tagArray.push(t.tag);
      }
    }

    return tagArray;
  }

  async getCategories(wapp) {
    const categories = await this.db.find({
      selector: {
        type: "category",
        wapp,
      },
      fields: ["category"],
    });

    const categoriesArray = [];
    if (categories.docs && categories.docs.length > 0) {
      for (const c of categories.docs) {
        categoriesArray.push(c.category);
      }
    }

    return categoriesArray;
  }

  async getScene(sceneId, wapp, withUser = true) {
    try {
      const scene = await this.db.get(sceneId);
      if (scene.wapp !== wapp) {
        return;
      }

      if (withUser && scene.creator) {
        const creatorDetails = await this.db.find({
          selector: {
            _id: scene.creator,
          },
          fields: ["_id", "name", "surname", "email"],
        });
        scene.creator = creatorDetails.docs[0];
      }

      if (withUser && scene.editors && scene.editors.length > 0) {
        const editorDetails = await this.db.find({
          selector: {
            _id: { $in: scene.editors },
          },
          fields: ["_id", "name", "surname", "email"],
        });
        scene.editors = editorDetails.docs;
      }

      if (withUser && scene.viewers && scene.viewers.length > 0) {
        const viewerDetails = await this.db.find({
          selector: {
            _id: { $in: scene.viewers },
          },
          fields: ["_id", "name", "surname", "email"],
        });
        scene.viewers = viewerDetails.docs;
      }

      return scene;
    } catch (err) {
      if (err && err.status === 404) {
        return null;
      }
      throw err;
    }
  }

  async getScenegraph(sceneId) {
    return this.db.get(sceneId);
  }

  async getScenes(
    wapp,
    resultsForPage = 16,
    page = 0,
    dynamicFilters,
    tag,
    categories,
    sort,
  ) {
    const skip = page * resultsForPage;
    const selector = {
      type: "scene",
      visibility: "public",
      wapp,
    };

    let pre = "";
    if (wapp == "manuscripts") pre = "details.";

    if (dynamicFilters && Object.keys(dynamicFilters).length > 0) {
      for (const key in dynamicFilters) {
        if (Object.prototype.hasOwnProperty.call(dynamicFilters, key)) {
          if (key === "title" && wapp === "manuscripts") {
            const pattern = "(?i)" + dynamicFilters[key];
            selector.$or = [
              { [pre + "title-it"]: { $regex: pattern } },
              { [pre + "title-en"]: { $regex: pattern } },
            ];
          } else {
            selector[pre + `${key}`] = {
              $regex: "(?i)" + dynamicFilters[key],
            };
          }
        }
      }
    }

    if (tag != null && tag.length > 0) {
      selector.tag = {
        $in: tag.map((t) => t.toLowerCase()),
      };
    }

    if (categories != null && categories.length > 0) {
      selector.categories = {
        $in: categories.map((t) => t.toLowerCase()),
      };
    }

    try {
      await this.db.createIndex({
        index: { fields: [sort] },
      });

      const scenes = await this.db.find({
        selector,
        limit: resultsForPage + 1,
        skip,
        sort: [{ [sort]: "asc" }],
      });

      const hasNextPage = scenes.docs.length > resultsForPage;
      const docs = hasNextPage ? scenes.docs.slice(0, resultsForPage) : scenes.docs;

      const pagination = {
        hasNextPage,
        nextPage: hasNextPage ? page + 1 : null,
        hasPrevPage: page > 0,
        prevPage: page > 0 ? page - 1 : null,
        actualPage: page,
      };

      return {
        docs,
        pagination,
      };
    } catch (err) {
      throw err;
    }
  }

  async getUserScenes(
    userId,
    wapp,
    resultsForPage = 16,
    page = 0,
    dynamicFilters,
    tag,
    categories,
    sort = "_id",
  ) {
    const skip = page * resultsForPage;

    const baseSelector = {
      type: "scene",
      wapp,
      $or: [
        { creator: userId },
        {
          editors: { $elemMatch: { $eq: userId } },
        },
        {
          viewers: { $elemMatch: { $eq: userId } },
        },
      ],
    };

    let pre = "";
    if (wapp == "manuscripts") pre = "details.";

    const andFilters = [];
    if (dynamicFilters && Object.keys(dynamicFilters).length > 0) {
      for (const key in dynamicFilters) {
        if (key === "title" && wapp === "manuscripts") {
          const pattern = "(?i)" + dynamicFilters[key];
          andFilters.push({
            $or: [
              { [pre + "title-it"]: { $regex: pattern } },
              { [pre + "title-en"]: { $regex: pattern } },
            ],
          });
        } else {
          andFilters.push({
            [pre + `${key}`]: { $regex: "(?i)" + dynamicFilters[key] },
          });
        }
      }
    }

    let selector;
    if (andFilters.length > 0) {
      selector = {
        $and: [baseSelector, ...andFilters],
      };
    } else {
      selector = baseSelector;
    }

    if (tag != null && tag.length > 0) {
      selector.tag = {
        $in: tag.map((t) => t.toLowerCase()),
      };
    }

    if (categories != null && categories.length > 0) {
      selector.categories = {
        $in: categories.map((t) => t.toLowerCase()),
      };
    }

    try {
      await this.db.createIndex({
        index: { fields: [sort] },
      });

      const scenes = await this.db.find({
        selector,
        limit: resultsForPage + 1,
        skip,
        sort: [{ [sort]: "asc" }],
      });

      const hasNextPage = scenes.docs.length > resultsForPage;
      const docs = hasNextPage ? scenes.docs.slice(0, resultsForPage) : scenes.docs;

      const pagination = {
        hasNextPage,
        nextPage: hasNextPage ? page + 1 : null,
        hasPrevPage: page > 0,
        prevPage: page > 0 ? page - 1 : null,
        actualPage: page,
      };

      return {
        docs,
        pagination,
      };
    } catch (err) {
      throw err;
    }
  }

  async createScene(sceneData) {
    try {
      const sceneDoc = {
        _id: `scene:${uuidv4()}`,
        type: "scene",
        creator: sceneData.creatorId,
        resource_path: sceneData.path,
        editors: sceneData.editors.map((editorId) => editorId),
        viewers: sceneData.viewers.map((viewerId) => viewerId),
        title: sceneData.title,
        description: sceneData.description,
        resource_json: sceneData.resource_json,
        details: sceneData.detail_json,
        wapp: sceneData.wapp,
        thumbnail: sceneData.thumbnail,
        tag: sceneData.tag.map((t) => t.toLowerCase()),
        categories: sceneData.categories.map((t) => t.toLowerCase()),
        visibility: sceneData.visibility,
        created_at: new Date(Date.now()).toLocaleString(),
      };

      await this.db.put(sceneDoc);
      return sceneDoc;
    } catch (err) {
      throw err;
    }
  }

  async updateScene(updatedScene) {
    try {
      const scene = await this.db.get(updatedScene._id);
      Object.assign(scene, updatedScene);
      const response = await this.db.put(scene);
      if (response.ok) {
        updatedScene._rev = response.rev;
      }
      return updatedScene;
    } catch (err) {
      throw err;
    }
  }

  async deleteScene(scene, rev) {
    try {
      await this.db.remove(scene._id, rev);
      return true;
    } catch (err) {
      throw err;
    }
  }
}

module.exports = {
  PouchDbAdapter,
};
