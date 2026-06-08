const { createResolveUser } = require("../routes/helpers/routeHelpers");
const { handleAdapterError } = require("./helpers/adapterError");

const createUserController = ({ dbAdapter, constants, userLogged }) => {
  const resolveUser = createResolveUser({ userLogged, constants });

  const listUsersHandler = async (req, res) => {
    const wapp = req.params.wapp;
    const user = await resolveUser(req, res, wapp);
    if (!user) return;

    const email = req.query.email;

    try {
      const users = await dbAdapter.findUsersByEmail(email);
      res.send({ docs: users.docs });
    } catch (err) {
      handleAdapterError(res, err, {
        defaultMessage: "Errore durante il recupero degli utenti.",
      });
    }
  };

  return {
    listUsersHandler,
  };
};

module.exports = {
  createUserController,
};
