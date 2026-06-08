const { handleAdapterError } = require("./helpers/adapterError");

const createMetaController = ({ dbAdapter }) => {
  const listTagsHandler = async (req, res) => {
    try {
      const tags = await dbAdapter.getTags(req.params.wapp);
      res.send(tags);
    } catch (error) {
      handleAdapterError(res, error);
    }
  };

  const listCategoriesHandler = async (req, res) => {
    try {
      const categories = await dbAdapter.getCategories(req.params.wapp);
      res.send(categories);
    } catch (error) {
      handleAdapterError(res, error);
    }
  };

  return {
    listTagsHandler,
    listCategoriesHandler,
  };
};

module.exports = {
  createMetaController,
};
