const createResolveUser = ({ userLogged, constants }) => {
  const { TOKEN_ERROR, USER_NOT_FOUND } = constants;

  return async (req, res, wapp) => {
    const token = req.cookies.access_token;
    const authServer = req.headers.authserver;
    const user = await userLogged(
      token,
      authServer,
      req.cookies.refresh_token,
      res,
      wapp,
    );

    if (user == USER_NOT_FOUND) {
      res.status(404).send(USER_NOT_FOUND);
      return null;
    }
    if (user == TOKEN_ERROR) {
      res.status(401).send(TOKEN_ERROR);
      return null;
    }
    if (user == "ERROR" || !user._id) {
      res.status(501).send("ERROR");
      return null;
    }

    return user;
  };
};

const parseListQuery = (query) => {
  let limit = 16;
  let page = 0;
  let sort = "_id";
  const dynamicFilters = {};

  for (const key in query) {
    if (
      Object.prototype.hasOwnProperty.call(query, key) &&
      !["limit", "page", "tag", "categories", "sort"].includes(key)
    ) {
      dynamicFilters[key] = query[key];
    }
  }

  let tag = [];
  if (query.tag) {
    try {
      tag = query.tag.split(",");
    } catch (e) {
      tag = [];
    }
  }

  let categories = [];
  if (query.categories) {
    try {
      categories = query.categories.split(",");
    } catch (e) {
      categories = [];
    }
  }

  if (query.limit) {
    try {
      limit = parseInt(query.limit);
    } catch (e) {
      limit = 16;
    }
  }

  if (query.page) {
    try {
      page = parseInt(query.page);
    } catch (e) {
      page = 0;
    }
  }

  if (query.sort) {
    try {
      sort = query.sort;
    } catch (e) {
      sort = "_id";
    }
  }

  return { limit, page, sort, dynamicFilters, tag, categories };
};

module.exports = {
  createResolveUser,
  parseListQuery,
};
